import type CloudMergeSync from "../cloud-merge-sync";
import { requestUrl, Notice, TFile, TFolder } from "obsidian";
import {
	applyBaselineDecisionState,
	candidateInferredDeletes,
	collectBaselineOrphans,
	folderShouldSkipDelete,
	mergeInferredDeletes,
	remoteLiveFromPathStatus,
	type BaselineDecision,
	type RemotePathInfo,
} from "../sync-logic";
import { abToB64, b64ToAb, sha256Hex, hashForCompare, BIG_THRESHOLD, CHUNK_SIZE, SUPERSEDED, sleep, pathDepth } from "../types";
import { BulkDeleteConfirmModal } from "../ui/bulk-delete-confirm-modal";
import { BaselineOrphanModal } from "../ui/baseline-orphan-modal";
import { ops } from "./ops";

export function isUnpushablePath(plugin: CloudMergeSync, p: string) : boolean {
	return (
		ops.isExcluded(plugin, p) ||
		ops.isConflictCopyPath(plugin, p) ||
		ops.isLocalBackupPath(plugin, p) ||
		plugin.queue.heldLocal.has(p)
	);
}

export async function hashOf(plugin: CloudMergeSync, buf: ArrayBuffer, path: string) : Promise<string> {
	plugin.run.stats.hashCalls++;
	plugin.run.stats.hashedBytes += buf.byteLength;
	return hashForCompare(path, buf);
}

export function statSweep(plugin: CloudMergeSync) : number {
	const t0 = Date.now();
	let added = 0;
	for (const f of plugin.app.vault.getFiles()) {
		if (ops.isUnpushablePath(plugin, f.path)) continue;
		const rec = plugin.index.files[f.path];
		if (!rec) {
			if (!plugin.queue.dirty.has(f.path)) {
				plugin.queue.dirty.add(f.path);
				added++;
			}
			continue;
		}
		const size = f.stat?.size ?? 0;
		const sizeChanged = typeof rec.size === "number" && size !== rec.size;
		if (sizeChanged || Math.abs((f.stat?.mtime ?? 0) - rec.mtime) > 2000) {
			if (!plugin.queue.dirty.has(f.path)) {
				plugin.queue.dirty.add(f.path);
				added++;
			}
		}
	}
	plugin.run.stats.sweepMs = Date.now() - t0;
	if (added) ops.scheduleQueuePersist(plugin);
	return added;
}

export async function localReconcile(plugin: CloudMergeSync, mode: "startup" | "resume") : Promise<void> {
	if (plugin.settings.schedulerMode === "legacy") return;
	// 1 分钟内刚扫过：只做元数据 sweep 的快速返回，不是正确性依赖
	if (mode === "resume" && Date.now() - plugin.sched.lastLocalScanAt < 60_000) {
		ops.statSweep(plugin);
		return;
	}
	const t0 = Date.now();
	let hashBudget = 200;
	const hashDeadline = t0 + 3000;
	const localFiles = plugin.app.vault.getFiles();
	const localFolders = new Set<string>();
	for (const f of plugin.app.vault.getAllLoadedFiles()) {
		if (f instanceof TFolder) localFolders.add(f.path);
	}
	// 1. 本地扫描：新增/改动进 dirty；mtime 漂移的小文件按预算哈希确认。
	// >4MB 沿用 2 秒容差，超差标 dirty 交给分块续传吸收，禁止整份哈希大文件（D8）。
	for (const f of localFiles) {
		if (ops.isUnpushablePath(plugin, f.path)) continue;
		const rec = plugin.index.files[f.path];
		const size = f.stat?.size ?? 0;
		if (!rec) {
			plugin.queue.dirty.add(f.path);
			continue;
		}
		const sizeChanged = typeof rec.size === "number" && size !== rec.size;
		const drift = Math.abs((f.stat?.mtime ?? 0) - rec.mtime);
		if (!sizeChanged && drift <= 2000) continue;
		if (!sizeChanged && size <= BIG_THRESHOLD && hashBudget > 0 && Date.now() < hashDeadline) {
			hashBudget--;
			try {
				const h = await ops.hashOf(plugin, await plugin.app.vault.readBinary(f), f.path);
				if (h && h === rec.hash) {
					rec.mtime = f.stat.mtime;
					rec.size = size;
					continue;
				}
			} catch {
				/* 读不到就按可能改了处理 */
			}
		}
		plugin.queue.dirty.add(f.path);
	}
	// 2. dirty 校验：本地缺失的移除；有跟踪记录的交给全量删除核对，不直接删
	for (const p of Array.from(plugin.queue.dirty)) {
		if (ops.isUnpushablePath(plugin, p)) {
			plugin.queue.dirty.delete(p);
			continue;
		}
		if (!plugin.app.vault.getAbstractFileByPath(p)) {
			plugin.queue.dirty.delete(p);
			if (plugin.index.files[p]) plugin.queue.pendingInferredDeletes.add(p);
		}
	}
	// 3. 删除意图校验：本地已重建 → 取消意图；内容与基线不同则改标 dirty（防误删重建文件）
	for (const p of Array.from(plugin.queue.dirtyDeleted)) {
		await ops.settleDeleteIntent(plugin, p);
	}
	// 4. 改名校验（A3 第 6 步）
	const keptRenames: { from: string; to: string }[] = [];
	for (const r of plugin.queue.renames) {
		const fromExists = !!plugin.app.vault.getAbstractFileByPath(r.from);
		const toExists = !!plugin.app.vault.getAbstractFileByPath(r.to);
		if (!fromExists && toExists) {
			keptRenames.push(r);
			continue;
		}
		if (fromExists && !toExists) continue; // 改名已撤销
		if (!fromExists && !toExists) {
			if (plugin.index.files[r.from]) plugin.queue.pendingInferredDeletes.add(r.from);
			continue;
		}
		// 两者都在：内容相同丢弃，不同保留并标 dirty
		let same = false;
		try {
			const a = plugin.app.vault.getAbstractFileByPath(r.from);
			const b = plugin.app.vault.getAbstractFileByPath(r.to);
			if (a instanceof TFile && b instanceof TFile && a.stat.size === b.stat.size) {
				const ha = await ops.hashOf(plugin, await plugin.app.vault.readBinary(a), a.path);
				const hb = await ops.hashOf(plugin, await plugin.app.vault.readBinary(b), b.path);
				same = !!ha && ha === hb;
			}
		} catch {
			/* 算不出按不同处理 */
		}
		if (!same) {
			keptRenames.push(r);
			plugin.queue.dirty.add(r.to);
		}
	}
	plugin.queue.renames = keptRenames;
	// 5. 目录新建意图校验：目录已不在或已同步过的清掉
	for (const p of Array.from(plugin.queue.folderDirty)) {
		if (!localFolders.has(p) || plugin.index.folders[p]) plugin.queue.folderDirty.delete(p);
	}
	// 6. 轻量删除核对（A3）：跟踪记录里有、本次扫描没看到的，先记入 pending。
	// 不在这里发删除。超过 20 条多半是索引没加载完，交给全量对账的闸门，不在启动时记几千条。
	const localPathSet = new Set<string>(localFiles.map((f) => String(f.path)));
	const inferred = candidateInferredDeletes(
		Object.keys(plugin.index.files),
		localPathSet,
		(p) => ops.isUnpushablePath(plugin, p) || plugin.queue.dirtyDeleted.has(p),
		plugin.queue.pendingInferredDeletes,
		20
	);
	if (!inferred.overCap) {
		for (const p of inferred.candidates) {
			if (!(await ops.pathExists(plugin, p))) plugin.queue.pendingInferredDeletes.add(p);
		}
	}
	plugin.sched.lastLocalScanAt = Date.now();
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
}

export async function uploadChunked(plugin: CloudMergeSync, 
		f: TFile,
		rec: any,
		size: number,
		readChunk: (start: number, end: number) => Promise<ArrayBuffer>,
		sha256 = ""
	) : Promise<any> {
	const init = await ops.post(plugin, "/v1/upload/init", {
		vault: plugin.settings.vaultId,
		path: f.path,
		device: plugin.settings.deviceName,
		base: rec ? rec.hash : "",
		size,
		mtime: Math.round(f.stat.mtime),
		// 整个文件的 sha256；服务端 finish 时会拿它校验拼接结果，旧服务端会忽略
		sha256: sha256 || undefined,
	});
	const id: string = init.upload_id;
	let offset: number = init.offset || 0;
	ops.setFileProgress(plugin, f.path, "upload", offset, size);
	if (init.resumed && offset > 0) {
		ops.showChunkStatus(plugin, `云同步 · 续传 ${f.name} ${Math.floor((offset / size) * 100)}%`);
	}

	while (offset < size) {
		const end = Math.min(offset + CHUNK_SIZE, size);
		const slice = await readChunk(offset, end);
		let attempt = 0;
		for (;;) {
			let res: any;
			try {
				// 必须走 plugin.req：iOS 切后台时裸 requestUrl 会永远不返回，syncing 就卡死了
				res = await ops.req(plugin, 
					{
						url: ops.url(plugin, 
							`/v1/upload/chunk?vault=${encodeURIComponent(plugin.settings.vaultId)}` +
								`&id=${id}&offset=${offset}`
						),
						method: "POST",
						headers: ops.headers(plugin),
						contentType: "application/octet-stream",
						body: slice,
						throw: false,
					},
					120000
				);
			} catch (e: any) {
				if (String(e?.message ?? e) === SUPERSEDED || (plugin as any).unloaded) throw e;
				if (++attempt >= 3) throw e;
				await sleep(1000 * attempt);
				if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
				continue;
			}
			if (res.status === 409) {
				// 服务端已收到的偏移和本地不一致（多半是上次断在半路），对齐后重传。
				// 如果服务端反复给同一个 offset，说明不是断点问题，直接失败，别在这里空转。
				const n = Number(res.json?.offset);
				if (!Number.isFinite(n) || n < 0) {
					throw new Error("分块上传对不上偏移（HTTP 409 且没有 offset），下次同步会续传");
				}
				if (n === offset && ++attempt >= 3) {
					throw new Error(`分块上传偏移无法对齐（${offset}/${size}），下次同步会续传`);
				}
				offset = n;
				ops.setFileProgress(plugin, f.path, "upload", offset, size);
				break;
			}
			if (res.status < 400) {
				const next = Number(res.json.offset);
				// 服务端确认接收的新增字节才计入速度；续传里已在服务端的部分不算
				if (Number.isFinite(next) && next > offset) ops.noteTransferBytes(plugin, next - offset);
				else if (!Number.isFinite(next)) ops.noteTransferBytes(plugin, slice.byteLength);
				offset = Number.isFinite(next) ? next : offset + slice.byteLength;
				ops.setFileProgress(plugin, f.path, "upload", offset, size);
				break;
			}
			if (++attempt >= 3) {
				throw new Error(`分块上传失败（HTTP ${res.status}），已传 ${offset}/${size}，下次同步会续传`);
			}
			await sleep(1000 * attempt);
		}
		ops.showChunkStatus(plugin, `云同步 · ${f.name} ${Math.floor((offset / size) * 100)}%`);
	}

	return await ops.post(plugin, "/v1/upload/finish", { vault: plugin.settings.vaultId, id });
}

export function desktopReader(plugin: CloudMergeSync, path: string) : { read: (start: number, end: number) => Promise<ArrayBuffer>; close: () => void } | null {
	try {
		const g: any = globalThis as any;
		const req = g.require ?? g.window?.require;
		if (!req) return null;
		const fs = req("fs");
		const base = (plugin.app.vault.adapter as any)?.getBasePath?.();
		if (!fs || !base) return null;
		const full = String(base).replace(/[\\/]+$/, "") + "/" + path;
		if (!fs.existsSync(full)) return null;
		const fd = fs.openSync(full, "r");
		const B = g.Buffer ?? g.window?.Buffer ?? req("buffer")?.Buffer;
		if (!B || typeof fs.readSync !== "function") {
			fs.closeSync(fd);
			return null;
		}
		return {
			read: async (start: number, end: number) => {
				const len = end - start;
				const b = B.allocUnsafe(len);
				let off = 0;
				while (off < len) {
					const n = fs.readSync(fd, b, off, len - off, start + off);
					if (!n) throw new Error("读取本地文件提前结束");
					off += n;
				}
				return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
			},
			close: () => {
				try {
					fs.closeSync(fd);
				} catch {
					/* 忽略 */
				}
			},
		};
	} catch {
		return null;
	}
}

export async function hashReader(plugin: CloudMergeSync, 
		reader: { read: (start: number, end: number) => Promise<ArrayBuffer> },
		size: number
	) : Promise<string> {
	try {
		const g: any = globalThis as any;
		const req = g.require ?? g.window?.require;
		const crypto = req?.("crypto");
		if (!crypto?.createHash) return "";
		const h = crypto.createHash("sha256");
		for (let off = 0; off < size; off += CHUNK_SIZE) {
			h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
		}
		return String(h.digest("hex"));
	} catch {
		return "";
	}
}

export async function currentStat(plugin: CloudMergeSync, path: string) : Promise<{ mtime: number; size: number } | null> {
	try {
		const st = await (plugin.app.vault.adapter as any).stat(path);
		return st ? { mtime: Number(st.mtime ?? 0), size: Number(st.size ?? 0) } : null;
	} catch {
		return null;
	}
}

export async function applyPushResult(plugin: CloudMergeSync, f: TFile, res: any, beforeMtime?: number, beforeSize?: number) : Promise<boolean> {
	// status 为 ok/created/restored/merged/kept/recovered 都按成功处理：
	// 只有带 conflict_path 的响应需要裁决，recovered（head blob 丢失后自愈）直接记新 hash。
	plugin.run.stats.push++;
	if (res.status === "moved" && res.moved_from) {
		plugin.run.stats.moved++;
	}
	const start = await ops.currentStat(plugin, f.path);
	// 大文件 mtime 回写漂移可到几百毫秒，和上传快路径保持 2 秒容差；
	// 小文件仍用 2ms，避免把真实的快速连续编辑当成没变。
	const racedTol = Number(beforeSize ?? 0) > BIG_THRESHOLD ? 2000 : 2;
	const raced =
		beforeMtime !== undefined &&
		(!start || Math.abs(start.mtime - beforeMtime) > racedTol || start.size !== beforeSize);
	if (res.status === "deleted-remotely") {
		// 服务端已经是墓碑：旧设备不能把它推活；本地没改就跟随删除，改过就留副本
		if (raced) {
			// 上传期间本地又改了，别拿旧判断去删当前文件
			plugin.queue.dirty.add(f.path);
			return false;
		}
		await ops.handleDeletedRemotely(plugin, f, res);
		return true;
	}
	if (res.conflict_path) {
		plugin.run.stats.conflict++;
		// 自动策略：local=保留本地，remote=保留服务端，newer=按 mtime
		const policy = plugin.settings.conflictPolicy ?? "manual";
		let decision: "manual" | "local" | "remote" = "manual";
		if (policy === "local") decision = "local";
		else if (policy === "remote") decision = "remote";
		else if (policy === "newer") {
			const localMs = Number(f.stat?.mtime ?? 0);
			// 新服务端统一毫秒；旧服务端给的是秒，这里兼容一下
			const remoteMs = Number(res.mtime ?? 0);
			const rms = remoteMs > 0 && remoteMs < 1e12 ? remoteMs * 1000 : remoteMs;
			decision = localMs > rms ? "local" : "remote";
		}
		if (decision !== "manual") {
			// local=本地推上去的那版；remote=服务端合并前的干净版本（ours_hash），没有才退回 hash
			const chosen = decision === "local" ? res.theirs_hash : res.ours_hash || res.hash;
			if (chosen) {
				try {
					// 先把干净的服务端正文取到再改 head：取不到就退回手工，不会出现“服务端已裁决、本地还是合并版”
					let remoteBuf: ArrayBuffer | null = null;
					if (decision === "remote" && !raced) {
						// 必须取 ours_hash 的干净正文：res.content_b64 是带冲突标记的合并结果
						remoteBuf = await ops.fetchBlob(plugin, chosen);
					}
					await ops.post(plugin, "/v1/resolve", {
						vault: plugin.settings.vaultId,
						path: f.path,
						device: plugin.settings.deviceName,
						hash: chosen,
						conflict_path: res.conflict_path,
					});
					if (remoteBuf) {
						ops.beginRemoteWrite(plugin, f.path);
						await plugin.app.vault.modifyBinary(f, remoteBuf);
					}
					// 服务端已把副本立墓碑（新版）或按冲突删除（旧版）；本地副本要跟着清，
					// 否则下一轮拉取/扫描会把冲突记录补回来，表现为“解决了又出现”。
					if (res.conflict_path) {
						try {
							await ops.deleteConflictCopy(plugin, {
								path: f.path,
								conflictPath: String(res.conflict_path),
								oursHash: chosen,
								theirsHash: "",
								ts: Date.now(),
							});
						} catch (e) {
							console.warn("云同步：自动解决后清理冲突副本失败", e);
						}
					}
					const now = raced ? start : await ops.currentStat(plugin, f.path);
					plugin.index.files[f.path] = {
						hash: chosen,
						mtime: now ? now.mtime : Date.now(),
						size: now ? now.size : Number(f.stat?.size ?? 0),
						syncedAt: Date.now(),
					};
					// 自动裁决成功不单独弹窗，计入本轮摘要
					ops.noteIssue(plugin, "conflict", f.path);
					return !raced;
				} catch (e) {
					// 自动裁决失败就退回手工，不丢内容
					console.warn("云同步：自动解决冲突失败", e);
				}
			}
		}
		ops.noteIssue(plugin, "conflict", f.path);
		if (res.ours_hash) {
			const cp = String(res.conflict_path ?? "");
			const same = cp ? plugin.conflict.records.find((c) => c.conflictPath === cp) : undefined;
			if (same) {
				same.path = f.path;
				same.oursHash = res.ours_hash;
				same.theirsHash = res.theirs_hash ?? "";
				same.ts = Date.now();
			} else {
				const legacy = plugin.conflict.records.find((c) => c.path === f.path && !c.conflictPath);
				if (legacy) {
					legacy.conflictPath = cp;
					legacy.oursHash = res.ours_hash;
					legacy.theirsHash = res.theirs_hash ?? "";
					legacy.ts = Date.now();
				} else {
					plugin.conflict.records.push({
						path: f.path,
						oursHash: res.ours_hash,
						theirsHash: res.theirs_hash ?? "",
						ts: Date.now(),
						conflictPath: cp,
					});
				}
			}
			if (plugin.conflict.records.length > 200) plugin.conflict.records.splice(0, plugin.conflict.records.length - 200);
		}
	}

	if (res.content_b64 && !raced) {
		// 服务端合并结果比本地新：以服务端为准写回本地；上传期间本地又被编辑过就留到下一轮
		ops.beginRemoteWrite(plugin, f.path);
		await plugin.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
	}
	const now = raced ? start : await ops.currentStat(plugin, f.path);
	plugin.index.files[f.path] = {
		hash: res.hash,
		mtime: now ? now.mtime : (f as any).stat?.mtime ?? Date.now(),
		size: now ? now.size : Number(f.stat?.size ?? 0),
		syncedAt: Date.now(),
	};
	return !raced;
}

export async function pushFolders(plugin: CloudMergeSync, incremental: boolean, dirs: Set<string>) : Promise<void> {
	if (incremental) return; // 增量轮不做全量目录扫描，留给定时/手动轮
	const token = plugin.run.token;
	const candidates = Array.from(dirs).filter((p) => !plugin.index.folders[p] && !ops.isExcluded(plugin, p));
	if (!candidates.length) return;
	// 上传前先问服务端：本地目录在服务端可能已经是“删除墓碑”。
	// 旧逻辑直接 POST /v1/folder，会把 iPad 刚删掉的目录重新建回来（问题 A/B）。
	let byPath = new Map<string, RemotePathInfo>();
	try {
		const infos = await ops.queryRemotePaths(plugin, candidates);
		byPath = new Map(infos.map((i) => [i.path, i]));
	} catch (e) {
		// 查不到状态就不猜：本轮跳过目录上传，下一轮再试，宁可慢也不复活墓碑。
		console.warn("[cloud-merge-sync] 目录上传前查询路径状态失败，跳过本轮目录创建:", e);
		return;
	}
	for (const p of candidates) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (plugin.index.folders[p]) continue;
		const info = byPath.get(p);
		const explicit = plugin.queue.folderDirty.has(p);
		if (info?.kind === "live" && info.dir) {
			// 服务端已经是存活目录：记上，不必再 POST。
			plugin.index.folders[p] = true;
			plugin.queue.folderDirty.delete(p);
			plugin.queue.remoteDeletedDirs.delete(p);
			continue;
		}
		if (info?.kind === "deleted" && info.dir && !explicit && !info.hasLiveChildren) {
			// 服务端刚删掉的目录，本地只是旧空壳：跳过并排队清理，绝不推活。
			plugin.queue.remoteDeletedDirs.add(p);
			ops.scheduleQueuePersist(plugin);
			console.warn("[cloud-merge-sync] 服务端已删除该目录，跳过本地空壳上传:", p);
			continue;
		}
		if (info?.kind === "deleted" && !info.dir && !explicit) {
			// 已删除的文件路径，不能当目录恢复；留给用户明确新建目录。
			console.warn("[cloud-merge-sync] 服务端同路径是已删除文件，跳过目录创建:", p);
			continue;
		}
		if (!info) {
			console.warn("[cloud-merge-sync] 路径状态缺少条目，跳过目录创建:", p);
			continue;
		}
		try {
			const res = await ops.post(plugin, "/v1/folder", {
				vault: plugin.settings.vaultId,
				path: p,
				device: plugin.settings.deviceName,
				explicit,
			});
			if (res?.status === "deleted-remotely") {
				// 旧服务端不认识 explicit，或新服务端判定为空壳墓碑：按删除处理。
				plugin.queue.remoteDeletedDirs.add(p);
				plugin.queue.folderDirty.delete(p);
				ops.scheduleQueuePersist(plugin);
				continue;
			}
			plugin.index.folders[p] = true;
			plugin.queue.folderDirty.delete(p);
			plugin.queue.remoteDeletedDirs.delete(p);
			plugin.run.stats.dirs++;
		} catch (e) {
			if (ops.isFatal(plugin, e)) throw e;
			ops.noteFailure(plugin, p, e);
		}
	}
}

export async function pushFolderDeletes(plugin: CloudMergeSync, folderDeletes: string[]) : Promise<void> {
	if (!folderDeletes.length) return;
	const token = plugin.run.token;
	// 目录删除前 POST /v1/path-status：has_live_files（旧完整清单 !deleted && !dir）
	// 或 has_live_children（409 need-children）任一为真就整目录跳过，保留 dirtyDeleted。
	let childByPath: Map<string, RemotePathInfo> | null = null;
	try {
		const infos = await ops.queryRemotePaths(plugin, folderDeletes);
		childByPath = new Map(infos.map((i) => [i.path, i]));
	} catch (e) {
		console.warn("[cloud-merge-sync] 目录删除前查询路径状态失败，退回逐个删除:", e);
	}
	let aborted = false;
	for (const p of folderDeletes) {
		if (aborted) break;
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (!plugin.index.folders[p]) continue;
		// 扫描后本地又建回来了：说明用户不打算删这个目录了，取消删除意图
		if (plugin.app.vault.getAbstractFileByPath(p)) {
			plugin.queue.dirtyDeleted.delete(p);
			plugin.failures.folderNeedChildrenNotified.delete(p);
			continue;
		}
		const prefix = p + "/";
		// 本地目录已不存在：index.files 里挂在前缀下的记录和 deferred 都是远端残留，
		// 先清掉，否则会在这里被 continue 掉，形成“目录永远删不掉、列表一直待下载”的死锁。
		for (const f of Object.keys(plugin.index.files)) {
			if ((f === p || f.startsWith(prefix)) && !plugin.app.vault.getAbstractFileByPath(f)) {
				delete plugin.index.files[f];
			}
		}
		for (const k of Array.from(plugin.run.deferred.keys())) {
			if (k === p || k.startsWith(prefix)) plugin.run.deferred.delete(k);
		}
		if (Object.keys(plugin.index.files).some((f) => f === p || f.startsWith(prefix))) continue;
		if (childByPath) {
			const info = childByPath.get(p);
			const skip = folderShouldSkipDelete(info);
			if (skip === true) {
				const n = info?.liveFileCount ?? info?.liveChildCount;
				const reason = `云端目录里还有 ${typeof n === "number" && n > 0 ? n + " 个" : "未删除的"}文件（可能来自其他设备），暂时无法删除`;
				console.warn("[cloud-merge-sync] 目录仍有服务端存活子项，保留待删:", p);
				plugin.run.stats.failed++;
				plugin.failures.failedPaths.add(p);
				plugin.list.failedReasons[p] = reason;
				if (!plugin.failures.folderNeedChildrenNotified.has(p)) {
					plugin.failures.folderNeedChildrenNotified.add(p);
					new Notice(`「${p}」${reason}。请先在另一台设备把里面的文件移走或删除，再同步。`, 10000);
				}
				continue;
			}
		}
		try {
			await ops.post(plugin, 
				"/v1/delete",
				{
					vault: plugin.settings.vaultId,
					path: p,
					device: plugin.settings.deviceName,
					base: "",
				},
				120000,
				ops.bulkDeleteHeaders(plugin)
			);
			delete plugin.index.folders[p];
			plugin.queue.dirtyDeleted.delete(p);
			plugin.queue.remoteDeletedDirs.delete(p);
			for (const k of Array.from(plugin.run.deferred.keys())) {
				if (k === p || k.startsWith(p + "/")) plugin.run.deferred.delete(k);
			}
			plugin.failures.folderNeedChildrenNotified.delete(p);
			plugin.run.stats.dirs++;
		} catch (e: any) {
			if (ops.isBulkDeleteBlocked(plugin, e)) {
				plugin.run.stats.failed++;
				new Notice(`服务端拒绝批量删除：${ops.serverErrorText(plugin, e)}`, 10000);
				aborted = true;
				break;
			}
			if (Number(e?.status) === 409 && e?.json?.status === "need-children") {
				// 服务端还有存活子项（多半是别的设备刚写进来的）：保留删除意图，
				// 下一轮先处理子项；不要清 dirtyDeleted，否则这个目录永远删不掉。
				const info = e.json ?? {};
				const children: string[] = Array.isArray(info.children) ? info.children.map((x: any) => String(x)) : [];
				const childCount = Number(info.child_count ?? children.length);
				console.warn("[cloud-merge-sync] 目录已保留（need-children）:", p, {
					child_count: childCount,
					children,
				});
				const reason = childCount > 0
					? `云端目录里还有 ${childCount} 个存活子项（可能来自其他设备），暂时无法删除`
					: "云端目录里还有未同步或已被改动的文件，暂时无法删除";
				plugin.run.stats.failed++;
				plugin.failures.failedPaths.add(p);
				plugin.list.failedReasons[p] = reason;
				if (!plugin.failures.folderNeedChildrenNotified.has(p)) {
					plugin.failures.folderNeedChildrenNotified.add(p);
					const err = String(
						info.error ?? "目录里还有未同步或已被改动的文件，已保留；请先处理这些文件"
					);
					new Notice(`「${p}」${err}${childCount > 0 ? `（服务端还有 ${childCount} 个存活子项）` : ""}`, 10000);
				}
				continue;
			}
			if (ops.isFatal(plugin, e)) throw e;
			ops.noteFailure(plugin, p, e);
		}
	}
}

export async function pushRenames(plugin: CloudMergeSync) : Promise<void> {
	if (!plugin.queue.renames.length) return;
	const token = plugin.run.token;
	const list = plugin.queue.renames;
	// 无论结果如何都从队列里移除：not-found / 网络失败交给普通的“建新 + 删旧”兜底，
	// 留在 left 里会被每 600ms 的补跑无限重发，形成自激循环。
	plugin.queue.renames = [];
	for (const r of list) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (ops.isExcluded(plugin, r.from) || ops.isExcluded(plugin, r.to)) continue;
		try {
			const res = await ops.post(plugin, "/v1/rename", {
				vault: plugin.settings.vaultId,
				from: r.from,
				to: r.to,
				device: plugin.settings.deviceName,
			});
			if (res?.status === "moved" || res?.status === "kept") {
				// 目录改名：服务端会递归迁移，客户端也要把前缀下的跟踪记录一起搬
				const fromPrefix = r.from + "/";
				for (const p of Object.keys(plugin.index.files)) {
					if (p === r.from || p.startsWith(fromPrefix)) {
						const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
						plugin.index.files[np] = { ...plugin.index.files[p], syncedAt: Date.now() };
						delete plugin.index.files[p];
						// 改名后、同步前可能又编辑过新路径：不能清 dirty，
						// 只把旧路径的脏标记搬到新路径；内容没变时上传前会按哈希自动清掉。
						if (plugin.queue.dirty.has(p)) {
							plugin.queue.dirty.delete(p);
							plugin.queue.dirty.add(np);
						}
						plugin.queue.dirtyDeleted.delete(p);
					}
				}
				for (const p of Object.keys(plugin.index.folders)) {
					if (p === r.from || p.startsWith(fromPrefix)) {
						const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
						plugin.index.folders[np] = true;
						delete plugin.index.folders[p];
					}
				}
				if (plugin.index.folders[r.from]) {
					delete plugin.index.folders[r.from];
					plugin.index.folders[r.to] = true;
				}
				// 不改 plugin.queue.dirty：改名后、同步前的编辑仍要按 dirty 推送；
				// 只是改名、内容没变时，pushChanges 会按哈希比对后自动清掉。
				plugin.queue.dirtyDeleted.delete(r.from);
				plugin.run.stats.moved++;
			} else {
				// 服务端没有旧路径（比如新建后立刻改名）：丢弃改名请求，退回普通建新+删旧
				console.warn("[cloud-merge-sync] 服务端没有旧路径，改名按新建+删除处理:", r.from, "→", r.to);
			}
		} catch (e) {
			if (ops.isFatal(plugin, e)) throw e;
			console.warn("[cloud-merge-sync] 改名失败，按新建+删除处理:", r.from, "→", r.to, e);
		}
	}
}

export async function detectExternalMoves(plugin: CloudMergeSync, 
		all: TFile[],
		deletes: string[]
	) : Promise<{ deletes: Set<string>; news: Set<string> }> {
	const out = { deletes: new Set<string>(), news: new Set<string>() };
	const token = plugin.run.token;
	const candidates = Array.from(new Set(deletes));
	for (const f of all) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (plugin.index.files[f.path] || ops.isExcluded(plugin, f.path)) continue;
		const size = Number(f.stat?.size ?? 0);
		if (!size) continue;
		// 旧记录可能没有 size：有 size 的按大小粗筛，没有的保留为候选
		const sameSize = candidates.filter((p) => {
			const rec = plugin.index.files[p];
			return rec && (!rec.size || rec.size === size);
		});
		if (!sameSize.length) continue;
		const h = await ops.hashForMove(plugin, f.path, size);
		if (!h) continue;
		const old = sameSize.find((p) => plugin.index.files[p]?.hash === h);
		if (!old) continue;
		try {
			const res = await ops.post(plugin, "/v1/rename", {
				vault: plugin.settings.vaultId,
				from: old,
				to: f.path,
				device: plugin.settings.deviceName,
			});
			if (res?.status === "moved" || res?.status === "kept") {
				plugin.index.files[f.path] = { ...plugin.index.files[old], size, syncedAt: Date.now() };
				delete plugin.index.files[old];
				plugin.queue.dirty.delete(f.path);
				plugin.queue.dirtyDeleted.delete(old);
				out.deletes.add(old);
				out.news.add(f.path);
				plugin.run.stats.moved++;
			}
		} catch (e) {
			if (ops.isFatal(plugin, e)) throw e;
		}
	}
	return out;
}

export async function hashForMove(plugin: CloudMergeSync, path: string, size: number) : Promise<string> {
	try {
		const reader = ops.desktopReader(plugin, path);
		if (reader) {
			try {
				const g: any = globalThis as any;
				const req = g.require ?? g.window?.require;
				const crypto = req?.("crypto");
				if (crypto?.createHash) {
					const h = crypto.createHash("sha256");
					for (let off = 0; off < size; off += CHUNK_SIZE) {
						h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
					}
					return String(h.digest("hex"));
				}
			} finally {
				reader.close();
			}
		}
		if (size <= 8 * 1024 * 1024) {
			const f = plugin.app.vault.getAbstractFileByPath(path) as TFile;
			if (f) return await sha256Hex(await plugin.app.vault.readBinary(f));
		}
	} catch {
		/* 算不出来就跳过改名识别，按普通新文件上传 */
	}
	return "";
}

export async function uploadFiles(plugin: CloudMergeSync, todo: TFile[], maxBytes: number) : Promise<void> {
	const token = plugin.run.token;
	for (const f of todo) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		const rec = plugin.index.files[f.path];
		const size = f.stat?.size ?? 0;
		if (!plugin.app.vault.getAbstractFileByPath(f.path)) {
			// 扫描后文件被系统回收/iCloud 暂时下架：这一轮跳过，不要把整轮同步打断。
			plugin.queue.dirty.delete(f.path);
			plugin.run.progress.done++;
			ops.paint(plugin);
			continue;
		}
		if (maxBytes > 0 && size > maxBytes) {
			// 手机内存装不下：跳过并在结果里提示，别让整个同步卡死
			plugin.run.stats.skipped++;
			ops.noteIssue(plugin, "oversize", f.path);
			plugin.queue.dirty.delete(f.path);
			plugin.run.progress.done++;
			ops.paint(plugin);
			continue;
		}

		ops.setFileProgress(plugin, f.path, "upload", 0, size);
		try {
			let res: any;
			// 上传前记下本地状态：传的过程中用户又改了文件，结果就不能直接覆盖本地
			const beforeMtime = Number(f.stat?.mtime ?? 0);
			const beforeSize = Number(f.stat?.size ?? 0);
			if (size >= BIG_THRESHOLD) {
				const reader = ops.desktopReader(plugin, f.path);
				if (reader) {
					try {
						const sha = await ops.hashReader(plugin, reader, size);
						res = await ops.uploadChunked(plugin, f, rec, size, reader.read, sha);
					} finally {
						reader.close();
					}
				} else {
					const buf = await plugin.app.vault.readBinary(f);
					res = await ops.uploadChunked(plugin, f, rec, size, async (s, e) => buf.slice(s, e), await sha256Hex(buf));
				}
			} else {
				const buf = await plugin.app.vault.readBinary(f);
				res = await ops.post(plugin, "/v1/file", {
					vault: plugin.settings.vaultId,
					path: f.path,
					device: plugin.settings.deviceName,
					base: rec ? rec.hash : "",
					content_b64: abToB64(buf),
					mtime: Math.round(f.stat.mtime),
				});
				// 服务端已收到内容（含冲突响应）才算传输；抛错的不算
				ops.noteTransferBytes(plugin, buf.byteLength);
				ops.setFileProgress(plugin, f.path, "upload", buf.byteLength, size || buf.byteLength);
			}

			const applied = await ops.applyPushResult(plugin, f, res, beforeMtime, beforeSize);
			if (applied) {
				plugin.queue.dirty.delete(f.path);
			} else {
				// 上传期间本地又被编辑：保持 dirty，下一轮用新的 base 重新推送
				plugin.queue.dirty.add(f.path);
				console.warn("[cloud-merge-sync] 上传期间文件又被修改，已保留本地新内容:", f.path);
			}
		} catch (e) {
			if (ops.isMissingFileError(plugin, e)) {
				// 文件在扫描之后消失（多半是 iOS 文件提供方临时回收），下轮重新扫描即可。
				plugin.queue.dirty.delete(f.path);
			} else if (ops.isFatal(plugin, e)) {
				throw e;
			} else {
				ops.noteFailure(plugin, f.path, e);
			}
		} finally {
			ops.clearFileProgress(plugin, f.path);
		}
		plugin.run.progress.done++;
		ops.paint(plugin);
		// 每 50 个落一次盘：中途关窗口/崩溃，下次不用从头再传
		if (plugin.run.progress.done % 50 === 0) await ops.persist(plugin);
	}
}

export async function pushFolderCreates(plugin: CloudMergeSync) : Promise<void> {
	const token = plugin.run.token;
	for (const p of Array.from(plugin.queue.folderDirty)) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (ops.isExcluded(plugin, p) || plugin.index.folders[p]) {
			plugin.queue.folderDirty.delete(p);
			continue;
		}
		const af: any = plugin.app.vault.getAbstractFileByPath(p);
		if (!(af instanceof TFolder) && !Array.isArray(af?.children)) {
			plugin.queue.folderDirty.delete(p);
			continue;
		}
		try {
			const res = await ops.post(plugin, "/v1/folder", {
				vault: plugin.settings.vaultId,
				path: p,
				device: plugin.settings.deviceName,
				explicit: true,
			});
			if (res?.status === "deleted-remotely") {
				// 用户明确建的目录，不能被当成空壳清掉；留队列下一轮再试。
				console.warn("[cloud-merge-sync] 服务端仍判目录为已删除，保留新建意图:", p);
				continue;
			}
			plugin.index.folders[p] = true;
			plugin.queue.folderDirty.delete(p);
			plugin.queue.remoteDeletedDirs.delete(p);
			plugin.run.stats.dirs++;
		} catch (e) {
			if (ops.isFatal(plugin, e)) throw e;
			ops.noteFailure(plugin, p, e);
		}
	}
}

export async function pushExplicitDeletes(plugin: CloudMergeSync) : Promise<boolean> {
	const token = plugin.run.token;
	const list = Array.from(plugin.queue.dirtyDeleted).filter(
		(p) => !plugin.index.folders[p] && !ops.isExcluded(plugin, p) && !plugin.run.pullFailed.has(p)
	);
	if (!list.length) return true;
	let confirmed = !!plugin.settings.allowBulkDelete || plugin.queue.bulkDeleteConfirmed;
	let aborted = false;
	const waited = new Set<string>();
	for (const p of list) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (!plugin.queue.dirtyDeleted.has(p)) continue;
		const rec = plugin.index.files[p];
		const base = rec ? rec.hash : "";
		try {
			let res: any;
			let waitedForWindow = false;
			for (;;) {
				try {
					res = await ops.post(plugin, 
						"/v1/delete",
						{
							vault: plugin.settings.vaultId,
							path: p,
							device: plugin.settings.deviceName,
							base,
						},
						120000,
						confirmed ? { "X-Bulk-Delete-Confirm": "1" } : ops.bulkDeleteHeaders(plugin)
					);
					break;
				} catch (e: any) {
					if (!ops.isBulkDeleteBlocked(plugin, e)) throw e;
					if (confirmed) throw e; // 带确认头仍被闸：按异常中止，不无限重试
					if (list.length > 100 && !plugin.queue.bulkDeleteConfirmed) {
						const ok = await new BulkDeleteConfirmModal(plugin.app, list.length).openAndWait();
						if (token !== plugin.run.token) throw new Error(SUPERSEDED);
						if (!ok) {
							aborted = true;
							break;
						}
						plugin.queue.bulkDeleteConfirmed = true;
						confirmed = true;
						continue;
					}
					if (!waitedForWindow && !waited.has(p)) {
						waitedForWindow = true;
						waited.add(p);
						new Notice("服务端批量删除保护：等待 10 秒窗口后继续删除剩余条目…", 8000);
						await sleep(10_500);
						if (token !== plugin.run.token) throw new Error(SUPERSEDED);
						continue;
					}
					throw e;
				}
			}
			if (aborted) break;
			if (res.status === "conflict") {
				// 别处改过，拒绝删除：把远端当前版本拉回来，避免下一轮再撞
				ops.noteIssue(plugin, "deleteRefused", p);
				plugin.queue.dirtyDeleted.delete(p);
				plugin.run.deferred.delete(p);
				try {
					await ops.pullOne(plugin, { path: p, hash: res.hash, mtime: res.mtime, deleted: false });
				} catch (e: any) {
					ops.noteFailure(plugin, p, e);
				}
			} else {
				delete plugin.index.files[p];
				plugin.queue.dirtyDeleted.delete(p);
				plugin.run.deferred.delete(p);
				plugin.run.stats.del++;
			}
		} catch (e: any) {
			if (ops.isBulkDeleteBlocked(plugin, e)) {
				plugin.run.stats.failed++;
				new Notice(`服务端拒绝批量删除：${ops.serverErrorText(plugin, e)}`, 10000);
				aborted = true;
				break;
			}
			if (ops.isFatal(plugin, e)) throw e;
			ops.noteFailure(plugin, p, e);
		}
		plugin.run.progress.done++;
		ops.paint(plugin);
		if (plugin.run.progress.done % 50 === 0) {
			await ops.persist(plugin);
			await ops.persistQueue(plugin);
		}
	}
	return !aborted;
}

export async function ensureBaselineOrphanDecisions(plugin: CloudMergeSync) : Promise<void> {
	if (!plugin.sched.baselineOrphansPending) return;
	let remote = plugin.sched.lastFullManifestLive;
	if (!remote.size) {
		try {
			// 孤儿 = 本地文件不在远端存活文件集。问本地路径的 live/deleted/absent
			// 与拉完整清单再做差集等价，不需要远端独有文件。tombstone/目录都不算 live。
			const localFiles = plugin.app.vault.getFiles().map((f) => String(f.path)).filter(Boolean);
			const infos = await ops.queryRemotePaths(plugin, localFiles);
			// 退回 since=0 时 viaManifest 会填完整 live 集；按路径查询只覆盖本地路径，不要写进 lastFullManifestLive
			remote = plugin.sched.lastFullManifestLive.size ? plugin.sched.lastFullManifestLive : remoteLiveFromPathStatus(infos);
		} catch (e) {
			if (ops.isFatal(plugin, e)) throw e;
			// 拿不到状态就先不推这些路径，留到下一轮再问，避免静默当新建上传
			return;
		}
	}
	const localPaths = plugin.app.vault.getFiles().map((f) => f.path);
	const orphans = collectBaselineOrphans(localPaths, remote, (p) => ops.isUnpushablePath(plugin, p));
	if (orphans.length) {
		const decisions = await new BaselineOrphanModal(plugin.app, orphans).openAndWait();
		await ops.applyBaselineDecisions(plugin, orphans, decisions);
	}
	plugin.sched.baselineOrphansPending = false;
	await ops.persistQueue(plugin);
}

export async function applyBaselineDecisions(plugin: CloudMergeSync, 
		paths: string[],
		decisions: Record<string, BaselineDecision>
	) : Promise<void> {
	const state = {
		heldLocal: plugin.queue.heldLocal,
		dirty: plugin.queue.dirty,
		exclude: ops.getExcludeList(plugin),
	};
	for (const p of paths) {
		const d = decisions[p] || "keep";
		applyBaselineDecisionState(p, d, state);
		// 远端没有 head：清掉旧基线哈希，避免「内容与旧记录相同」被当成 noop 而不上传
		if (d === "upload") delete plugin.index.files[p];
	}
	plugin.queue.heldLocal = state.heldLocal;
	plugin.queue.dirty = state.dirty;
	if (state.exclude.join(", ") !== ops.getExcludeList(plugin).join(", ")) {
		await ops.setExcludeList(plugin, state.exclude);
	}
	await ops.persistQueue(plugin);
}

export async function pushDirty(plugin: CloudMergeSync) : Promise<void> {
	const token = plugin.run.token;
	await ops.ensureBaselineOrphanDecisions(plugin);
	await ops.pushRenames(plugin);
	await ops.pushFolderCreates(plugin);
	const maxBytes = Math.max(0, Number(plugin.settings.maxFileMB ?? 0)) * 1024 * 1024;
	const todo: TFile[] = [];
	for (const p of Array.from(plugin.queue.dirty)) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		// 冲突副本/备份/排除项：清掉脏标记，永不上传（D5/I9）
		if (ops.isUnpushablePath(plugin, p)) {
			plugin.queue.dirty.delete(p);
			continue;
		}
		if (plugin.run.pullFailed.has(p)) continue;
		const af = plugin.app.vault.getAbstractFileByPath(p);
		if (!(af instanceof TFile)) {
			plugin.queue.dirty.delete(p);
			if (plugin.index.files[p]) plugin.queue.pendingInferredDeletes.add(p);
			continue;
		}
		const rec = plugin.index.files[p];
		const size = af.stat?.size ?? 0;
		const sizeMatches = rec && typeof rec.size === "number" && size === rec.size;
		const mtimeClose = rec && Math.abs((af.stat?.mtime ?? 0) - rec.mtime) <= 2000;
		// 小文件：size 相同就哈希确认（不只 2 秒 mtime 窗）。rename 失败后 tmp 里可能堆了
		// 上千条 mtime 漂移 dirty，直接上传会把未改内容当成本地改动推上去。
		if (sizeMatches && (mtimeClose || size <= BIG_THRESHOLD)) {
			if (size > BIG_THRESHOLD) {
				// 大文件元数据未变（2 秒容差内）：不哈希，直接清脏
				plugin.queue.dirty.delete(p);
				continue;
			}
			// 小文件哈希确认：内容没变就清脏，避免 mtime 漂移导致每轮重传
			try {
				const h = await ops.hashOf(plugin, await plugin.app.vault.readBinary(af), p);
				if (h && h === rec.hash) {
					rec.mtime = af.stat.mtime;
					plugin.queue.dirty.delete(p);
					continue;
				}
			} catch {
				/* 读不到就按修改处理 */
			}
		}
		todo.push(af);
	}
	const pendingFileDeletes = Array.from(plugin.queue.dirtyDeleted).filter((p) => !plugin.index.folders[p]).length;
	plugin.list.hideUnverifiedDirty = false;
	plugin.run.progress = {
		phase: "push",
		done: 0,
		total: todo.length + pendingFileDeletes,
		bytesDone: 0,
		bytesTotal: todo.reduce((a, f) => a + (f.stat?.size ?? 0), 0),
	};
	ops.paint(plugin, true);
	await ops.uploadFiles(plugin, todo, maxBytes);
	await ops.persist(plugin);
	const deleteOk = await ops.pushExplicitDeletes(plugin);
	// 目录删除：只处理显式意图，先子后父；不做全树推断
	const folderDeletes = Array.from(plugin.queue.dirtyDeleted)
		.filter((p) => plugin.index.folders[p] && !plugin.run.pullFailed.has(p))
		.sort((a, b) => pathDepth(b) - pathDepth(a));
	if (deleteOk && folderDeletes.length) {
		await ops.pushFolderDeletes(plugin, folderDeletes);
		ops.paint(plugin);
	}
	for (const p of Array.from(plugin.queue.dirtyDeleted)) {
		if (ops.isExcluded(plugin, p)) plugin.queue.dirtyDeleted.delete(p);
	}
	if (plugin.queue.pendingInferredDeletes.size) {
		const files = plugin.app.vault.getFiles();
		let loaded = files.length;
		for (const f of plugin.app.vault.getAllLoadedFiles()) {
			if (f instanceof TFolder || Array.isArray((f as any)?.children)) loaded++;
		}
		await ops.processInferredFileDeletes(plugin, Array.from(plugin.queue.pendingInferredDeletes), files.length, loaded);
	}
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
}

export async function pushChanges(plugin: CloudMergeSync, incremental: boolean) : Promise<void> {
	const token = plugin.run.token;
	await ops.ensureBaselineOrphanDecisions(plugin);
	await ops.pushRenames(plugin);
	const tree = ops.localFolders(plugin);
	await ops.pushFolders(plugin, incremental, tree.dirs);

	const all: TFile[] = plugin.app.vault.getFiles();
	// 先把“扫描”这个阶段显示出来。原来要等 todo 建完才设置 progress，
	// 2000 个文件时前面十几秒像卡死；现在每扫 100 个就刷一次。
	plugin.run.progress = { phase: "scan", done: 0, total: all.length, bytesDone: 0, bytesTotal: 0 };
	ops.paint(plugin, true);
	const seen = new Set<string>();
	const maxBytes = Math.max(0, Number(plugin.settings.maxFileMB ?? 0)) * 1024 * 1024;

	// 先算出这一轮真正要传的东西：进度按它算，跳过的不掺水
	let todo: TFile[] = [];
	let scanned = 0;
	for (const f of all) {
		if (ops.isExcluded(plugin, f.path)) continue;
		seen.add(f.path);
		// 冲突副本是“保留本地稿”的产物，不是用户新建的普通笔记。
		// 如果把它当普通文件上传，服务端刚清掉的墓碑会被旧设备原样推活，
		// 于是 (conflict ...) 文件在手机/桌面之间反复复活。这里只保留本地，不上传。
		if (ops.isConflictCopyPath(plugin, f.path) || ops.isLocalBackupPath(plugin, f.path) || plugin.queue.heldLocal.has(f.path))
			continue;
		scanned++;
		if (scanned % 100 === 0) {
			plugin.run.progress.done = scanned;
			ops.paint(plugin);
			// 让出事件循环，否则 2000 个文件的同步循环会把界面完全堵住，
			// 状态栏根本来不及重绘，看起来还是“卡住”。
			await sleep(0);
		}
		if (incremental && !plugin.queue.dirty.has(f.path)) continue;
		const rec = plugin.index.files[f.path];
		const size = f.stat?.size ?? 0;
		if (rec && !plugin.queue.dirty.has(f.path)) {
			// 快速路径：mtime + size 都没变，直接跳过，不算哈希。
			// 大文件放宽到 2 秒：iOS/文件提供者回写 mtime 经常差几毫秒到几百毫秒，
			// 按 2ms 判定会让 5 个大附件每轮都重传。
			const driftLimit = size > BIG_THRESHOLD ? 2000 : 2;
			if (
				typeof rec.size === "number" &&
				Math.abs(f.stat.mtime - rec.mtime) < driftLimit &&
				rec.size === f.stat.size
			) {
				continue;
			}
			// 慢路径：mtime 漂移（iOS 常见）但内容没变时，用原始哈希确认；
			// 只对 4MB 以下文件做，避免在手机上整份读大附件。
			if (size <= BIG_THRESHOLD) {
				try {
					const buf = await plugin.app.vault.readBinary(f);
					const h = await hashForCompare(f.path, buf);
					if (h && h === rec.hash) {
						rec.mtime = f.stat.mtime;
						rec.size = f.stat.size;
						continue;
					}
				} catch {
					// 读不到就按“可能改了”处理，交给上传路径重试/报错
				}
			}
		} else if (rec && plugin.queue.dirty.has(f.path) && size <= BIG_THRESHOLD) {
			// 被标脏但内容与服务端记录一致：清掉脏标记，避免每轮重复上传
			try {
				const buf = await plugin.app.vault.readBinary(f);
				const h = await hashForCompare(f.path, buf);
				if (h && h === rec.hash) {
					rec.mtime = f.stat.mtime;
					rec.size = f.stat.size;
					plugin.queue.dirty.delete(f.path);
					continue;
				}
			} catch {
				// 读不到就继续按修改处理
			}
		}
		todo.push(f);
	}
	// 本轮拉取失败的路径先不推：本地 base 可能已过期，等下一轮拉成功再传
	if (plugin.run.pullFailed.size) {
		todo = todo.filter((f) => !plugin.run.pullFailed.has(f.path));
	}
	plugin.run.progress.done = all.length;
	ops.paint(plugin, true);
	const explicitDeletes = Array.from(plugin.queue.dirtyDeleted).filter(
		(p) => !ops.isExcluded(plugin, p) && !plugin.index.folders[p]
	);
	const inferredDeletes = incremental
		? []
		: mergeInferredDeletes(
				Object.keys(plugin.index.files).filter((p) => !seen.has(p) && !ops.isExcluded(plugin, p)),
				plugin.queue.pendingInferredDeletes,
				(p) => ops.isExcluded(plugin, p)
		  );
	// 显式删除不能被 seen 抹掉：pull 刚复活的文件也在 seen 里，但它仍然该删
	let deletes = Array.from(new Set([...explicitDeletes, ...inferredDeletes]));

	// 外部工具（git checkout / 资源管理器 / 别的同步盘）改名不会发 rename 事件，
	// 全量轮里用“同大小 + 同哈希”把旧墓碑认成新文件，历史就不会断。
	if (!incremental && plugin.settings.lastRev > 0 && deletes.length && deletes.length <= 100) {
		const moved = await ops.detectExternalMoves(plugin, all, deletes);
		if (moved.deletes.size) {
			deletes = deletes.filter((p) => !moved.deletes.has(p));
			todo = todo.filter((f) => !moved.news.has(f.path));
		}
	}

	// 索引可能没加载全（手机/电脑刚启动时都遇到过）：删除前直接问文件系统，
	// 路径还在就绝不能当成“用户删了”，否则会误删云端文件。
	const rescued: string[] = [];
	if (deletes.length) {
		const gone: string[] = [];
		for (const p of deletes) {
			if (!(await ops.pathExists(plugin, p))) {
				gone.push(p);
				continue;
			}
			const rec = plugin.index.files[p];
			const explicit = plugin.queue.dirtyDeleted.has(p);
			let same = false;
			if (explicit && rec) {
				const af = plugin.app.vault.getAbstractFileByPath(p);
				if (af instanceof TFile) {
					try {
						same = await ops.localMatchesRecord(plugin, af, p, rec);
					} catch {
						same = false;
					}
				}
			}
			if (explicit && rec && same) {
				// 路径是 pull/外部工具刚复活的旧内容：用户确实要删，继续删
				gone.push(p);
				continue;
			}
			if (explicit && rec && !same) {
				// 删除后用户又建/改过：撤销删除，别把新内容删掉
				plugin.queue.dirtyDeleted.delete(p);
				plugin.run.stats.kept++;
				continue;
			}
			if (explicit && !rec) {
				// 没有同步记录却还存在：删除事件之后又被重建了，撤销删除意图
				plugin.queue.dirtyDeleted.delete(p);
				plugin.run.stats.kept++;
				continue;
			}
			// 没有显式删除意图：多半是索引没加载全，先不删
			seen.add(p);
			rescued.push(p);
		}
		deletes = gone;
	}

	// 目录删除放到文件删除之后（先子后父）；这里先只算清单，和文件删除一起过闸门
	let folderDeletes = incremental
		? []
		: Object.keys(plugin.index.folders)
				.filter((p) => !tree.dirs.has(p) && !ops.isExcluded(plugin, p))
				.sort((a, b) => pathDepth(b) - pathDepth(a));
	// 拉取失败的路径本轮不能当删除：本地可能只是没拉下来，base 已过期。
	// 上传列表上面已经过滤，这里把文件删除和目录删除也一起过滤。
	if (plugin.run.pullFailed.size) {
		deletes = deletes.filter((p) => !plugin.run.pullFailed.has(p));
		folderDeletes = folderDeletes.filter((p) => !plugin.run.pullFailed.has(p));
	}
	if (folderDeletes.length) {
		const goneFolders: string[] = [];
		for (const p of folderDeletes) {
			if (!(await ops.pathExists(plugin, p))) {
				goneFolders.push(p);
				continue;
			}
			const af: any = plugin.app.vault.getAbstractFileByPath(p);
			const empty = af && Array.isArray(af.children) ? af.children.length === 0 : false;
			if (plugin.queue.dirtyDeleted.has(p) && empty) {
				// 显式删的目录被 pull 只复活了空壳：先清掉本地空壳，再交给服务端删
				try {
					ops.beginRemoteWrite(plugin, p);
					ops.beginRemoteDelete(plugin, p);
					await (plugin.app.vault.adapter as any).rmdir(p, false);
				} catch {
					/* 删不掉就让下一轮再试 */
				}
				goneFolders.push(p);
				continue;
			}
			rescued.push(p);
		}
		folderDeletes = goneFolders;
	}
	if (rescued.length) {
		plugin.run.stats.kept += rescued.length;
		console.warn(`[cloud-merge-sync] 索引没加载全，已跳过 ${rescued.length} 个删除`, rescued.slice(0, 5));
	}
	// 推断删除先按服务端清单核对：能拉回就拉回，是墓碑就只清索引，
	// 绝不把“本地索引缺失”直接变成云端删除。任何数量都要核对，
	// 否则 12–19 条会从 20 条闸门下漏过去（0.9.19 的缺口）。
	const inferredFileDeletes = deletes.filter((p) => !plugin.queue.dirtyDeleted.has(p));
	const inferredFolderDeletes = folderDeletes.filter((p) => !plugin.queue.dirtyDeleted.has(p));
	const inferredTotal = inferredFileDeletes.length + inferredFolderDeletes.length;
	if (!plugin.settings.allowBulkDelete && inferredTotal > 0 && inferredTotal <= 200) {
		const repaired = await ops.repairInferredMissing(plugin, inferredFileDeletes, inferredFolderDeletes);
		if (repaired.size) {
			deletes = deletes.filter((p) => !repaired.has(p));
			folderDeletes = folderDeletes.filter((p) => !repaired.has(p));
			new Notice(
				`检测到 ${repaired.size} 个本地缺失的服务端条目，已按服务端清单核对（能拉回的已拉回，未删除云端文件）`,
				8000
			);
		}
	}
	// 安全检查只盯“剩下的推断删除”（索引没加载全的典型症状）。
	// 用户亲手删的文件/目录有 dirtyDeleted 意图，不能因为一次删得多就被闸门挡住。
	ops.assertDeleteSafety(plugin, 
		all.length,
		tree.loaded,
		deletes.filter((p) => !plugin.queue.dirtyDeleted.has(p)),
		folderDeletes.filter((p) => !plugin.queue.dirtyDeleted.has(p))
	);

	plugin.list.hideUnverifiedDirty = false;
	plugin.run.progress = {
		phase: "push",
		done: 0,
		total: todo.length + deletes.length,
		bytesDone: 0,
		bytesTotal: todo.reduce((a, f) => a + (f.stat?.size ?? 0), 0),
	};
	ops.paint(plugin, true);

	await ops.uploadFiles(plugin, todo, maxBytes);

	// 上传阶段结束就先落一次盘，别等删除和目录阶段全跑完
	await ops.persist(plugin);

	// 显式删除统一走 D6 策略（≤100 等窗口、>100 一次确认后续删）；
	// 推断删除只在显式阶段未被中止时继续，且绝不自动重试（I11）。
	const explicitBefore = new Set(Array.from(plugin.queue.dirtyDeleted));
	let deleteAborted = !(await ops.pushExplicitDeletes(plugin));
	for (const p of deletes) {
		if (deleteAborted) break;
		if (explicitBefore.has(p)) continue; // 显式意图已在上一阶段处理
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		const rec = plugin.index.files[p];
		if (!rec) {
			plugin.run.deferred.delete(p);
			plugin.run.progress.done++;
			ops.paint(plugin);
			continue;
		}
		try {
			const res = await ops.post(plugin, 
				"/v1/delete",
				{
					vault: plugin.settings.vaultId,
					path: p,
					device: plugin.settings.deviceName,
					base: rec.hash,
				},
				120000,
				ops.bulkDeleteHeaders(plugin)
			);
			if (res.status === "conflict") {
				// 别处改过，拒绝删除。把远端当前版本拉回来，否则 files 里的旧记录
				// 会让下一轮全量推送再次推断出同一条删除，来回撞死。
				ops.noteIssue(plugin, "deleteRefused", p);
				plugin.run.deferred.delete(p);
				try {
					await ops.pullOne(plugin, {
						path: p,
						hash: res.hash,
						mtime: res.mtime,
						deleted: false,
					});
				} catch (e: any) {
					ops.noteFailure(plugin, p, e);
				}
			} else {
				delete plugin.index.files[p];
				plugin.run.deferred.delete(p);
				plugin.run.stats.del++;
			}
		} catch (e: any) {
			// 服务端批量删除保护：本轮剩余 delete 立即中止，别继续撞闸门
			if (ops.isBulkDeleteBlocked(plugin, e)) {
				plugin.run.stats.failed++;
				new Notice(`服务端拒绝批量删除：${ops.serverErrorText(plugin, e)}`, 10000);
				deleteAborted = true;
				break;
			}
			if (ops.isFatal(plugin, e)) throw e;
			ops.noteFailure(plugin, p, e);
		}
		plugin.run.progress.done++;
		ops.paint(plugin);
		// 删除也会推进 files / dirtyDeleted，每 50 条落一次盘
		if (plugin.run.progress.done % 50 === 0) await ops.persist(plugin);
	}

	// 文件删除之后才删目录：先子后父，父目录只有在没有跟踪文件残留时才会被删
	if (!deleteAborted) {
		await ops.pushFolderDeletes(plugin, folderDeletes);
		ops.paint(plugin);
	}

	// 已排除的路径不再保留删除意图；其余待删必须等 service 端确认，不能因为“文件又出现”就清掉
	for (const p of Array.from(plugin.queue.dirtyDeleted)) {
		if (ops.isExcluded(plugin, p)) plugin.queue.dirtyDeleted.delete(p);
	}

	await ops.persist(plugin);
}
