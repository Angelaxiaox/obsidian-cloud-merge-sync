import type CloudMergeSync from "../cloud-merge-sync";
import {
	QUEUE_BAK_SUFFIX,
	QUEUE_TMP_SUFFIX,
	atomicWriteText,
	chooseQueueFile,
	isDestExistsError,
	parseQueueSnapshot,
	type QueueCandidate,
} from "../sync-logic";
import { type SyncQueue, type Persisted } from "../types";

export function schedulePersist(plugin: CloudMergeSync) : void {
	if (plugin.persistTimer !== null) return;
	plugin.persistTimer = globalThis.setTimeout(() => {
		plugin.persistTimer = null;
		void plugin.persist();
	}, 500);
}

export function queuePath(plugin: CloudMergeSync) : string {
	return `${plugin.pluginDir()}/sync-queue.json`;
}

export function scheduleQueuePersist(plugin: CloudMergeSync) : void {
	if (plugin.queuePersistTimer !== null) return;
	plugin.queuePersistTimer = globalThis.setTimeout(() => {
		plugin.queuePersistTimer = null;
		void plugin.persistQueue().catch(() => undefined);
	}, 1000);
}

export function dataPath(plugin: CloudMergeSync) : string {
	return `${plugin.pluginDir()}/data.json`;
}

export async function readQueueCandidate(plugin: CloudMergeSync, 
		adapter: any,
		path: string
	) : Promise<QueueCandidate & { data: Partial<SyncQueue> | null }> {
	try {
		if (!(await adapter.exists(path))) return { ok: false, mtime: 0, data: null };
		let mtime = 0;
		try {
			const st = adapter.stat ? await adapter.stat(path) : null;
			mtime = Number(st?.mtime ?? 0) || 0;
		} catch {
			/* 没有 stat 也能比内容；chooseQueueFile 在 mtime 都为 0 时偏向 tmp */
		}
		const parsed = parseQueueSnapshot(await adapter.read(path));
		if (!parsed) return { ok: false, mtime, data: null };
		return { ok: true, mtime, data: parsed as Partial<SyncQueue> };
	} catch (e) {
		console.warn("[cloud-merge-sync] 队列文件读取失败:", path, e);
		return { ok: false, mtime: 0, data: null };
	}
}

export async function loadQueue(plugin: CloudMergeSync) : Promise<void> {
	const adapter: any = plugin.app.vault.adapter;
	const p = plugin.queuePath();
	const dest = await plugin.readQueueCandidate(adapter, p);
	const tmp = await plugin.readQueueCandidate(adapter, p + QUEUE_TMP_SUFFIX);
	const bak = await plugin.readQueueCandidate(adapter, p + QUEUE_BAK_SUFFIX);
	const which = chooseQueueFile(dest, tmp, bak);
	let q: Partial<SyncQueue> | null = null;
	if (which === "tmp") {
		q = tmp.data;
		console.warn(
			"[cloud-merge-sync] 从 sync-queue.json.tmp 恢复队列（dirty",
			Array.isArray(q?.dirty) ? q.dirty.length : 0,
			"）"
		);
	} else if (which === "bak") {
		q = bak.data;
		console.warn("[cloud-merge-sync] 从 sync-queue.json.bak 恢复队列");
	} else if (which === "dest") {
		q = dest.data;
	}
	if (!q || typeof q !== "object") {
		// 从旧版本升级：dirty 没落过盘，必须强制一次全量把升级前未上传的编辑补回来（6.3）
		plugin.pendingFullReconcile = true;
		plugin.lastFullReconcile = Number(plugin.settings.lastFullRescan ?? 0);
		plugin.schedulerVersion = 1;
		await plugin.persistQueue();
		return;
	}
	plugin.dirty = new Set(Array.isArray(q.dirty) ? q.dirty : []);
	plugin.folderDirty = new Set(Array.isArray(q.folderDirty) ? q.folderDirty : []);
	plugin.pendingInferredDeletes = new Set(Array.isArray(q.pendingInferredDeletes) ? q.pendingInferredDeletes : []);
	plugin.remoteDeletedDirs = new Set(Array.isArray(q.remoteDeletedDirs) ? q.remoteDeletedDirs.map(String) : []);
	plugin.heldLocal = new Set(Array.isArray(q.heldLocal) ? q.heldLocal : []);
	plugin.baselineOrphansPending = !!q.baselineOrphansPending;
	plugin.pendingFullReconcile = !!q.pendingFullReconcile;
	plugin.lastFullReconcile = Number(q.lastFullReconcile ?? 0);
	plugin.lastFullAttempt = Number(q.lastFullAttempt ?? 0);
	if (q.fullRescan) plugin.fullRescan = true;
	plugin.lastFullFailAt = Number(q.lastFullFailAt ?? 0);
	plugin.fullFailStreak = Number(q.fullFailStreak ?? 0);
	plugin.fullBackoffMs = Number(q.fullBackoffMs ?? 0);
	plugin.schedulerVersion = Number(q.schedulerVersion ?? 0);
	plugin.readOnlyGate = String(q.readOnlyGate ?? "");
	plugin.vaultEpoch = String(q.vaultEpoch ?? "");
	plugin.pendingEpoch = String(q.pendingEpoch ?? "");
	const needRewrite = which === "tmp" || which === "bak" || plugin.schedulerVersion < 1;
	if (plugin.schedulerVersion < 1) {
		plugin.schedulerVersion = 1;
		plugin.pendingFullReconcile = true;
	}
	if (needRewrite) await plugin.persistQueue();
}

export function persistQueue(plugin: CloudMergeSync) : Promise<void> {
	const snapshot: SyncQueue = {
		version: 1,
		dirty: Array.from(plugin.dirty),
		folderDirty: Array.from(plugin.folderDirty),
		pendingInferredDeletes: Array.from(plugin.pendingInferredDeletes),
		remoteDeletedDirs: Array.from(plugin.remoteDeletedDirs),
		heldLocal: Array.from(plugin.heldLocal),
		baselineOrphansPending: plugin.baselineOrphansPending,
		pendingFullReconcile: plugin.pendingFullReconcile,
		lastFullReconcile: plugin.lastFullReconcile,
		lastFullAttempt: plugin.lastFullAttempt,
		fullRescan: plugin.fullRescan,
		lastFullFailAt: plugin.lastFullFailAt,
		fullFailStreak: plugin.fullFailStreak,
		fullBackoffMs: plugin.fullBackoffMs,
		schedulerVersion: plugin.schedulerVersion,
		readOnlyGate: plugin.readOnlyGate,
		vaultEpoch: plugin.vaultEpoch,
		pendingEpoch: plugin.pendingEpoch,
	};
	const prev = plugin.queueChain.catch(() => undefined);
	plugin.queueChain = prev.then(async () => {
		const adapter: any = plugin.app.vault.adapter;
		await atomicWriteText(adapter, plugin.queuePath(), JSON.stringify(snapshot));
	});
	return plugin.queueChain;
}

export async function flushQueue(plugin: CloudMergeSync) : Promise<void> {
	if (plugin.queuePersistTimer !== null) {
		globalThis.clearTimeout(plugin.queuePersistTimer);
		plugin.queuePersistTimer = null;
	}
	if (plugin.persistTimer !== null) {
		globalThis.clearTimeout(plugin.persistTimer);
		plugin.persistTimer = null;
	}
	try {
		// 切后台时 data.json（游标/files）和 sync-queue 都要落盘，回前台才能从断点续
		await plugin.persist();
	} catch {
		try {
			await plugin.persistQueue();
		} catch {
			/* 落盘失败不阻止退出 */
		}
	}
}

export async function readDataCandidate(plugin: CloudMergeSync, 
		adapter: any,
		path: string
	) : Promise<QueueCandidate & { data: Partial<Persisted> | null }> {
	try {
		if (!(await adapter.exists(path))) return { ok: false, mtime: 0, data: null };
		let mtime = 0;
		try {
			const st = adapter.stat ? await adapter.stat(path) : null;
			mtime = Number(st?.mtime ?? 0) || 0;
		} catch {
			/* 没有 stat 也能比内容 */
		}
		const parsed = parseQueueSnapshot(await adapter.read(path));
		if (!parsed) return { ok: false, mtime, data: null };
		return { ok: true, mtime, data: parsed as Partial<Persisted> };
	} catch (e) {
		console.warn("[cloud-merge-sync] data.json 读取失败:", path, e);
		return { ok: false, mtime: 0, data: null };
	}
}

export async function recoverDataJson(plugin: CloudMergeSync, fromLoad: Partial<Persisted>) : Promise<Partial<Persisted>> {
	const adapter: any = plugin.app.vault.adapter;
	const p = plugin.dataPath();
	const dest = await plugin.readDataCandidate(adapter, p);
	const tmp = await plugin.readDataCandidate(adapter, p + QUEUE_TMP_SUFFIX);
	const bak = await plugin.readDataCandidate(adapter, p + QUEUE_BAK_SUFFIX);
	const which = chooseQueueFile(dest, tmp, bak);
	if (which !== "tmp" && which !== "bak") return fromLoad;
	const chosen = which === "tmp" ? tmp.data : bak.data;
	if (!chosen) return fromLoad;
	console.warn(
		`[cloud-merge-sync] 从 data.json.${which === "tmp" ? "tmp" : "bak"} 恢复插件状态（lastRev`,
		(chosen.settings as any)?.lastRev ?? "?",
		"）"
	);
	try {
		await atomicWriteText(adapter, p, JSON.stringify(chosen));
	} catch (e) {
		console.warn("[cloud-merge-sync] 恢复后回写 data.json 失败:", e);
	}
	return chosen;
}

export async function persist(plugin: CloudMergeSync) : Promise<void> {
	// 小文件 4 路并发时会有多个落盘请求，串起来写，避免 data.json 互相覆盖
	const snapshot = {
		settings: plugin.settings,
		files: plugin.files,
		conflicts: plugin.conflicts,
		logs: plugin.logs,
		folders: plugin.folders,
		dirtyDeleted: Array.from(plugin.dirtyDeleted).map((p) => ({
			path: p,
			kind: plugin.folders[p] ? "folder" : "file",
		})),
		renames: plugin.renames,
		pendingPull: Array.from(plugin.deferred.values()),
	};
	const prev = plugin.persistChain.catch(() => undefined);
	// checkpoint 顺序（D4）：先 data.json（确认结果），后 sync-queue.json（清意图）。
	// 崩溃留下 dirty 会重推，服务端同 hash 幂等；崩溃留下旧 files[] 由 sweep/启动对账补回。
	plugin.persistChain = prev.then(async () => {
		try {
			await (plugin.saveData(snapshot) as Promise<void>);
		} catch (e) {
			// Obsidian saveData 走 rename/write，iOS 可能抛 Destination file already exists!
			if (!isDestExistsError(e)) throw e;
			const adapter: any = plugin.app.vault.adapter;
			await atomicWriteText(adapter, plugin.dataPath(), JSON.stringify(snapshot));
			console.warn("[cloud-merge-sync] saveData 因目标已存在失败，已改用原子写 data.json");
		}
		await plugin.persistQueue();
	});
	return plugin.persistChain;
}
