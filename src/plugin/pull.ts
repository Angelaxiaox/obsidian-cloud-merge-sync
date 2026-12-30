import type CloudMergeSync from "../cloud-merge-sync";
import { TFile, TFolder } from "obsidian";
import {
	isDestExistsError,
} from "../sync-logic";
import { sha256Hex, hashForCompare, BIG_THRESHOLD, SMALL_FILE, SUPERSEDED, pathDepth, type FileRec } from "../types";
import { ops } from "./ops";

export async function pullChanges(plugin: CloudMergeSync, forceFull = false) : Promise<boolean> {
	const token = plugin.run.token;
	plugin.run.pullFailed.clear();
	// 排除项变更后的全量重扫：从 0 取完整清单，但不动 lastRev，成功后再前移
	const since = forceFull ? 0 : plugin.settings.lastRev;
	const q = `/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=${since}`;
	const man = await ops.getJson(plugin, q);
	plugin.run.stats.manifestEntries = (man.entries as any[])?.length ?? 0;
	const manRev = Number(man.rev);
	if (manRev > 0) plugin.sched.lastKnownServerRev = Math.max(plugin.sched.lastKnownServerRev, manRev);
	// D3：完整清单用来判断「本地有、远端没有」；since=0 或 forceFull 才是完整 live 集
	if (since === 0 || forceFull) {
		plugin.sched.lastFullManifestLive = new Set<string>();
		for (const e of man.entries as any[]) {
			if (!e?.deleted && !e?.dir && e?.path) plugin.sched.lastFullManifestLive.add(String(e.path));
		}
	}
	// 换库保护（D7）：epoch 不一致 → 只读闸门，不推送不删除。旧服务端无字段按空串跳过。
	const serverEpoch = String(man.vault_epoch ?? "");
	if (serverEpoch) {
		if (!plugin.sched.vaultEpoch) {
			plugin.sched.vaultEpoch = serverEpoch;
			ops.scheduleQueuePersist(plugin);
		} else if (serverEpoch !== plugin.sched.vaultEpoch) {
			await ops.setReadOnlyGate(plugin, "epoch", serverEpoch);
			return false;
		}
	}
	// 回滚保护（I3）：游标只能单调前进，服务端 rev 变小必须走只读核对
	if (plugin.settings.lastRev > 0 && man.rev < plugin.settings.lastRev) {
		await ops.setReadOnlyGate(plugin, "rollback", serverEpoch);
		return false;
	}
	// 墓碑可见性（D3）：since 低于 min_visible_rev 可能漏掉已 GC 的删除。
	// 不清 files 索引：保留基线让同 hash 文件 noop，避免把本地旧稿当新文件复活删除。
	if (man.full_required) {
		await ops.setReadOnlyGate(plugin, "tombstone-gap", serverEpoch);
		return false;
	}
	const fresh = new Map<string, any>();
	for (const e of man.entries as any[]) {
		if (!ops.isExcluded(plugin, e.path)) fresh.set(e.path, e);
	}
	// 上一轮跳过的项没进这次 manifest 就补进来；如果这次 manifest 有同路径的新版本，以新版本为准
	for (const [p, e] of plugin.run.deferred) {
		if (ops.isExcluded(plugin, p)) continue;
		if (!fresh.has(p)) fresh.set(p, e);
	}
	const entries = Array.from(fresh.values());
	const live = entries.filter((e) => !e.deleted && !e.dir);
	const failedBefore = plugin.run.stats.failed;
	plugin.run.pullSkipped = 0;
	plugin.run.skippedEntries = [];

	// 已同步/待同步按文件计：目录和墓碑（deleted）不算
	plugin.run.progress = {
		phase: "pull",
		done: 0,
		total: live.length,
		bytesDone: 0,
		bytesTotal: live.reduce((a, e) => a + (e.size ?? 0), 0),
	};
	// 1.1.3：同步列表在拉取阶段展示本轮真实待下载条目，处理一项移除一项
	// 1.1.9：新的拉取清单已拿到，上一轮失败留下的 pendingSnapshot 就此作废
	plugin.list.pendingSnapshot = [];
	plugin.list.pullEntries = live.map((e) => ({ path: e.path, size: e.size }));
	ops.paint(plugin, true);

	if (plugin.settings.lastRev === 0) {
		// 首次同步：先把一两千个小 Markdown 拉下来（几 MB、几十秒），
		// 几十 MB 的 PDF / 图片放第二阶段慢慢补，不挡着用户看笔记
		const small = entries.filter((e) => !e.deleted && !e.dir && (e.size ?? 0) <= SMALL_FILE);
		const rest = entries.filter((e) => e.deleted || e.dir || (e.size ?? 0) > SMALL_FILE);
		await ops.pullBatch(plugin, small, 4);
		await ops.pullBatch(plugin, rest, 1);
	} else {
		await ops.pullBatch(plugin, entries, 1);
	}

	await ops.cleanupDeletedDirs(plugin);
	// 跳过的项进 deferred，下一轮只重放这些；游标照常前进，
	// 否则一条长期 pending 的路径会把整段 manifest 永久卡住（还会让 watch 忙循环）。
	plugin.run.deferred = new Map(plugin.run.skippedEntries.map((e) => [e.path, e]));
	const failedNow = plugin.run.stats.failed - failedBefore;
	// 首次同步必须拿到完整基线才能上传；后续轮允许个别文件失败：
	// 失败项已在 deferred 里，下一轮重试，不再因为一个坏 blob 停掉整库上传。
	if (plugin.settings.lastRev === 0 && failedNow > 0) return false;
	// 单调前进（I3）：正常路径 man.rev >= lastRev，max 只是兜底
	plugin.settings.lastRev = Math.max(plugin.settings.lastRev, man.rev);
	return true;
}

export async function pullBatch(plugin: CloudMergeSync, list: any[], concurrency: number) : Promise<void> {
	const token = plugin.run.token;
	let idx = 0;
	let sincePersist = 0;
	let fatal: any = null;

	const worker = async (): Promise<void> => {
		for (;;) {
			if (fatal) return;
			if (token !== plugin.run.token) throw new Error(SUPERSEDED);
			const i = idx++;
			if (i >= list.length) return;
			const e = list[i];
			try {
				const r = await ops.pullOne(plugin, e);
				if (r === "skipped") plugin.run.pullSkipped++;
			} catch (err) {
				if (ops.isFatal(plugin, err)) {
					fatal = err;
					return;
				}
				ops.noteFailure(plugin, e.path, err);
				// 拉失败也进 deferred：下一轮继续重试，但不该拖住整个库的上传
				plugin.run.skippedEntries.push(e);
				plugin.run.pullFailed.add(e.path);
			}
			ops.clearFileProgress(plugin, e.path);
			// 只数文件条目；noop/跳过也算“处理完一个文件”，但不加传输字节（速度另记）
			if (!e.dir && !e.deleted) {
				plugin.run.progress.done++;
				const idx = plugin.list.pullEntries.findIndex((x: any) => x?.path === e.path);
				if (idx >= 0) plugin.list.pullEntries.splice(idx, 1);
			}
			ops.paint(plugin);
			if (++sincePersist % 50 === 0) {
				try {
					await ops.persist(plugin);
				} catch (pe) {
					// 中途落盘失败不能打断拉取：否则 lastRev 停在旧游标，iOS 会反复 since=同一值
					console.warn("[cloud-merge-sync] 拉取中途 checkpoint 落盘失败，本轮继续:", pe);
				}
			}
		}
	};

	const n = Math.max(1, Math.min(concurrency, list.length));
	if (!list.length) return;
	await Promise.all(Array.from({ length: n }, () => worker()));
	if (fatal) throw fatal;
}

export async function listDirCounts(plugin: CloudMergeSync, p: string) : Promise<{ files: number; folders: number }> {
	const adapter: any = plugin.app.vault.adapter;
	if (typeof adapter?.list === "function") {
		const r = await adapter.list(p);
		// 真实 Obsidian 返回 {files, folders}；测试桩可能返回 null，退回索引树。
		if (r && Array.isArray(r.files) && Array.isArray(r.folders)) {
			return { files: r.files.length, folders: r.folders.length };
		}
	}
	const af: any = plugin.app.vault.getAbstractFileByPath(p);
	const kids: any[] = Array.isArray(af?.children) ? af.children : [];
	let files = 0;
	let folders = 0;
	for (const c of kids) {
		if (c instanceof TFolder || Array.isArray(c?.children)) folders++;
		else files++;
	}
	return { files, folders };
}

export async function cleanupDeletedDirs(plugin: CloudMergeSync) : Promise<void> {
	const token = plugin.run.token;
	const list = Array.from(plugin.queue.remoteDeletedDirs).sort((a, b) => pathDepth(b) - pathDepth(a));
	let changed = false;
	for (const p of list) {
		if (token !== plugin.run.token) throw new Error(SUPERSEDED);
		if (!plugin.queue.remoteDeletedDirs.has(p)) continue;
		const af: any = plugin.app.vault.getAbstractFileByPath(p);
		if (!af || (!(af instanceof TFolder) && !Array.isArray(af.children))) {
			// 已经是文件或已不存在：目录删除意图完成
			plugin.queue.remoteDeletedDirs.delete(p);
			changed = true;
			continue;
		}
		let counts: { files: number; folders: number };
		try {
			counts = await ops.listDirCounts(plugin, p);
		} catch (e) {
			console.warn("云同步：读取待删目录内容失败，保留记录下轮重试", p, e);
			continue;
		}
		if (counts.files > 0 || counts.folders > 0) {
			// 里面有用户/其它设备的内容，留给文件删除逻辑；记录必须保留，
			// 否则下一次全量同步会把空壳当新目录重新推上服务端（问题 A）。
			continue;
		}
		try {
			ops.beginRemoteWrite(plugin, p);
			ops.beginRemoteDelete(plugin, p);
			await (plugin.app.vault.adapter as any).rmdir(p, false);
			plugin.queue.remoteDeletedDirs.delete(p);
			changed = true;
			plugin.run.stats.del++;
		} catch (e) {
			console.warn("云同步：删除空目录失败，保留记录下轮重试", p, e);
		}
	}
	if (changed) ops.scheduleQueuePersist(plugin);
}

export async function localMatchesRecord(plugin: CloudMergeSync, af: any, path: string, rec: FileRec) : Promise<boolean> {
	if (!af || !rec) return false;
	const size = Number(af.stat?.size ?? 0);
	if (size <= BIG_THRESHOLD) {
		try {
			const buf = await plugin.app.vault.readBinary(af);
			const h = await hashForCompare(path, buf);
			if (h) return h === rec.hash;
		} catch {
			// 读不到时用 mtime 兜底
		}
	}
	const cur = await ops.mtimeOf(plugin, path);
	const drift = Math.abs(cur - rec.mtime);
	if (size > BIG_THRESHOLD) {
		// mtime 完全一致：按未改处理，避免每次全量都读大文件。
		if (drift <= 1) return true;
		// mtime 漂移在 2 秒内：可能是 iOS 回写，也可能是真编辑。
		// 这时必须读一次内容哈希确认；只信 mtime 会在“内容变了但 mtime 接近”时覆盖本地稿。
		if (drift > 2000) return false;
		try {
			const buf = await plugin.app.vault.readBinary(af);
			const h = await hashForCompare(path, buf);
			return !!h && h === rec.hash;
		} catch {
			// 读不到就按“可能改过”处理，宁可下一轮再试，不覆盖本地
			return false;
		}
	}
	return drift <= 1;
}

export async function localMatchesRemote(plugin: CloudMergeSync, af: any, path: string, buf: ArrayBuffer) : Promise<boolean> {
	try {
		const lh = await hashForCompare(path, await plugin.app.vault.readBinary(af));
		if (!lh) return false;
		const rh = await hashForCompare(path, buf);
		return !!rh && lh === rh;
	} catch {
		return false;
	}
}

export function skipEntry(plugin: CloudMergeSync, e: any) : "skipped" {
	plugin.run.skippedEntries.push(e);
	return "skipped";
}

export async function pullOne(plugin: CloudMergeSync, e: any) : Promise<"applied" | "noop" | "skipped"> {
	// 本地正要删的路径（含祖先目录）绝不能被 pull 拉回来；这是“删了又回来”的主入口
	if (plugin.queue.dirtyDeleted.has(e.path) || ops.hasPendingDeleteAncestor(plugin, e.path)) {
		const af = plugin.app.vault.getAbstractFileByPath(e.path);
		// 本地已经没有这个文件：远端墓碑/存活项都不该再进待下载列表。
		// 清掉陈旧索引和 deferred，否则旧目录的残留项会让目录删除永远卡住、面板一直显示“待下载”。
		if (!af) {
			plugin.run.deferred.delete(e.path);
			if (!plugin.queue.dirty.has(e.path)) delete plugin.index.files[e.path];
			return "noop";
		}
		return ops.skipEntry(plugin, e);
	}
	if (e.dir) {
		if (e.deleted) {
			// 目录墓碑比 deferred 里的旧子项新：整棵前缀的旧清单都作废
			for (const k of Array.from(plugin.run.deferred.keys())) {
				if (k === e.path || k.startsWith(e.path + "/")) plugin.run.deferred.delete(k);
			}
			const prefix = e.path + "/";
			plugin.conflict.records = plugin.conflict.records.filter(
				(c) => c.path !== e.path && !c.path.startsWith(prefix) &&
					c.conflictPath !== e.path && !(c.conflictPath ?? "").startsWith(prefix)
			);
			plugin.queue.remoteDeletedDirs.add(e.path);
			ops.scheduleQueuePersist(plugin);
			delete plugin.index.folders[e.path];
			return "applied";
		}
		await ops.ensureFolderPath(plugin, e.path);
		plugin.queue.remoteDeletedDirs.delete(e.path);
		plugin.index.folders[e.path] = true;
		plugin.run.stats.dirs++;
		return "applied";
	}

	if (e.deleted) {
		// 墓碑比 deferred 里的旧存活项新：别让上一轮跳过的旧清单把它拉回来
		plugin.run.deferred.delete(e.path);
		// 远端已删，这个路径上的旧冲突记录没有意义了；conflictPath 指向它的记录也要清掉，
		// 否则文件已经没了，手机端「未处理冲突」里还会一直挂着一条打不开的记录。
		plugin.conflict.records = plugin.conflict.records.filter(
			(c) => c.path !== e.path && c.conflictPath !== e.path
		);
		const af = plugin.app.vault.getAbstractFileByPath(e.path);
		const rec = plugin.index.files[e.path];
		// 同路径变成了目录：绝不能按文件去备份/trash，否则整个目录连同里面的笔记会被移走
		if (af && !(af instanceof TFile)) return ops.skipEntry(plugin, e);
		let localChanged = false;
		if (af && rec) {
			// 先比内容：mtime 漂移/时钟偏差都不算改动；只有内容真的和上次同步不同才保留
			localChanged = !(await ops.localMatchesRecord(plugin, af, e.path, rec));
		}
		if (af && rec && localChanged) {
			// 云端删了、本地改过：主路径跟随后端删除，本地内容留成冲突副本。
			// 绝不能再用 base=旧 hash 推回去，那等于把删除复活。
			const backup = await ops.preserveLocalCopy(plugin, e.path, af);
			if (!backup) return ops.skipEntry(plugin, e);
			plugin.run.stats.kept++;
			ops.noteIssue(plugin, "backup", e.path);
			// 不写冲突记录：主文件已经跟随后端删除，本地内容只存在于副本里，
			// 并排对比没有“两边原文”可读，写进去只会变成一条打不开的记录。
			delete plugin.index.files[e.path];
			plugin.queue.dirty.delete(e.path);
			return "applied";
		}
		if (af && !rec) {
			// 同路径是目录时不要动它：可能只是类型冲突，留给用户处理
			if (!(af instanceof TFile)) return ops.skipEntry(plugin, e);
			// 没有同步记录却同名：可能是删除之后用户新建的同名文件，也可能是
			// 新设备上的旧稿撞上服务端墓碑。前者应该允许作为新文件上传（服务端
			// base 为空会走 restored），后者不能推活删除，留副本。
			let rebuilt = false;
			if (af instanceof TFile) {
				try {
					const cur = await ops.mtimeOf(plugin, e.path);
					rebuilt = cur > Number(e.mtime ?? 0) + 5000;
				} catch {
					rebuilt = false;
				}
			}
			if (rebuilt) {
				plugin.queue.dirty.add(e.path);
				return "applied";
			}
			const backup = await ops.preserveLocalCopy(plugin, e.path, af);
			if (!backup) return ops.skipEntry(plugin, e);
			plugin.run.stats.kept++;
			ops.noteIssue(plugin, "backup", e.path);
			// 同上：本地稿已留成副本，不写打不开的冲突记录
			delete plugin.index.files[e.path];
			plugin.queue.dirty.delete(e.path);
			return "applied";
		}
		if (af instanceof TFile) {
			// 同路径变成目录时千万别递归 trash，会把目录里的笔记一起埋掉
			ops.beginRemoteWrite(plugin, e.path);
			ops.beginRemoteDelete(plugin, e.path);
			try {
				await plugin.app.vault.trash(af, true);
				plugin.run.stats.del++;
			} catch (err) {
				// iOS 文件提供者有时会拒绝回收站操作。不能在这里抛整轮异常，
				// 也不能清 files 记录；把墓碑放进 deferred，下一轮继续重试。
				console.warn("[cloud-merge-sync] 拉取删除失败，保留墓碑重试", e.path, err);
				ops.noteIssue(plugin, "deleteRefused", e.path);
				return ops.skipEntry(plugin, e);
			}
		}
		delete plugin.index.files[e.path];
		plugin.queue.dirty.delete(e.path);
		return "applied";
	}

	const rec = plugin.index.files[e.path];
	const af = plugin.app.vault.getAbstractFileByPath(e.path);
	// 本地文件被别人删了（比如排除期间手动删的）也要补回来，所以还要看文件在不在。
	// 必须确认是 TFile：同路径变成目录时不能因为旧记录 hash 相同就 noop，否则类型冲突永远不暴露。
	if (rec && rec.hash === e.hash && af instanceof TFile) return "noop";

	if (af && rec && !(await ops.localMatchesRecord(plugin, af, e.path, rec))) {
		// 本地内容确实改过：不要覆盖，标记 dirty 让下一轮 push 合并；
		// 这条项进 deferred，下一轮只重放它，不再重拉整段 manifest。
		plugin.queue.dirty.add(e.path);
		return ops.skipEntry(plugin, e);
	}

	const blobUrl = `/v1/blob?vault=${encodeURIComponent(plugin.settings.vaultId)}&hash=${e.hash}`;
	const blobSize = Math.max(0, Number(e.size ?? 0) || 0);
	const token = plugin.run.token;
	let reported = 0;
	const readBlob = async (): Promise<ArrayBuffer> => {
		reported = 0;
		ops.setFileProgress(plugin, e.path, "download", 0, blobSize);
		const b = await ops.getBin(plugin, blobUrl, 0, {
			size: blobSize,
			shouldStop: () => token !== plugin.run.token || !!(plugin as any).unloaded,
			onProgress: (done: number, total: number) => {
				const safeTotal = Math.max(0, Number(total) || blobSize || Number(done) || 0);
				const safeDone = Math.max(0, Math.min(safeTotal || Number(done) || 0, Number(done) || 0));
				if (safeDone > reported) {
					ops.noteTransferBytes(plugin, safeDone - reported);
					reported = safeDone;
				}
				ops.setFileProgress(plugin, e.path, "download", safeDone, safeTotal);
			},
		});
		const gotBytes = Number(b?.byteLength ?? 0);
		if (gotBytes > reported) {
			ops.noteTransferBytes(plugin, gotBytes - reported);
			reported = gotBytes;
		}
		ops.setFileProgress(plugin, e.path, "download", gotBytes, blobSize || gotBytes);
		return b;
	};
	let buf: ArrayBuffer;
	try {
		buf = await readBlob();
		// 下载内容必须和服务端给的哈希一致，否则坏文件会被永久当成“已同步”
		// 旧服务端 / 测试桩可能给的不是 64 位 sha256，这时不做强校验
		const wantHash = /^[0-9a-f]{64}$/i.test(e.hash) ? e.hash.toLowerCase() : "";
		if (wantHash) {
			let got = await sha256Hex(buf);
			if (got && got !== wantHash) {
				buf = await readBlob();
				got = await sha256Hex(buf);
				if (got && got !== wantHash) {
					throw new Error(`文件校验失败：${e.path}（哈希不一致，已重试一次）`);
				}
			}
		}
	} finally {
		ops.clearFileProgress(plugin, e.path);
	}

	// 下载可能持续很久，落盘前再看一眼本地：期间又改了就不覆盖，留给下一轮推送
	const localAf = plugin.app.vault.getAbstractFileByPath(e.path);
	if (localAf && rec && !(await ops.localMatchesRecord(plugin, localAf, e.path, rec))) {
		plugin.queue.dirty.add(e.path);
		return ops.skipEntry(plugin, e);
	}

	// 没有跟踪记录、本地却有同名文件：这是“首拉会静默覆盖别人的本地文件”的高危场景。
	// 内容完全一致就直接认领；否则先备份成本地副本，再写服务端版本。
	if (localAf && !rec) {
		if (await ops.localMatchesRemote(plugin, localAf, e.path, buf)) {
			const st = await ops.currentStat(plugin, e.path);
			plugin.index.files[e.path] = {
				hash: e.hash,
				mtime: st ? st.mtime : Date.now(),
				size: st ? st.size : buf.byteLength,
				syncedAt: Date.now(),
			};
			plugin.run.stats.pull++;
			ops.notePulledConflict(plugin, e.path, e.hash);
			ops.refreshConflictOursHash(plugin, e.path, e.hash);
			return "applied";
		}
		let backup = "";
		try {
			ops.beginRemoteWrite(plugin, e.path);
			backup = await ops.backupLocalFile(plugin, e.path, localAf);
		} catch (err: any) {
			throw new Error(`本地同名文件备份失败，已跳过覆盖：${err?.message ?? err}`);
		}
		ops.noteIssue(plugin, "backup", e.path);
	}

	ops.beginRemoteWrite(plugin, e.path);
	await ops.writeBinary(plugin, e.path, buf);
	const st = await ops.currentStat(plugin, e.path);
	plugin.index.files[e.path] = {
		hash: e.hash,
		mtime: st ? st.mtime : await ops.mtimeOf(plugin, e.path),
		size: st ? st.size : Number(e.size ?? buf.byteLength),
		syncedAt: Date.now(),
	};
	plugin.run.stats.pull++;
	ops.notePulledConflict(plugin, e.path, e.hash);
	ops.refreshConflictOursHash(plugin, e.path, e.hash);
	return "applied";
}

export async function ensureFolderPath(plugin: CloudMergeSync, path: string) : Promise<void> {
	const parts = path.split("/").filter(Boolean);
	if (!parts.length) return;
	let cur = "";
	for (const seg of parts) {
		cur = cur ? cur + "/" + seg : seg;
		if (!plugin.app.vault.getAbstractFileByPath(cur)) {
			try {
				await plugin.app.vault.createFolder(cur);
			} catch {
				/* 并发已建好，忽略 */
			}
		}
	}
}

export async function ensureFolder(plugin: CloudMergeSync, path: string) : Promise<void> {
	const parts = path.split("/").slice(0, -1);
	if (!parts.length) return;
	await ops.ensureFolderPath(plugin, parts.join("/"));
}

export async function writeBinary(plugin: CloudMergeSync, path: string, buf: ArrayBuffer) : Promise<void> {
	await ops.ensureFolder(plugin, path);
	ops.beginRemoteWrite(plugin, path);
	const af = plugin.app.vault.getAbstractFileByPath(path);
	if (af instanceof TFile) {
		await plugin.app.vault.modifyBinary(af, buf);
	} else {
		try {
			await plugin.app.vault.createBinary(path, buf);
		} catch (e) {
			// 磁盘已有同名但 vault 索引没有：createBinary 抛 already exists，改覆盖写
			if (!isDestExistsError(e)) throw e;
			await (plugin.app.vault.adapter as any).writeBinary(path, buf);
		}
	}
}

export async function fetchBlob(plugin: CloudMergeSync, hash: string) : Promise<ArrayBuffer> {
	return await ops.getBin(plugin, 
		`/v1/blob?vault=${encodeURIComponent(plugin.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
	);
}
