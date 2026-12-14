import type CloudMergeSync from "../cloud-merge-sync";
import { TFile, TFolder } from "obsidian";
import {
	folderDirtyAfterDelete,
	shouldIgnoreNoteEvent,
} from "../sync-logic";
import { ops } from "./ops";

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
		if (f instanceof TFile) ops.noteChange(plugin, f.path);
	});
	watch("create", (f: any) => {
		if (f instanceof TFile) ops.noteChange(plugin, f.path);
		else if (f instanceof TFolder || Array.isArray(f?.children)) ops.noteFolderCreate(plugin, String(f?.path ?? ""));
	});
	watch("delete", (f: any) => {
		if (f?.path) ops.noteDeleted(plugin, f.path);
	});
	watch("rename", (f: any, oldPath: string) => {
		// 真机里是 TFile / TFolder；测试桩跨模块时 instanceof 会失效，按 children/extension 兜底
		if (f instanceof TFolder || Array.isArray(f?.children)) ops.noteFolderRename(plugin, String(f?.path ?? ""), oldPath);
		else if (f instanceof TFile || typeof f?.extension === "string") ops.noteRename(plugin, String(f?.path ?? ""), oldPath);
	});
}

export function isSelfEvent(plugin: CloudMergeSync, path?: string) : boolean {
	// 没有路径的事件（极少）才用全局窗口兜底；有路径时必须按路径判断，
	// 否则同步大文件期间用户改别的笔记，modify 事件会被一起吞掉。
	if (!path) return Date.now() < plugin.guards.suppressUntil;
	const until = plugin.guards.remoteWriteUntil.get(path);
	if (!until) return false;
	if (Date.now() < until) return true;
	plugin.guards.remoteWriteUntil.delete(path);
	return false;
}

export function beginRemoteWrite(plugin: CloudMergeSync, path?: string) : void {
	plugin.guards.suppressUntil = Date.now() + 1500;
	if (path) {
		const until = Date.now() + 5000;
		plugin.guards.remoteWriteUntil.set(path, until);
		// pull 创建的祖先目录也会触发 create 事件：一并抑制，防 folderDirty 自激（D8）
		let i = path.indexOf("/");
		while (i > 0) {
			plugin.guards.remoteWriteUntil.set(path.slice(0, i), until);
			i = path.indexOf("/", i + 1);
		}
	}
	// 路径抑制表只增不减会漏内存：过期的顺手清掉
	if (plugin.guards.remoteWriteUntil.size > 512) {
		const now = Date.now();
		for (const [p, t] of plugin.guards.remoteWriteUntil) {
			if (t <= now) plugin.guards.remoteWriteUntil.delete(p);
		}
	}
}

export function isSelfDelete(plugin: CloudMergeSync, path?: string) : boolean {
	if (!path) return false;
	const now = Date.now();
	let p = path;
	for (;;) {
		const until = plugin.guards.remoteDeleteUntil.get(p);
		if (until) {
			if (now < until) return true;
			plugin.guards.remoteDeleteUntil.delete(p);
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
	plugin.guards.remoteDeleteUntil.set(path, until);
	let i = path.indexOf("/");
	while (i > 0) {
		plugin.guards.remoteDeleteUntil.set(path.slice(0, i), until);
		i = path.indexOf("/", i + 1);
	}
	if (plugin.guards.remoteDeleteUntil.size > 512) {
		const now = Date.now();
		for (const [p, t] of plugin.guards.remoteDeleteUntil) {
			if (t <= now) plugin.guards.remoteDeleteUntil.delete(p);
		}
	}
}

export function noteChange(plugin: CloudMergeSync, path: string) : void {
	if (
		shouldIgnoreNoteEvent({
			selfEvent: ops.isSelfEvent(plugin, path),
			excluded: ops.isExcluded(plugin, path),
			conflictCopy: ops.isConflictCopyPath(plugin, path),
			localBackup: ops.isLocalBackupPath(plugin, path),
		})
	)
		return;
	// D3 留本地的文件被用户再编辑：视为要上传，从 heldLocal 拿掉
	if (plugin.queue.heldLocal.has(path)) {
		plugin.queue.heldLocal.delete(path);
		ops.scheduleQueuePersist(plugin);
	}
	// 删除后又出现同名文件：这是用户重建，撤销待删意图，不能反手再删一次。
	// 目录也一样：目录里新建/改动了文件，说明用户要把这个目录留下来。
	let cancelled = plugin.queue.dirtyDeleted.delete(path);
	let restoredDir = plugin.queue.remoteDeletedDirs.delete(path);
	let i = path.indexOf("/");
	while (i > 0) {
		if (plugin.queue.dirtyDeleted.delete(path.slice(0, i))) cancelled = true;
		if (plugin.queue.remoteDeletedDirs.delete(path.slice(0, i))) restoredDir = true;
		i = path.indexOf("/", i + 1);
	}
	plugin.queue.dirty.add(path);
	ops.scheduleEditSync(plugin);
	// dirty 必须真持久化（I4）：队列文件 1 秒防抖，硬杀进程由启动对账兜底
	ops.scheduleQueuePersist(plugin);
	// 只有撤销了待删意图才需要立刻落盘；普通编辑不用每 500ms 重写一遍 files 索引
	if (cancelled) ops.schedulePersist(plugin);
	if (restoredDir) ops.scheduleQueuePersist(plugin);
}

export function noteDeleted(plugin: CloudMergeSync, path: string) : void {
	if (
		shouldIgnoreNoteEvent({
			selfEvent: ops.isSelfDelete(plugin, path),
			excluded: ops.isExcluded(plugin, path),
			conflictCopy: ops.isConflictCopyPath(plugin, path),
			localBackup: ops.isLocalBackupPath(plugin, path),
		})
	)
		return;
	const kept = folderDirtyAfterDelete(plugin.queue.folderDirty, path);
	if (kept.length !== plugin.queue.folderDirty.size) plugin.queue.folderDirty = new Set(kept);
	plugin.queue.heldLocal.delete(path);
	plugin.queue.dirtyDeleted.add(path);
	plugin.queue.dirty.delete(path);
	ops.scheduleEditSync(plugin);
	ops.schedulePersist(plugin);
	ops.scheduleQueuePersist(plugin);
}

export function noteRename(plugin: CloudMergeSync, to: string, from: string) : void {
	if (ops.isSelfEvent(plugin, to) || ops.isSelfEvent(plugin, from) || !to || !from) return;
	if (ops.isExcluded(plugin, to) || ops.isExcluded(plugin, from)) return;
	plugin.queue.remoteDeletedDirs.delete(to);
	plugin.queue.remoteDeletedDirs.delete(from);
	plugin.queue.renames.push({ from, to });
	plugin.queue.dirty.add(to);
	// 改名接口失败时还要靠普通的“建新 + 删旧”兜底，所以旧路径先记着
	plugin.queue.dirtyDeleted.add(from);
	ops.scheduleEditSync(plugin);
	ops.schedulePersist(plugin);
}

export function noteFolderRename(plugin: CloudMergeSync, to: string, from: string) : void {
	if (ops.isSelfEvent(plugin, to) || ops.isSelfEvent(plugin, from) || !to || !from) return;
	if (ops.isExcluded(plugin, to) || ops.isExcluded(plugin, from)) return;
	plugin.queue.remoteDeletedDirs.delete(to);
	plugin.queue.remoteDeletedDirs.delete(from);
	plugin.queue.renames.push({ from, to });
	// 目录改名失败时靠“建新 + 删旧”兜底；成功时 pushRenames 会清掉这条意图
	plugin.queue.dirtyDeleted.add(from);
	ops.scheduleEditSync(plugin);
	ops.schedulePersist(plugin);
}

export function scheduleEditSync(plugin: CloudMergeSync) : void {
	if (!plugin.settings.syncOnEdit || !plugin.settings.serverUrl) return;
	if (plugin.sched.editTimer !== null) globalThis.clearTimeout(plugin.sched.editTimer);
	plugin.sched.editTimer = globalThis.setTimeout(() => {
		plugin.sched.editTimer = null;
		// 编辑触发的同步不弹成功提示，否则每写一段就弹一条
		void ops.sync(plugin, false, true, true, "edit");
	}, 4000);
}

export function noteFolderCreate(plugin: CloudMergeSync, path: string) : void {
	if (!path || ops.isSelfEvent(plugin, path) || ops.isExcluded(plugin, path)) return;
	const restored = plugin.queue.remoteDeletedDirs.delete(path);
	if (restored) ops.scheduleQueuePersist(plugin);
	if (plugin.index.folders[path] || plugin.queue.folderDirty.has(path)) return;
	plugin.queue.folderDirty.add(path);
	ops.scheduleQueuePersist(plugin);
	ops.scheduleEditSync(plugin);
}
