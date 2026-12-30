/**
 * 1.1.0：同步列表面板的状态汇总、远端待下载只读检查、左侧栏展开/收起。
 * 只读查看层：不改同步算法、不动游标、不写队列。
 */
import type CloudMergeSync from "../cloud-merge-sync";
import { TFile } from "obsidian";
import {
	buildPendingSyncItems,
	buildSyncedSyncItems,
	formatSpeed,
	shortFailReason,
	type PendingSyncInput,
	type PendingSyncItem,
	type SyncedSyncItem,
} from "../sync-logic";
import type { SyncListMeta } from "../ui/sync-list-view";
import { SYNC_LIST_VIEW_TYPE } from "../ui/sync-list-view";
import { ops } from "./ops";

/**
 * 1.1.4：启动后就在左侧栏预建一个“非激活”的同步列表页签，
 * 这样抽屉顶部下拉列表一开始就能看到「同步列表」，不用先点最左侧丝带按钮。
 * 不抢焦点、不展开侧栏，也不影响当前文件列表。
 */
export function ensureSyncListLeaf(plugin: CloudMergeSync): void {
	const ws: any = plugin.app?.workspace;
	if (!ws) return;
	try {
		if ((ws.getLeavesOfType?.(SYNC_LIST_VIEW_TYPE)?.length ?? 0) > 0) return;
	} catch {
		/* ignore */
	}
	try {
		if (typeof ws.ensureSideLeaf === "function") {
			void Promise.resolve(
				ws.ensureSideLeaf(SYNC_LIST_VIEW_TYPE, "left", { active: false, reveal: false })
			).catch(() => {});
			return;
		}
	} catch {
		/* 旧版本没有这个接口就走下面的兜底 */
	}
	try {
		const base = ws.getLeftLeaf?.(false);
		if (base && typeof ws.createLeafBySplit === "function") {
			const leaf = ws.createLeafBySplit(base, "vertical", false);
			void Promise.resolve(leaf?.setViewState?.({ type: SYNC_LIST_VIEW_TYPE, active: false })).catch(() => {});
		}
	} catch {
		/* ignore */
	}
}

/**
 * 1.1.13：手机端左栏的「…」菜单切回「文件列表」时，Obsidian 会直接把当前页签的视图类型改掉，
 * 同步列表页签随之消失。布局变化后延迟检查一次，若页签没了就补建一个非激活页签，
 * 让它重新出现在左下角「文件列表 ⇕」的视图切换列表里，不抢焦点。
 */
export function scheduleEnsureSyncListLeaf(plugin: CloudMergeSync): void {
	if ((plugin as any).unloaded) return;
	if (plugin.list.leafRestoreTimer !== null) return;
	plugin.list.leafRestoreTimer = globalThis.setTimeout(() => {
		plugin.list.leafRestoreTimer = null;
		if ((plugin as any).unloaded) return;
		const ws: any = plugin.app?.workspace;
		try {
			if ((ws?.getLeavesOfType?.(SYNC_LIST_VIEW_TYPE)?.length ?? 0) > 0) return;
		} catch {
			/* ignore */
		}
		ensureSyncListLeaf(plugin);
	}, 150);
}

export function onSyncListChanged(plugin: CloudMergeSync, cb: () => void): () => void {
	plugin.list.listeners.add(cb);
	return () => {
		plugin.list.listeners.delete(cb);
	};
}

/** 状态变了：节流 350ms 通知已打开的面板重绘（面板没开时零开销） */
export function notifySyncListChanged(plugin: CloudMergeSync): void {
	if ((plugin as any).unloaded || !plugin.list.listeners.size) return;
	if (plugin.list.notifyTimer !== null) return;
	plugin.list.notifyTimer = globalThis.setTimeout(() => {
		plugin.list.notifyTimer = null;
		for (const cb of Array.from(plugin.list.listeners)) {
			try {
				cb();
			} catch {
				/* 视图已关闭 */
			}
		}
	}, 350);
}

function pendingListInput(plugin: CloudMergeSync): PendingSyncInput {
	const phase = plugin.run.progress.phase;
	// 1.1.5：启动对账/元数据 sweep 会按 mtime 漂移把大量“还没核对内容”的本地文件先塞进 dirty，
	// 这些条目哪怕已有索引记录也不等于真改动，要等 push 阶段逐个哈希核对后才算数。
	// 拉取/扫描/同步未进入上传阶段时，待同步只显示本轮真实在处理的云端条目（pullEntries），
	// 绝不把未核对的 dirty 当成「待上传」。
	const beforePush = !!plugin.run.syncing && phase !== "push";
	// 1.1.9：拉取失败回到待机后，同样不能把未核对的 dirty 种子翻出来显示成 5000+；
	// 继续展示失败快照里的真实剩余待下载项，直到下一轮同步成功。
	const failedPull = !plugin.run.syncing && (plugin.list.hideUnverifiedDirty || plugin.list.pendingSnapshot.length > 0);
	const hideDirty = beforePush || failedPull;
	return {
		dirty: hideDirty ? new Set<string>() : plugin.queue.dirty,
		dirtyDeleted: plugin.queue.dirtyDeleted,
		renames: plugin.queue.renames,
		folderDirty: plugin.queue.folderDirty,
		folders: plugin.index.folders,
		deferred: hideDirty ? [] : plugin.run.deferred.values(),
		remoteEntries: beforePush
			? plugin.list.pullEntries
			: plugin.run.syncing
				? []
				: plugin.list.pendingSnapshot.length
					? plugin.list.pendingSnapshot
					: plugin.list.remoteEntries,
		failedPaths: plugin.failures.failedPaths,
		failedReasons: plugin.list.failedReasons,
		isUnpushable: (p) => ops.isUnpushablePath(plugin, p),
		isExcluded: (p) => ops.isExcluded(plugin, p),
	};
}

function progressPercent(done: number, total: number): number {
	if (!(total > 0)) return 0;
	return Math.max(0, Math.min(100, Math.round((Math.max(0, done) / total) * 100)));
}

export function getPendingSyncItems(plugin: CloudMergeSync, query = ""): PendingSyncItem[] {
	const items = buildPendingSyncItems(pendingListInput(plugin));
	for (const it of items) {
		const fp = plugin.run.fileProgress.get(it.path);
		if (!fp) continue;
		it.progress = {
			action: fp.action,
			done: fp.done,
			total: fp.total,
			percent: progressPercent(fp.done, fp.total),
		};
	}
	const q = String(query || "").trim().toLowerCase();
	if (!q) return items;
	return items.filter(
		(i) => i.path.toLowerCase().includes(q) || String(i.detail || "").toLowerCase().includes(q)
	);
}

export function getSyncedSyncItems(
	plugin: CloudMergeSync,
	query = "",
	offset = 0,
	limit = 100
): { items: SyncedSyncItem[]; total: number } {
	const pending = new Set(buildPendingSyncItems(pendingListInput(plugin)).map((i) => i.path));
	return buildSyncedSyncItems(plugin.index.files, pending, query, offset, limit);
}

/**
 * 面板里的进度：只显示当前阶段进度和网速。
 * 总待同步数交给页签「待同步 N」，这里不再重复「队列待同步 N」。
 */
function formatSyncListProgress(plugin: CloudMergeSync): string {
	const p = plugin.run.progress;
	if (!p.phase) return "";
	const label = p.phase === "push" ? "上传" : p.phase === "scan" ? "扫描" : "下载";
	const done = Math.max(0, Number(p.done) || 0);
	const total = Math.max(0, Number(p.total) || 0);
	let text = `${label}阶段 ${done} / ${total}`;
	if (p.phase !== "scan") {
		const sp = ops.displaySpeedBps(plugin);
		const spText = sp != null && Number.isFinite(sp) && sp > 0 ? formatSpeed(sp) : "";
		if (spText) text += ` · ${spText}`;
	}
	return text;
}

export function getSyncListMeta(plugin: CloudMergeSync): SyncListMeta {
	const pending = buildPendingSyncItems(pendingListInput(plugin));
	const pendingPaths = new Set(pending.map((i) => i.path));
	let synced = 0;
	for (const p of Object.keys(plugin.index.files)) {
		if (!pendingPaths.has(p)) synced++;
	}
	const active = ops.activeFileProgress(plugin);
	const currentFile = active
		? {
				path: active.path,
				action: active.action,
				done: active.done,
				total: active.total,
				percent: progressPercent(active.done, active.total),
			}
		: null;
	return {
		pendingCount: pending.length,
		syncedCount: synced,
		conflictCount: plugin.conflict.records.length,
		failedCount: plugin.failures.failedPaths.size,
		lastSync: Number(plugin.settings.lastSync || 0),
		paused: !!plugin.settings.paused,
		syncing: !!plugin.run.syncing,
		statusText: plugin.status.lastStatusText || "",
		configured: !!String(plugin.settings.serverUrl || "").trim(),
		readonly: !!plugin.sched.readOnlyGate,
		remoteCheckedAt: plugin.list.remoteCheckedAt,
		remoteLoading: plugin.list.remoteLoading,
		remoteError: plugin.list.remoteError,
		progressText: formatSyncListProgress(plugin),
		currentFile,
	};
}

/**
 * 只读查一次云端 `since=lastRev` 的新条目，给「待同步 / 待下载」用。
 * 不动 lastRev、不触发同步、不改任何队列；失败只写 remoteError。
 */
export async function refreshRemotePending(plugin: CloudMergeSync, force = false): Promise<void> {
	if (!String(plugin.settings.serverUrl || "").trim() || plugin.sched.readOnlyGate) return;
	if (plugin.list.remoteLoading || plugin.run.syncing) return;
	const now = Date.now();
	if (!force && now - plugin.list.remoteCheckedAt < 15000) return;
	plugin.list.remoteLoading = true;
	plugin.list.remoteError = "";
	ops.notifySyncListChanged(plugin);
	try {
		const since = Number(plugin.settings.lastRev || 0);
		const q = `/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=${since}`;
		const man = await ops.getJsonOnce(plugin, q, 20000);
		if (!man) throw new Error("无法连接服务器");
		const rev = Number(man?.rev ?? 0);
		const entries = Array.isArray(man?.entries) ? man.entries : [];
		if (rev > since) {
			plugin.list.remoteEntries = entries.filter(
				(e: any) => e?.path && !e?.dir && !ops.isExcluded(plugin, String(e.path))
			);
		} else {
			plugin.list.remoteEntries = [];
		}
		plugin.list.remoteCheckedAt = Date.now();
	} catch (e: any) {
		plugin.list.remoteError = shortFailReason(String(e?.message ?? e ?? "连接失败"), 40);
		plugin.list.remoteCheckedAt = Date.now();
	} finally {
		plugin.list.remoteLoading = false;
		ops.notifySyncListChanged(plugin);
	}
}

/** 点同步列表里的一行：本地存在就打开，不存在（待删除等）就不动 */
export function openSyncListFile(plugin: CloudMergeSync, path: string): void {
	try {
		const af = plugin.app.vault.getAbstractFileByPath(path);
		if (!af || !(af instanceof TFile)) return;
		const leaf = (plugin.app.workspace as any).getLeaf?.(false);
		if (leaf?.openFile) void leaf.openFile(af);
	} catch {
		/* 打不开就算了 */
	}
}

/** 左侧栏（文件列表那一栏）当前是否可见；iPad/手机上靠容器矩形判断抽屉有没有拉出 */
function leftSidebarVisible(plugin: CloudMergeSync): boolean {
	const ws: any = plugin.app?.workspace;
	if (!ws) return false;
	try {
		if (ws.leftSplit && typeof ws.leftSplit.collapsed === "boolean" && ws.leftSplit.collapsed) return false;
	} catch {
		/* ignore */
	}
	try {
		const explorer = ws.getLeavesOfType?.("file-explorer")?.[0];
		const el: any = explorer?.view?.containerEl || explorer?.containerEl;
		const rect = el?.getBoundingClientRect?.();
		if (rect && typeof window !== "undefined") {
			const vw = window.innerWidth || 0;
			return rect.width > 2 && rect.height > 2 && rect.right > 1 && rect.left < vw;
		}
	} catch {
		/* ignore */
	}
	return true;
}

/** 同步列表面板当前是否展开可见（有视图、左栏没被折叠、当前页签是它、容器还在视口里） */
export function syncListPanelVisible(plugin: CloudMergeSync): boolean {
	const ws: any = plugin.app?.workspace;
	if (!ws) return false;
	const leaf: any = ws.getLeavesOfType?.(SYNC_LIST_VIEW_TYPE)?.[0];
	if (!leaf) return false;
	try {
		if (ws.leftSplit && typeof ws.leftSplit.collapsed === "boolean" && ws.leftSplit.collapsed) return false;
	} catch {
		/* ignore */
	}
	try {
		const parent: any = leaf.parent;
		if (parent && parent.activeTab && parent.activeTab !== leaf) return false;
	} catch {
		/* ignore */
	}
	try {
		const el: any = leaf.view?.containerEl || leaf.containerEl;
		const rect = el?.getBoundingClientRect?.();
		if (rect && typeof window !== "undefined") {
			if (rect.width < 2 || rect.height < 2) return false;
			if (rect.right <= 1 || rect.bottom <= 1 || rect.left >= (window.innerWidth || 0)) return false;
		}
	} catch {
		/* 判不出来就按可见处理 */
	}
	return true;
}

/** 展开同步列表：在左侧栏（文件列表同区）切换显示，不碰最左侧工具栏和正文区 */
export async function openSyncListPanel(plugin: CloudMergeSync): Promise<void> {
	const ws: any = plugin.app?.workspace;
	if (!ws) return;
	plugin.list.leftSidebarWasOpen = leftSidebarVisible(plugin);
	let leaf: any = ws.getLeavesOfType?.(SYNC_LIST_VIEW_TYPE)?.[0];
	if (!leaf) leaf = ws.getLeftLeaf?.(false);
	if (!leaf) return;
	try {
		if (leaf.view?.getViewType?.() !== SYNC_LIST_VIEW_TYPE) {
			await leaf.setViewState({ type: SYNC_LIST_VIEW_TYPE, active: true });
		}
	} catch {
		return;
	}
	try {
		ws.revealLeaf?.(leaf);
	} catch {
		/* ignore */
	}
	try {
		if (leaf.parent?.setActiveLeaf) leaf.parent.setActiveLeaf(leaf);
	} catch {
		/* ignore */
	}
	try {
		ws.leftSplit?.expand?.();
	} catch {
		/* ignore */
	}
	ops.notifySyncListChanged(plugin);
	ops.paintExplorerStatus(plugin, plugin.status.lastStatusText || "");
	void ops.refreshRemotePending(plugin, false);
}

/** 收起同步列表：拆掉自己的页签，让文件列表重新成为那一栏的页签；本来收起的左栏顺手收回去 */
export async function closeSyncListPanel(plugin: CloudMergeSync): Promise<void> {
	const ws: any = plugin.app?.workspace;
	if (!ws) return;
	const leaves: any[] = ws.getLeavesOfType?.(SYNC_LIST_VIEW_TYPE) ?? [];
	const explorer: any = ws.getLeavesOfType?.("file-explorer")?.[0] ?? null;
	let switched = false;
	if (explorer && leaves.length && !leaves.includes(explorer)) {
		// 1.1.4：切回文件列表页签，同步列表页签保留在左栏页签列表里，下拉菜单随时能切回来
		try {
			ws.setActiveLeaf?.(explorer, { focus: false });
			switched = true;
		} catch {
			/* ignore */
		}
		try {
			explorer?.parent?.setActiveLeaf?.(explorer, { focus: false });
			switched = true;
		} catch {
			/* ignore */
		}
	}
	if (!switched) {
		// 找不到文件列表页签时才退回旧的拆除方式
		for (const leaf of leaves) {
			try {
				leaf.detach?.();
			} catch {
				/* ignore */
			}
		}
	}
	if (!plugin.list.leftSidebarWasOpen) {
		try {
			ws.leftSplit?.collapse?.();
		} catch {
			/* ignore */
		}
	}
	ops.notifySyncListChanged(plugin);
	ops.paintExplorerStatus(plugin, plugin.status.lastStatusText || "");
}

export async function toggleSyncListPanel(plugin: CloudMergeSync): Promise<void> {
	if (ops.syncListPanelVisible(plugin)) await ops.closeSyncListPanel(plugin);
	else await ops.openSyncListPanel(plugin);
}
