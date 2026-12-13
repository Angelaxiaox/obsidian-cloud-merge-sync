import type CloudMergeSync from "../cloud-merge-sync";
import { TFile, TFolder } from "obsidian";
import {
	folderDirtyAfterDelete,
	shouldIgnoreNoteEvent,
} from "../sync-logic";

export function registerVaultEvents(plugin: CloudMergeSync) : void {
	const vault: any = plugin.app.vault;
	const watch = (evt: string, fn: (...args: any[]) => void) => {
		try {
			plugin.registerEvent(vault.on(evt, fn));
		} catch {
			/* 老版本没有这个事件 */
		}
	};

	watch("modify", (f: any) => {
		if (f instanceof TFile) plugin.noteChange(f.path);
	});
	watch("create", (f: any) => {
		if (f instanceof TFile) plugin.noteChange(f.path);
		else if (f instanceof TFolder || Array.isArray(f?.children)) plugin.noteFolderCreate(String(f?.path ?? ""));
	});
	watch("delete", (f: any) => {
		if (f?.path) plugin.noteDeleted(f.path);
	});
	watch("rename", (f: any, oldPath: string) => {
		// 真机里是 TFile / TFolder；测试桩跨模块时 instanceof 会失效，按 children/extension 兜底
		if (f instanceof TFolder || Array.isArray(f?.children)) plugin.noteFolderRename(String(f?.path ?? ""), oldPath);
		else if (f instanceof TFile || typeof f?.extension === "string") plugin.noteRename(String(f?.path ?? ""), oldPath);
	});
}

export function isSelfEvent(plugin: CloudMergeSync, path?: string) : boolean {
	// 没有路径的事件（极少）才用全局窗口兜底；有路径时必须按路径判断，
	// 否则同步大文件期间用户改别的笔记，modify 事件会被一起吞掉。
	if (!path) return Date.now() < plugin.suppressEventsUntil;
	const until = plugin.remoteWriteUntil.get(path);
	if (!until) return false;
	if (Date.now() < until) return true;
	plugin.remoteWriteUntil.delete(path);
	return false;
}

export function beginRemoteWrite(plugin: CloudMergeSync, path?: string) : void {
	plugin.suppressEventsUntil = Date.now() + 1500;
	if (path) {
		const until = Date.now() + 5000;
		plugin.remoteWriteUntil.set(path, until);
		// pull 创建的祖先目录也会触发 create 事件：一并抑制，防 folderDirty 自激（D8）
		let i = path.indexOf("/");
		while (i > 0) {
			plugin.remoteWriteUntil.set(path.slice(0, i), until);
			i = path.indexOf("/", i + 1);
		}
	}
	// 路径抑制表只增不减会漏内存：过期的顺手清掉
	if (plugin.remoteWriteUntil.size > 512) {
		const now = Date.now();
		for (const [p, t] of plugin.remoteWriteUntil) {
			if (t <= now) plugin.remoteWriteUntil.delete(p);
		}
	}
}

export function isSelfDelete(plugin: CloudMergeSync, path?: string) : boolean {
	if (!path) return false;
	const now = Date.now();
	let p = path;
	for (;;) {
		const until = plugin.remoteDeleteUntil.get(p);
		if (until) {
			if (now < until) return true;
			plugin.remoteDeleteUntil.delete(p);
		}
		const i = p.lastIndexOf("/");
		if (i < 0) break;
		p = p.slice(0, i);
	}
	return false;
}

export function beginRemoteDelete(plugin: CloudMergeSync, path?: string) : void {
	if (!path) return;
	const until = Date.now() + 5000;
	plugin.remoteDeleteUntil.set(path, until);
	let i = path.indexOf("/");
	while (i > 0) {
		plugin.remoteDeleteUntil.set(path.slice(0, i), until);
		i = path.indexOf("/", i + 1);
	}
	if (plugin.remoteDeleteUntil.size > 512) {
		const now = Date.now();
		for (const [p, t] of plugin.remoteDeleteUntil) {
			if (t <= now) plugin.remoteDeleteUntil.delete(p);
		}
	}
}

export function noteChange(plugin: CloudMergeSync, path: string) : void {
	if (
		shouldIgnoreNoteEvent({
			selfEvent: plugin.isSelfEvent(path),
			excluded: plugin.isExcluded(path),
			conflictCopy: plugin.isConflictCopyPath(path),
			localBackup: plugin.isLocalBackupPath(path),
		})
	)
		return;
	// D3 留本地的文件被用户再编辑：视为要上传，从 heldLocal 拿掉
	if (plugin.heldLocal.has(path)) {
		plugin.heldLocal.delete(path);
		plugin.scheduleQueuePersist();
	}
	// 删除后又出现同名文件：这是用户重建，撤销待删意图，不能反手再删一次。
	// 目录也一样：目录里新建/改动了文件，说明用户要把这个目录留下来。
	let cancelled = plugin.dirtyDeleted.delete(path);
	let restoredDir = plugin.remoteDeletedDirs.delete(path);
	let i = path.indexOf("/");
	while (i > 0) {
		if (plugin.dirtyDeleted.delete(path.slice(0, i))) cancelled = true;
		if (plugin.remoteDeletedDirs.delete(path.slice(0, i))) restoredDir = true;
		i = path.indexOf("/", i + 1);
	}
	plugin.dirty.add(path);
	plugin.scheduleEditSync();
	// dirty 必须真持久化（I4）：队列文件 1 秒防抖，硬杀进程由启动对账兜底
	plugin.scheduleQueuePersist();
	// 只有撤销了待删意图才需要立刻落盘；普通编辑不用每 500ms 重写一遍 files 索引
	if (cancelled) plugin.schedulePersist();
	if (restoredDir) plugin.scheduleQueuePersist();
}

export function noteDeleted(plugin: CloudMergeSync, path: string) : void {
	if (
		shouldIgnoreNoteEvent({
			selfEvent: plugin.isSelfDelete(path),
			excluded: plugin.isExcluded(path),
			conflictCopy: plugin.isConflictCopyPath(path),
			localBackup: plugin.isLocalBackupPath(path),
		})
	)
		return;
	const kept = folderDirtyAfterDelete(plugin.folderDirty, path);
	if (kept.length !== plugin.folderDirty.size) plugin.folderDirty = new Set(kept);
	plugin.heldLocal.delete(path);
	plugin.dirtyDeleted.add(path);
	plugin.dirty.delete(path);
	plugin.scheduleEditSync();
	plugin.schedulePersist();
	plugin.scheduleQueuePersist();
}

export function noteRename(plugin: CloudMergeSync, to: string, from: string) : void {
	if (plugin.isSelfEvent(to) || plugin.isSelfEvent(from) || !to || !from) return;
	if (plugin.isExcluded(to) || plugin.isExcluded(from)) return;
	plugin.remoteDeletedDirs.delete(to);
	plugin.remoteDeletedDirs.delete(from);
	plugin.renames.push({ from, to });
	plugin.dirty.add(to);
	// 改名接口失败时还要靠普通的“建新 + 删旧”兜底，所以旧路径先记着
	plugin.dirtyDeleted.add(from);
	plugin.scheduleEditSync();
	plugin.schedulePersist();
}

export function noteFolderRename(plugin: CloudMergeSync, to: string, from: string) : void {
	if (plugin.isSelfEvent(to) || plugin.isSelfEvent(from) || !to || !from) return;
	if (plugin.isExcluded(to) || plugin.isExcluded(from)) return;
	plugin.remoteDeletedDirs.delete(to);
	plugin.remoteDeletedDirs.delete(from);
	plugin.renames.push({ from, to });
	// 目录改名失败时靠“建新 + 删旧”兜底；成功时 pushRenames 会清掉这条意图
	plugin.dirtyDeleted.add(from);
	plugin.scheduleEditSync();
	plugin.schedulePersist();
}

export function scheduleEditSync(plugin: CloudMergeSync) : void {
	if (!plugin.settings.syncOnEdit || !plugin.settings.serverUrl) return;
	if (plugin.editTimer !== null) globalThis.clearTimeout(plugin.editTimer);
	plugin.editTimer = globalThis.setTimeout(() => {
		plugin.editTimer = null;
		// 编辑触发的同步不弹成功提示，否则每写一段就弹一条
		void plugin.sync(false, true, true, "edit");
	}, 4000);
}

export function noteFolderCreate(plugin: CloudMergeSync, path: string) : void {
	if (!path || plugin.isSelfEvent(path) || plugin.isExcluded(path)) return;
	const restored = plugin.remoteDeletedDirs.delete(path);
	if (restored) plugin.scheduleQueuePersist();
	if (plugin.folders[path] || plugin.folderDirty.has(path)) return;
	plugin.folderDirty.add(path);
	plugin.scheduleQueuePersist();
	plugin.scheduleEditSync();
}
