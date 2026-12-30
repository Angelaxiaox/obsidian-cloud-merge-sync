import type CloudMergeSync from "../cloud-merge-sync";
import { Notice } from "obsidian";
import {
	EMPTY_QUEUED_SYNC,
	isLightSyncTrigger,
	isSoftWatchError,
	isSoftWatchHttpStatus,
	nextFullBackoffMs,
	queueSyncRequest,
	queuedRerunArgs,
	shouldRunFull,
	shortFailReason,
	type QueuedSync,
} from "../sync-logic";
import { SUPERSEDED, sleep } from "../types";
import { ops } from "./ops";

export function restartTimer(plugin: CloudMergeSync) {
	ops.stopTimer(plugin);
	if (plugin.settings.paused) return;
	const mins = plugin.sched.watchDegraded ? 5 : Number(plugin.settings.autoSyncMinutes);
	if (!mins || mins <= 0) return;
	plugin.sched.timer = globalThis.setInterval(() => {
		if ((plugin as any).unloaded) return;
		// 心跳只跑增量（A8）：拉 since=lastRev + 推队列，不做全量扫描。
		// 每日全量到期由 sync 入口的“每日到期”检查分派（D1）。legacy 模式保留旧全量行为。
		if (!plugin.run.syncing) void ops.sync(plugin, false, plugin.settings.schedulerMode !== "legacy", true, "timer");
	}, mins * 60 * 1000);
	plugin.registerInterval(plugin.sched.timer);
}

export function stopTimer(plugin: CloudMergeSync) {
	if (plugin.sched.timer !== null) {
		globalThis.clearInterval(plugin.sched.timer);
		plugin.sched.timer = null;
	}
}

export function startWatch(plugin: CloudMergeSync) : void {
	ops.stopWatch(plugin);
	if (!plugin.settings.realtime || !plugin.settings.serverUrl || plugin.settings.paused) return;
	// 只读闸门期间不挂 watch：since 停在高位会让服务端每次立即返回 changed，忙循环（D2）
	if (plugin.sched.readOnlyGate) return;
	plugin.sched.watchStopped = false;
	const gen = ++plugin.sched.watchGen;
	void ops.watchLoop(plugin, gen);
}

export function stopWatch(plugin: CloudMergeSync) : void {
	plugin.sched.watchStopped = true;
	plugin.sched.watchGen++;
	if (plugin.sched.watchTimer !== null) {
		globalThis.clearTimeout(plugin.sched.watchTimer);
		plugin.sched.watchTimer = null;
	}
}

export function watchBackoff(plugin: CloudMergeSync) : boolean {
	plugin.sched.watchFailures++;
	if (plugin.sched.watchFailures >= 3) {
		plugin.sched.watchDegraded = true;
		ops.stopWatch(plugin);
		ops.restartTimer(plugin);
		ops.setStatus(plugin, "云同步 · 实时降级，每 5 分钟检查");
		new Notice("实时同步连续失败，已降级为每 5 分钟检查；恢复后自动回到实时", 8000);
		return false;
	}
	return true;
}

export async function watchLoop(plugin: CloudMergeSync, gen: number) : Promise<void> {
	const alive = () => !(plugin as any).unloaded && !plugin.sched.watchStopped && gen === plugin.sched.watchGen;
	while (alive()) {
		let changed = false;
		try {
			const res = await ops.req(plugin, 
				{
					url: ops.url(plugin, 
						`/v1/watch?vault=${encodeURIComponent(plugin.settings.vaultId)}` +
							`&since=${plugin.settings.lastRev}&timeout=25`
					),
					method: "GET",
					headers: ops.headers(plugin),
					throw: false,
				},
				35000
			);
			if (!alive()) return;
			if (res.status === 200) {
				plugin.sched.watchFailures = 0;
				const rev = Number(res.json?.rev);
				if (rev > 0) plugin.sched.lastKnownServerRev = rev;
			}
			if (res.status === 200 && res.json?.changed) {
				changed = true;
				if (plugin.run.syncing) ops.enqueueSync(plugin, false, true, "watch");
				// watch 只拉增量＋有 dirty 才推，quiet 不弹成功通知（D9/I12）
				else await ops.sync(plugin, false, true, true, "watch");
			} else if (res.status === 401 || res.status === 403) {
				// 令牌被吊销/填错：长轮询没有意义，停掉并明确告诉用户，不要静默失效
				ops.stopWatch(plugin);
				ops.setStatus(plugin, "云同步 · 令牌失效");
				new Notice("同步令牌已失效（401/403），实时同步已停止；请到插件设置更新令牌", 12000);
				return;
			} else if (isSoftWatchHttpStatus(res.status)) {
				// nginx 499 / 408：iOS 进后台或代理掐断长轮询，不是服务端故障
				await sleep(1200);
				continue;
			} else if (res.status >= 400) {
				if (!ops.watchBackoff(plugin)) return;
				await sleep(10000);
				continue;
			}
		} catch (e) {
			// 网络断开/服务端重启：等 10 秒再挂，不要刷屏；连续失败降级为定时轮询
			if (!alive()) return;
			if (isSoftWatchError(String((e as any)?.message ?? e))) {
				await sleep(1200);
				continue;
			}
			if (!ops.watchBackoff(plugin)) return;
			await sleep(10000);
			continue;
		}
		if (!alive()) return;
		// 变化处理完/超时返回后稍等一下；失败时退到 15 秒，避免 lastRev 没动时打成忙循环
		await sleep(changed ? (plugin.sched.failCount > 0 ? 15000 : 3000) : 1200);
	}
}

export function cancelSync(plugin: CloudMergeSync) : void {
	if (!plugin.run.syncing) return;
	plugin.run.cancelRequested = true;
	plugin.run.cancelToken = plugin.run.currentToken;
	plugin.run.token++;
	ops.resetQueuedSync(plugin);
	plugin.status.progressNotice = null;
	plugin.status.progressTextEl = null;
	ops.setStatus(plugin, "云同步 · 正在取消…");
}

export function connectionKey(plugin: CloudMergeSync) : string {
	return `${String(plugin.settings.serverUrl || "").replace(/\/+$/, "")}\n${plugin.settings.vaultId}`;
}

export async function ensureConnectionState(plugin: CloudMergeSync) : Promise<void> {
	const key = ops.connectionKey(plugin);
	if (!plugin.settings.connKey) {
		plugin.settings.connKey = key;
		// 从没有 connKey 的旧版升级上来：先做一次安全对账，
		// 避免升级后、首次同步前换了服务器/仓库却仍沿用旧 lastRev。
		if (plugin.settings.lastRev > 0) {
			plugin.settings.lastRev = 0;
			plugin.settings.lastFullRescan = 0;
			plugin.sched.fullRescan = true;
			plugin.sched.pendingFullReconcile = true;
			await ops.persist(plugin);
			new Notice("首次启用连接校验，已重置同步游标并全量对账一次", 8000);
		}
		return;
	}
	if (plugin.settings.connKey === key) return;
	plugin.settings.connKey = key;
	plugin.index.files = {};
	plugin.index.folders = {};
	plugin.conflict.records = [];
	plugin.queue.dirty.clear();
	plugin.queue.dirtyDeleted.clear();
	plugin.queue.renames = [];
	plugin.run.deferred.clear();
	plugin.run.skippedEntries = [];
	plugin.run.pullFailed.clear();
	plugin.queue.remoteDeletedDirs.clear();
	plugin.failures.failedPaths.clear();
	plugin.list.failedReasons = {};
	plugin.list.remoteEntries = [];
	plugin.list.pullEntries = [];
	plugin.list.pendingSnapshot = [];
	plugin.list.hideUnverifiedDirty = false;
	plugin.list.remoteCheckedAt = 0;
	plugin.list.remoteError = "";
	plugin.run.fileProgress.clear();
	plugin.queue.folderDirty.clear();
	plugin.queue.pendingInferredDeletes.clear();
	plugin.queue.heldLocal.clear();
	plugin.sched.baselineOrphansPending = false;
	plugin.sched.lastFullManifestLive.clear();
	plugin.sched.readOnlyGate = "";
	plugin.sched.vaultEpoch = "";
	plugin.sched.pendingEpoch = "";
	plugin.settings.lastRev = 0;
	plugin.settings.lastFullRescan = 0;
	plugin.sched.fullRescan = true;
	plugin.sched.pendingFullReconcile = true;
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
	ops.refreshConflictBadge(plugin);
	new Notice("服务器或仓库已变更，已重置同步索引；本轮会全量拉取", 8000);
}

export async function setReadOnlyGate(plugin: CloudMergeSync, reason: string, serverEpoch = "") : Promise<void> {
	if (plugin.sched.readOnlyGate === reason) return;
	plugin.sched.readOnlyGate = reason;
	plugin.sched.pendingEpoch = serverEpoch;
	plugin.sched.pendingFullReconcile = true;
	ops.stopWatch(plugin);
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
	ops.setStatus(plugin, "云同步 · 需确认");
	const why =
		reason === "epoch"
			? "服务器仓库被重建（换库）"
			: reason === "rollback"
			? "服务器版本回退"
			: "离线过久，部分删除记录已过期";
	new Notice(
		`同步保护：${why}。确认前不会推送或删除。请运行命令「确认并重建同步基线」或在设置里点按钮恢复。`,
		15000
	);
}

export async function confirmRebuildBaseline(plugin: CloudMergeSync) : Promise<void> {
	if (!plugin.sched.readOnlyGate) {
		new Notice("当前没有待确认的同步保护");
		return;
	}
	if (plugin.sched.pendingEpoch) plugin.sched.vaultEpoch = plugin.sched.pendingEpoch;
	plugin.sched.readOnlyGate = "";
	plugin.sched.pendingEpoch = "";
	plugin.settings.lastRev = 0;
	plugin.sched.pendingFullReconcile = true;
	plugin.sched.baselineOrphansPending = true;
	plugin.sched.lastFullManifestLive.clear();
	plugin.run.deferred.clear();
	plugin.run.pullFailed.clear();
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
	ops.startWatch(plugin);
	void ops.sync(plugin, true, false, false, "manual");
}

export function enqueueSync(plugin: CloudMergeSync, manual: boolean, quiet: boolean, trigger: string) : void {
	const next = queueSyncRequest(ops.queuedSyncSnapshot(plugin), { manual, quiet, trigger });
	plugin.run.pendingSync = next.pending;
	plugin.run.pendingManual = next.manual;
	plugin.run.pendingQuiet = next.quiet;
	plugin.run.pendingTrigger = next.trigger;
}

export function queuedSyncSnapshot(plugin: CloudMergeSync) : QueuedSync {
	return {
		pending: plugin.run.pendingSync,
		manual: plugin.run.pendingManual,
		quiet: plugin.run.pendingQuiet,
		trigger: plugin.run.pendingTrigger,
	};
}

export function resetQueuedSync(plugin: CloudMergeSync) : void {
	plugin.run.pendingSync = EMPTY_QUEUED_SYNC.pending;
	plugin.run.pendingManual = EMPTY_QUEUED_SYNC.manual;
	plugin.run.pendingQuiet = EMPTY_QUEUED_SYNC.quiet;
	plugin.run.pendingTrigger = EMPTY_QUEUED_SYNC.trigger;
}

export function scheduleQueuedRerun(plugin: CloudMergeSync) : void {
	const args = queuedRerunArgs(ops.queuedSyncSnapshot(plugin));
	ops.resetQueuedSync(plugin);
	if (plugin.run.pendingTimer !== null) globalThis.clearTimeout(plugin.run.pendingTimer);
	plugin.run.pendingTimer = globalThis.setTimeout(() => {
		plugin.run.pendingTimer = null;
		if ((plugin as any).unloaded) return;
		void ops.sync(plugin, args.manual, args.incremental, args.quiet, args.trigger);
	}, 1500);
}

export function gateReason(plugin: CloudMergeSync) : string {
	return plugin.sched.readOnlyGate;
}

export async function sync(plugin: CloudMergeSync, manual: boolean, incremental = false, quiet = false, trigger = "") : Promise<void> {
	if ((plugin as any).unloaded) return;
	// 只读闸门：用户确认前不同步（D2）；watch 已停，这里兜住定时器/编辑等入口
	if (plugin.sched.readOnlyGate) {
		ops.setStatus(plugin, "云同步 · 需确认");
		if (manual) new Notice("同步保护中：请先运行「确认并重建同步基线」", 8000);
		return;
	}
	if (plugin.settings.paused && !manual) return;
	if (plugin.run.syncing) {
		ops.enqueueSync(plugin, manual, quiet, trigger || (manual ? "manual" : ""));
		if (manual) new Notice("正在同步中，完成后再跑一轮");
		return;
	}
	if (!plugin.settings.serverUrl) {
		if (manual) new Notice("先到插件设置里填服务器地址");
		return;
	}
	plugin.run.cancelRequested = false;
	// 服务器/仓库换了：先清游标和索引，再走首轮全量拉取
	await ops.ensureConnectionState(plugin);
	if ((plugin as any).unloaded) return;
	// ensureConnectionState 里可能有 await：两个“立即同步”同时进来时，后到的排队
	if (plugin.run.syncing) {
		ops.enqueueSync(plugin, manual, quiet, trigger || (manual ? "manual" : ""));
		if (manual) new Notice("正在同步中，完成后再跑一轮");
		return;
	}
	// 取消恰好发生在 ensure 期间：别再启动这一轮
	if (plugin.run.cancelRequested) {
		plugin.run.cancelRequested = false;
		if (manual) new Notice("已取消本轮同步", 4000);
		return;
	}
	// 每日全量到期检查（D1）：只在启动/前台/心跳/网络恢复这类触发器上检查，
	// watch/编辑触发不得升级为全量（I1）。到期以“每日到期”名义分派 FULL。
	const legacy = plugin.settings.schedulerMode === "legacy";
	if (
		!legacy &&
		!plugin.sched.fullRescan &&
		!plugin.sched.pendingFullReconcile &&
		plugin.settings.lastRev > 0 &&
		!isLightSyncTrigger(trigger)
	) {
		const hours = Number(plugin.settings.fullReconcileHours ?? 24) || 24;
		const last = plugin.sched.lastFullReconcile || Number(plugin.settings.lastFullRescan ?? 0);
		// 时钟回拨保护：now < last 视为到期一次，执行后钳制（8.10）
		if (Date.now() - last > hours * 3600 * 1000 || Date.now() < last) {
			plugin.sched.pendingFullReconcile = true;
			void ops.persistQueue(plugin);
		}
	}
	// legacy 回滚模式：保留旧的 7 天全量重扫
	if (
		legacy &&
		!plugin.sched.fullRescan &&
		plugin.settings.lastRev > 0 &&
		Date.now() - Number(plugin.settings.lastFullRescan ?? 0) > 7 * 24 * 3600 * 1000
	) {
		plugin.sched.fullRescan = true;
	}
	// FULL 只能由手动全量、每日到期（pending）、版本/连接变化（fullRescan）、首次同步触发；
	// watch/编辑即使有 pending/fullRescan 也只跑增量，pending 留给下一个合法触发器。
	// 全量刚失败或服务端只超前一小段时，先增量把游标推上去（否则 iOS 会卡在 since=0）。
	const fullDecision = shouldRunFull({
		manual,
		trigger,
		lastRev: plugin.settings.lastRev,
		fullRescan: plugin.sched.fullRescan,
		pendingFullReconcile: plugin.sched.pendingFullReconcile,
		legacy,
		incremental,
		knownServerRev: plugin.sched.lastKnownServerRev,
		lastFullFailAt: plugin.sched.lastFullFailAt,
		fullBackoffMs: plugin.sched.fullBackoffMs,
	});
	const runFull = fullDecision.runFull;
	if (
		!runFull &&
		(plugin.sched.fullRescan || plugin.sched.pendingFullReconcile) &&
		(fullDecision.reason === "full-backoff" || fullDecision.reason === "small-gap")
	) {
		console.warn("[cloud-merge-sync] 推迟全量对账，本轮改增量：", fullDecision.reason);
	}
	plugin.run.syncing = true;
	plugin.sched.lastTick = Date.now();
	ops.clearRetry(plugin);
	const token = ++plugin.run.token;
	plugin.run.currentToken = token;
	plugin.run.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0, hashCalls: 0, hashedBytes: 0, sweepMs: 0, manifestEntries: 0, trigger: "", mode: "" };
	plugin.run.stats.trigger = trigger || (manual ? "manual" : incremental ? "incremental" : "auto");
	plugin.run.stats.mode = runFull ? "full" : "incremental";
	plugin.failures.failedPaths.clear();
	plugin.list.failedReasons = {};
	plugin.list.remoteEntries = [];
	plugin.list.pullEntries = [];
	plugin.list.remoteError = "";
	plugin.list.hideUnverifiedDirty = true;
	plugin.run.fileProgress.clear();
	plugin.run.skippedEntries = [];
	plugin.run.pullFailed.clear();
	plugin.run.issues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] };
	plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
	plugin.status.speedSamples = [];
	plugin.status.lastSpeedBps = null;
	plugin.run.transferBytes = 0;
	plugin.run.backgroundPaused = false;
	ops.setStatus(plugin, "云同步 · 同步中…");
	// 0.11.5：不再弹同步进度浮窗（手动/自动都不弹），进度只写状态栏和手机文件数底栏
	plugin.status.progressNotice = null;
	plugin.status.progressTextEl = null;
	let ok = false;
	// 记录本轮是否正处于拉取调用中 / 是否已经有拉取成功过：
	// 只有拉取失败才保留 pendingSnapshot；推送阶段失败不能把旧快照当成待下载。
	let pullActive = false;
	let pullOk = false;
	const runPull = async (forceFull = false): Promise<boolean> => {
		pullActive = true;
		try {
			const pulled = await ops.pullChanges(plugin, forceFull);
			pullActive = false;
			if (pulled) {
				pullOk = true;
			} else if (plugin.list.pullEntries.length || plugin.run.skippedEntries.length || plugin.run.pullFailed.size) {
				// 首次同步拿到的文件里有失败项：虽没抛异常，但也是拉取未完成，保留失败项快照
				pullActive = true;
			}
			return pulled;
		} catch (e) {
			pullActive = true;
			throw e;
		}
	};
	try {
		if (runFull) {
			// 首次同步必须先拉一遍建立基线，否则每个文件都会因为 base 为空被当成并发新建，
			// 服务端会给你刷出一堆冲突副本。排除项变更后的全量重扫也走同样流程，
			// 但用的是 fullRescan 这个内存标志，不会把 lastRev 清零、误触“首次同步”分支。
			plugin.sched.lastFullAttempt = Date.now();
			void ops.persistQueue(plugin);
			const first = plugin.settings.lastRev === 0;
			// 首轮拉取有任何一个文件失败都不能继续上传：
			// 手机端文件索引没加载完时，继续上传会把“本地没看到”误判成“用户删了”，
			// 从而把云端文件批量删掉。
			const pulled = await runPull(plugin.sched.fullRescan);
			if (!pulled) {
				if (plugin.sched.readOnlyGate) throw new Error(SUPERSEDED); // 闸门已提示，静默退出
				throw new Error(
					`${first ? "首次同步" : "全量重扫"}拉取未完成，已中止上传，避免把云端文件误判为本地删除；稍后会自动重试`
				);
			}
			await ops.persist(plugin);
			await ops.pushChanges(plugin, false);
			// 首轮是“先拉基线再推”，推完必须再拉一次把 lastRev 前移，
			// 否则下一轮仍会被当成首次同步，先拉旧清单把刚改名的旧路径又建回来。
			await runPull();
			await ops.persist(plugin);
			plugin.sched.fullRescan = false;
			plugin.settings.lastFullRescan = Date.now();
			// 全部成功才更新 lastFullReconcile、清 pending（I5）
			plugin.sched.lastFullReconcile = Date.now();
			plugin.sched.pendingFullReconcile = false;
			plugin.queue.pendingInferredDeletes.clear();
			plugin.sched.fullFailStreak = 0;
			plugin.sched.lastFullFailAt = 0;
			plugin.sched.fullBackoffMs = 0;
			await ops.persistQueue(plugin);
		} else {
			// 增量常态（A8）：元数据 sweep 补记外部改动 → 先拉后推 → 再拉吸收合并结果。
			// 不读文件内容、不做目录树 IO、不做推断删除。
			ops.statSweep(plugin);
			const pulled = await runPull();
			if (!pulled) {
				if (plugin.sched.readOnlyGate) throw new Error(SUPERSEDED);
				throw new Error("拉取未完成，已中止上传，避免在旧 base 上盲目合并；稍后会自动重试");
			}
			await ops.persist(plugin);
			await ops.pushDirty(plugin);
			// 推送后必须再拉一次：服务端可能刚生成了合并结果或冲突副本。
			await runPull();
			await ops.persist(plugin);
		}
		plugin.settings.lastSync = Date.now();
		plugin.list.remoteEntries = [];
		plugin.list.pullEntries = [];
		plugin.list.pendingSnapshot = [];
		plugin.list.hideUnverifiedDirty = false;
		plugin.run.fileProgress.clear();
		plugin.list.remoteCheckedAt = 0;
		plugin.list.remoteError = "";
		await ops.persist(plugin);
		plugin.sched.failCount = 0;
		ok = true;
		const s = plugin.run.stats;
		const issues = ops.issueSummary(plugin);
		let msg =
			`上传 ${s.push}｜下载 ${s.pull}｜删除 ${s.del}` +
			(s.dirs ? `｜目录 ${s.dirs}` : "") +
			(s.conflict ? `｜冲突 ${s.conflict}` : "") +
			(s.moved ? `｜重命名 ${s.moved}` : "") +
			(s.skipped ? `｜跳过 ${s.skipped}` : "") +
			(s.kept ? `｜保留本地 ${s.kept}` : "") +
			(s.failed ? `｜失败 ${s.failed}` : "");
		if (s.failed && plugin.failures.failedPaths.size) {
			const sample = Array.from(plugin.failures.failedPaths).slice(0, 3);
			msg += `；失败示例：${sample.join("、")}${plugin.failures.failedPaths.size > 3 ? "…" : ""}`;
		}
		if (issues) msg += `｜${issues}`;
		ops.recordLog(plugin, s.failed === 0, msg);
		plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
		plugin.status.speedSamples = [];
		plugin.status.lastSpeedBps = null;
		ops.refreshConflictBadge(plugin);
		// 0.11.5：同步结果/部分失败不再弹窗，汇总只写进日志和底栏（状态栏 + 手机文件数旁）
		ops.setStatus(plugin, ops.syncResultStatus(plugin, s, issues));
		// manual 策略下，手动同步结束直接打开冲突列表；自动同步发现新冲突时提示一次，
		// 不再只亮角标让用户完全不知道发生了什么。
		if (manual && plugin.settings.conflictPolicy === "manual" && plugin.conflict.records.length > 0) {
			ops.showConflicts(plugin);
		} else if (
			!manual &&
			plugin.settings.conflictPolicy === "manual" &&
			plugin.conflict.records.length > plugin.conflict.noticeCount
		) {
			new Notice(
				`有 ${plugin.conflict.records.length} 个未处理冲突，打开命令面板「查看未处理的冲突」处理`,
				8000
			);
		}
		plugin.conflict.noticeCount = plugin.conflict.records.length;
	} catch (e: any) {
		const msg = String(e?.message ?? e);
		// 这一轮已经被新一轮接管（多半是后台回来强行续传），静默退出
		if (msg === SUPERSEDED || (plugin as any).unloaded) return;
		console.error("[cloud-merge-sync]", e);
		// 先把这一轮已经成功的进度落盘，重试时不用从头再来
		try {
			await ops.persist(plugin);
		} catch {
			/* 落盘失败不掩盖原始错误 */
		}
		// 1.1.9：拉取中断时保留真实剩余待下载项（含本轮已跳过/失败的项），
		// 避免失败回到待机后把 5000+ 条未核对 dirty 当成待同步。
		// 推送阶段失败时不要动快照、也不要把本地 dirty 永久藏起来。
		if (pullActive) {
			const snap = new Map<string, any>();
			for (const x of plugin.list.pullEntries) {
				if (x?.path && !x.dir && !x.deleted) snap.set(String(x.path), { path: String(x.path), size: Number(x.size) || undefined });
			}
			for (const x of plugin.run.skippedEntries) {
				if (x?.path && !x.dir && !x.deleted) snap.set(String(x.path), { path: String(x.path), size: Number(x.size) || undefined });
			}
			for (const path of plugin.run.pullFailed) {
				if (snap.has(path)) continue;
				const x = plugin.run.deferred.get(path) ?? plugin.run.skippedEntries.find((it: any) => it?.path === path);
				if (x && !x.dir && !x.deleted) snap.set(path, { path, size: Number(x.size) || undefined });
			}
			if (snap.size) {
				plugin.list.pendingSnapshot = Array.from(snap.values());
				plugin.list.hideUnverifiedDirty = true;
			}
		} else if (pullOk) {
			// 拉取已经成功，失败发生在推送/落盘阶段：本地 dirty 是真实待上传，恢复展示
			plugin.list.hideUnverifiedDirty = false;
		}
		ops.recordLog(plugin, false, msg);
		plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
		plugin.run.fileProgress.clear();
		plugin.status.speedSamples = [];
		plugin.status.lastSpeedBps = null;
		const brief = shortFailReason(msg);
		const wait = ops.nextRetryDelay(plugin, msg);
		if (wait > 0) {
			// 进度/中断/失败都写底栏，不再弹「同步中断」「同步失败」窗
			ops.setStatus(plugin, `云同步 · 中断：${brief}，${Math.round(wait / 1000)}s 后续传`);
		} else {
			ops.setStatus(plugin, `云同步 · 失败：${brief}`);
		}
	} finally {
		// 全量失败/被后台顶掉都要退避：否则 iOS 回前台立刻又 since=0
		if (!ok && runFull && !(plugin as any).unloaded) ops.noteFullFailure(plugin);
		if ((plugin as any).unloaded) {
			if (plugin.run.token === token) plugin.run.syncing = false;
			return;
		}
		if (token === plugin.run.token) {
			plugin.status.progressNotice = null;
			plugin.status.progressTextEl = null;
			plugin.list.pullEntries = [];
			plugin.run.fileProgress.clear();
			plugin.run.syncing = false;
			// 实时降级恢复：本轮成功就回到长轮询＋正常心跳间隔（Phase 2）
			if (ok && plugin.sched.watchDegraded) {
				plugin.sched.watchDegraded = false;
				plugin.sched.watchFailures = 0;
				ops.restartTimer(plugin);
				ops.startWatch(plugin);
			}
			// 同步过程中又有新改动 / 又被点了一次：结束后补一轮增量，不丢。
			// 有失败文件时不要自动重排，否则一个坏文件会变成死循环。
			// 补跑条件只统计“可推送”的队列（D5）：冲突副本/备份/排除项不算，
			// 否则编辑一个冲突副本就会永久 1.5 秒空转。
			const pushableDirty = Array.from(plugin.queue.dirty).some((p) => !ops.isUnpushablePath(plugin, p));
			if (
				plugin.run.pendingSync ||
				(ok && plugin.run.stats.failed === 0 && (pushableDirty || plugin.queue.dirtyDeleted.size || plugin.queue.renames.length || plugin.queue.folderDirty.size))
			) {
				if (!plugin.run.pendingSync) {
					// 只有 dirty 补跑：必须走增量，不能把刚跑完的手动全量再升一轮。
					// quiet/watch 沿用本轮，避免 watch 补跑弹窗（D9）。
					const t = trigger === "watch" || trigger === "edit" ? trigger : "edit";
					ops.enqueueSync(plugin, false, quiet, t);
				}
				ops.scheduleQueuedRerun(plugin);
			}
		} else if (plugin.run.cancelRequested && token === plugin.run.cancelToken) {
			// 旧轮真正退出了，才放开 syncing；期间点过“立即同步”的，这里补跑
			plugin.run.cancelRequested = false;
			plugin.run.syncing = false;
			ops.setStatus(plugin, "云同步 · 已取消");
			if (plugin.run.pendingSync) {
				ops.scheduleQueuedRerun(plugin);
			}
		}
	}
}

export function clearRetry(plugin: CloudMergeSync) : void {
	if (plugin.sched.retryTimer !== null) {
		globalThis.clearTimeout(plugin.sched.retryTimer);
		plugin.sched.retryTimer = null;
	}
}

export function nextRetryDelay(plugin: CloudMergeSync, msg: string) : number {
	if ((plugin as any).unloaded) return 0;
	if (!plugin.settings.autoRetry) return 0;
	// 批量删除保护是“等用户确认”的终止态，自动重试只会反复弹窗。
	if (msg.includes("安全检查：")) return 0;
	// 4xx 是配置/权限问题，重试只会一直错；429 是限流，稍后必须再来
	const m = /HTTP (\d{3})/.exec(msg);
	const code = m ? Number(m[1]) : 0;
	if (code && code < 500 && code !== 429) return 0;
	if (plugin.sched.failCount >= 8) return 0;
	const table = [1000, 2000, 5000, 10000, 30000];
	let delay = table[Math.min(plugin.sched.failCount, table.length - 1)];
	if (code === 429) {
		// 服务端给了 Retry-After 就按它来，否则至少等 10 秒
		const ra = /retry-after[:\s]+(\d+)/i.exec(msg);
		delay = ra ? Math.max(1000, Number(ra[1]) * 1000) : Math.max(10000, delay);
	}
	delay = Math.round(delay * (0.8 + Math.random() * 0.4));
	plugin.sched.failCount++;
	ops.clearRetry(plugin);
	ops.setStatus(plugin, 
		code === 429
			? `云同步 · 被限流，${Math.round(delay / 1000)} 秒后重试`
			: `云同步 · ${Math.round(delay / 1000)} 秒后重试`
	);
	plugin.sched.retryTimer = globalThis.setTimeout(() => {
		plugin.sched.retryTimer = null;
		if ((plugin as any).unloaded) return;
		void ops.sync(plugin, false, plugin.settings.schedulerMode !== "legacy", true, "retry");
	}, delay);
	return delay;
}

export function noteFullFailure(plugin: CloudMergeSync) : void {
	const now = Date.now();
	if (plugin.sched.lastFullFailAt && now - plugin.sched.lastFullFailAt < 2000) return;
	plugin.sched.fullFailStreak++;
	plugin.sched.lastFullFailAt = now;
	plugin.sched.fullBackoffMs = nextFullBackoffMs(plugin.sched.fullFailStreak);
	void ops.persistQueue(plugin);
}

export function resumeFromBackground(plugin: CloudMergeSync) : void {
	if ((plugin as any).unloaded) return;
	const wasBackgroundPaused = plugin.run.backgroundPaused;
	plugin.run.backgroundPaused = false;
	if (plugin.run.syncing && Date.now() - plugin.sched.lastTick > 90000) {
		// 先让旧轮次作废，再清 syncing：旧轮次醒来后会在下一个检查点自行退出，不会和新轮抢着写
		// 不重置 lastRev：persist 已把游标/队列落盘，下一轮增量从断点续
		const wasFull = plugin.run.stats.mode === "full";
		plugin.run.token++;
		plugin.run.syncing = false;
		if (wasFull) ops.noteFullFailure(plugin);
		ops.setStatus(plugin, "云同步 · 连接已断开，准备续传");
	} else if (wasBackgroundPaused && plugin.run.syncing) {
		ops.setStatus(plugin, "云同步 · 同步中…");
	}
	void (async () => {
		// 前台恢复每次都跑 resumeReconcile：补记后台期间的外部改动，不做删除推断
		await ops.localReconcile(plugin, "resume");
		const inc = plugin.settings.schedulerMode !== "legacy";
		if (plugin.sched.retryTimer !== null) {
			ops.clearRetry(plugin);
			if (!plugin.run.syncing) void ops.sync(plugin, false, inc, true, "foreground");
			return;
		}
		if (plugin.settings.syncOnFocus && !plugin.run.syncing) void ops.sync(plugin, false, inc, true, "foreground");
	})();
}
