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
