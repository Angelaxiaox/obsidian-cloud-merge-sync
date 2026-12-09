/**
 * 半主动同步里可单测的纯逻辑（D3/D9/A3 审查修复）。
 * 不依赖 Obsidian，方便脱离插件环境跑测试。
 */

export type BaselineDecision = "keep" | "exclude" | "upload";

export type QueuedSync = {
	pending: boolean;
	manual: boolean;
	quiet: boolean;
	trigger: string;
};

export const EMPTY_QUEUED_SYNC: QueuedSync = {
	pending: false,
	manual: false,
	quiet: true,
	trigger: "",
};

/**
 * 同步进行中又来一轮：合并排队标志。
 * 任一轮是手动 → 补跑仍是手动（全量）；quiet 取交集（有一轮要出声就出声）；
 * trigger 优先保留 manual，否则沿用先到的（watch 补跑不得变成 edit）。
 */
export function queueSyncRequest(
	cur: QueuedSync,
	req: { manual: boolean; quiet: boolean; trigger: string }
): QueuedSync {
	if (!cur.pending) {
		return {
			pending: true,
			manual: req.manual,
			quiet: req.quiet,
			trigger: req.trigger || (req.manual ? "manual" : ""),
		};
	}
	const manual = cur.manual || req.manual;
	const quiet = cur.quiet && req.quiet;
	let trigger = cur.trigger;
	if (req.manual || req.trigger === "manual" || req.trigger === "manual-full") {
		trigger = req.trigger || "manual";
	} else if (!trigger) {
		trigger = req.trigger;
	}
	return { pending: true, manual, quiet, trigger };
}

export function queuedRerunArgs(q: QueuedSync): {
	manual: boolean;
	incremental: boolean;
	quiet: boolean;
	trigger: string;
} {
	const trigger = q.trigger || (q.manual ? "manual" : "edit");
	return {
		manual: q.manual,
		incremental: !q.manual,
		quiet: q.quiet,
		trigger,
	};
}

/** D3：本地有、远端完整 live manifest 没有的路径（排除项/冲突副本等由 skip 过滤） */
export function collectBaselineOrphans(
	localPaths: string[],
	remoteLive: Set<string>,
	skip: (p: string) => boolean
): string[] {
	const out: string[] = [];
	for (const p of localPaths) {
		if (!p || skip(p) || remoteLive.has(p)) continue;
		out.push(p);
	}
	out.sort();
	return out;
}

export function applyBaselineDecisionState(
	path: string,
	decision: BaselineDecision,
	state: { heldLocal: Set<string>; dirty: Set<string>; exclude: string[] }
): void {
	if (decision === "exclude") {
		state.heldLocal.delete(path);
		state.dirty.delete(path);
		if (!state.exclude.includes(path)) state.exclude.push(path);
		return;
	}
	if (decision === "upload") {
		state.heldLocal.delete(path);
		state.dirty.add(path);
		return;
	}
	state.heldLocal.add(path);
	state.dirty.delete(path);
}

/** 删除路径时清掉对应的 folderDirty（自身及子孙） */
export function folderDirtyAfterDelete(folderDirty: Iterable<string>, path: string): string[] {
	if (!path) return Array.from(folderDirty);
	const prefix = path + "/";
	return Array.from(folderDirty).filter((p) => p !== path && !p.startsWith(prefix));
}

export function shouldIgnoreNoteEvent(flags: {
	selfEvent: boolean;
	excluded: boolean;
	conflictCopy: boolean;
	localBackup: boolean;
}): boolean {
	return flags.selfEvent || flags.excluded || flags.conflictCopy || flags.localBackup;
}

/** 全量推断删除并入 pendingInferredDeletes，去重、跳过排除项 */
export function mergeInferredDeletes(
	inferred: string[],
	pending: Iterable<string>,
	skip: (p: string) => boolean
): string[] {
	const out = new Set<string>();
	for (const p of inferred) {
		if (p && !skip(p)) out.add(p);
	}
	for (const p of pending) {
		if (p && !skip(p)) out.add(p);
	}
	return Array.from(out);
}

/**
 * 启动对账可记入 pendingInferredDeletes 的候选：跟踪记录里有、本地扫描没看到。
 * 调用方还要用 pathExists 复核；超过 cap 时交给全量对账，避免索引未加载时记几千条。
 */
export function candidateInferredDeletes(
	trackedPaths: string[],
	localPathSet: Set<string>,
	skip: (p: string) => boolean,
	alreadyPending: Set<string>,
	cap: number
): { candidates: string[]; overCap: boolean } {
	const missing: string[] = [];
	for (const p of trackedPaths) {
		if (!p || skip(p) || localPathSet.has(p) || alreadyPending.has(p)) continue;
		missing.push(p);
	}
	if (missing.length > cap) return { candidates: [], overCap: true };
	return { candidates: missing, overCap: false };
}

/** 服务端 rev 只比 lastRev 多这么一点时，优先增量把新文件拉到，而不是 since=0 全量 */
export const SMALL_REV_GAP = 64;
export const FULL_BACKOFF_INITIAL_MS = 30_000;
export const FULL_BACKOFF_MAX_MS = 15 * 60 * 1000;

/** watch/编辑/失败重试/恢复历史不得把 pending/fullRescan 升级成全量（I1）；首次同步和手动全量除外 */
export function isLightSyncTrigger(trigger: string): boolean {
	return trigger === "watch" || trigger === "edit" || trigger === "retry" || trigger === "restore";
}

export function nextFullBackoffMs(streak: number): number {
	if (streak <= 0) return 0;
	const ms = FULL_BACKOFF_INITIAL_MS * Math.pow(2, streak - 1);
	return Math.min(FULL_BACKOFF_MAX_MS, ms);
}

export type RunFullInput = {
	manual: boolean;
	trigger: string;
	lastRev: number;
	fullRescan: boolean;
	pendingFullReconcile: boolean;
	legacy: boolean;
	incremental: boolean;
	knownServerRev?: number;
	lastFullFailAt?: number;
	fullBackoffMs?: number;
	now?: number;
};

export type RunFullDecision = {
	runFull: boolean;
	reason: string;
};

/**
 * 是否跑 since=0 全量。
 * lastRev===0 / 手动全量永远全量；watch/edit 永远增量（有游标时）；
 * 全量刚失败过或服务端只超前一小段时，先增量把游标推上去。
 */
export function shouldRunFull(i: RunFullInput): RunFullDecision {
	const trigger = i.trigger || "";
	if (i.lastRev === 0) return { runFull: true, reason: "first-sync" };
	if (i.manual || trigger === "manual-full") return { runFull: true, reason: "manual-full" };
	// 「立即同步（增量）」：有游标就只拉增量，pending/fullRescan 留给心跳或「全量对账」
	if (trigger === "manual") return { runFull: false, reason: "manual-incremental" };

	const heavyOk = !isLightSyncTrigger(trigger);
	const wantFull =
		(i.pendingFullReconcile && heavyOk) ||
		(i.fullRescan && heavyOk) ||
		(i.legacy && !i.incremental && heavyOk);

	if (!wantFull) return { runFull: false, reason: heavyOk ? "incremental" : "light-trigger" };

	const now = i.now ?? Date.now();
	const failAt = i.lastFullFailAt ?? 0;
	const backoff = i.fullBackoffMs ?? 0;
	if (failAt > 0 && backoff > 0 && now - failAt < backoff) {
		return { runFull: false, reason: "full-backoff" };
	}

	const known = i.knownServerRev ?? 0;
	if (known > i.lastRev && known - i.lastRev <= SMALL_REV_GAP) {
		return { runFull: false, reason: "small-gap" };
	}

	return { runFull: true, reason: "heavy-full" };
}

/** 408/499：客户端或代理掐断长轮询，不是服务端故障，不应计入 watch 降级 */
export function isSoftWatchHttpStatus(status: number): boolean {
	return status === 408 || status === 499;
}

export function isSoftWatchError(msg: string): boolean {
	return /超时|timeout|abort|挂起|Failed to fetch|network|ECONNRESET|EPIPE|socket hang up/i.test(
		String(msg ?? "")
	);
}

/**
 * 按路径查询服务端状态（推断删除核对 / 目录删前探活）。
 * 路径和请求体是暂定的：服务端落地后只改这一处。404/405/501 视为旧服务端，退回 since=0 清单。
 */
export const PATH_STATUS_ENDPOINT = "/v1/path-status";
export const PATH_STATUS_BATCH = 200;

export type RemotePathKind = "live" | "deleted" | "absent";

export type RemotePathInfo = {
	path: string;
	kind: RemotePathKind;
	dir: boolean;
	hasLiveChildren?: boolean;
	/** 给 pullOne 用的清单形条目；live/deleted 才有 */
	entry?: {
		path: string;
		hash?: string;
		size?: number;
		mtime?: number;
		rev?: number;
		dir?: boolean;
		deleted?: boolean;
	};
};

export function isPathStatusUnsupported(status: number): boolean {
	return status === 404 || status === 405 || status === 501;
}

export function chunkPaths(paths: string[], size = PATH_STATUS_BATCH): string[][] {
	const out: string[][] = [];
	for (let i = 0; i < paths.length; i += size) out.push(paths.slice(i, i + size));
	return out;
}

function normalizePathKind(raw: unknown, item?: any): RemotePathKind | null {
	const s = String(raw ?? "").toLowerCase();
	if (s === "live" || s === "ok" || s === "present" || s === "file" || s === "dir") return "live";
	if (s === "deleted" || s === "tombstone" || s === "gone") return "deleted";
	if (s === "absent" || s === "missing" || s === "none" || s === "unknown") return "absent";
	if (item?.deleted) return "deleted";
	if (item && (item.hash || item.dir || item.is_dir)) return "live";
	return null;
}

function liveChildrenFlag(item: any): boolean | undefined {
	if (!item || typeof item !== "object") return undefined;
	if (typeof item.has_live_children === "boolean") return item.has_live_children;
	if (typeof item.hasLiveChildren === "boolean") return item.hasLiveChildren;
	if (typeof item.live_child_count === "number") return item.live_child_count > 0;
	if (typeof item.child_count === "number") return item.child_count > 0;
	if (Array.isArray(item.children)) return item.children.length > 0;
	return undefined;
}

export function remotePathInfoFromItem(path: string, item: any): RemotePathInfo {
	if (item == null) return { path, kind: "absent", dir: false };
	if (typeof item === "string") {
		return { path, kind: normalizePathKind(item) ?? "absent", dir: false };
	}
	const dir = !!(item.dir || item.is_dir);
	const kind = normalizePathKind(item.status ?? item.state ?? item.kind, item) ?? "absent";
	const info: RemotePathInfo = { path, kind, dir };
	const kids = liveChildrenFlag(item);
	if (typeof kids === "boolean") info.hasLiveChildren = kids;
	if (kind !== "absent") {
		info.entry = {
			path,
			hash: item.hash ? String(item.hash) : undefined,
			size: item.size,
			mtime: item.mtime,
			rev: item.rev,
			dir,
			deleted: kind === "deleted",
		};
	}
	return info;
}

/** 解析按路径查询的响应；形状不对返回 null，让调用方退回完整清单 */
export function parsePathStatusResponse(body: any, requested: string[]): RemotePathInfo[] | null {
	if (!body || typeof body !== "object") return null;
	const map = new Map<string, RemotePathInfo>();
	const dict = body.paths;
	const hasDict = dict && typeof dict === "object" && !Array.isArray(dict);
	if (hasDict) {
		for (const [p, v] of Object.entries(dict as Record<string, unknown>)) {
			if (!p) continue;
			map.set(p, remotePathInfoFromItem(p, v));
		}
	}
	const arr = body.entries ?? body.results ?? body.files;
	if (Array.isArray(arr)) {
		for (const it of arr) {
			const p = String(it?.path ?? "");
			if (!p) continue;
			map.set(p, remotePathInfoFromItem(p, it));
		}
	}
	if (!hasDict && !Array.isArray(arr)) return null;
	return requested.map((p) => map.get(p) ?? { path: p, kind: "absent", dir: false });
}

/** since=0 完整清单 → 与按路径查询相同的状态（含目录是否还有存活子文件） */
export function pathStatusFromManifest(
	entries: any[],
	requested: string[],
	opts: { children?: boolean } = {}
): RemotePathInfo[] {
	const byPath = new Map<string, any>();
	const liveFiles: string[] = [];
	for (const e of entries ?? []) {
		const p = String(e?.path ?? "");
		if (!p) continue;
		byPath.set(p, e);
		if (!e.deleted && !e.dir) liveFiles.push(p);
	}
	return requested.map((p) => {
		const e = byPath.get(p);
		let info: RemotePathInfo;
		if (!e) info = { path: p, kind: "absent", dir: false };
		else if (e.deleted) {
			info = {
				path: p,
				kind: "deleted",
				dir: !!e.dir,
				entry: {
					path: p,
					hash: e.hash,
					size: e.size,
					mtime: e.mtime,
					rev: e.rev,
					dir: !!e.dir,
					deleted: true,
				},
			};
		} else {
			info = {
				path: p,
				kind: "live",
				dir: !!e.dir,
				entry: {
					path: p,
					hash: e.hash,
					size: e.size,
					mtime: e.mtime,
					rev: e.rev,
					dir: !!e.dir,
					deleted: false,
				},
			};
		}
		if (opts.children) info.hasLiveChildren = folderPrefixHasLiveFile(p, liveFiles);
		return info;
	});
}

export function folderPrefixHasLiveFile(folder: string, liveFiles: Iterable<string>): boolean {
	const prefix = folder + "/";
	for (const f of liveFiles) {
		if (f === folder || f.startsWith(prefix)) return true;
	}
	return false;
}

/** true/false 已知；unknown 表示探活失败，调用方按旧逻辑去删、靠 409 need-children */
export function folderHasLiveChildren(folder: string, info: RemotePathInfo | undefined): boolean | "unknown" {
	if (info && typeof info.hasLiveChildren === "boolean") return info.hasLiveChildren;
	return "unknown";
}

/** 存活文件（非目录、非墓碑）才算进 D3 的远端 live 集 */
export function remoteLiveFromPathStatus(infos: RemotePathInfo[]): Set<string> {
	const out = new Set<string>();
	for (const i of infos) {
		if (i.kind === "live" && !i.dir) out.add(i.path);
	}
	return out;
}

/** 要把 live 文件拉回来时，响应里必须带 hash，否则退回完整清单 */
export function pathStatusesReadyForPull(infos: RemotePathInfo[]): boolean {
	for (const i of infos) {
		if (i.kind === "live" && !i.dir && !i.entry?.hash) return false;
	}
	return true;
}
