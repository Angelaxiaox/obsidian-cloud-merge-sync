import type CloudMergeSync from "../cloud-merge-sync";
import { Notice, TFile, TFolder } from "obsidian";
import {
	PATH_STATUS_BATCH,
	PATH_STATUS_ENDPOINT,
	chunkPaths,
	isPathStatusUnsupported,
	parsePathStatusResponse,
	pathStatusFromManifest,
	pathStatusesReadyForPull,
	type RemotePathInfo,
} from "../sync-logic";
import { hashForCompare, SUPERSEDED } from "../types";

export async function settleDeleteIntent(plugin: CloudMergeSync, p: string) : Promise<void> {
	const af: any = plugin.app.vault.getAbstractFileByPath(p);
	if (!af) return;
	const isFolder =
		af instanceof TFolder ||
		(!(af instanceof TFile) && (Array.isArray(af.children) || !!plugin.folders[p]));
	if (isFolder) {
		// 文件夹删除意图：只有真空壳要主动删掉，不能因为“目录还存在”就取消删除。
		// 里面有内容说明用户重新放了东西，才按重建处理。
		let counts: { files: number; folders: number };
		try {
			counts = await plugin.listDirCounts(p);
		} catch {
			return; // 读不到就保留意图，下一轮再试
		}
		if (counts.files === 0 && counts.folders === 0) {
			try {
				plugin.beginRemoteWrite(p);
				plugin.beginRemoteDelete(p);
				await (plugin.app.vault.adapter as any).rmdir(p, false);
			} catch (e) {
				console.warn("云同步：启动清理空目录失败，保留删除意图", p, e);
			}
			return; // 空壳已删或删失败，两种情况都保留删除意图
		}
		plugin.dirtyDeleted.delete(p);
		plugin.stats.kept++;
		return;
	}
	plugin.dirtyDeleted.delete(p);
	if (af instanceof TFile) {
		const rec = plugin.files[p];
		let same = false;
		if (rec) {
			try {
				same = await plugin.localMatchesRecord(af, p, rec);
			} catch {
				same = false;
			}
		}
		if (!same) plugin.dirty.add(p);
	}
	plugin.stats.kept++;
}

export async function handleDeletedRemotely(plugin: CloudMergeSync, f: TFile, res: any) : Promise<void> {
	const rec = plugin.files[f.path];
	let same = false;
	try {
		const buf = await plugin.app.vault.readBinary(f);
		const h = await hashForCompare(f.path, buf);
		same = !!h && (h === res.hash || (!!rec && h === rec.hash));
	} catch {
		same = false;
	}
	if (same) {
		plugin.beginRemoteWrite(f.path);
		plugin.beginRemoteDelete(f.path);
		try {
			await plugin.app.vault.trash(f, true);
			plugin.stats.del++;
		} catch (e) {
			// iOS 文件提供者/回收站偶尔会拒绝删除。这里绝不能清 files 记录：
			// 记录一清，下一轮扫描就会把这个“还躺在本地”的旧文件当成用户新建，
			// 再上传一次，服务端刚建好的墓碑就被推活了。保留记录 + 墓碑重试。
			console.warn("[cloud-merge-sync] 本地删除失败，保留墓碑下轮重试", f.path, e);
			plugin.deferred.set(f.path, { path: f.path, deleted: true, hash: res.hash, mtime: res.mtime });
			plugin.noteIssue("deleteRefused", f.path);
			plugin.dirty.delete(f.path);
			return;
		}
		delete plugin.files[f.path];
		plugin.dirty.delete(f.path);
		plugin.deferred.delete(f.path);
		return;
	}
	const copy = await plugin.preserveLocalCopy(f.path, f);
	if (!copy) {
		// 备份失败：保留现状，下一轮再试，绝不直接删本地
		plugin.noteIssue("backup", f.path);
		plugin.dirty.add(f.path);
		return;
	}
	plugin.stats.kept++;
	plugin.noteIssue("backup", f.path);
	// 服务端是墓碑、本地是改过的版本：内容在 copy 里，不写没有对比意义的冲突记录
	delete plugin.files[f.path];
	plugin.dirty.delete(f.path);
	plugin.deferred.delete(f.path);
}

export function bulkDeleteHeaders(plugin: CloudMergeSync) : Record<string, string> {
	return plugin.settings.allowBulkDelete ? { "X-Bulk-Delete-Confirm": "1" } : {};
}

export function isBulkDeleteBlocked(plugin: CloudMergeSync, e: any) : boolean {
	return (
		Number(e?.status) === 409 &&
		(e?.json?.code === "batch-delete-protect" ||
			/批量删除保护/.test(String(e?.json?.error ?? e?.text ?? e?.message ?? "")))
	);
}

export async function queryRemotePaths(plugin: CloudMergeSync, 
		paths: string[],
		opts: { needEntry?: boolean } = {}
	) : Promise<RemotePathInfo[]> {
	const unique = Array.from(new Set(paths.filter(Boolean)));
	if (!unique.length) return [];
	if (!plugin.pathStatusMissing) {
		try {
			const merged: RemotePathInfo[] = [];
			for (const batch of chunkPaths(unique, PATH_STATUS_BATCH)) {
				const body = await plugin.post(PATH_STATUS_ENDPOINT, {
					vault: plugin.settings.vaultId,
					paths: batch,
				});
				const parsed = parsePathStatusResponse(body, batch);
				if (!parsed) {
					const err: any = new Error("path-status 响应无法解析");
					err.status = 400;
					throw err;
				}
				const manRev = Number(body?.rev);
				if (manRev > 0) plugin.lastKnownServerRev = Math.max(plugin.lastKnownServerRev, manRev);
				merged.push(...parsed);
			}
			if (!opts.needEntry || pathStatusesReadyForPull(merged)) return merged;
			console.warn("[cloud-merge-sync] path-status 缺 hash，改用完整清单");
		} catch (e: any) {
			const status = Number(e?.status ?? 0);
			if (isPathStatusUnsupported(status)) {
				plugin.pathStatusMissing = true;
				console.warn("[cloud-merge-sync] 服务端没有 path-status，改用完整清单");
			} else if (status === 401 || status === 403) {
				throw e;
			} else if (plugin.isFatal(e) && status !== 400) {
				throw e;
			} else {
				console.warn("[cloud-merge-sync] path-status 失败，改用完整清单:", e);
			}
		}
	}
	return plugin.queryRemotePathsViaManifest(unique);
}

export async function queryRemotePathsViaManifest(plugin: CloudMergeSync, paths: string[]) : Promise<RemotePathInfo[]> {
	const man = await plugin.getJson(
		`/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=0`
	);
	const entries = Array.isArray(man?.entries) ? man.entries : [];
	plugin.lastFullManifestLive = new Set<string>();
	for (const e of entries) {
		if (!e?.deleted && !e?.dir && e?.path) plugin.lastFullManifestLive.add(String(e.path));
	}
	const manRev = Number(man.rev);
	if (manRev > 0) plugin.lastKnownServerRev = Math.max(plugin.lastKnownServerRev, manRev);
	return pathStatusFromManifest(entries, paths);
}

export async function repairInferredMissing(plugin: CloudMergeSync, fileDeletes: string[], folderDeletes: string[]) : Promise<Set<string>> {
	const repaired = new Set<string>();
	const token = plugin.runToken;
	const all = Array.from(new Set([...fileDeletes, ...folderDeletes]));
	if (!all.length) return repaired;
	const infos = await plugin.queryRemotePaths(all, { needEntry: true });
	const byPath = new Map(infos.map((i) => [i.path, i]));
	for (const p of all) {
		if (token !== plugin.runToken) throw new Error(SUPERSEDED);
		const info = byPath.get(p) ?? { path: p, kind: "absent" as const, dir: false };
		if (info.kind === "absent") {
			delete plugin.files[p];
			delete plugin.folders[p];
			repaired.add(p);
			continue;
		}
		const entry = info.entry ?? {
			path: p,
			deleted: info.kind === "deleted",
			dir: info.dir,
		};
		try {
			await plugin.pullOne(entry);
			repaired.add(p);
		} catch (err) {
			if (plugin.isFatal(err)) throw err;
			plugin.noteFailure(p, err);
			// 拉不回来也不能退化成“删云端”；保留服务端，下一轮继续核对。
			repaired.add(p);
		}
	}
	await plugin.cleanupDeletedDirs();
	return repaired;
}

export function assertDeleteSafety(plugin: CloudMergeSync, 
		localFiles: number,
		localEntries: number,
		fileDeletes: string[],
		folderDeletes: string[] = []
	) : void {
	if (plugin.settings.allowBulkDelete) return;
	const trackedFiles = Object.keys(plugin.files).length;
	const trackedFolders = Object.keys(plugin.folders).length;
	const tracked = trackedFiles + trackedFolders;
	const totalDeletes = fileDeletes.length + folderDeletes.length;
	const fail = (detail: string) => {
		throw new Error(
			`安全检查：${detail}，已中止本轮同步，未删除任何云端文件。` +
				`请确认 Obsidian 已完成加载；如确实要批量删除，请在插件设置里临时打开「允许批量删除（危险）」。`
		);
	};

	// 绝对阈值（C7）：推断删除 >20 条先停，让人确认；
	// 大库再加 5% 比例线（tracked>=100 才启用，避免小库删 1 个就被拦）。
	if (totalDeletes > 20) {
		throw new Error(
			`安全检查：本轮推断出 ${totalDeletes} 个删除（超过单轮上限 20 条），已中止，未删除任何云端文件。` +
				`这多半是本地索引缺失，或文件在 Obsidian 外被删。请先用清理清单逐条核对，确认后再处理；不要直接打开「允许批量删除」。`
		);
	}
	if (tracked >= 100 && totalDeletes / tracked > 0.05) {
		fail(
			`本轮推断出 ${totalDeletes} 个删除，占跟踪条目 ${Math.round((totalDeletes / tracked) * 100)}%（超过 5%），疑似索引不完整`
		);
	}

	// 已经同步过、却一个本地文件/目录都扫不到：十有八九是索引没加载完，整轮直接中止
	if (plugin.settings.lastRev > 0 && tracked > 0 && localEntries === 0) {
		fail(`本地扫描到 0 个文件/目录，但跟踪记录里还有 ${tracked} 个，疑似 vault 索引尚未加载`);
	}
	if (tracked >= 30 && localFiles === 0 && totalDeletes > 0) {
		fail(`本地扫描到 0 个文件，但跟踪记录里还有 ${tracked} 个，疑似 vault 索引尚未加载`);
	}
	if (tracked >= 200 && totalDeletes >= 50 && localFiles < trackedFiles) {
		fail(
			`本轮要删除 ${totalDeletes} 个云端条目，而本地只扫描到 ${localFiles} 个（跟踪 ${tracked} 个），` +
				`疑似文件索引不完整`
		);
	}
	if (tracked >= 50) {
		const ratio = totalDeletes / tracked;
		if (totalDeletes >= 20 && (ratio >= 0.2 || localFiles < trackedFiles * 0.6)) {
			fail(
				`本轮要删除 ${totalDeletes} 个云端条目（文件+目录，占跟踪条目 ${Math.round(ratio * 100)}%），` +
					`本地只扫描到 ${localFiles} 个`
			);
		}
		if (totalDeletes >= 30 && ratio >= 0.25) {
			fail(
				`本轮要删除 ${totalDeletes} 个云端条目（文件+目录），占跟踪条目 ${Math.round(ratio * 100)}%`
			);
		}
	}
	if (trackedFolders >= 20) {
		const ratio = folderDeletes.length / trackedFolders;
		if (folderDeletes.length >= 10 && ratio >= 0.2) {
			fail(`本轮要删除 ${folderDeletes.length} 个云端目录（占跟踪目录 ${Math.round(ratio * 100)}%）`);
		}
	}
}

export function localFolders(plugin: CloudMergeSync) : { dirs: Set<string>; loaded: number } {
	const vault: any = plugin.app.vault;
	const all: any[] = typeof vault.getAllLoadedFiles === "function" ? vault.getAllLoadedFiles() : [];
	const dirs = new Set<string>();
	for (const f of all) {
		// 真机里是 TFolder；测试桩跨模块时 instanceof 会失效，用 children 兜底
		if (!(f instanceof TFolder) && !Array.isArray((f as any).children)) continue;
		const p = String(f.path ?? "");
		if (!p || p === "/" || plugin.isExcluded(p)) continue;
		dirs.add(p);
	}
	return { dirs, loaded: all.length };
}

export async function processInferredFileDeletes(plugin: CloudMergeSync, 
		paths: string[],
		localFiles: number,
		localEntries: number
	) : Promise<void> {
	const token = plugin.runToken;
	let deletes: string[] = [];
	for (const p of paths) {
		if (plugin.isExcluded(p) || plugin.folders[p] || plugin.pullFailed.has(p) || !plugin.files[p]) {
			plugin.pendingInferredDeletes.delete(p);
			continue;
		}
		if (await plugin.pathExists(p)) {
			plugin.pendingInferredDeletes.delete(p);
			continue;
		}
		deletes.push(p);
	}
	if (!deletes.length) return;
	if (!plugin.settings.allowBulkDelete && deletes.length <= 200) {
		const repaired = await plugin.repairInferredMissing(deletes, []);
		if (repaired.size) {
			deletes = deletes.filter((p) => !repaired.has(p));
			for (const p of repaired) plugin.pendingInferredDeletes.delete(p);
			new Notice(
				`检测到 ${repaired.size} 个本地缺失的服务端条目，已按服务端清单核对（能拉回的已拉回，未删除云端文件）`,
				8000
			);
		}
	}
	if (!deletes.length) return;
	plugin.assertDeleteSafety(localFiles, localEntries, deletes, []);
	for (const p of deletes) {
		if (token !== plugin.runToken) throw new Error(SUPERSEDED);
		const rec = plugin.files[p];
		if (!rec) {
			plugin.pendingInferredDeletes.delete(p);
			continue;
		}
		try {
			const res = await plugin.post(
				"/v1/delete",
				{
					vault: plugin.settings.vaultId,
					path: p,
					device: plugin.settings.deviceName,
					base: rec.hash,
				},
				120000,
				plugin.bulkDeleteHeaders()
			);
			if (res.status === "conflict") {
				plugin.noteIssue("deleteRefused", p);
				plugin.pendingInferredDeletes.delete(p);
				try {
					await plugin.pullOne({ path: p, hash: res.hash, mtime: res.mtime, deleted: false });
				} catch (e: any) {
					plugin.noteFailure(p, e);
				}
			} else {
				delete plugin.files[p];
				plugin.deferred.delete(p);
				plugin.pendingInferredDeletes.delete(p);
				plugin.stats.del++;
			}
		} catch (e: any) {
			if (plugin.isBulkDeleteBlocked(e)) {
				plugin.stats.failed++;
				new Notice(`服务端拒绝批量删除：${plugin.serverErrorText(e)}`, 10000);
				break;
			}
			if (plugin.isFatal(e)) throw e;
			plugin.noteFailure(p, e);
		}
	}
}

export function hasPendingDeleteAncestor(plugin: CloudMergeSync, p: string) : boolean {
	let i = p.indexOf("/");
	while (i > 0) {
		if (plugin.dirtyDeleted.has(p.slice(0, i))) return true;
		i = p.indexOf("/", i + 1);
	}
	return false;
}

export async function preserveLocalCopy(plugin: CloudMergeSync, path: string, af: any) : Promise<string> {
	try {
		plugin.beginRemoteWrite(path);
		// 同一主文件已有内容相同的 (local …) 备份就复用：trash 反复失败时不越攒越多
		const existing = await plugin.findExistingLocalBackup(path, af);
		const backup = existing || (await plugin.backupLocalFile(path, af));
		plugin.beginRemoteWrite(path);
		plugin.beginRemoteDelete(path);
		await plugin.app.vault.trash(af, true);
		plugin.stats.del++;
		return backup;
	} catch (e) {
		console.warn("[cloud-merge-sync] 保留本地副本失败，暂不处理这条删除:", path, e);
		return "";
	}
}
