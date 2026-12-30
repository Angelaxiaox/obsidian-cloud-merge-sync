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
 * POST /v1/path-status（obsync-server 已定稿）。
 * 请求 { vault, paths }，一次最多 2048 条；404/405/501 视为旧服务端，退回 since=0 清单。
 */
export const PATH_STATUS_ENDPOINT = "/v1/path-status";
export const PATH_STATUS_BATCH = 2048;

export type RemotePathKind = "live" | "deleted" | "absent";

export type RemotePathInfo = {
	path: string;
	kind: RemotePathKind;
	dir: boolean;
	/** 前缀下存活普通文件（!deleted && !dir），对应旧完整清单过滤 */
	hasLiveFiles?: boolean;
	/** 前缀下任意存活 head（文件+目录），与 409 need-children 一致 */
	hasLiveChildren?: boolean;
	liveFileCount?: number;
	liveChildCount?: number;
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

function boolField(item: any, ...keys: string[]): boolean | undefined {
	if (!item || typeof item !== "object") return undefined;
	for (const k of keys) {
		if (typeof item[k] === "boolean") return item[k];
	}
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
	const files =
		boolField(item, "has_live_files", "hasLiveFiles") ??
		(typeof item.live_file_count === "number" ? item.live_file_count > 0 : undefined);
	const kids =
		boolField(item, "has_live_children", "hasLiveChildren") ??
		(typeof item.live_child_count === "number" ? item.live_child_count > 0 : undefined);
	if (typeof files === "boolean") info.hasLiveFiles = files;
	if (typeof kids === "boolean") info.hasLiveChildren = kids;
	if (typeof item.live_file_count === "number") info.liveFileCount = item.live_file_count;
	if (typeof item.live_child_count === "number") info.liveChildCount = item.live_child_count;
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

/**
 * 解析 POST /v1/path-status 响应。定稿是 { rev, vault_epoch, entries[] }，按请求顺序（含重复）。
 * 形状不对返回 null，让调用方退回完整清单。
 */
export function parsePathStatusResponse(body: any, requested: string[]): RemotePathInfo[] | null {
	if (!body || typeof body !== "object") return null;
	const arr = body.entries;
	// 定稿按请求顺序返回、条数相同（含重复）。对不上就退回完整清单，
	// 避免把漏掉的条目当成 absent、误清本地索引。
	if (!Array.isArray(arr) || arr.length !== requested.length) return null;
	return requested.map((p, i) => {
		const it = arr[i];
		const info = remotePathInfoFromItem(String(it?.path ?? p), it);
		info.path = p;
		if (info.entry) info.entry.path = p;
		return info;
	});
}

/** since=0 完整清单 → 与 /v1/path-status 相同的状态（含 has_live_files / has_live_children） */
export function pathStatusFromManifest(entries: any[], requested: string[]): RemotePathInfo[] {
	const byPath = new Map<string, any>();
	const liveFiles: string[] = [];
	const liveHeads: string[] = [];
	for (const e of entries ?? []) {
		const p = String(e?.path ?? "");
		if (!p) continue;
		byPath.set(p, e);
		if (e.deleted) continue;
		liveHeads.push(p);
		if (!e.dir) liveFiles.push(p);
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
		info.hasLiveFiles = folderPrefixHasLiveFile(p, liveFiles);
		info.hasLiveChildren = folderPrefixHasLiveHead(p, liveHeads);
		return info;
	});
}

/** 与服务端 PathStatus 一致：只计 path/ 前缀下的存活普通文件，不含路径自身 */
export function folderPrefixHasLiveFile(folder: string, liveFiles: Iterable<string>): boolean {
	const prefix = folder + "/";
	for (const f of liveFiles) {
		if (f.startsWith(prefix)) return true;
	}
	return false;
}

/** 与服务端 PathStatus 一致：只计 path/ 前缀下的存活 head，不含路径自身 */
export function folderPrefixHasLiveHead(folder: string, liveHeads: Iterable<string>): boolean {
	const prefix = folder + "/";
	for (const f of liveHeads) {
		if (f.startsWith(prefix)) return true;
	}
	return false;
}

/**
 * 删目录前是否跳过。
 * has_live_files：旧完整清单 !deleted && !dir。
 * has_live_children：409 need-children（空的存活子目录）。
 * 任一为 true 就跳过；都未知则 "unknown"，调用方去删、靠 409。
 */
export function folderShouldSkipDelete(info: RemotePathInfo | undefined): boolean | "unknown" {
	if (!info) return "unknown";
	if (info.hasLiveFiles === true || info.hasLiveChildren === true) return true;
	if (info.hasLiveFiles === false || info.hasLiveChildren === false) return false;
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

/* ---------------------- 队列文件原子写 / 恢复 ---------------------- */

export const QUEUE_TMP_SUFFIX = ".tmp";
export const QUEUE_BAK_SUFFIX = ".bak";

/** Obsidian DataAdapter 里我们用到的文本文件接口 */
export type TextFileAdapter = {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	remove(path: string): Promise<void>;
	stat?(path: string): Promise<{ mtime?: number; size?: number } | null>;
};

export function isDestExistsError(e: unknown): boolean {
	const msg = String((e as any)?.message ?? e ?? "");
	return /already exists|EEXIST|file exists|destination.*exists/i.test(msg);
}

/** sync-queue.json 合法快照：对象（非数组），损坏/半截 JSON 返回 null */
export function parseQueueSnapshot(raw: string): Record<string, unknown> | null {
	try {
		const q = JSON.parse(raw);
		if (!q || typeof q !== "object" || Array.isArray(q)) return null;
		return q as Record<string, unknown>;
	} catch {
		return null;
	}
}

export type QueueCandidate = {
	ok: boolean;
	mtime: number;
};

/**
 * 启动时选哪份队列。tmp 合法且不比 dest 旧（mtime >= dest）就用 tmp，避免 rename
 * 失败后把 dirty 丢在 .tmp 里。dest 缺失时 bak 兜底（dest→bak 旋转中途崩溃）。
 * mtime 都拿不到时偏向 tmp：那是刚写完、还没换上去的完整快照。
 */
export function chooseQueueFile(
	dest: QueueCandidate,
	tmp: QueueCandidate,
	bak?: QueueCandidate
): "dest" | "tmp" | "bak" | "none" {
	if (tmp.ok && dest.ok) return tmp.mtime >= dest.mtime ? "tmp" : "dest";
	if (tmp.ok) return "tmp";
	if (dest.ok) return "dest";
	if (bak?.ok) return "bak";
	return "none";
}

async function ignoreFail(fn: () => Promise<unknown>): Promise<void> {
	try {
		await fn();
	} catch {
		/* 清理失败不影响主路径 */
	}
}

/**
 * 先写完整 tmp，再换成 dest。Obsidian 桌面/iOS 的 adapter.rename 都不会覆盖已存在
 * 的目标（桌面抛 Destination file already exists!），所以 dest 在时先旋转到 .bak。
 * 不会截断 dest：崩溃最多留下完整 dest / tmp / bak 之一。
 * iOS 上 adapter.write 也可能对已存在目标抛同样错误：删掉目标再写；删 dest 前
 * tmp 已是完整新快照，启动可从 tmp 恢复，不会丢唯一副本。
 */
async function writeClobber(adapter: TextFileAdapter, path: string, data: string): Promise<void> {
	try {
		await adapter.write(path, data);
	} catch (e) {
		if (!isDestExistsError(e)) throw e;
		await ignoreFail(() => adapter.remove(path));
		await adapter.write(path, data);
	}
}

export async function atomicWriteText(adapter: TextFileAdapter, dest: string, data: string): Promise<void> {
	const tmp = dest + QUEUE_TMP_SUFFIX;
	const bak = dest + QUEUE_BAK_SUFFIX;
	await writeClobber(adapter, tmp, data);
	let destExists = false;
	try {
		destExists = await adapter.exists(dest);
	} catch {
		destExists = false;
	}
	if (destExists) {
		await ignoreFail(() => adapter.remove(bak));
		try {
			await adapter.rename(dest, bak);
		} catch {
			// 旋转失败就删 dest：tmp 已是完整新快照，load 能从 tmp 恢复
			await ignoreFail(() => adapter.remove(dest));
		}
	}
	try {
		await adapter.rename(tmp, dest);
	} catch (e) {
		// dest 仍在或 iOS 文案不同：尝试 write；失败则删 dest 再写。tmp 在成功前不删。
		if (!destExists && !isDestExistsError(e)) {
			const still = await adapter.exists(dest).catch(() => false);
			if (!still) throw e;
		}
		try {
			await writeClobber(adapter, dest, data);
		} catch (writeErr) {
			// 保留完整 tmp，供启动恢复
			throw writeErr;
		}
		await ignoreFail(() => adapter.remove(tmp));
	}
	await ignoreFail(() => adapter.remove(bak));
}

/* ---------------------- 同步状态文案 / 手机底栏 ---------------------- */

export type SyncPhase = "" | "scan" | "push" | "pull";

export type SpeedSample = { t: number; bytes: number };

/** 速率：≥1MB/s 用 MB/s，≥1KB/s 用 KB/s；无效则空串（不要显示假数字） */
export function formatSpeed(bytesPerSec: number): string {
	if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "";
	if (bytesPerSec >= 1048576) return (bytesPerSec / 1048576).toFixed(1) + "MB/s";
	if (bytesPerSec >= 1024) return Math.round(bytesPerSec / 1024) + "KB/s";
	return Math.round(bytesPerSec) + "B/s";
}

/** 0.11.7：速率统计窗口从 2 秒放宽到 10 秒，样本保留 15 秒 */
export const SPEED_WINDOW_MS = 10000;
export const SPEED_KEEP_MS = 15000;

/**
 * 用最近 windowMs 内的字节样本估速。样本不足（窗口内没有前进）返回 null。
 */
export function computeSpeedBps(
	samples: SpeedSample[],
	now = Date.now(),
	windowMs = SPEED_WINDOW_MS
): number | null {
	if (!samples.length) return null;
	const cutoff = now - windowMs;
	let first = samples[0];
	for (const s of samples) {
		if (s.t >= cutoff) {
			first = s;
			break;
		}
		first = s;
	}
	const last = samples[samples.length - 1];
	const dt = last.t - first.t;
	const db = last.bytes - first.bytes;
	if (dt < 200 || db <= 0) return null;
	return (db * 1000) / dt;
}

export function pushSpeedSample(
	samples: SpeedSample[],
	bytes: number,
	now = Date.now(),
	keepMs = SPEED_KEEP_MS
): SpeedSample[] {
	const last = samples[samples.length - 1];
	if (last && last.bytes === bytes && now - last.t < 200) return samples;
	const next = samples.concat([{ t: now, bytes }]);
	const cutoff = now - keepMs;
	let i = 0;
	while (i < next.length - 1 && next[i].t < cutoff) i++;
	return i ? next.slice(i) : next;
}

/** 「同步中 · 下载 已同步 12 / 待同步 3 · 120KB/s」；无速率时不加速率段 */
export function formatProgressStatus(opts: {
	phase: SyncPhase;
	done: number;
	total: number;
	speedBps?: number | null;
}): string {
	if (!opts.phase) return "";
	const label = opts.phase === "push" ? "上传" : opts.phase === "scan" ? "扫描" : "下载";
	const left = Math.max(0, opts.total - opts.done);
	let text = `同步中 · ${label} 已同步 ${opts.done} / 待同步 ${left}`;
	const sp = opts.speedBps != null ? formatSpeed(opts.speedBps) : "";
	if (sp) text += ` · ${sp}`;
	return text;
}

/** 手机底栏紧凑进度的一段：阶段图标 / 已同步 / 待同步 / 网速 */
export type CompactProgressKind = "pull" | "push" | "scan" | "done" | "pending" | "speed";
export type CompactProgressPart = { kind: CompactProgressKind; text: string };

export const COMPACT_PROGRESS_SEG_CLASS = "cms-explorer-seg";

/**
 * 手机/iPad 底栏的紧凑进度：「↓ ✓35 ○76 120KB/s」。
 * - 去掉「同步中」
 * - 下载 ↓（蓝）、上传 ↑（绿）、扫描保留简短文字「扫描」（中性黄）
 * - 已同步 → ✓N，待同步 → ○N（N = total - done）
 * - 没有速率（speedBps 为 null/无效）或扫描阶段时不加网速段
 * 每段一个子元素，方便单独上色。phase 为空返回空数组。
 */
export function compactProgressParts(opts: {
	phase: SyncPhase;
	done: number;
	total: number;
	speedBps?: number | null;
}): CompactProgressPart[] {
	if (!opts.phase) return [];
	const parts: CompactProgressPart[] = [];
	if (opts.phase === "push") parts.push({ kind: "push", text: "↑" });
	else if (opts.phase === "scan") parts.push({ kind: "scan", text: "扫描" });
	else parts.push({ kind: "pull", text: "↓" });
	const done = Math.max(0, opts.done || 0);
	const left = Math.max(0, (opts.total || 0) - done);
	parts.push({ kind: "done", text: "✓" + done });
	parts.push({ kind: "pending", text: "○" + left });
	if (opts.phase !== "scan" && opts.speedBps != null) {
		const sp = formatSpeed(opts.speedBps);
		if (sp) parts.push({ kind: "speed", text: sp });
	}
	return parts;
}

/** 紧凑进度的纯文本形式（无障碍标签、测试用）：「↓ ✓35 ○76 120KB/s」 */
export function compactProgressText(parts: CompactProgressPart[]): string {
	return parts.map((p) => p.text).join(" ");
}

function clearChildren(el: any): void {
	if (!el) return;
	if (typeof el.empty === "function") {
		el.empty();
		return;
	}
	if (typeof el.replaceChildren === "function") {
		el.replaceChildren();
		return;
	}
	while (el.firstChild && typeof el.removeChild === "function") el.removeChild(el.firstChild);
	el.textContent = "";
}

function setPlainText(el: any, text: string): void {
	if (typeof el.setText === "function") el.setText(text);
	else el.textContent = text;
}

/**
 * 把手机底栏状态节点写成纯文本或紧凑分段。
 * 只用 createEl("span") / createElement("span") 建子节点，不注入 HTML 字符串。
 * ariaLabel：紧凑模式下给读屏用的完整说法（原来的长句）。
 */
export function renderExplorerStatusContent(
	el: any,
	content: { text: string; parts?: CompactProgressPart[] | null; ariaLabel?: string }
): void {
	if (!el) return;
	const parts = content.parts && content.parts.length ? content.parts : null;
	clearChildren(el);
	if (parts) {
		const doc = el.ownerDocument || (typeof document !== "undefined" ? document : null);
		for (const p of parts) {
			const cls = COMPACT_PROGRESS_SEG_CLASS + " is-" + p.kind;
			let span: any = null;
			if (typeof el.createEl === "function") {
				span = el.createEl("span", { cls, text: p.text });
			}
			if (!span && doc?.createElement) {
				span = doc.createElement("span");
				span.className = cls;
				span.textContent = p.text;
				el.appendChild?.(span);
			}
			if (span) {
				// createEl 不支持 text 选项时兜底
				if (p.text && !span.textContent) span.textContent = p.text;
				if (span.className != null && !String(span.className).includes(COMPACT_PROGRESS_SEG_CLASS)) {
					span.className = (span.className ? span.className + " " : "") + cls;
				}
			}
		}
		el.classList?.add?.("is-compact");
	} else {
		setPlainText(el, content.text);
		el.classList?.remove?.("is-compact");
	}
	try {
		const label = content.ariaLabel ?? (parts ? compactProgressText(parts) : content.text);
		if (label) el.setAttribute?.("aria-label", label);
		else el.removeAttribute?.("aria-label");
	} catch {
		/* 忽略 */
	}
}

/** 失败原因压成底栏短句，去掉换行和过长尾巴 */
export function shortFailReason(msg: string, max = 40): string {
	const one = String(msg || "同步失败")
		.replace(/\s+/g, " ")
		.trim();
	if (one.length <= max) return one;
	return one.slice(0, max - 1) + "…";
}

/** Obsidian 手机左侧抽屉：文件数显示在 .workspace-drawer-header-info 里 */
export const EXPLORER_COUNT_HOST_SELECTOR = ".workspace-drawer-header-info";
export const EXPLORER_SYNC_STATUS_CLASS = "cms-explorer-sync-status";

type QueryRoot = {
	querySelector?(sel: string): any;
	querySelectorAll?(sel: string): ArrayLike<any>;
};

/** 找手机抽屉里显示「N 个文件，M 个文件夹」的容器；桌面通常没有 */
export function findExplorerCountHost(root: QueryRoot | null | undefined): any | null {
	if (!root?.querySelector) return null;
	try {
		return root.querySelector(EXPLORER_COUNT_HOST_SELECTOR) ?? null;
	} catch {
		return null;
	}
}

/**
 * 在 count host 里插入/复用同步状态节点，不改原来的文件数文字。
 * host 被 Obsidian 重建后调用方再调一次即可补回。
 */
export function ensureExplorerSyncStatusEl(host: any, className = EXPLORER_SYNC_STATUS_CLASS): any | null {
	if (!host) return null;
	try {
		const existing =
			typeof host.querySelector === "function"
				? host.querySelector(":scope > ." + className) || host.querySelector("." + className)
				: null;
		if (existing) return existing;
		const doc = host.ownerDocument || (typeof document !== "undefined" ? document : null);
		const el =
			host.createDiv?.({ cls: className }) ||
			(doc ? doc.createElement("div") : null);
		if (!el) return null;
		if (!el.classList?.contains?.(className)) {
			if (el.className != null) el.className = (el.className ? el.className + " " : "") + className;
			else el.classList?.add?.(className);
		}
		if (!el.parentNode) host.appendChild?.(el);
		return el;
	} catch {
		return null;
	}
}

/* ---------------------- 同步列表（1.1.0） ---------------------- */

export type PendingSyncKind =
	| "failed"
	| "rename"
	| "upload"
	| "delete"
	| "folder-delete"
	| "folder-create"
	| "download";

export interface FileProgressView {
	action: "download" | "upload";
	done: number;
	total: number;
	percent: number;
}

export interface PendingSyncItem {
	path: string;
	kind: PendingSyncKind;
	label: string;
	/** 重命名来源 / 失败原因 / 远端动作说明 */
	detail?: string;
	size?: number;
	/** 1.1.9：该文件正在下载/上传时的实时进度（0-100） */
	progress?: FileProgressView;
}

export interface SyncedSyncItem {
	path: string;
	size?: number;
	mtime?: number;
	syncedAt?: number;
}

export interface SyncedFileRec {
	hash?: string;
	size?: number;
	mtime?: number;
	syncedAt?: number;
}

export interface PendingSyncInput {
	dirty?: Iterable<string>;
	dirtyDeleted?: Iterable<string>;
	renames?: { from: string; to: string }[];
	folderDirty?: Iterable<string>;
	folders?: Record<string, true> | Set<string>;
	deferred?: Iterable<any>;
	remoteEntries?: any[];
	failedPaths?: Iterable<string>;
	failedReasons?: Record<string, string>;
	/** 排除项/冲突副本/本地备份/留本地：永不进待同步 */
	isUnpushable?: (path: string) => boolean;
	isExcluded?: (path: string) => boolean;
}

const PENDING_RANK: Record<PendingSyncKind, number> = {
	failed: 0,
	rename: 1,
	upload: 2,
	delete: 3,
	"folder-delete": 4,
	"folder-create": 5,
	download: 6,
};

function pendingLabel(kind: PendingSyncKind, prevKind?: PendingSyncKind): string {
	switch (kind) {
		case "failed":
			if (prevKind === "download") return "下载失败";
			if (prevKind === "delete" || prevKind === "folder-delete") return "删除失败";
			return "上传失败";
		case "rename":
			return "待重命名";
		case "upload":
			return "待上传";
		case "delete":
			return "待删除";
		case "folder-delete":
			return "待删除目录";
		case "folder-create":
			return "待新建目录";
		case "download":
			return "待下载";
	}
}

/**
 * 把本地同步队列和云端待拉取条目合并成「待同步」清单：
 * 同一路径只出一行，按 失败 > 重命名 > 上传 > 删除 > 目录 > 下载 取优先级。
 */
export function buildPendingSyncItems(input: PendingSyncInput): PendingSyncItem[] {
	const map = new Map<string, PendingSyncItem>();
	const skip = (p: string) => Boolean(input.isExcluded?.(p));
	const folderHas = (p: string): boolean => {
		const f: any = input.folders;
		if (!f) return false;
		if (typeof f.has === "function") return f.has(p);
		return Boolean(f[p]);
	};
	const put = (path: string, kind: PendingSyncKind, detail?: string, size?: number) => {
		if (!path || skip(path)) return;
		const prev = map.get(path);
		if (prev && PENDING_RANK[prev.kind] < PENDING_RANK[kind]) return;
		const label = pendingLabel(kind, prev?.kind);
		const item: PendingSyncItem = { path, kind, label };
		if (detail) item.detail = detail;
		else if (prev?.detail) item.detail = prev.detail;
		if (typeof size === "number" && Number.isFinite(size) && size > 0) item.size = size;
		else if (prev?.size) item.size = prev.size;
		map.set(path, item);
	};

	const renamedFrom = new Set<string>();
	const renamedTo = new Set<string>();
	for (const r of input.renames ?? []) {
		if (!r?.from || !r?.to) continue;
		renamedFrom.add(r.from);
		renamedTo.add(r.to);
		put(r.to, "rename", `原路径：${r.from}`);
	}
	for (const p of input.dirty ?? []) {
		if (input.isUnpushable?.(p)) continue;
		if (renamedTo.has(p)) continue;
		put(String(p), "upload");
	}
	for (const p of input.dirtyDeleted ?? []) {
		if (renamedFrom.has(p)) continue;
		if (folderHas(p)) put(String(p), "folder-delete");
		else put(String(p), "delete");
	}
	for (const p of input.folderDirty ?? []) put(String(p), "folder-create");
	for (const e of input.deferred ?? []) {
		const p = String(e?.path ?? "");
		if (!p || e?.dir) continue;
		const detail = e?.deleted ? "远端已删除" : "";
		put(p, "download", detail || undefined, Number(e?.size) || undefined);
	}
	for (const e of input.remoteEntries ?? []) {
		const p = String(e?.path ?? "");
		if (!p || e?.dir) continue;
		const detail = e?.deleted ? "远端已删除" : "";
		put(p, "download", detail || undefined, Number(e?.size) || undefined);
	}
	for (const p of input.failedPaths ?? []) {
		if (!p || skip(p)) continue;
		const prev = map.get(p);
		if (prev) {
			put(p, "failed", input.failedReasons?.[p] || prev.detail);
		} else if (!input.isUnpushable?.(p)) {
			put(p, "failed", input.failedReasons?.[p]);
		}
	}

	return Array.from(map.values()).sort((a, b) => {
		const r = PENDING_RANK[a.kind] - PENDING_RANK[b.kind];
		if (r !== 0) return r;
		// 1.1.8：按路径正序排列，和同步处理顺序一致，条目从列表顶部依次往下消失
		return a.path.localeCompare(b.path, "zh-Hans-CN");
	});
}

/**
 * 「已同步」= files 索引里、不在待同步队列里的文件。
 * 搜索后按最近同步时间倒序（老记录没有 syncedAt 时退回 mtime），再按路径。
 */
export function buildSyncedSyncItems(
	files: Record<string, SyncedFileRec>,
	pendingPaths: Iterable<string>,
	query = "",
	offset = 0,
	limit = 100
): { items: SyncedSyncItem[]; total: number } {
	const pending = pendingPaths instanceof Set ? pendingPaths : new Set(pendingPaths);
	const q = String(query || "").trim().toLowerCase();
	const all: SyncedSyncItem[] = [];
	for (const p of Object.keys(files)) {
		if (pending.has(p)) continue;
		if (q && !p.toLowerCase().includes(q)) continue;
		const rec = files[p] || {};
		const item: SyncedSyncItem = { path: p };
		if (typeof rec.size === "number") item.size = rec.size;
		if (typeof rec.mtime === "number") item.mtime = rec.mtime;
		if (typeof rec.syncedAt === "number") item.syncedAt = rec.syncedAt;
		all.push(item);
	}
	all.sort((a, b) => {
		const ta = Number(a.syncedAt || 0);
		const tb = Number(b.syncedAt || 0);
		if (tb !== ta) return tb - ta;
		const ma = Number(a.mtime || 0);
		const mb = Number(b.mtime || 0);
		if (mb !== ma) return mb - ma;
		return a.path.localeCompare(b.path, "zh-Hans-CN");
	});
	const start = Math.max(0, Math.floor(Number(offset) || 0));
	const cap = Math.max(0, Math.floor(Number(limit) || 0));
	return { items: cap > 0 ? all.slice(start, start + cap) : [], total: all.length };
}
