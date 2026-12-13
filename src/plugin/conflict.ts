import type CloudMergeSync from "../cloud-merge-sync";
import { Notice, TFile } from "obsidian";
import { hashForCompare, parseConflictHunks, BIG_THRESHOLD, type ConflictRec } from "../types";
import { HistoryModal } from "../ui/history-modal";
import { ConflictListModal } from "../ui/conflict-list-modal";
import { ConflictCompareModal } from "../ui/conflict-compare-modal";
import { ConflictResolveModal } from "../ui/conflict-resolve-modal";
import { ops } from "./ops";

export function isConflictCopyPath(plugin: CloudMergeSync, path: string) : boolean {
	return !!ops.conflictMainPath(plugin, path);
}

export function conflictMainPath(plugin: CloudMergeSync, copyPath: string) : string {
	const slash = copyPath.lastIndexOf("/");
	const dir = slash >= 0 ? copyPath.slice(0, slash + 1) : "";
	const name = slash >= 0 ? copyPath.slice(slash + 1) : copyPath;
	const m = /^(.*) \(conflict [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(name);
	if (!m) return "";
	return dir + m[1] + (m[2] ?? "");
}

export function isLocalBackupPath(plugin: CloudMergeSync, path: string) : boolean {
	const name = path.slice(path.lastIndexOf("/") + 1);
	return /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.test(name);
}

export async function findExistingLocalBackup(plugin: CloudMergeSync, path: string, af: any) : Promise<string> {
	const slash = path.lastIndexOf("/");
	const dir = slash >= 0 ? path.slice(0, slash) : "";
	const name = slash >= 0 ? path.slice(slash + 1) : path;
	const dot = name.lastIndexOf(".");
	const base = dot > 0 ? name.slice(0, dot) : name;
	const ext = dot > 0 ? name.slice(dot) : "";
	const size = Number(af?.stat?.size ?? 0);
	let hash = "";
	try {
		hash = await hashForCompare(path, await plugin.app.vault.readBinary(af));
	} catch {
		return "";
	}
	if (!hash) return "";
	for (const f of plugin.app.vault.getFiles()) {
		if (f.path === path) continue;
		const fdir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
		if (fdir !== dir) continue;
		const fname = f.path.slice(f.path.lastIndexOf("/") + 1);
		const m = /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(fname);
		if (!m) continue;
		if (m[1] !== base || (m[2] ?? "") !== ext) continue;
		if (Number(f.stat?.size ?? 0) !== size) continue;
		try {
			const h = await hashForCompare(f.path, await plugin.app.vault.readBinary(f));
			if (h && h === hash) return f.path;
		} catch {
			/* 读不到就继续找 */
		}
	}
	return "";
}

export function notePulledConflict(plugin: CloudMergeSync, copyPath: string, copyHash: string) : void {
	const mainPath = ops.conflictMainPath(plugin, copyPath);
	if (!mainPath) return;
	if (plugin.conflict.records.some((c) => c.conflictPath === copyPath)) return;
	const mainRec = plugin.index.files[mainPath];
	// 旧记录没有 conflictPath：升级时把它补成当前副本；有 conflictPath 的不同副本
	// 必须各留一条，否则旧副本会从 UI 消失、变成删不掉的孤儿。
	const legacy = plugin.conflict.records.find((c) => c.path === mainPath && !c.conflictPath);
	if (legacy) {
		legacy.conflictPath = copyPath;
		legacy.theirsHash = copyHash;
		legacy.oursHash = mainRec?.hash ?? legacy.oursHash;
		legacy.ts = Date.now();
		return;
	}
	plugin.conflict.records.push({
		path: mainPath,
		oursHash: mainRec?.hash ?? "",
		theirsHash: copyHash,
		ts: Date.now(),
		conflictPath: copyPath,
	});
	if (plugin.conflict.records.length > 200) plugin.conflict.records.splice(0, plugin.conflict.records.length - 200);
}

export function refreshConflictOursHash(plugin: CloudMergeSync, path: string, hash: string) : void {
	if (!hash) return;
	for (const c of plugin.conflict.records) {
		// 主文件后来被别的设备更新过时，oursHash 要跟着更新；
		// 只补空值会让“整份用服务器版”退回到冲突发生时的旧稿。
		if (c.path === path) c.oursHash = hash;
	}
}

export function backupPathFor(plugin: CloudMergeSync, path: string) : string {
	const slash = path.lastIndexOf("/");
	const dir = slash >= 0 ? path.slice(0, slash) : "";
	const name = slash >= 0 ? path.slice(slash + 1) : path;
	const dot = name.lastIndexOf(".");
	const base = dot > 0 ? name.slice(0, dot) : name;
	const ext = dot > 0 ? name.slice(dot) : "";
	const dev = String(plugin.settings.deviceName || "device").replace(/[\\/:*?"<>|\s]+/g, "_") || "device";
	const d = new Date();
	const p2 = (n: number) => String(n).padStart(2, "0");
	const stamp =
		`${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}` +
		`-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
	const prefix = dir ? dir + "/" : "";
	let target = `${prefix}${base} (local ${dev} ${stamp})${ext}`;
	for (let i = 2; plugin.app.vault.getAbstractFileByPath(target); i++) {
		target = `${prefix}${base} (local ${dev} ${stamp}-${i})${ext}`;
	}
	return target;
}

export async function backupLocalFile(plugin: CloudMergeSync, path: string, af: any) : Promise<string> {
	const target = ops.backupPathFor(plugin, path);
	const vault: any = plugin.app.vault;
	ops.beginRemoteWrite(plugin, target);
	if (typeof vault.copy === "function") {
		await vault.copy(af, target);
		return target;
	}
	const buf = await vault.readBinary(af);
	await ops.writeBinary(plugin, target, buf);
	return target;
}

export async function showHistory(plugin: CloudMergeSync, file: TFile) : Promise<void> {
	try {
		const q =
			`/v1/versions?vault=${encodeURIComponent(plugin.settings.vaultId)}` +
			`&path=${encodeURIComponent(file.path)}`;
		const data = await ops.getJson(plugin, q);
		new HistoryModal(plugin, file.path, data).open();
	} catch (e: any) {
		new Notice("取历史失败：" + (e?.message ?? e), 6000);
	}
}

export async function loadDiff(plugin: CloudMergeSync, fromHash: string, toHash: string) : Promise<string> {
	const q =
		`/v1/diff?vault=${encodeURIComponent(plugin.settings.vaultId)}` +
		`&from=${encodeURIComponent(fromHash)}&to=${encodeURIComponent(toHash)}`;
	const d = await ops.getJson(plugin, q);
	return d.diff ?? "";
}

export async function restoreVersion(plugin: CloudMergeSync, path: string, hash: string, conflictPath = "") : Promise<void> {
	await ops.post(plugin, "/v1/restore", {
		vault: plugin.settings.vaultId,
		path,
		device: plugin.settings.deviceName,
		hash,
	});
	let copyDeleted = true;
	if (conflictPath) {
		copyDeleted = await ops.deleteConflictCopy(plugin, {
			path,
			conflictPath,
			oursHash: hash,
			theirsHash: "",
			ts: Date.now(),
		}, false);
	}
	// 只有明确带副本路径时才清对应记录；从历史版本恢复没有副本信息，
	// 不能把该文件的其他冲突记录一起抹掉，否则副本还在一处、UI 里却看不到。
	if (copyDeleted && conflictPath) {
		plugin.conflict.records = plugin.conflict.records.filter((c) => c.conflictPath !== conflictPath);
	}
	await ops.persist(plugin);
	ops.refreshConflictBadge(plugin);
	new Notice(copyDeleted ? "已恢复，正在拉取到本地…" : "已恢复主文件，但冲突副本删除失败，可在冲突列表里重试", 8000);
	// 恢复只影响这一个文件：走增量拉取，不扫全库（D9）
	await ops.sync(plugin, false, true, true, "restore");
}

export async function restoreFolder(plugin: CloudMergeSync, path: string) : Promise<void> {
	const res = await ops.post(plugin, "/v1/restore", {
		vault: plugin.settings.vaultId,
		path,
		device: plugin.settings.deviceName,
		dir: true,
	});
	await ops.persist(plugin);
	const n = Number(res?.count ?? 0);
	new Notice(n > 1 ? `已恢复整目录（含 ${n - 1} 个子项），正在拉取到本地…` : "已恢复整目录，正在拉取到本地…");
	// 目录恢复同样走增量：服务端 rev 已前进，since 游标会把目录和子项拉下来（D9）
	await ops.sync(plugin, false, true, true, "restore");
}

export function showConflicts(plugin: CloudMergeSync) : void {
	new ConflictListModal(plugin).open();
}

export async function deleteConflictCopy(plugin: CloudMergeSync, rec: ConflictRec, removeRecord = true) : Promise<boolean> {
	const copyPath = String(rec.conflictPath ?? "");
	if (!copyPath) return true;
	const af = plugin.app.vault.getAbstractFileByPath(copyPath);
	if (af && !(af instanceof TFile)) {
		new Notice("本地同路径是目录，不能按冲突副本删除；请先确认这个目录是什么", 8000);
		return false;
	}
	let base = plugin.index.files[copyPath]?.hash ?? "";
	if (!base && af instanceof TFile) {
		try {
			base = await hashForCompare(copyPath, await plugin.app.vault.readBinary(af));
		} catch {
			base = "";
		}
	}
	try {
		let res: any = await ops.post(plugin, 
			"/v1/delete",
			{ vault: plugin.settings.vaultId, path: copyPath, device: plugin.settings.deviceName, base },
			120000,
			{ "X-Bulk-Delete-Confirm": "1" }
		);
		if (res?.status === "conflict" && res.hash) {
			res = await ops.post(plugin, 
				"/v1/delete",
				{ vault: plugin.settings.vaultId, path: copyPath, device: plugin.settings.deviceName, base: String(res.hash) },
				120000,
				{ "X-Bulk-Delete-Confirm": "1" }
			);
		}
		if (res?.status === "conflict") {
			new Notice("副本在服务端已经变了，先同步一次再删", 6000);
			return false;
		}
		if (res?.status === "need-children") {
			new Notice("这个副本路径在服务端是目录，不能按文件删除", 8000);
			return false;
		}
	} catch (e: any) {
		new Notice("删除副本失败：" + (e?.message ?? e), 8000);
		return false;
	}
	let localRemoved = !af;
	if (af instanceof TFile) {
		try {
			ops.beginRemoteWrite(plugin, copyPath);
			ops.beginRemoteDelete(plugin, copyPath);
			await plugin.app.vault.trash(af, true);
			plugin.run.stats.del++;
			localRemoved = true;
		} catch (e) {
			// 本地删不掉就留着记录，下一轮墓碑会再删一次
			console.warn("[cloud-merge-sync] 冲突副本本地删除失败，等墓碑重试", copyPath, e);
		}
	}
	if (localRemoved) delete plugin.index.files[copyPath];
	plugin.queue.dirty.delete(copyPath);
	plugin.queue.dirtyDeleted.delete(copyPath);
	plugin.run.deferred.delete(copyPath);
	if (removeRecord) {
		if (!localRemoved) {
			await ops.persist(plugin);
			ops.refreshConflictBadge(plugin);
			new Notice("副本已从云端删除，但本地文件删不掉；记录保留，稍后可再试", 8000);
			return false;
		}
		// 只删这一条副本的记录；同一主文件的其他副本记录必须保留
		plugin.conflict.records = plugin.conflict.records.filter((c) => {
			if (c.conflictPath) return c.conflictPath !== copyPath;
			return c.path !== rec.path;
		});
		await ops.persist(plugin);
		ops.refreshConflictBadge(plugin);
	}
	return localRemoved;
}

export async function clearConflictRecords(plugin: CloudMergeSync) : Promise<{ removed: number; kept: number }> {
	const archived = await ops.archiveConflictCopies(plugin);
	const before = plugin.conflict.records.length;
	plugin.conflict.records = plugin.conflict.records.filter((c) => {
		if (!c.conflictPath) return false;
		return !!plugin.app.vault.getAbstractFileByPath(c.conflictPath);
	});
	const dropped = before - plugin.conflict.records.length;
	await ops.persist(plugin);
	ops.refreshConflictBadge(plugin);
	// kept 要报“磁盘上还剩多少副本”，不是“还剩多少条记录”：
	// 大文件副本、没有记录的历史副本都不会进 conflicts。
	const remaining = plugin.app.vault.getFiles().filter((f) => !!ops.conflictMainPath(plugin, f.path)).length;
	return { removed: archived.removed + dropped, kept: remaining };
}

export async function archiveConflictCopies(plugin: CloudMergeSync) : Promise<{ removed: number; kept: number }> {
	const copies = plugin.app.vault.getFiles().filter((f) => !!ops.conflictMainPath(plugin, f.path));
	let removed = 0;
	let kept = 0;
	for (const f of copies) {
		const mainPath = ops.conflictMainPath(plugin, f.path);
		const main = plugin.app.vault.getAbstractFileByPath(mainPath);
		if (!(main instanceof TFile)) {
			kept++;
			continue;
		}
		if ((f.stat?.size ?? 0) > BIG_THRESHOLD || (main.stat?.size ?? 0) > BIG_THRESHOLD) {
			// 大文件不在 iPad 上整份读两遍；交给服务端离线 cleanup
			kept++;
			continue;
		}
		let copyHash = "";
		try {
			copyHash = await hashForCompare(f.path, await plugin.app.vault.readBinary(f));
			const mainHash = await hashForCompare(mainPath, await plugin.app.vault.readBinary(main));
			if (!copyHash || !mainHash || copyHash !== mainHash) {
				kept++;
				continue;
			}
		} catch {
			kept++;
			continue;
		}
		const rec = plugin.index.files[f.path];
		try {
			// 先删服务端：本地先删会被下一轮 pull 原样拉回来
			const res = await ops.post(plugin, 
				"/v1/delete",
				{
					vault: plugin.settings.vaultId,
					path: f.path,
					device: plugin.settings.deviceName,
					base: rec?.hash ?? copyHash,
				},
				120000,
				ops.bulkDeleteHeaders(plugin)
			);
			if (res.status === "conflict" || res.status === "need-children") {
				kept++;
				continue;
			}
		} catch (e: any) {
			if (ops.isBulkDeleteBlocked(plugin, e)) {
				// 服务端批量删除闸门：剩下的留给离线 cleanup 命令，别在这里硬撞
				kept += copies.length - removed - kept;
				break;
			}
			kept++;
			continue;
		}
		try {
			ops.beginRemoteWrite(plugin, f.path);
			ops.beginRemoteDelete(plugin, f.path);
			await plugin.app.vault.trash(f, true);
		} catch {
			// 本地删不掉：服务端已删，保留 files 记录等下一轮墓碑重试，不能谎报清理成功
			kept++;
			continue;
		}
		delete plugin.index.files[f.path];
		plugin.queue.dirty.delete(f.path);
		plugin.queue.dirtyDeleted.delete(f.path);
		plugin.run.deferred.delete(f.path);
		plugin.conflict.records = plugin.conflict.records.filter((c) => c.conflictPath !== f.path);
		removed++;
	}
	if (removed) await ops.persist(plugin);
	return { removed, kept };
}

export async function openConflictResolver(plugin: CloudMergeSync, file: TFile, conflictPath = "") : Promise<void> {
	let text = "";
	try {
		text = await plugin.app.vault.read(file);
	} catch (e: any) {
		new Notice("读取文件失败：" + (e?.message ?? e));
		return;
	}
	const hunks = parseConflictHunks(text);
	const rec = plugin.conflict.records.find((c) =>
		conflictPath ? c.conflictPath === conflictPath : c.path === file.path
	);
	if (!hunks.length) {
		// 0.10.x 的真冲突主文件保留服务端干净版，本来就没有 <<<<<<<；
		// 本地稿在 (conflict …) 副本里，直接进并排对比，别再说“没有冲突标记”。
		if (rec?.conflictPath) {
			if (!rec.oursHash) rec.oursHash = plugin.index.files[rec.path]?.hash ?? "";
			new ConflictCompareModal(plugin, rec).open();
			return;
		}
		new Notice("这个文件没有冲突标记，也没有找到对应的冲突副本记录");
		return;
	}
	new ConflictResolveModal(plugin, file, text, hunks, conflictPath || rec?.conflictPath || "").open();
}

export async function checkOpenFileConflict(plugin: CloudMergeSync, file: TFile) : Promise<void> {
	const now = Date.now();
	if (now - (plugin.conflict.noticeAt[file.path] ?? 0) < 10 * 60 * 1000) return;
	try {
		const text: string = await (plugin.app.vault as any).cachedRead
			? await (plugin.app.vault as any).cachedRead(file)
			: await plugin.app.vault.read(file);
		const hasMarkers = text.includes("<<<<<<<") && text.includes(">>>>>>>");
		const rec = plugin.conflict.records.find((c) => c.path === file.path && !!c.conflictPath);
		if (!hasMarkers && !rec) return;
		plugin.conflict.noticeAt[file.path] = now;
		new Notice(
			hasMarkers
				? `「${file.path}」有未解决的冲突，运行命令面板里的「解决当前文件的冲突」`
				: `「${file.path}」有未处理的冲突，本地稿在副本里；运行「解决当前文件的冲突」可并排对比`,
			10000
		);
	} catch {
		/* 读不到就算了 */
	}
}
