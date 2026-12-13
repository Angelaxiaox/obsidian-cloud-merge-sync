import { Plugin, Notice, TFile, TFolder, requestUrl } from "obsidian";
import { CHANGELOG, ChangelogEntry } from "./changelog";
import {
	EMPTY_QUEUED_SYNC,
	applyBaselineDecisionState,
	candidateInferredDeletes,
	collectBaselineOrphans,
	folderDirtyAfterDelete,
	PATH_STATUS_BATCH,
	PATH_STATUS_ENDPOINT,
	QUEUE_BAK_SUFFIX,
	QUEUE_TMP_SUFFIX,
	atomicWriteText,
	chunkPaths,
	chooseQueueFile,
	isDestExistsError,
	folderShouldSkipDelete,
	isLightSyncTrigger,
	isPathStatusUnsupported,
	isSoftWatchError,
	isSoftWatchHttpStatus,
	mergeInferredDeletes,
	nextFullBackoffMs,
	parsePathStatusResponse,
	parseQueueSnapshot,
	pathStatusFromManifest,
	pathStatusesReadyForPull,
	queueSyncRequest,
	queuedRerunArgs,
	remoteLiveFromPathStatus,
	shouldIgnoreNoteEvent,
	shouldRunFull,
	formatProgressStatus,
	compactProgressParts,
	renderExplorerStatusContent,
	type CompactProgressPart,
	computeSpeedBps,
	pushSpeedSample,
	shortFailReason,
	findExplorerCountHost,
	ensureExplorerSyncStatusEl,
	EXPLORER_SYNC_STATUS_CLASS,
	type BaselineDecision,
	type QueuedSync,
	type QueueCandidate,
	type RemotePathInfo,
	type SpeedSample,
} from "./sync-logic";
import {
	DEFAULTS,
	type SyncSettings,
	type UpdateMode,
	type FileRec,
	type ConflictRec,
	type SyncLogEntry,
	type SyncQueue,
	type Persisted,
	type PendingDelete,
	abToB64,
	b64ToAb,
	sha256Hex,
	hashForCompare,
	parseConflictHunks,
	BIG_THRESHOLD,
	CHUNK_SIZE,
	SUPERSEDED,
	GITHUB_REPO,
	GITHUB_DL_LATEST,
	sleep,
	makeDeviceId,
	pathDepth,
	isNewerVersion,
} from "./types";
import {
BulkDeleteConfirmModal,
	BaselineOrphanModal,
	NoteSearchModal,
	HistoryModal,
	ConflictListModal,
	ConflictCompareModal,
	ConflictResolveModal,
	DeletedModal,
	FailedPathsModal,
	LogModal,
	DeviceTokenModal,
	SyncSettingTab,
	UpdateReadyModal,
} from "./ui";
import * as push from "./plugin/push";
import * as conflict from "./plugin/conflict";
import * as deleteOps from "./plugin/delete-ops";
import * as network from "./plugin/network";
import * as status from "./plugin/status";
import * as persist from "./plugin/persist";

export default class CloudMergeSync extends Plugin {
	settings: SyncSettings = { ...DEFAULTS };
	files: Record<string, FileRec> = {};
	conflicts: ConflictRec[] = [];
	syncing = false;
	/** 每次同步自增；老的一轮发现变了就自己退出，避免两轮同时改文件 */
	runToken = 0;
	/** 用户点了取消：等旧轮真正退出后再放开 syncing，避免新旧两轮同时写 */
	cancelRequested = false;
	/** 当前轮 / 被取消轮的 token，防止旧轮 finally 误伤新轮 */
	currentToken = 0;
	cancelToken = 0;
	/** 服务器上的最新版本，设置页和更新日志用 */
	latestRemote: { version: string; checkedAt: number } = { version: "", checkedAt: 0 };
	/** 服务器给的新版本说明，用于本地还没有这版时显示改了什么 */
	remoteNotes: string[] = [];
	statusEl: any = null;
	ribbonEl: any = null;
	logs: SyncLogEntry[] = [];
	folders: Record<string, true> = {};
	/** 编辑后待推送的路径；增量同步只处理它们 */
	dirty = new Set<string>();
	dirtyDeleted = new Set<string>();
	/** 新建的空目录待服务端确认；增量轮逐个创建，不做全树扫描 */
	folderDirty = new Set<string>();
	/** 启动/resume 对账发现的本地缺失路径：不直接删，交给删除核对与闸门（A3） */
	pendingInferredDeletes = new Set<string>();
	/** D3：留本地、不上传；用户再编辑则从集合拿掉并按普通 dirty 推 */
	heldLocal = new Set<string>();
	/** D3：确认重建基线后，首轮（及中断后的续跑）要把本地独有文件交给用户决策 */
	baselineOrphansPending = false;
	/** 最近一次 since=0/forceFull 清单里的 live 文件路径，供 D3 决策用 */
	lastFullManifestLive = new Set<string>();
	/** 需要一次全量对账；持久化，成功才清（I5） */
	pendingFullReconcile = false;
	lastFullReconcile = 0;
	lastFullAttempt = 0;
	/** 全量失败退避：避免 iOS 被 watch 立刻再打 since=0 */
	lastFullFailAt = 0;
	fullFailStreak = 0;
	fullBackoffMs = 0;
	/** watch/清单见到的服务端 rev，用来判断「只落后一小段，先增量」 */
	lastKnownServerRev = 0;
	schedulerVersion = 0;
	/** 只读闸门：rollback/epoch/tombstone-gap；用户确认前不推送不删除（D2） */
	readOnlyGate = "";
	vaultEpoch = "";
	pendingEpoch = "";
	queuePersistTimer: number | null = null;
	queueChain: Promise<void> = Promise.resolve();
	/** 显式删除 >100 条的会话级确认：确认后带确认头续删，不重复弹窗（D6） */
	bulkDeleteConfirmed = false;
	lastLocalScanAt = 0;
	renames: { from: string; to: string }[] = [];
	editTimer: number | null = null;
	/** 同步中又被要求同步一次：结束后自动再跑一轮 */
	pendingSync = false;
	/** 排队的那一轮是否是手动同步；手动排队要跑全量，不能降级成增量 */
	pendingManual = false;
	/** 补跑是否沿用 quiet（D9：watch 排队不得变成弹窗） */
	pendingQuiet = true;
	/** 补跑沿用原来的 trigger，避免 watch 被改成 edit 后误升级/弹窗 */
	pendingTrigger = "";
	/** 本轮拉取里因本地脏/读不到而跳过的文件数；有跳过就不前移 lastRev */
	pullSkipped = 0;
	/** 本轮拉取失败（非致命）的路径：这些路径先不要上传，避免拿旧 base 盲目合并 */
	pullFailed = new Set<string>();
	/** 补跑那一轮的 600ms 定时器，卸载时要能清掉 */
	pendingSyncTimer: number | null = null;
	/** 排除项改了要重扫一遍：pull since=0 + 全量 push；不碰 lastRev，避免误走“首次同步”把本地删掉的文件拉回来。持久化，杀进程不丢。 */
	fullRescan = false;
	/** 本会话里反复失败的文件；换服务器/令牌后清空，别一直躲着它们 */
	failedPaths = new Set<string>();
	/** 收到 409 need-children 的目录：同一轮只提示一次，避免刷屏 */
	folderNeedChildrenNotified = new Set<string>();
	/** 正在把远端内容写回本地时，忽略自己触发的事件 */
	suppressEventsUntil = 0;
	/** 按路径的写盘抑制：大文件写盘可能超过全局窗口，不能让它变成“用户编辑” */
	remoteWriteUntil = new Map<string, number>();
	/** 插件主动 trash/rmdir 的路径：只抑制这些删除事件，不能吞掉 5 秒内用户对同一路径的真删除 */
	remoteDeleteUntil = new Map<string, number>();
	/** 本轮因本地脏/读不到而跳过的 manifest 项；下一轮只重放这些，不再重放整段 */
	deferred = new Map<string, any>();
	skippedEntries: any[] = [];
	/** 本轮问题计数：冲突/备份/拒绝删除/超限，结束时合并成一条提示 */
	runIssues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] as string[] };
	persistTimer: number | null = null;
	conflictNoticeAt: Record<string, number> = {};
	conflictNoticeCount = 0;
	watchStopped = true;
	watchGen = 0;
	watchTimer: number | null = null;

	async onload() {
		let data: Partial<Persisted> = (await this.loadData()) ?? {};
		data = await this.recoverDataJson(data);
		this.settings = { ...DEFAULTS, ...(data.settings ?? {}) };
		// 先把索引和待办全部装回来，再做任何 persist：
		// persist 的 snapshot 会立刻抓 this.files/conflicts 的引用，提前落盘会把旧索引写成空对象。
		this.files = data.files ?? {};
		this.conflicts = data.conflicts ?? [];
		this.logs = data.logs ?? [];
		this.folders = data.folders ?? {};
		// 待删/待改名必须跨重启保留，否则“删除后重启”会被 pull 原样拉回来。
		// 0.11.0 起落盘是类型化的 PendingDelete[]，旧 string[] 兼容读入。
		this.dirtyDeleted = new Set(
			(data.dirtyDeleted ?? [])
				.map((x: any) => (typeof x === "string" ? x : String(x?.path ?? "")))
				.filter(Boolean)
		);
		this.renames = Array.isArray(data.renames) ? data.renames : [];
		this.deferred = new Map(
			(Array.isArray(data.pendingPull) ? data.pendingPull : []).map((e: any) => [e.path, e])
		);
		await this.loadQueue();
		let needPersist = false;
		if (!this.settings.deviceId) {
			this.settings.deviceId = makeDeviceId();
			needPersist = true;
		}
		// 插件升级后强制全量对账一次：旧版本可能因为本地删除失败/跳过，
		// 把 lastRev 推过了墓碑，之后增量拉取永远看不到那些删除。
		// 这里只在“实际运行的版本变了”时置位，不会每次启动都把 2000 个文件重拉一遍。
		const runVersion = this.manifest.version;
		if (this.settings.lastRunVersion !== runVersion) {
			this.settings.lastRunVersion = runVersion;
			this.fullRescan = true;
			// 持久化 pending：全量没跑完就退出时，下次启动仍要补（6.2）
			this.pendingFullReconcile = true;
			void this.persistQueue();
			needPersist = true;
		}
		if (needPersist) void this.persist();
		// 内存里的 manifest 可能是热更新前的旧版本，读一眼磁盘上的
		void this.readDiskVersion();
		this.statusEl = this.addStatusBarItem();
		this.setStatus(this.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");

		// 有未处理冲突时，点 ribbon 先处理冲突；没有冲突才是“立即同步”（增量，D9）。
		this.ribbonEl = this.addRibbonIcon("refresh-cw", "云同步：立即同步", () => {
			if (this.conflicts.length) this.showConflicts();
			else void this.sync(false, true, false, "manual");
		});
		this.refreshConflictBadge();

		this.addCommand({
			id: "cloud-merge-sync-now",
			name: "立即同步（增量）",
			callback: () => this.sync(false, true, false, "manual"),
		});

		this.addCommand({
			id: "cloud-merge-full-reconcile",
			name: "全量对账（扫描整个仓库）",
			callback: () => this.sync(true, false, false, "manual-full"),
		});

		this.addCommand({
			id: "cloud-merge-confirm-baseline",
			name: "确认并重建同步基线（服务器回滚/换库保护）",
			callback: () => void this.confirmRebuildBaseline(),
		});

		this.addCommand({
			id: "cloud-merge-file-history",
			name: "查看当前文件的历史版本",
			checkCallback: (checking: boolean) => {
				const f = this.app.workspace.getActiveFile();
				if (!f) return false;
				if (!checking) this.showHistory(f);
				return true;
			},
		});

		this.addCommand({
			id: "cloud-merge-show-log",
			name: "查看同步日志",
			callback: () => this.showLog(),
		});

		this.addCommand({
			id: "cloud-merge-failed-files",
			name: "查看同步失败的文件",
			callback: () => this.showFailedFiles(),
		});

		this.addCommand({
			id: "cloud-merge-conflicts",
			name: "查看未处理的冲突（并排对比）",
			callback: () => this.showConflicts(),
		});

		this.addCommand({
			id: "cloud-merge-resolve",
			name: "解决当前文件的冲突",
			checkCallback: (checking: boolean) => {
				const f = this.app.workspace.getActiveFile();
				if (!f) return false;
				if (!checking) void this.openConflictResolver(f);
				return true;
			},
		});

		this.addCommand({
			id: "cloud-merge-deleted",
			name: "最近删除的文件（可恢复）",
			callback: () => void this.showDeleted(),
		});

		this.addCommand({
			id: "cloud-merge-pause",
			name: "暂停 / 继续自动同步",
			callback: async () => {
				this.settings.paused = !this.settings.paused;
				await this.persist();
				this.setStatus(this.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");
				new Notice(this.settings.paused ? "已暂停自动同步；手动「立即同步」仍然可用" : "已恢复自动同步");
				this.startWatch();
				this.restartTimer();
			},
		});

		// 右键文件/文件夹：一键排除或恢复同步
		try {
			this.registerEvent(
				(this.app.workspace as any).on("file-menu", (menu: any, file: any) => {
					const p: string = file?.path;
					if (!p) return;
					const list = this.getExcludeList();
					const covered = list.some((x) => p === x || p.startsWith(x + "/"));
					menu.addItem((item: any) =>
						item
							.setTitle(covered ? "云同步：恢复同步" : "云同步：不同步这个")
							.setIcon(covered ? "refresh-cw" : "eye-off")
							.onClick(async () => {
								if (covered) {
									// 去掉覆盖它的那一条（可能是它的上级目录）
									await this.setExcludeList(list.filter((x) => !(p === x || p.startsWith(x + "/"))));
									new Notice(`「${p}」已恢复同步`);
								} else {
									await this.setExcludeList([...list, p]);
									new Notice(`「${p}」已排除，不再上传下载`);
								}
							})
					);
				})
			);
		} catch {
			/* 极老版本没有 file-menu，忽略 */
		}

		this.addCommand({
			id: "cloud-merge-sync-status",
			name: "查看同步状态",
			callback: () => {
				const n = Object.keys(this.files).length;
				new Notice(
					`rev=${this.settings.lastRev}｜跟踪 ${n} 个文件｜上次同步 ${
						this.settings.lastSync ? new Date(this.settings.lastSync).toLocaleString() : "从未"
					}`
				);
			},
		});

		this.addCommand({
			id: "cloud-merge-check-update",
			name: "检查插件更新",
			callback: () => void this.checkUpdate(false, true),
		});

		// 编辑、阅读页面右上角的搜索入口（命令面板里也有一条，手机端可塞进工具栏）
		this.addCommand({
			id: "cloud-merge-search-notes",
			name: "搜索笔记",
			callback: () => new NoteSearchModal(this).open(),
		});
		this.attachSearchAction();
		this.attachExplorerStatus();
		this.registerEvent(
			(this.app.workspace as any).on("layout-change", () => {
				this.attachSearchAction();
				this.attachExplorerStatus();
			})
		);

		this.addSettingTab(new SyncSettingTab(this.app, this));

		// 切回窗口/前台就同步一次 —— 观感上接近实时，且不依赖长连接
		if (typeof window !== "undefined") {
			this.registerDomEvent(window, "focus", () => this.resumeFromBackground());
			this.registerDomEvent(window, "online", () => {
				if (this.settings.autoRetry && !this.syncing)
					void this.sync(false, this.settings.schedulerMode !== "legacy", true, "online");
			});
			this.registerDomEvent(window, "beforeunload", () => {
				void this.flushQueue();
			});
		}
		if (typeof document !== "undefined") {
			this.registerDomEvent(document, "visibilitychange", () => {
				if (document.hidden) {
					if (this.syncing) {
						this.backgroundPaused = true;
						this.setStatus("云同步 · 后台已暂停");
					}
					void this.flushQueue();
				} else this.resumeFromBackground();
			});
		}
		// iOS 上 visibilitychange 不一定触发，Obsidian 自己的 resumed 更可靠
		try {
			this.registerEvent((this.app.workspace as any).on("resumed", () => this.resumeFromBackground()));
		} catch {
			/* 老版本没有这个事件 */
		}

		this.registerVaultEvents();
		try {
			this.registerEvent(
				(this.app.workspace as any).on("file-open", (f: any) => {
					if (f instanceof TFile) void this.checkOpenFileConflict(f);
				})
			);
		} catch {
			/* 老版本没有 file-open */
		}

		this.app.workspace.onLayoutReady(() => {
			void (async () => {
				// 启动对账：补回关闭期间的外部改动、校验队列（A3），离线可执行
				await this.ensureConnectionState();
				await this.localReconcile("startup");
				if (this.settings.serverUrl) void this.sync(false, false, false, "load");
			})();
			this.attachSearchAction();
			this.attachExplorerStatus();
			this.restartTimer();
			this.startWatch();
			// 启动后 10 秒查一次更新，之后每 6 小时一次
			globalThis.setTimeout(() => void this.checkUpdate(true), 10000);
			this.registerInterval(globalThis.setInterval(() => void this.checkUpdate(true), 6 * 3600 * 1000));
		});
	}

	/** 给每个笔记视图的操作栏挂一个放大镜；编辑页和阅读页都有 */
	attachSearchAction(): void {
		const workspace: any = this.app.workspace;
		const leaves: any[] = workspace?.getLeavesOfType?.("markdown") ?? [];
		for (const leaf of leaves) {
			const view: any = leaf?.view;
			if (!view || view._cmsSearchAction) continue;
			try {
				const icon = view.addAction?.("search", "搜索笔记", () => new NoteSearchModal(this).open());
				view._cmsSearchAction = true;
				view._cmsSearchActionEl = icon ?? null;
			} catch {
				/* 老版本没有 addAction，命令面板仍然可用 */
			}
		}
	}

	async onunload(): Promise<void> {
		// 插件卸载/热更新时把自己加的图标摘掉，免得留下指向旧实例的死按钮
		try {
			const leaves: any[] = (this.app.workspace as any).getLeavesOfType?.("markdown") ?? [];
			for (const leaf of leaves) {
				const view: any = leaf?.view;
				try {
					view?._cmsSearchActionEl?.remove?.();
				} catch {
					/* 视图可能已经拆了 */
				}
				if (view) {
					delete view._cmsSearchAction;
					delete view._cmsSearchActionEl;
				}
			}
		} catch {
			/* 没有 workspace 的测试环境忽略 */
		}
		try {
			if (typeof document !== "undefined") document.body.classList.remove("cms-settings-open");
		} catch {
			/* 没有 DOM 的环境（测试）忽略 */
		}
		this.stopTimer();
		this.stopWatch();
		this.clearRetry();
		if (this.editTimer !== null) {
			globalThis.clearTimeout(this.editTimer);
			this.editTimer = null;
		}
		if (this.pendingSyncTimer !== null) {
			globalThis.clearTimeout(this.pendingSyncTimer);
			this.pendingSyncTimer = null;
		}
		if (this.persistTimer !== null) {
			globalThis.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		if (this.queuePersistTimer !== null) {
			globalThis.clearTimeout(this.queuePersistTimer);
			this.queuePersistTimer = null;
		}
		this.progressNotice = null;
		this.detachExplorerStatus();
		try {
			await this.persist();
			await this.flushQueue();
		} catch {
			/* 卸载时落盘失败不阻止退出 */
		}
	}

	/** 监听仓库改动：停笔 4 秒后只把改动过的文件推上去 */
	registerVaultEvents(): void {
		const vault: any = this.app.vault;
		const watch = (evt: string, fn: (...args: any[]) => void) => {
			try {
				this.registerEvent(vault.on(evt, fn));
			} catch {
				/* 老版本没有这个事件 */
			}
		};

		watch("modify", (f: any) => {
			if (f instanceof TFile) this.noteChange(f.path);
		});
		watch("create", (f: any) => {
			if (f instanceof TFile) this.noteChange(f.path);
			else if (f instanceof TFolder || Array.isArray(f?.children)) this.noteFolderCreate(String(f?.path ?? ""));
		});
		watch("delete", (f: any) => {
			if (f?.path) this.noteDeleted(f.path);
		});
		watch("rename", (f: any, oldPath: string) => {
			// 真机里是 TFile / TFolder；测试桩跨模块时 instanceof 会失效，按 children/extension 兜底
			if (f instanceof TFolder || Array.isArray(f?.children)) this.noteFolderRename(String(f?.path ?? ""), oldPath);
			else if (f instanceof TFile || typeof f?.extension === "string") this.noteRename(String(f?.path ?? ""), oldPath);
		});
	}

	isSelfEvent(path?: string): boolean {
		// 没有路径的事件（极少）才用全局窗口兜底；有路径时必须按路径判断，
		// 否则同步大文件期间用户改别的笔记，modify 事件会被一起吞掉。
		if (!path) return Date.now() < this.suppressEventsUntil;
		const until = this.remoteWriteUntil.get(path);
		if (!until) return false;
		if (Date.now() < until) return true;
		this.remoteWriteUntil.delete(path);
		return false;
	}

	/** 远端写盘会触发 modify/create，别把它当成用户编辑；path 精确到文件，避免大文件写盘超时后自激 */
	beginRemoteWrite(path?: string): void {
		this.suppressEventsUntil = Date.now() + 1500;
		if (path) {
			const until = Date.now() + 5000;
			this.remoteWriteUntil.set(path, until);
			// pull 创建的祖先目录也会触发 create 事件：一并抑制，防 folderDirty 自激（D8）
			let i = path.indexOf("/");
			while (i > 0) {
				this.remoteWriteUntil.set(path.slice(0, i), until);
				i = path.indexOf("/", i + 1);
			}
		}
		// 路径抑制表只增不减会漏内存：过期的顺手清掉
		if (this.remoteWriteUntil.size > 512) {
			const now = Date.now();
			for (const [p, t] of this.remoteWriteUntil) {
				if (t <= now) this.remoteWriteUntil.delete(p);
			}
		}
	}

	/** 只判断这次删除是不是插件自己 trash/rmdir 触发的；不能用写盘抑制窗口代替 */
	isSelfDelete(path?: string): boolean {
		if (!path) return false;
		const now = Date.now();
		let p = path;
		for (;;) {
			const until = this.remoteDeleteUntil.get(p);
			if (until) {
				if (now < until) return true;
				this.remoteDeleteUntil.delete(p);
			}
			const i = p.lastIndexOf("/");
			if (i < 0) break;
			p = p.slice(0, i);
		}
		return false;
	}

	/** 插件主动 trash/rmdir 前调用：只抑制这条路径（及其子项）的 delete 事件 */
	beginRemoteDelete(path?: string): void {
		if (!path) return;
		const until = Date.now() + 5000;
		this.remoteDeleteUntil.set(path, until);
		let i = path.indexOf("/");
		while (i > 0) {
			this.remoteDeleteUntil.set(path.slice(0, i), until);
			i = path.indexOf("/", i + 1);
		}
		if (this.remoteDeleteUntil.size > 512) {
			const now = Date.now();
			for (const [p, t] of this.remoteDeleteUntil) {
				if (t <= now) this.remoteDeleteUntil.delete(p);
			}
		}
	}

	noteChange(path: string): void {
		if (
			shouldIgnoreNoteEvent({
				selfEvent: this.isSelfEvent(path),
				excluded: this.isExcluded(path),
				conflictCopy: this.isConflictCopyPath(path),
				localBackup: this.isLocalBackupPath(path),
			})
		)
			return;
		// D3 留本地的文件被用户再编辑：视为要上传，从 heldLocal 拿掉
		if (this.heldLocal.has(path)) {
			this.heldLocal.delete(path);
			this.scheduleQueuePersist();
		}
		// 删除后又出现同名文件：这是用户重建，撤销待删意图，不能反手再删一次。
		// 目录也一样：目录里新建/改动了文件，说明用户要把这个目录留下来。
		let cancelled = this.dirtyDeleted.delete(path);
		let restoredDir = this.remoteDeletedDirs.delete(path);
		let i = path.indexOf("/");
		while (i > 0) {
			if (this.dirtyDeleted.delete(path.slice(0, i))) cancelled = true;
			if (this.remoteDeletedDirs.delete(path.slice(0, i))) restoredDir = true;
			i = path.indexOf("/", i + 1);
		}
		this.dirty.add(path);
		this.scheduleEditSync();
		// dirty 必须真持久化（I4）：队列文件 1 秒防抖，硬杀进程由启动对账兜底
		this.scheduleQueuePersist();
		// 只有撤销了待删意图才需要立刻落盘；普通编辑不用每 500ms 重写一遍 files 索引
		if (cancelled) this.schedulePersist();
		if (restoredDir) this.scheduleQueuePersist();
	}

	noteDeleted(path: string): void {
		if (
			shouldIgnoreNoteEvent({
				selfEvent: this.isSelfDelete(path),
				excluded: this.isExcluded(path),
				conflictCopy: this.isConflictCopyPath(path),
				localBackup: this.isLocalBackupPath(path),
			})
		)
			return;
		const kept = folderDirtyAfterDelete(this.folderDirty, path);
		if (kept.length !== this.folderDirty.size) this.folderDirty = new Set(kept);
		this.heldLocal.delete(path);
		this.dirtyDeleted.add(path);
		this.dirty.delete(path);
		this.scheduleEditSync();
		this.schedulePersist();
		this.scheduleQueuePersist();
	}

	noteRename(to: string, from: string): void {
		if (this.isSelfEvent(to) || this.isSelfEvent(from) || !to || !from) return;
		if (this.isExcluded(to) || this.isExcluded(from)) return;
		this.remoteDeletedDirs.delete(to);
		this.remoteDeletedDirs.delete(from);
		this.renames.push({ from, to });
		this.dirty.add(to);
		// 改名接口失败时还要靠普通的“建新 + 删旧”兜底，所以旧路径先记着
		this.dirtyDeleted.add(from);
		this.scheduleEditSync();
		this.schedulePersist();
	}

	/** 目录改名：复用 /v1/rename，服务端会递归迁移子路径和历史；文件/目录前缀的记录由 pushRenames 搬 */
	noteFolderRename(to: string, from: string): void {
		if (this.isSelfEvent(to) || this.isSelfEvent(from) || !to || !from) return;
		if (this.isExcluded(to) || this.isExcluded(from)) return;
		this.remoteDeletedDirs.delete(to);
		this.remoteDeletedDirs.delete(from);
		this.renames.push({ from, to });
		// 目录改名失败时靠“建新 + 删旧”兜底；成功时 pushRenames 会清掉这条意图
		this.dirtyDeleted.add(from);
		this.scheduleEditSync();
		this.schedulePersist();
	}

	scheduleEditSync(): void {
		if (!this.settings.syncOnEdit || !this.settings.serverUrl) return;
		if (this.editTimer !== null) globalThis.clearTimeout(this.editTimer);
		this.editTimer = globalThis.setTimeout(() => {
			this.editTimer = null;
			// 编辑触发的同步不弹成功提示，否则每写一段就弹一条
			void this.sync(false, true, true, "edit");
		}, 4000);
	}

	/** 新建空目录：入队等增量轮创建，不再依赖 localFolders() 全树扫描（A5） */
	noteFolderCreate(path: string): void {
		if (!path || this.isSelfEvent(path) || this.isExcluded(path)) return;
		const restored = this.remoteDeletedDirs.delete(path);
		if (restored) this.scheduleQueuePersist();
		if (this.folders[path] || this.folderDirty.has(path)) return;
		this.folderDirty.add(path);
		this.scheduleQueuePersist();
		this.scheduleEditSync();
	}

	/** 永不参与上传的路径：排除项/冲突副本/本地备份/D3 留本地 */
	isUnpushablePath(p: string): boolean {
		return push.isUnpushablePath(this, p);
	}

	/** 哈希确认的观测口径：hash_calls / hashed_bytes（B4 验收用） */
	async hashOf(buf: ArrayBuffer, path: string): Promise<string> {
		return push.hashOf(this, buf, path);
	}

	/**
	 * 元数据 sweep：纯内存 mtime+size 比对，不读文件内容、不做目录树 IO（A11）。
	 * 命中差异才进 dirty，哈希确认留到上传前。外部工具改盘会更新 Obsidian 索引，因此能被捕获。
	 */
	statSweep(): number {
		return push.statSweep(this);
	}

	/**
	 * 启动/resume 本地对账（A3/A12）：补回关闭期间的外部改动、校验队列。
	 * 只补记 dirty，不做删除推断；离线可执行；哈希确认带 3 秒/200 文件预算（C5）。
	 */
	async localReconcile(mode: "startup" | "resume"): Promise<void> {
		return push.localReconcile(this, mode);
	}

	/** 启动对账第 3 步：处理一条待删意图。文件夹和文件分开，避免把空壳当成用户重建。 */
	async settleDeleteIntent(p: string): Promise<void> {
		return deleteOps.settleDeleteIntent(this, p);
	}

	/* -------------------------- 定时器 -------------------------- */

	timer: number | null = null;

	/** watch 连续失败 ≥3 次降级为 5 分钟轮询；成功一轮后自动恢复实时（Phase 2） */
	watchFailures = 0;
	watchDegraded = false;
	/** 本会话确认服务端没有 /v1/path-status（404 后不再打，直接 since=0） */
	pathStatusMissing = false;

	restartTimer() {
		this.stopTimer();
		if (this.settings.paused) return;
		const mins = this.watchDegraded ? 5 : Number(this.settings.autoSyncMinutes);
		if (!mins || mins <= 0) return;
		this.timer = globalThis.setInterval(() => {
			// 心跳只跑增量（A8）：拉 since=lastRev + 推队列，不做全量扫描。
			// 每日全量到期由 sync 入口的“每日到期”检查分派（D1）。legacy 模式保留旧全量行为。
			if (!this.syncing) void this.sync(false, this.settings.schedulerMode !== "legacy", true, "timer");
		}, mins * 60 * 1000);
		this.registerInterval(this.timer);
	}

	stopTimer() {
		if (this.timer !== null) {
			globalThis.clearInterval(this.timer);
			this.timer = null;
		}
	}

	/**
	 * 长轮询监听：服务端最多挂 25 秒，有变化立刻返回。
	 * 比 WebSocket 简单，requestUrl 和手机端都能用；失败就退回定时同步。
	 */
	startWatch(): void {
		this.stopWatch();
		if (!this.settings.realtime || !this.settings.serverUrl || this.settings.paused) return;
		// 只读闸门期间不挂 watch：since 停在高位会让服务端每次立即返回 changed，忙循环（D2）
		if (this.readOnlyGate) return;
		this.watchStopped = false;
		const gen = ++this.watchGen;
		void this.watchLoop(gen);
	}

	stopWatch(): void {
		this.watchStopped = true;
		this.watchGen++;
		if (this.watchTimer !== null) {
			globalThis.clearTimeout(this.watchTimer);
			this.watchTimer = null;
		}
	}

	/** watch 失败计数；连续 3 次失败降级为 5 分钟轮询，返回 false 表示应退出循环 */
	watchBackoff(): boolean {
		this.watchFailures++;
		if (this.watchFailures >= 3) {
			this.watchDegraded = true;
			this.stopWatch();
			this.restartTimer();
			this.setStatus("云同步 · 实时降级，每 5 分钟检查");
			new Notice("实时同步连续失败，已降级为每 5 分钟检查；恢复后自动回到实时", 8000);
			return false;
		}
		return true;
	}

	async watchLoop(gen: number): Promise<void> {
		const alive = () => !this.watchStopped && gen === this.watchGen;
		while (alive()) {
			let changed = false;
			try {
				const res = await this.req(
					{
						url: this.url(
							`/v1/watch?vault=${encodeURIComponent(this.settings.vaultId)}` +
								`&since=${this.settings.lastRev}&timeout=25`
						),
						method: "GET",
						headers: this.headers(),
						throw: false,
					},
					35000
				);
				if (!alive()) return;
				if (res.status === 200) {
					this.watchFailures = 0;
					const rev = Number(res.json?.rev);
					if (rev > 0) this.lastKnownServerRev = rev;
				}
				if (res.status === 200 && res.json?.changed) {
					changed = true;
					if (this.syncing) this.enqueueSync(false, true, "watch");
					// watch 只拉增量＋有 dirty 才推，quiet 不弹成功通知（D9/I12）
					else await this.sync(false, true, true, "watch");
				} else if (res.status === 401 || res.status === 403) {
					// 令牌被吊销/填错：长轮询没有意义，停掉并明确告诉用户，不要静默失效
					this.stopWatch();
					this.setStatus("云同步 · 令牌失效");
					new Notice("同步令牌已失效（401/403），实时同步已停止；请到插件设置更新令牌", 12000);
					return;
				} else if (isSoftWatchHttpStatus(res.status)) {
					// nginx 499 / 408：iOS 进后台或代理掐断长轮询，不是服务端故障
					await sleep(1200);
					continue;
				} else if (res.status >= 400) {
					if (!this.watchBackoff()) return;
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
				if (!this.watchBackoff()) return;
				await sleep(10000);
				continue;
			}
			if (!alive()) return;
			// 变化处理完/超时返回后稍等一下；失败时退到 15 秒，避免 lastRev 没动时打成忙循环
			await sleep(changed ? (this.failCount > 0 ? 15000 : 3000) : 1200);
		}
	}

	/* --------------------------- 请求 --------------------------- */

	url(p: string) : string {
		return network.url(this, p);
	}

	headers() : Record<string, string> {
		return network.headers(this);
	}

	/** 服务器用来显示“什么设备”，不追求精确 */
	platformName() : string {
		return network.platformName(this);
	}

	/** 绝对地址（GitHub）不带同步令牌，避免把令牌发给第三方 */
	headersFor(p: string) : Record<string, string> {
		return network.headersFor(this, p);
	}

	/** 最近一次有网络活动的时刻：判活用，iOS 挂起后靠它识别“假死” */
	lastTick = Date.now();

	/**
	 * 带超时的请求。iOS 切后台会把 JS 冻住，请求既不返回也不报错，
	 * 没有超时的话 syncing 会永远卡在 true，回前台就再也不同步了。
	 */
	async req(opt: any, timeoutMs: number) : Promise<any> {
		return network.req(this, opt, timeoutMs);
	}

	/** 网络抖动重试 3 次；4xx 是逻辑错误，重试没意义，直接抛。429 例外：它是限流，等一会儿再来。 */
	async withRetry<T>(fn: () => Promise<T>): Promise<T> {
		let last: any = null;
		for (let i = 0; i < 3; i++) {
			try {
				return await fn();
			} catch (e: any) {
				last = e;
				const m = /HTTP (\d{3})/.exec(String(e?.message ?? e));
				const code = m ? Number(m[1]) : 0;
				if (code === 429) {
					// 服务端按 IP 限流：优先按 Retry-After 等，别立刻重试把配额打得更狠
					const h = e?.headers ?? {};
					const ra = Number(h["retry-after"] ?? h["Retry-After"] ?? 0);
					if (i < 2) {
						await sleep(Math.min(30000, ra > 0 ? ra * 1000 : 5000 * (i + 1)));
						continue;
					}
				}
				if (code && code < 500 && code !== 429) throw e;
				if (i < 2) await sleep(500 * (i + 1));
			}
		}
		throw last;
	}

	async post(
		p: string,
		payload: any,
		timeoutMs = 120000,
		extraHeaders: Record<string, string> = {}
	): Promise<any> {
		return this.withRetry(async () => {
			const res = await this.req(
				{
					url: this.url(p),
					method: "POST",
					headers: { ...this.headers(), ...extraHeaders },
					contentType: "application/json",
					body: JSON.stringify(payload),
					throw: false,
				},
				timeoutMs
			);
			if (res.status >= 400) {
				// 把状态码和 JSON 挂在错误上：409 need-children / 批量删除保护 / 类型冲突要分开处理
				const err: any = new Error(`${p} -> HTTP ${res.status} ${res.text ?? ""}`);
				err.status = res.status;
				err.json = res.json;
				err.text = res.text;
				err.headers = res.headers ?? {};
				throw err;
			}
			return res.json;
		});
	}

	/** 不重试的一次性 GET；更新检查用，失败就失败，不能拖住一轮 */
	async getJsonOnce(p: string, timeoutMs: number): Promise<any | null> {
		try {
			const res = await this.req(
				{ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false },
				timeoutMs
			);
			if (res.status >= 400) return null;
			return res.json;
		} catch {
			return null;
		}
	}

	async getJson(p: string, timeoutMs = 30000) : Promise<any> {
		return network.getJson(this, p, timeoutMs);
	}

	async getBin(p: string, timeoutMs = 120000) : Promise<ArrayBuffer> {
		return network.getBin(this, p, timeoutMs);
	}

	async getText(p: string, timeoutMs = 60000) : Promise<string> {
		return network.getText(this, p, timeoutMs);
	}

	/* --------------------------- 同步 --------------------------- */

	stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0, hashCalls: 0, hashedBytes: 0, sweepMs: 0, manifestEntries: 0, trigger: "", mode: "" };

	/** 当前同步进度：阶段、已完成/总数、已完成字节/总字节 */
	progress = { phase: "" as "" | "scan" | "push" | "pull", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
	lastPaint = 0;
	progressNotice: any = null;
	progressTextEl: HTMLElement | null = null;
	/** 手机抽屉文件数旁的同步状态节点 */
	explorerStatusEl: HTMLElement | null = null;
	explorerStatusObserver: MutationObserver | null = null;
	speedSamples: SpeedSample[] = [];
	/** 0.11.7：上一次算出的有效网速；这一刻算不出新速度时继续显示它，避免底栏网速时有时无 */
	lastSpeedBps: number | null = null;
	lastStatusText = "";
	/** 手机底栏的紧凑进度分段（只在进度刷新时有值）；其他状态为 null，底栏照旧显示纯文本 */
	explorerProgressParts: CompactProgressPart[] | null = null;
	backgroundPaused = false;

	/**
	 * 0.11.7：分块上传的「文件名 百分比」只写桌面状态栏。
	 * 手机底栏若正在显示紧凑进度（↓/↑ ✓ ○ 网速），保留紧凑进度，不让它被文件名百分比整行替换。
	 */
	showChunkStatus(text: string) : void {
		return status.showChunkStatus(this, text);
	}

	/** 新速度算得出就更新并返回；算不出（窗口内没有新字节）就返回上一次的速度 */
	displaySpeedBps() : number | null {
		return status.displaySpeedBps(this);
	}

	fmtBytes(n: number) : string {
		return status.fmtBytes(this, n);
	}

	/** 「同步中 · 下载 已同步 1234 / 待同步 614 · 120KB/s」 */
	progressText() : string {
		return status.progressText(this);
	}

	/** 本轮同步真正经网络传输的字节（下载 blob、上传成功的内容），只用来算速度 */
	transferBytes = 0;

	noteTransferBytes(n: number) : void {
		return status.noteTransferBytes(this, n);
	}

	/** 同步结束后的底栏短句：「已同步 10:52 · 上传 2 / 下载 5」；有失败则「部分完成，N 个失败」 */
	syncResultStatus(s: { push: number; pull: number; del: number; conflict: number; failed: number }, issues = "") : string {
		return status.syncResultStatus(this, s, issues);
	}

	/** 状态栏 + 手机文件数底栏一起刷新，200ms 节流 */
	paint(force = false) : void {
		return status.paint(this, force);
	}

	setStatus(text: string, opts?: { explorerParts?: CompactProgressPart[] | null }) : void {
		return status.setStatus(this, text, opts);
	}

	/** 把状态写到手机抽屉「N 个文件，M 个文件夹」旁；找不到底栏不报错 */
	paintExplorerStatus(text: string) : void {
		return status.paintExplorerStatus(this, text);
	}

	/** 底栏颜色状态（按原来的长句判断）：失败红、进行中紫、完成灰 */
	applyExplorerStatusClasses(el: any, short: string) : void {
		return status.applyExplorerStatusClasses(this, el, short);
	}

	/**
	 * 写底栏内容：进度中用紧凑分段（↓ ✓35 ○76 120KB/s，分段上色），其他状态仍是纯文本。
	 * 颜色状态类仍按原来的长句判断，所以「同步中」去掉后进度照样是紫色。
	 */
	writeExplorerStatus(el: any, short: string) : void {
		return status.writeExplorerStatus(this, el, short);
	}

	/**
	 * 挂到 .workspace-drawer-header-info（手机左侧抽屉文件数那一行）。
	 * 桌面没有这个节点时静默跳过；抽屉重建后靠 MutationObserver / layout-change 补回。
	 */
	attachExplorerStatus() : void {
		return status.attachExplorerStatus(this);
	}

	ensureExplorerStatusObserver() : void {
		return status.ensureExplorerStatusObserver(this);
	}

	detachExplorerStatus() : void {
		return status.detachExplorerStatus(this);
	}

	/** 取消当前轮：推进 runToken，让所有循环在下一个检查点退出 */
	cancelSync(): void {
		if (!this.syncing) return;
		this.cancelRequested = true;
		this.cancelToken = this.currentToken;
		this.runToken++;
		this.resetQueuedSync();
		this.progressNotice = null;
		this.progressTextEl = null;
		this.setStatus("云同步 · 正在取消…");
	}

	refreshConflictBadge(): void {
		try {
			const n = this.conflicts.length;
			if (n > 0) {
				this.ribbonEl?.addClass?.("cms-ribbon-conflict");
				this.ribbonEl?.setAttribute?.("aria-label", `云同步 · ${n} 个未处理冲突`);
			} else {
				this.ribbonEl?.removeClass?.("cms-ribbon-conflict");
				this.ribbonEl?.setAttribute?.("aria-label", "云同步：立即同步");
			}
		} catch {
			/* ribbon 不可用就算了 */
		}
	}

	connectionKey(): string {
		return `${String(this.settings.serverUrl || "").replace(/\/+$/, "")}\n${this.settings.vaultId}`;
	}

	/**
	 * 服务器或仓库 ID 变了必须重置游标和本地索引：
	 * 旧 lastRev 拉到新库会跳过全部历史，旧 files 索引还会把新库文件误判成删除。
	 * 只在 sync 开头做一次，避免设置页每敲一个字符就清一次索引。
	 */
	async ensureConnectionState(): Promise<void> {
		const key = this.connectionKey();
		if (!this.settings.connKey) {
			this.settings.connKey = key;
			// 从没有 connKey 的旧版升级上来：先做一次安全对账，
			// 避免升级后、首次同步前换了服务器/仓库却仍沿用旧 lastRev。
			if (this.settings.lastRev > 0) {
				this.settings.lastRev = 0;
				this.settings.lastFullRescan = 0;
				this.fullRescan = true;
				this.pendingFullReconcile = true;
				await this.persist();
				new Notice("首次启用连接校验，已重置同步游标并全量对账一次", 8000);
			}
			return;
		}
		if (this.settings.connKey === key) return;
		this.settings.connKey = key;
		this.files = {};
		this.folders = {};
		this.conflicts = [];
		this.dirty.clear();
		this.dirtyDeleted.clear();
		this.renames = [];
		this.deferred.clear();
		this.skippedEntries = [];
		this.pullFailed.clear();
		this.remoteDeletedDirs.clear();
		this.failedPaths.clear();
		this.folderDirty.clear();
		this.pendingInferredDeletes.clear();
		this.heldLocal.clear();
		this.baselineOrphansPending = false;
		this.lastFullManifestLive.clear();
		this.readOnlyGate = "";
		this.vaultEpoch = "";
		this.pendingEpoch = "";
		this.settings.lastRev = 0;
		this.settings.lastFullRescan = 0;
		this.fullRescan = true;
		this.pendingFullReconcile = true;
		await this.persist();
		await this.persistQueue();
		this.refreshConflictBadge();
		new Notice("服务器或仓库已变更，已重置同步索引；本轮会全量拉取", 8000);
	}

	/** 只读闸门（D2）：回滚/换库/墓碑过期时停同步，等用户确认；状态持久化，重启不丢 */
	async setReadOnlyGate(reason: string, serverEpoch = ""): Promise<void> {
		if (this.readOnlyGate === reason) return;
		this.readOnlyGate = reason;
		this.pendingEpoch = serverEpoch;
		this.pendingFullReconcile = true;
		this.stopWatch();
		await this.persist();
		await this.persistQueue();
		this.setStatus("云同步 · 需确认");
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

	/** 用户确认后重建基线：采纳新 epoch、游标归零、跑一次全量（保留 files 索引，同 hash 不重下） */
	async confirmRebuildBaseline(): Promise<void> {
		if (!this.readOnlyGate) {
			new Notice("当前没有待确认的同步保护");
			return;
		}
		if (this.pendingEpoch) this.vaultEpoch = this.pendingEpoch;
		this.readOnlyGate = "";
		this.pendingEpoch = "";
		this.settings.lastRev = 0;
		this.pendingFullReconcile = true;
		this.baselineOrphansPending = true;
		this.lastFullManifestLive.clear();
		this.deferred.clear();
		this.pullFailed.clear();
		await this.persist();
		await this.persistQueue();
		this.startWatch();
		void this.sync(true, false, false, "manual");
	}

	/** 同步中再来一轮：记下 quiet/trigger，补跑时沿用（D9） */
	enqueueSync(manual: boolean, quiet: boolean, trigger: string): void {
		const next = queueSyncRequest(this.queuedSyncSnapshot(), { manual, quiet, trigger });
		this.pendingSync = next.pending;
		this.pendingManual = next.manual;
		this.pendingQuiet = next.quiet;
		this.pendingTrigger = next.trigger;
	}

	queuedSyncSnapshot(): QueuedSync {
		return {
			pending: this.pendingSync,
			manual: this.pendingManual,
			quiet: this.pendingQuiet,
			trigger: this.pendingTrigger,
		};
	}

	resetQueuedSync(): void {
		this.pendingSync = EMPTY_QUEUED_SYNC.pending;
		this.pendingManual = EMPTY_QUEUED_SYNC.manual;
		this.pendingQuiet = EMPTY_QUEUED_SYNC.quiet;
		this.pendingTrigger = EMPTY_QUEUED_SYNC.trigger;
	}

	scheduleQueuedRerun(): void {
		const args = queuedRerunArgs(this.queuedSyncSnapshot());
		this.resetQueuedSync();
		if (this.pendingSyncTimer !== null) globalThis.clearTimeout(this.pendingSyncTimer);
		this.pendingSyncTimer = globalThis.setTimeout(() => {
			this.pendingSyncTimer = null;
			void this.sync(args.manual, args.incremental, args.quiet, args.trigger);
		}, 1500);
	}

	/** 设置页用：当前闸门原因 */
	gateReason(): string {
		return this.readOnlyGate;
	}

	async sync(manual: boolean, incremental = false, quiet = false, trigger = ""): Promise<void> {
		// 只读闸门：用户确认前不同步（D2）；watch 已停，这里兜住定时器/编辑等入口
		if (this.readOnlyGate) {
			this.setStatus("云同步 · 需确认");
			if (manual) new Notice("同步保护中：请先运行「确认并重建同步基线」", 8000);
			return;
		}
		if (this.settings.paused && !manual) return;
		if (this.syncing) {
			this.enqueueSync(manual, quiet, trigger || (manual ? "manual" : ""));
			if (manual) new Notice("正在同步中，完成后再跑一轮");
			return;
		}
		if (!this.settings.serverUrl) {
			if (manual) new Notice("先到插件设置里填服务器地址");
			return;
		}
		this.cancelRequested = false;
		// 服务器/仓库换了：先清游标和索引，再走首轮全量拉取
		await this.ensureConnectionState();
		// ensureConnectionState 里可能有 await：两个“立即同步”同时进来时，后到的排队
		if (this.syncing) {
			this.enqueueSync(manual, quiet, trigger || (manual ? "manual" : ""));
			if (manual) new Notice("正在同步中，完成后再跑一轮");
			return;
		}
		// 取消恰好发生在 ensure 期间：别再启动这一轮
		if (this.cancelRequested) {
			this.cancelRequested = false;
			if (manual) new Notice("已取消本轮同步", 4000);
			return;
		}
		// 每日全量到期检查（D1）：只在启动/前台/心跳/网络恢复这类触发器上检查，
		// watch/编辑触发不得升级为全量（I1）。到期以“每日到期”名义分派 FULL。
		const legacy = this.settings.schedulerMode === "legacy";
		if (
			!legacy &&
			!this.fullRescan &&
			!this.pendingFullReconcile &&
			this.settings.lastRev > 0 &&
			!isLightSyncTrigger(trigger)
		) {
			const hours = Number(this.settings.fullReconcileHours ?? 24) || 24;
			const last = this.lastFullReconcile || Number(this.settings.lastFullRescan ?? 0);
			// 时钟回拨保护：now < last 视为到期一次，执行后钳制（8.10）
			if (Date.now() - last > hours * 3600 * 1000 || Date.now() < last) {
				this.pendingFullReconcile = true;
				void this.persistQueue();
			}
		}
		// legacy 回滚模式：保留旧的 7 天全量重扫
		if (
			legacy &&
			!this.fullRescan &&
			this.settings.lastRev > 0 &&
			Date.now() - Number(this.settings.lastFullRescan ?? 0) > 7 * 24 * 3600 * 1000
		) {
			this.fullRescan = true;
		}
		// FULL 只能由手动全量、每日到期（pending）、版本/连接变化（fullRescan）、首次同步触发；
		// watch/编辑即使有 pending/fullRescan 也只跑增量，pending 留给下一个合法触发器。
		// 全量刚失败或服务端只超前一小段时，先增量把游标推上去（否则 iOS 会卡在 since=0）。
		const fullDecision = shouldRunFull({
			manual,
			trigger,
			lastRev: this.settings.lastRev,
			fullRescan: this.fullRescan,
			pendingFullReconcile: this.pendingFullReconcile,
			legacy,
			incremental,
			knownServerRev: this.lastKnownServerRev,
			lastFullFailAt: this.lastFullFailAt,
			fullBackoffMs: this.fullBackoffMs,
		});
		const runFull = fullDecision.runFull;
		if (
			!runFull &&
			(this.fullRescan || this.pendingFullReconcile) &&
			(fullDecision.reason === "full-backoff" || fullDecision.reason === "small-gap")
		) {
			console.warn("[cloud-merge-sync] 推迟全量对账，本轮改增量：", fullDecision.reason);
		}
		this.syncing = true;
		this.lastTick = Date.now();
		this.clearRetry();
		const token = ++this.runToken;
		this.currentToken = token;
		this.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0, hashCalls: 0, hashedBytes: 0, sweepMs: 0, manifestEntries: 0, trigger: "", mode: "" };
		this.stats.trigger = trigger || (manual ? "manual" : incremental ? "incremental" : "auto");
		this.stats.mode = runFull ? "full" : "incremental";
		this.failedPaths.clear();
		this.runIssues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] };
		this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
		this.speedSamples = [];
		this.lastSpeedBps = null;
		this.transferBytes = 0;
		this.backgroundPaused = false;
		this.setStatus("云同步 · 同步中…");
		// 0.11.5：不再弹同步进度浮窗（手动/自动都不弹），进度只写状态栏和手机文件数底栏
		this.progressNotice = null;
		this.progressTextEl = null;
		let ok = false;
		try {
			if (runFull) {
				// 首次同步必须先拉一遍建立基线，否则每个文件都会因为 base 为空被当成并发新建，
				// 服务端会给你刷出一堆冲突副本。排除项变更后的全量重扫也走同样流程，
				// 但用的是 fullRescan 这个内存标志，不会把 lastRev 清零、误触“首次同步”分支。
				this.lastFullAttempt = Date.now();
				void this.persistQueue();
				const first = this.settings.lastRev === 0;
				// 首轮拉取有任何一个文件失败都不能继续上传：
				// 手机端文件索引没加载完时，继续上传会把“本地没看到”误判成“用户删了”，
				// 从而把云端文件批量删掉。
				const pulled = await this.pullChanges(this.fullRescan);
				if (!pulled) {
					if (this.readOnlyGate) throw new Error(SUPERSEDED); // 闸门已提示，静默退出
					throw new Error(
						`${first ? "首次同步" : "全量重扫"}拉取未完成，已中止上传，避免把云端文件误判为本地删除；稍后会自动重试`
					);
				}
				await this.persist();
				await this.pushChanges(false);
				// 首轮是“先拉基线再推”，推完必须再拉一次把 lastRev 前移，
				// 否则下一轮仍会被当成首次同步，先拉旧清单把刚改名的旧路径又建回来。
				await this.pullChanges();
				await this.persist();
				this.fullRescan = false;
				this.settings.lastFullRescan = Date.now();
				// 全部成功才更新 lastFullReconcile、清 pending（I5）
				this.lastFullReconcile = Date.now();
				this.pendingFullReconcile = false;
				this.pendingInferredDeletes.clear();
				this.fullFailStreak = 0;
				this.lastFullFailAt = 0;
				this.fullBackoffMs = 0;
				await this.persistQueue();
			} else {
				// 增量常态（A8）：元数据 sweep 补记外部改动 → 先拉后推 → 再拉吸收合并结果。
				// 不读文件内容、不做目录树 IO、不做推断删除。
				this.statSweep();
				const pulled = await this.pullChanges();
				if (!pulled) {
					if (this.readOnlyGate) throw new Error(SUPERSEDED);
					throw new Error("拉取未完成，已中止上传，避免在旧 base 上盲目合并；稍后会自动重试");
				}
				await this.persist();
				await this.pushDirty();
				// 推送后必须再拉一次：服务端可能刚生成了合并结果或冲突副本。
				await this.pullChanges();
				await this.persist();
			}
			this.settings.lastSync = Date.now();
			await this.persist();
			this.failCount = 0;
			ok = true;
			const s = this.stats;
			const issues = this.issueSummary();
			let msg =
				`上传 ${s.push}｜下载 ${s.pull}｜删除 ${s.del}` +
				(s.dirs ? `｜目录 ${s.dirs}` : "") +
				(s.conflict ? `｜冲突 ${s.conflict}` : "") +
				(s.moved ? `｜重命名 ${s.moved}` : "") +
				(s.skipped ? `｜跳过 ${s.skipped}` : "") +
				(s.kept ? `｜保留本地 ${s.kept}` : "") +
				(s.failed ? `｜失败 ${s.failed}` : "");
			if (s.failed && this.failedPaths.size) {
				const sample = Array.from(this.failedPaths).slice(0, 3);
				msg += `；失败示例：${sample.join("、")}${this.failedPaths.size > 3 ? "…" : ""}`;
			}
			if (issues) msg += `｜${issues}`;
			this.recordLog(s.failed === 0, msg);
			this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
			this.speedSamples = [];
			this.lastSpeedBps = null;
			this.refreshConflictBadge();
			// 0.11.5：同步结果/部分失败不再弹窗，汇总只写进日志和底栏（状态栏 + 手机文件数旁）
			this.setStatus(this.syncResultStatus(s, issues));
			// manual 策略下，手动同步结束直接打开冲突列表；自动同步发现新冲突时提示一次，
			// 不再只亮角标让用户完全不知道发生了什么。
			if (manual && this.settings.conflictPolicy === "manual" && this.conflicts.length > 0) {
				this.showConflicts();
			} else if (
				!manual &&
				this.settings.conflictPolicy === "manual" &&
				this.conflicts.length > this.conflictNoticeCount
			) {
				new Notice(
					`有 ${this.conflicts.length} 个未处理冲突，打开命令面板「查看未处理的冲突」处理`,
					8000
				);
			}
			this.conflictNoticeCount = this.conflicts.length;
		} catch (e: any) {
			const msg = String(e?.message ?? e);
			// 这一轮已经被新一轮接管（多半是后台回来强行续传），静默退出
			if (msg === SUPERSEDED) return;
			console.error("[cloud-merge-sync]", e);
			// 先把这一轮已经成功的进度落盘，重试时不用从头再来
			try {
				await this.persist();
			} catch {
				/* 落盘失败不掩盖原始错误 */
			}
			this.recordLog(false, msg);
			this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
			this.speedSamples = [];
			this.lastSpeedBps = null;
			const brief = shortFailReason(msg);
			const wait = this.nextRetryDelay(msg);
			if (wait > 0) {
				// 进度/中断/失败都写底栏，不再弹「同步中断」「同步失败」窗
				this.setStatus(`云同步 · 中断：${brief}，${Math.round(wait / 1000)}s 后续传`);
			} else {
				this.setStatus(`云同步 · 失败：${brief}`);
			}
		} finally {
			// 全量失败/被后台顶掉都要退避：否则 iOS 回前台立刻又 since=0
			if (!ok && runFull) this.noteFullFailure();
			if (token === this.runToken) {
				this.progressNotice = null;
				this.progressTextEl = null;
				this.syncing = false;
				// 实时降级恢复：本轮成功就回到长轮询＋正常心跳间隔（Phase 2）
				if (ok && this.watchDegraded) {
					this.watchDegraded = false;
					this.watchFailures = 0;
					this.restartTimer();
					this.startWatch();
				}
				// 同步过程中又有新改动 / 又被点了一次：结束后补一轮增量，不丢。
				// 有失败文件时不要自动重排，否则一个坏文件会变成死循环。
				// 补跑条件只统计“可推送”的队列（D5）：冲突副本/备份/排除项不算，
				// 否则编辑一个冲突副本就会永久 1.5 秒空转。
				const pushableDirty = Array.from(this.dirty).some((p) => !this.isUnpushablePath(p));
				if (
					this.pendingSync ||
					(ok && this.stats.failed === 0 && (pushableDirty || this.dirtyDeleted.size || this.renames.length || this.folderDirty.size))
				) {
					if (!this.pendingSync) {
						// 只有 dirty 补跑：必须走增量，不能把刚跑完的手动全量再升一轮。
						// quiet/watch 沿用本轮，避免 watch 补跑弹窗（D9）。
						const t = trigger === "watch" || trigger === "edit" ? trigger : "edit";
						this.enqueueSync(false, quiet, t);
					}
					this.scheduleQueuedRerun();
				}
			} else if (this.cancelRequested && token === this.cancelToken) {
				// 旧轮真正退出了，才放开 syncing；期间点过“立即同步”的，这里补跑
				this.cancelRequested = false;
				this.syncing = false;
				this.setStatus("云同步 · 已取消");
				if (this.pendingSync) {
					this.scheduleQueuedRerun();
				}
			}
		}
	}

	/* ---------------------- 断线自动续传 ---------------------- */

	retryTimer: number | null = null;
	failCount = 0;

	clearRetry(): void {
		if (this.retryTimer !== null) {
			globalThis.clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	/** 返回重试等待毫秒数；0 表示不重试（配置错或已放弃）。D8：1s/2s/5s/10s/30s＋抖动 */
	nextRetryDelay(msg: string): number {
		if (!this.settings.autoRetry) return 0;
		// 批量删除保护是“等用户确认”的终止态，自动重试只会反复弹窗。
		if (msg.includes("安全检查：")) return 0;
		// 4xx 是配置/权限问题，重试只会一直错；429 是限流，稍后必须再来
		const m = /HTTP (\d{3})/.exec(msg);
		const code = m ? Number(m[1]) : 0;
		if (code && code < 500 && code !== 429) return 0;
		if (this.failCount >= 8) return 0;
		const table = [1000, 2000, 5000, 10000, 30000];
		let delay = table[Math.min(this.failCount, table.length - 1)];
		if (code === 429) {
			// 服务端给了 Retry-After 就按它来，否则至少等 10 秒
			const ra = /retry-after[:\s]+(\d+)/i.exec(msg);
			delay = ra ? Math.max(1000, Number(ra[1]) * 1000) : Math.max(10000, delay);
		}
		delay = Math.round(delay * (0.8 + Math.random() * 0.4));
		this.failCount++;
		this.clearRetry();
		this.setStatus(
			code === 429
				? `云同步 · 被限流，${Math.round(delay / 1000)} 秒后重试`
				: `云同步 · ${Math.round(delay / 1000)} 秒后重试`
		);
		this.retryTimer = globalThis.setTimeout(() => {
			this.retryTimer = null;
			void this.sync(false, this.settings.schedulerMode !== "legacy", true, "retry");
		}, delay);
		return delay;
	}

	/** 全量失败退避：同一轮 SUPERSEDE/finally 可能各走一次，2 秒内只记一回 */
	noteFullFailure(): void {
		const now = Date.now();
		if (this.lastFullFailAt && now - this.lastFullFailAt < 2000) return;
		this.fullFailStreak++;
		this.lastFullFailAt = now;
		this.fullBackoffMs = nextFullBackoffMs(this.fullFailStreak);
		void this.persistQueue();
	}

	/** 从后台回来时，判断上次是不是“假死”，是就强行解锁；然后先本地对账再增量（A12/C5） */
	resumeFromBackground(): void {
		const wasBackgroundPaused = this.backgroundPaused;
		this.backgroundPaused = false;
		if (this.syncing && Date.now() - this.lastTick > 90000) {
			// 先让旧轮次作废，再清 syncing：旧轮次醒来后会在下一个检查点自行退出，不会和新轮抢着写
			// 不重置 lastRev：persist 已把游标/队列落盘，下一轮增量从断点续
			const wasFull = this.stats.mode === "full";
			this.runToken++;
			this.syncing = false;
			if (wasFull) this.noteFullFailure();
			this.setStatus("云同步 · 连接已断开，准备续传");
		} else if (wasBackgroundPaused && this.syncing) {
			this.setStatus("云同步 · 同步中…");
		}
		void (async () => {
			// 前台恢复每次都跑 resumeReconcile：补记后台期间的外部改动，不做删除推断
			await this.localReconcile("resume");
			const inc = this.settings.schedulerMode !== "legacy";
			if (this.retryTimer !== null) {
				this.clearRetry();
				if (!this.syncing) void this.sync(false, inc, true, "foreground");
				return;
			}
			if (this.settings.syncOnFocus && !this.syncing) void this.sync(false, inc, true, "foreground");
		})();
	}

	/* ------------------------ 自动热更新 ------------------------ */

	updateBusy = false;
	updateUserClicked = false;
	lastCheckAt = 0;
	/** 磁盘上 manifest.json 的版本。热更新后就地重载时，内存里的 manifest 还是旧的，只能自己读盘 */
	diskVersion = "";

	/** 正在跑的代码版本（热更新写盘后重启前，这个版本不会变） */
	runningVersion(): string {
		return this.manifest.version;
	}

	/** 磁盘上已安装的版本：热更新后会比 runningVersion 新，提示“重启生效” */
	installedVersion(): string {
		return this.diskVersion && isNewerVersion(this.diskVersion, this.manifest.version)
			? this.diskVersion
			: this.manifest.version;
	}

	/** 兼容旧调用：更新基线看的是磁盘版本，不是正在跑的版本 */
	currentVersion(): string {
		return this.installedVersion();
	}

	/** 插件自己所在的目录。manifest.dir 可能是空的，这时按 configDir 推一个，绝不写到别处 */
	pluginDir(): string {
		const cfg = (this.app.vault as any).configDir || ".obsidian";
		const id = this.manifest.id;
		const own = (this.manifest.dir || "").replace(/\/+$/, "");
		if (own && own.endsWith(`/plugins/${id}`)) return own;
		return `${cfg}/plugins/${id}`;
	}

	/** 热更新会改写 manifest.json，但 Obsidian 不会刷新内存里的 manifest，这里补一刀 */
	async readDiskVersion(): Promise<string> {
		try {
			const raw: string = await (this.app.vault.adapter as any).read(`${this.pluginDir()}/manifest.json`);
			const v = JSON.parse(raw)?.version;
			if (typeof v === "string" && v) this.diskVersion = v;
		} catch {
			/* 读不到就沿用内存里的 */
		}
		return this.currentVersion();
	}

	/** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
	updateMode(): UpdateMode {
		if (this.settings.updateMode === "auto" || this.settings.updateMode === "notify" || this.settings.updateMode === "off") {
			return this.settings.updateMode;
		}
		return this.settings.autoUpdate === false ? "off" : "auto";
	}

	/** 从 GitHub Release 取最新版本；只走 github.com 的 release 直链，不依赖 api.github.com */
	async githubRelease(): Promise<any | null> {
		const manifestUrl = `${GITHUB_DL_LATEST}/manifest.json`;
		try {
			const man = await this.getJsonOnce(manifestUrl, 6000);
			const ver = String(man?.version ?? "");
			if (!ver) return null;
			return {
				source: "github",
				version: ver,
				manifest: man,
				mainUrl: `${GITHUB_DL_LATEST}/main.js`,
				stylesUrl: `${GITHUB_DL_LATEST}/styles.css`,
				size: 0,
				sha256: "",
			};
		} catch {
			return null;
		}
	}

	/** 从服务器或 GitHub 拿新版本。manual=true 表示用户主动点了「检查更新」 */
	async checkUpdate(silent: boolean, manual = false): Promise<void> {
		if (this.updateBusy) {
			// 已经在查：这一次点击并进当前这一轮，不再排第二轮。
			// 若当前是静默自动检查，结束时仍把结果告诉用户。
			if (manual) this.updateUserClicked = true;
			return;
		}
		// 手动检查不受「自动检查更新」开关影响，否则点了按钮会毫无反应
		if (!manual && this.updateMode() === "off") return;
		// 一分钟内重复触发（启动检查 + 手动点击）只算一次，避免两轮下载叠在一起
		if (silent && Date.now() - this.lastCheckAt < 60000) return;
		this.lastCheckAt = Date.now();
		// 自动检查碰上同步就稍后再问。手动点「检查更新」当场查这一次，不排到同步结束后再查。
		if (this.syncing && !manual) {
			globalThis.setTimeout(() => void this.checkUpdate(silent, manual), 60000);
			return;
		}
		this.updateBusy = true;
		if (manual) this.updateUserClicked = true;
		let updNotice: Notice | null = null;
		try {
			// 服务器和 GitHub 同时问，任何一个慢都不拖住另一个
			const [info, gh] = await Promise.all([
				this.getJsonOnce("/v1/plugin/latest", 6000),
				this.githubRelease(),
			]);
			const srvVer = String(info?.version ?? "");
			const ghVer = String(gh?.version ?? "");
			let remote = "";
			let pack: any = null;
			if (srvVer) {
				remote = srvVer;
				pack = {
					source: "server",
					version: srvVer,
					manifest: info?.manifest ?? null,
					mainUrl: "/v1/plugin/main.js",
					stylesUrl: "/v1/plugin/styles.css",
					size: Number(info?.size ?? 0),
					sha256: String(info?.sha256 ?? ""),
				};
			}
			if (ghVer && (!remote || isNewerVersion(ghVer, remote))) {
				remote = ghVer;
				pack = gh;
			}
			if (remote) {
				this.latestRemote = { version: remote, checkedAt: Date.now() };
				this.remoteNotes =
					pack?.source === "server" && Array.isArray(info?.notes) ? info.notes.map((x: any) => String(x)) : [];
			}
			if (!remote) {
				if (!silent || this.updateUserClicked) new Notice("检查更新失败：服务器和 GitHub 都连不上", 6000);
				return;
			}
			const cur = await this.readDiskVersion();
			// 已经落盘过的版本就不再下载。热更新后内存里的 manifest 版本没变，
			// 只比对 manifest 会造成"下完又发现有新版"的死循环。
			const done = this.settings.installedVersion ?? "";
			const baseline = isNewerVersion(done, cur) ? done : cur;
			if (!remote || !isNewerVersion(remote, baseline)) {
				if (!silent || this.updateUserClicked) new Notice(`已是最新版本 ${cur}`);
				return;
			}
			if (this.updateMode() === "notify" && !manual && !this.updateUserClicked) {
				new Notice(`发现新版本 ${remote}，可在设置里手动更新`, 8000);
				return;
			}

			// 新版本要求的 Obsidian 比当前还高：装上去重启就加载不了，宁可不更新
			const needApp = String(pack?.manifest?.minAppVersion ?? "");
			const haveApp = String((this.app as any).appVersion ?? "");
			if (needApp && haveApp && isNewerVersion(needApp, haveApp)) {
				new Notice(`新版本需要 Obsidian ${needApp}，当前是 ${haveApp}，已跳过`, 10000);
				return;
			}

			// 全程只用一条提示，避免一次更新弹四五个浮窗
			updNotice = new Notice(`正在更新到 ${remote}…`, 0);
			const expected = String(pack?.sha256 ?? "");
			const expectSize = Number(pack?.size ?? 0);
			const buf = await this.getBin(pack.mainUrl, 180000);
			// 服务器已经把 sha256/size 算好了：截断的响应绝不能写进 main.js，
			// 否则重启后插件加载失败，坏代码也没法再执行自动更新。
			if (expectSize > 0 && buf.byteLength !== expectSize) {
				throw new Error(`下载不完整：${buf.byteLength}/${expectSize} 字节`);
			}
			if (expected) {
				const got = await sha256Hex(buf);
				if (!got) {
					console.warn("[cloud-merge-sync] 当前环境没有 WebCrypto，跳过插件包哈希校验");
				} else if (got !== expected) {
					throw new Error(`插件包校验失败：sha256 ${got.slice(0, 12)}… != ${expected.slice(0, 12)}…`);
				}
			}
			const dir = this.pluginDir();
			const adapter: any = this.app.vault.adapter;
			// 先写临时文件，校验通过的内容再换上去；中途失败最多留下一个 .new
			await adapter.writeBinary(`${dir}/main.js.new`, buf);
			try {
				await adapter.rename(`${dir}/main.js.new`, `${dir}/main.js`);
			} catch {
				await adapter.writeBinary(`${dir}/main.js`, buf);
				try {
					await adapter.remove(`${dir}/main.js.new`);
				} catch {
					/* 临时文件删不掉不影响使用 */
				}
			}
			const manOk = pack?.manifest && pack.manifest.id === this.manifest.id ? pack.manifest : null;
			await adapter.write(
				`${dir}/manifest.json`,
				JSON.stringify(manOk ?? { ...this.manifest, version: remote }, null, "\t")
			);
			// 样式表一起更新，否则手机端排版还是旧样式
			try {
				const css = await this.getText(pack.stylesUrl);
				if (css.trim()) await adapter.write(`${dir}/styles.css`, css);
			} catch {
				/* 老服务端没有这个文件就算了 */
			}

			// 先记下落盘版本：就算 Obsidian 没刷新内存里的 manifest，也不会反复下载
			this.settings.installedVersion = remote;
			this.diskVersion = remote;
			await this.persist();

			// 只写盘，不自动重载。从插件自己的回调里 disable/enable 会把设置页顶掉，
			// 移动端还会在插件列表里留下重复条目，并把自己再触发一遍。
			updNotice.hide();
			if (!silent || this.updateUserClicked) {
				try {
					new UpdateReadyModal(this, remote).open();
				} catch {
					new Notice(`插件已更新到 ${remote}，重启 Obsidian 后生效`, 10000);
				}
			} else {
				new Notice(`插件已更新到 ${remote}，重启 Obsidian 后生效`, 10000);
			}
		} catch (e: any) {
			if (!silent || this.updateUserClicked) {
				new Notice(`更新失败：${e?.message ?? e}；可以在 BRAT 里点 Check for updates 更新`, 12000);
			}
		} finally {
			try {
				updNotice?.hide();
			} catch {
				/* 提示可能已经关了 */
			}
			this.updateBusy = false;
			this.updateUserClicked = false;
		}
	}

	/** 合并内置说明与服务器给的最新说明 */
	changelogEntries(): ChangelogEntry[] {
		const list = CHANGELOG.map((e) => ({ ...e, items: [...e.items] }));
		const remoteVer = this.latestRemote.version;
		if (remoteVer && this.remoteNotes.length) {
			const hit = list.find((e) => e.version === remoteVer);
			if (hit) hit.items = [...this.remoteNotes];
			else list.unshift({ version: remoteVer, date: "", items: [...this.remoteNotes] });
		}
		return list;
	}

	recordLog(ok: boolean, msg: string): void {
		const s = this.stats;
		this.logs.unshift({
			ts: Date.now(),
			push: s.push,
			pull: s.pull,
			del: s.del,
			conflict: s.conflict,
			rev: this.settings.lastRev,
			ok,
			msg,
		});
		if (this.logs.length > 50) this.logs.length = 50;
		void this.persist();
	}

	getExcludeList(): string[] {
		return this.settings.excluded
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}

	async setExcludeList(list: string[]): Promise<void> {
		const uniq = Array.from(
			new Set(list.map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
		);
		this.settings.excluded = uniq.join(", ");
		// 排除项变了就从头对一遍清单，否则被跳过的文件永远补不回来。
		// 这里不能把 lastRev 清零：那会误走“首次同步”分支，把本地已经删掉的文件又从云端拉回来。
		this.fullRescan = true;
		this.pendingFullReconcile = true;
		await this.persist();
		await this.persistQueue();
	}

	isExcluded(p: string): boolean {
		// .git / .obsidian / .trash 不管在第几层都不同步：服务端也会拒绝这些目录，
		// 而且嵌套仓库的 .git 里全是对象文件，传上去只会刷失败。
		const segs = p.split("/");
		if (segs.includes(".git") || segs.includes(".obsidian") || segs.includes(".trash")) return true;
		return this.getExcludeList().some((x) => p === x || p.startsWith(x + "/"));
	}

	async mtimeOf(path: string): Promise<number> {
		try {
			const st = await this.app.vault.adapter.stat(path);
			return st ? Number(st.mtime ?? 0) : 0;
		} catch {
			// 读不到就是读不到，不能返回 Date.now()；否则一次临时失败会被当成“本地刚改过”，永久跳过拉取。
			return 0;
		}
	}

	/** 索引里看不到不代表文件没了：删除前直接问文件系统 */
	async pathExists(p: string): Promise<boolean> {
		if (this.app.vault.getAbstractFileByPath(p)) return true;
		try {
			const st = await this.app.vault.adapter.stat(p);
			if (st) return true;
		} catch {
			/* 文件不存在 */
		}
		try {
			const listed = await (this.app.vault.adapter as any).list(p);
			return !!listed;
		} catch {
			return false;
		}
	}

	/* ---------- 上传：只送改动，服务端负责合并 ---------- */

	/* ---------- 大文件分块上传 ---------- */

	async uploadChunked(
		f: TFile,
		rec: any,
		size: number,
		readChunk: (start: number, end: number) => Promise<ArrayBuffer>,
		sha256 = ""
	): Promise<any> {
		return push.uploadChunked(this, f, rec, size, readChunk, sha256);
	}

	/**
	 * 桌面端直接按偏移读磁盘，避免为了分块上传先把整个大文件 readBinary 进内存。
	 * 手机端没有 Node fs，返回 null，调用方退回原来的整份读取（受 maxFileMB 保护）。
	 */
	desktopReader(path: string): { read: (start: number, end: number) => Promise<ArrayBuffer>; close: () => void } | null {
		return push.desktopReader(this, path);
	}

	/** 流式算整个文件的 sha256：桌面端有 Node crypto；算不出来就返回空串，不带字段 */
	async hashReader(
		reader: { read: (start: number, end: number) => Promise<ArrayBuffer> },
		size: number
	): Promise<string> {
		return push.hashReader(this, reader, size);
	}

	/** 当前本地状态；读不到返回 null（按“已变化”处理，宁可下轮重推也不覆盖新编辑） */
	async currentStat(path: string): Promise<{ mtime: number; size: number } | null> {
		return push.currentStat(this, path);
	}

	/**
	 * 应用上传结果。beforeMtime/beforeSize 是上传前记下的本地状态：
	 * 上传期间用户又改了文件时不要覆写本地，也不要清 dirty，下一轮重新推送。
	 * 返回 true 表示结果已应用到本地；false 表示本地在传输期间又变了。
	 */
	async applyPushResult(f: TFile, res: any, beforeMtime?: number, beforeSize?: number): Promise<boolean> {
		return push.applyPushResult(this, f, res, beforeMtime, beforeSize);
	}

	/** 服务端返回 deleted-remotely：不复活墓碑；本地没改就删，改过就留本地副本 */
	async handleDeletedRemotely(f: TFile, res: any): Promise<void> {
		return deleteOps.handleDeletedRemotely(this, f, res);
	}

	/** 只有网络/超时、鉴权失败和 5xx 才值得中断整轮；4xx 和本地写盘错误都只影响单个文件 */
	isFatal(e: any): boolean {
		const raw = String(e?.message ?? e);
		if (this.isMissingFileError(e)) return false;
		if (this.isLocalError(e)) return false;
		const m = /HTTP (\d{3})/.exec(raw);
		if (!m) return true; // 网络错误/超时/协议异常：整轮停下来重试更稳
		const code = Number(m[1]);
		if (code === 401 || code === 403) return true;
		if (code >= 500) return true; // 507 磁盘满也走这里
		// 其余 4xx（400 坏路径、409 类型冲突/need-children、429 限流）都按单文件失败处理
		return false;
	}

	/** 本地磁盘/文件名/文件提供者错误：只跳过这个文件，不要中断整轮 */
	isLocalError(e: any): boolean {
		const raw = String(e?.message ?? e);
		// 网络/超时类单独归类：不能因为文本里带 timeout / net:: 就误判成本地写盘错误
		if (/已超时|网络超时|net::|timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|EPIPE|socket hang up|fetch failed/i.test(raw)) {
			return false;
		}
		return /ENOSPC|EACCES|EPERM|EROFS|EBUSY|EINVAL|ENAMETOOLONG|EILSEQ|ENOTDIR|EISDIR|EEXIST|already exists|destination file already exists|invalid (?:file|path|name)|filename|文件名|非法|路径不合法|file provider|NSFileProvider|iCloud|文件提供者/i.test(
			raw
		);
	}

	/** Obsidian/iOS 在文件被回收、iCloud 未下载完时抛出的“不存在”类错误 */
	isMissingFileError(e: any): boolean {
		return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
			String(e?.message ?? e)
		);
	}

	noteFailure(path: string, e: any): void {
		this.stats.failed++;
		this.failedPaths.add(path);
		console.warn("[cloud-merge-sync] 单文件失败:", path, e);
	}

	/** 逐文件的问题只计数，结束时合并成一条提示，避免一轮弹十几个窗 */
	noteIssue(kind: "conflict" | "backup" | "deleteRefused" | "oversize", path: string): void {
		this.runIssues[kind]++;
		if (this.runIssues.sample.length < 3 && !this.runIssues.sample.includes(path)) {
			this.runIssues.sample.push(path);
		}
	}

	issueSummary(): string {
		const r = this.runIssues;
		const parts: string[] = [];
		// 冲突数已经在主摘要里，这里只补其它问题，避免重复
		if (r.backup) parts.push(`备份 ${r.backup}`);
		if (r.deleteRefused) parts.push(`拒绝删除 ${r.deleteRefused}`);
		if (r.oversize) parts.push(`超限 ${r.oversize}`);
		if (!parts.length) return "";
		const sample = r.sample.length
			? `（${r.sample.slice(0, 2).join("、")}${r.sample.length > 2 ? " 等" : ""}）`
			: "";
		return parts.join("｜") + sample;
	}

	bulkDeleteHeaders(): Record<string, string> {
		return deleteOps.bulkDeleteHeaders(this);
	}

	/** 服务端批量删除保护：优先按 JSON code 识别（0.11.8+），兼容旧文案正则 */
	isBulkDeleteBlocked(e: any): boolean {
		return deleteOps.isBulkDeleteBlocked(this, e);
	}

	/** 尽量取服务端 JSON 里的 error 文案，取不到再退回整条消息 */
	serverErrorText(e: any): string {
		const j = e?.json;
		if (j && typeof j === "object") return String(j.error ?? j.message ?? JSON.stringify(j));
		if (e?.text) return String(e.text);
		return String(e?.message ?? e);
	}

	/**
	 * 按路径问服务端状态：优先 POST /v1/path-status（{ vault, paths }，每批 ≤2048），
	 * 旧服务端 404/405/501 或响应缺字段时退回 GET manifest?since=0。
	 */
	async queryRemotePaths(
		paths: string[],
		opts: { needEntry?: boolean } = {}
	): Promise<RemotePathInfo[]> {
		return deleteOps.queryRemotePaths(this, paths, opts);
	}

	async queryRemotePathsViaManifest(paths: string[]): Promise<RemotePathInfo[]> {
		return deleteOps.queryRemotePathsViaManifest(this, paths);
	}

	/**
	 * 推断删除达到阈值时，先按服务端权威状态核对，不再靠“本地没有”直接删云端：
	 * - 服务端还活着：拉回本地（空目录建出来）；
	 * - 服务端是墓碑：只清本地索引，不再发删除；
	 * - 服务端没有：清掉陈旧索引。
	 * 这样 12 个 manifest + 11 个 _resources 目录不会再凑成 23 条把整轮同步卡死。
	 */
	async repairInferredMissing(fileDeletes: string[], folderDeletes: string[]): Promise<Set<string>> {
		return deleteOps.repairInferredMissing(this, fileDeletes, folderDeletes);
	}

	/**
	 * 批量删除保护。手机端 Obsidian 刚更新/刚启动时，vault 的文件索引可能还没加载完，
	 * 这时全量扫描会看到“0 个或明显变少的文件”，旧逻辑会把它们当成用户删除并推到云端。
	 * 这里在发出任何 delete 之前做一次比例检查；文件和目录合并计算，分母是跟踪文件数 + 目录数。
	 * 确认要批量删除的人可以临时打开设置里的开关。
	 */
	assertDeleteSafety(
		localFiles: number,
		localEntries: number,
		fileDeletes: string[],
		folderDeletes: string[] = []
	): void {
		return deleteOps.assertDeleteSafety(this, localFiles, localEntries, fileDeletes, folderDeletes);
	}

	/** 本地目录树：目录集合 + getAllLoadedFiles 数量，供建目录和删除闸门共用 */
	localFolders(): { dirs: Set<string>; loaded: number } {
		return deleteOps.localFolders(this);
	}

	/** 同步空目录：服务端只存文件时，新建仓库后空文件夹会消失 */
	async pushFolders(incremental: boolean, dirs: Set<string>): Promise<void> {
		return push.pushFolders(this, incremental, dirs);
	}

	/**
	 * 删除本地已不存在的目录：必须放在文件删除之后，且先子后父。
	 * 目录下还有跟踪文件（删除失败、被改动、冲突）时保留目录，下一轮再试；
	 * 服务端返回 409 need-children 说明里面还有存活子项，同样保留、不要循环重试。
	 */
	async pushFolderDeletes(folderDeletes: string[]): Promise<void> {
		return push.pushFolderDeletes(this, folderDeletes);
	}

	/** 先把改名前后的对应关系告诉服务端，历史才不会在新路径上从零开始 */
	async pushRenames(): Promise<void> {
		return push.pushRenames(this);
	}

	/** 全量轮里识别外部改名：旧路径已消失、新路径内容哈希相同，就走服务端 rename 迁移历史。 */
	async detectExternalMoves(
		all: TFile[],
		deletes: string[]
	): Promise<{ deletes: Set<string>; news: Set<string> }> {
		return push.detectExternalMoves(this, all, deletes);
	}

	/** 只用于改名识别：桌面端流式算，手机端小文件退回内存。 */
	async hashForMove(path: string, size: number): Promise<string> {
		return push.hashForMove(this, path, size);
	}

	/** 上传循环：全量轮与增量轮共用；成功后按 applyPushResult 决定是否清 dirty */
	async uploadFiles(todo: TFile[], maxBytes: number): Promise<void> {
		return push.uploadFiles(this, todo, maxBytes);
	}

	/** 增量轮创建新目录：只处理 folderDirty 队列，不做全树扫描（A5） */
	async pushFolderCreates(): Promise<void> {
		return push.pushFolderCreates(this);
	}

	/**
	 * 显式删除（D6）：只发 dirtyDeleted 里的文件意图，不做推断删除。
	 * ≤100 条沿用“等一个 10.5 秒窗口续删”；>100 条弹一次确认，确认后带确认头续删到清空。
	 * 无跟踪记录的路径用空 base 问服务端：没有条目→kept 清意图；有条目→conflict 拉回，绝不盲删。
	 * 返回 false 表示本轮删除被中止（调用方不再继续目录删除）。
	 */
	async pushExplicitDeletes(): Promise<boolean> {
		return push.pushExplicitDeletes(this);
	}

	/**
	 * D3：重建基线后，本地有而完整远端清单没有的文件进待决策列表，禁止静默上传。
	 * 中断后续跑也会再问一次（baselineOrphansPending 落在 sync-queue.json）。
	 */
	async ensureBaselineOrphanDecisions(): Promise<void> {
		return push.ensureBaselineOrphanDecisions(this);
	}

	async applyBaselineDecisions(
		paths: string[],
		decisions: Record<string, BaselineDecision>
	): Promise<void> {
		return push.applyBaselineDecisions(this, paths, decisions);
	}

	/**
	 * 消费 pendingInferredDeletes：先按服务端清单核对，再过删除闸门，最后才发 delete。
	 * 增量轮用这条轻量路径；全量轮把集合并进推断删除走同一套闸门。
	 */
	async processInferredFileDeletes(
		paths: string[],
		localFiles: number,
		localEntries: number
	): Promise<void> {
		return deleteOps.processInferredFileDeletes(this, paths, localFiles, localEntries);
	}

	/**
	 * 增量推送（A6）：只处理 dirty/dirtyDeleted/renames/folderDirty 队列。
	 * 不调用 getFiles()/getAllLoadedFiles()/localFolders()，不做推断删除，
	 * 不调用 detectExternalMoves()/repairInferredMissing()。
	 */
	async pushDirty(): Promise<void> {
		return push.pushDirty(this);
	}

	async pushChanges(incremental: boolean): Promise<void> {
		return push.pushChanges(this, incremental);
	}

	/* ---------- 下载：服务端为准 ---------- */

	/** 首次同步"先小后大"的分界线：小于这个的先拉，用户能马上开始看笔记 */
	static readonly SMALL_FILE = 256 * 1024;

	async pullChanges(forceFull = false): Promise<boolean> {
		const token = this.runToken;
		this.pullFailed.clear();
		// 排除项变更后的全量重扫：从 0 取完整清单，但不动 lastRev，成功后再前移
		const since = forceFull ? 0 : this.settings.lastRev;
		const q = `/v1/manifest?vault=${encodeURIComponent(this.settings.vaultId)}&since=${since}`;
		const man = await this.getJson(q);
		this.stats.manifestEntries = (man.entries as any[])?.length ?? 0;
		const manRev = Number(man.rev);
		if (manRev > 0) this.lastKnownServerRev = Math.max(this.lastKnownServerRev, manRev);
		// D3：完整清单用来判断「本地有、远端没有」；since=0 或 forceFull 才是完整 live 集
		if (since === 0 || forceFull) {
			this.lastFullManifestLive = new Set<string>();
			for (const e of man.entries as any[]) {
				if (!e?.deleted && !e?.dir && e?.path) this.lastFullManifestLive.add(String(e.path));
			}
		}
		// 换库保护（D7）：epoch 不一致 → 只读闸门，不推送不删除。旧服务端无字段按空串跳过。
		const serverEpoch = String(man.vault_epoch ?? "");
		if (serverEpoch) {
			if (!this.vaultEpoch) {
				this.vaultEpoch = serverEpoch;
				this.scheduleQueuePersist();
			} else if (serverEpoch !== this.vaultEpoch) {
				await this.setReadOnlyGate("epoch", serverEpoch);
				return false;
			}
		}
		// 回滚保护（I3）：游标只能单调前进，服务端 rev 变小必须走只读核对
		if (this.settings.lastRev > 0 && man.rev < this.settings.lastRev) {
			await this.setReadOnlyGate("rollback", serverEpoch);
			return false;
		}
		// 墓碑可见性（D3）：since 低于 min_visible_rev 可能漏掉已 GC 的删除。
		// 不清 files 索引：保留基线让同 hash 文件 noop，避免把本地旧稿当新文件复活删除。
		if (man.full_required) {
			await this.setReadOnlyGate("tombstone-gap", serverEpoch);
			return false;
		}
		const fresh = new Map<string, any>();
		for (const e of man.entries as any[]) {
			if (!this.isExcluded(e.path)) fresh.set(e.path, e);
		}
		// 上一轮跳过的项没进这次 manifest 就补进来；如果这次 manifest 有同路径的新版本，以新版本为准
		for (const [p, e] of this.deferred) {
			if (this.isExcluded(p)) continue;
			if (!fresh.has(p)) fresh.set(p, e);
		}
		const entries = Array.from(fresh.values());
		const live = entries.filter((e) => !e.deleted && !e.dir);
		const failedBefore = this.stats.failed;
		this.pullSkipped = 0;
		this.skippedEntries = [];

		// 已同步/待同步按文件计：目录和墓碑（deleted）不算
		this.progress = {
			phase: "pull",
			done: 0,
			total: live.length,
			bytesDone: 0,
			bytesTotal: live.reduce((a, e) => a + (e.size ?? 0), 0),
		};
		this.paint(true);

		if (this.settings.lastRev === 0) {
			// 首次同步：先把一两千个小 Markdown 拉下来（几 MB、几十秒），
			// 几十 MB 的 PDF / 图片放第二阶段慢慢补，不挡着用户看笔记
			const small = entries.filter((e) => !e.deleted && !e.dir && (e.size ?? 0) <= CloudMergeSync.SMALL_FILE);
			const rest = entries.filter((e) => e.deleted || e.dir || (e.size ?? 0) > CloudMergeSync.SMALL_FILE);
			await this.pullBatch(small, 4);
			await this.pullBatch(rest, 1);
		} else {
			await this.pullBatch(entries, 1);
		}

		await this.cleanupDeletedDirs();
		// 跳过的项进 deferred，下一轮只重放这些；游标照常前进，
		// 否则一条长期 pending 的路径会把整段 manifest 永久卡住（还会让 watch 忙循环）。
		this.deferred = new Map(this.skippedEntries.map((e) => [e.path, e]));
		const failedNow = this.stats.failed - failedBefore;
		// 首次同步必须拿到完整基线才能上传；后续轮允许个别文件失败：
		// 失败项已在 deferred 里，下一轮重试，不再因为一个坏 blob 停掉整库上传。
		if (this.settings.lastRev === 0 && failedNow > 0) return false;
		// 单调前进（I3）：正常路径 man.rev >= lastRev，max 只是兜底
		this.settings.lastRev = Math.max(this.settings.lastRev, man.rev);
		return true;
	}

	/** 小批量并发拉取；大文件列表传 1，保持串行 */
	async pullBatch(list: any[], concurrency: number): Promise<void> {
		const token = this.runToken;
		let idx = 0;
		let sincePersist = 0;
		let fatal: any = null;

		const worker = async (): Promise<void> => {
			for (;;) {
				if (fatal) return;
				if (token !== this.runToken) throw new Error(SUPERSEDED);
				const i = idx++;
				if (i >= list.length) return;
				const e = list[i];
				try {
					const r = await this.pullOne(e);
					if (r === "skipped") this.pullSkipped++;
				} catch (err) {
					if (this.isFatal(err)) {
						fatal = err;
						return;
					}
					this.noteFailure(e.path, err);
					// 拉失败也进 deferred：下一轮继续重试，但不该拖住整个库的上传
					this.skippedEntries.push(e);
					this.pullFailed.add(e.path);
				}
				// 只数文件条目；noop/跳过也算“处理完一个文件”，但不加传输字节（速度另记）
				if (!e.dir && !e.deleted) this.progress.done++;
				this.paint();
				if (++sincePersist % 50 === 0) {
					try {
						await this.persist();
					} catch (pe) {
						// 中途落盘失败不能打断拉取：否则 lastRev 停在旧游标，iOS 会反复 since=同一值
						console.warn("[cloud-merge-sync] 拉取中途 checkpoint 落盘失败，本轮继续:", pe);
					}
				}
			}
		};

		const n = Math.max(1, Math.min(concurrency, list.length));
		if (!list.length) return;
		await Promise.all(Array.from({ length: n }, () => worker()));
		if (fatal) throw fatal;
	}

	/** 服务端已删、本地还没清掉的目录；持久化在 sync-queue.json，重启后继续清 */
	remoteDeletedDirs = new Set<string>();

	async listDirCounts(p: string): Promise<{ files: number; folders: number }> {
		const adapter: any = this.app.vault.adapter;
		if (typeof adapter?.list === "function") {
			const r = await adapter.list(p);
			// 真实 Obsidian 返回 {files, folders}；测试桩可能返回 null，退回索引树。
			if (r && Array.isArray(r.files) && Array.isArray(r.folders)) {
				return { files: r.files.length, folders: r.folders.length };
			}
		}
		const af: any = this.app.vault.getAbstractFileByPath(p);
		const kids: any[] = Array.isArray(af?.children) ? af.children : [];
		let files = 0;
		let folders = 0;
		for (const c of kids) {
			if (c instanceof TFolder || Array.isArray(c?.children)) folders++;
			else files++;
		}
		return { files, folders };
	}

	/**
	 * 清理服务端已删的本地目录。必须子项先于父项：
	 * - 目录里还有任何文件/子目录（含隐藏文件）：保留记录，下一轮再试，绝不丢记录；
	 * - 真空目录才 rmdir；失败也保留记录。
	 * 记录持久化在 sync-queue.json，重启不会像旧版那样只靠内存。
	 */
	async cleanupDeletedDirs(): Promise<void> {
		const token = this.runToken;
		const list = Array.from(this.remoteDeletedDirs).sort((a, b) => pathDepth(b) - pathDepth(a));
		let changed = false;
		for (const p of list) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (!this.remoteDeletedDirs.has(p)) continue;
			const af: any = this.app.vault.getAbstractFileByPath(p);
			if (!af || (!(af instanceof TFolder) && !Array.isArray(af.children))) {
				// 已经是文件或已不存在：目录删除意图完成
				this.remoteDeletedDirs.delete(p);
				changed = true;
				continue;
			}
			let counts: { files: number; folders: number };
			try {
				counts = await this.listDirCounts(p);
			} catch (e) {
				console.warn("云同步：读取待删目录内容失败，保留记录下轮重试", p, e);
				continue;
			}
			if (counts.files > 0 || counts.folders > 0) {
				// 里面有用户/其它设备的内容，留给文件删除逻辑；记录必须保留，
				// 否则下一次全量同步会把空壳当新目录重新推上服务端（问题 A）。
				continue;
			}
			try {
				this.beginRemoteWrite(p);
				this.beginRemoteDelete(p);
				await (this.app.vault.adapter as any).rmdir(p, false);
				this.remoteDeletedDirs.delete(p);
				changed = true;
				this.stats.del++;
			} catch (e) {
				console.warn("云同步：删除空目录失败，保留记录下轮重试", p, e);
			}
		}
		if (changed) this.scheduleQueuePersist();
	}

	/** 是否是服务端生成的冲突副本；这类文件只做本地保留，绝不当作新笔记上传 */
	isConflictCopyPath(path: string): boolean {
		return conflict.isConflictCopyPath(this, path);
	}

	/** 从 `note (conflict iphone 20261206-221256).md` 反推主文件路径；不是冲突副本返回空串 */
	conflictMainPath(copyPath: string): string {
		return conflict.conflictMainPath(this, copyPath);
	}

	/** `note (local ipad 20261209-090000).md`：trash 失败时保留的本地备份，只留本地，不上传 */
	isLocalBackupPath(path: string): boolean {
		return conflict.isLocalBackupPath(this, path);
	}

	/** 同一个主文件已经有一份内容相同的 (local …) 备份时直接复用，避免每次 trash 失败都再生成一份 */
	async findExistingLocalBackup(path: string, af: any): Promise<string> {
		return conflict.findExistingLocalBackup(this, path, af);
	}

	/** 拉到冲突副本时补一条冲突记录，保证另一台设备也能在「未处理的冲突」里看到 */
	notePulledConflict(copyPath: string, copyHash: string): void {
		return conflict.notePulledConflict(this, copyPath, copyHash);
	}

	/** 主文件后到/后更新时，把冲突记录里的服务端版本补齐，避免对比弹窗取不到 ours */
	refreshConflictOursHash(path: string, hash: string): void {
		return conflict.refreshConflictOursHash(this, path, hash);
	}

	/** 同目录备份名：名称 (local 设备 yyyyMMdd-HHmmss).扩展名 */
	backupPathFor(path: string): string {
		return conflict.backupPathFor(this, path);
	}

	/** 首拉遇到同名本地文件：复制成同目录副本；没有 vault.copy 就 readBinary + createBinary */
	async backupLocalFile(path: string, af: any): Promise<string> {
		return conflict.backupLocalFile(this, path, af);
	}

	/** 本地内容是否和服务端一致：文本走归一化哈希；读不到时退回 mtime，宁可少覆盖 */
	async localMatchesRecord(af: any, path: string, rec: FileRec): Promise<boolean> {
		if (!af || !rec) return false;
		const size = Number(af.stat?.size ?? 0);
		if (size <= BIG_THRESHOLD) {
			try {
				const buf = await this.app.vault.readBinary(af);
				const h = await hashForCompare(path, buf);
				if (h) return h === rec.hash;
			} catch {
				// 读不到时用 mtime 兜底
			}
		}
		const cur = await this.mtimeOf(path);
		const drift = Math.abs(cur - rec.mtime);
		if (size > BIG_THRESHOLD) {
			// mtime 完全一致：按未改处理，避免每次全量都读大文件。
			if (drift <= 1) return true;
			// mtime 漂移在 2 秒内：可能是 iOS 回写，也可能是真编辑。
			// 这时必须读一次内容哈希确认；只信 mtime 会在“内容变了但 mtime 接近”时覆盖本地稿。
			if (drift > 2000) return false;
			try {
				const buf = await this.app.vault.readBinary(af);
				const h = await hashForCompare(path, buf);
				return !!h && h === rec.hash;
			} catch {
				// 读不到就按“可能改过”处理，宁可下一轮再试，不覆盖本地
				return false;
			}
		}
		return drift <= 1;
	}

	/** 本地内容是否和服务端下发的这一版一致：文本走归一化哈希；任何一步读不到都算“不一致”（会备份） */
	async localMatchesRemote(af: any, path: string, buf: ArrayBuffer): Promise<boolean> {
		try {
			const lh = await hashForCompare(path, await this.app.vault.readBinary(af));
			if (!lh) return false;
			const rh = await hashForCompare(path, buf);
			return !!rh && lh === rh;
		} catch {
			return false;
		}
	}

	hasPendingDeleteAncestor(p: string): boolean {
		return deleteOps.hasPendingDeleteAncestor(this, p);
	}

	skipEntry(e: any): "skipped" {
		this.skippedEntries.push(e);
		return "skipped";
	}

	/** 把本地文件复制成同目录副本，再把主路径删掉；失败返回空串，调用方必须 skip，不能继续删 */
	async preserveLocalCopy(path: string, af: any): Promise<string> {
		return deleteOps.preserveLocalCopy(this, path, af);
	}

	async pullOne(e: any): Promise<"applied" | "noop" | "skipped"> {
		// 本地正要删的路径（含祖先目录）绝不能被 pull 拉回来；这是“删了又回来”的主入口
		if (this.dirtyDeleted.has(e.path) || this.hasPendingDeleteAncestor(e.path)) {
			return this.skipEntry(e);
		}
		if (e.dir) {
			if (e.deleted) {
				// 目录墓碑比 deferred 里的旧子项新：整棵前缀的旧清单都作废
				for (const k of Array.from(this.deferred.keys())) {
					if (k === e.path || k.startsWith(e.path + "/")) this.deferred.delete(k);
				}
				const prefix = e.path + "/";
				this.conflicts = this.conflicts.filter(
					(c) => c.path !== e.path && !c.path.startsWith(prefix) &&
						c.conflictPath !== e.path && !(c.conflictPath ?? "").startsWith(prefix)
				);
				this.remoteDeletedDirs.add(e.path);
				this.scheduleQueuePersist();
				delete this.folders[e.path];
				return "applied";
			}
			await this.ensureFolderPath(e.path);
			this.remoteDeletedDirs.delete(e.path);
			this.folders[e.path] = true;
			this.stats.dirs++;
			return "applied";
		}

		if (e.deleted) {
			// 墓碑比 deferred 里的旧存活项新：别让上一轮跳过的旧清单把它拉回来
			this.deferred.delete(e.path);
			// 远端已删，这个路径上的旧冲突记录没有意义了；conflictPath 指向它的记录也要清掉，
			// 否则文件已经没了，手机端「未处理冲突」里还会一直挂着一条打不开的记录。
			this.conflicts = this.conflicts.filter(
				(c) => c.path !== e.path && c.conflictPath !== e.path
			);
			const af = this.app.vault.getAbstractFileByPath(e.path);
			const rec = this.files[e.path];
			// 同路径变成了目录：绝不能按文件去备份/trash，否则整个目录连同里面的笔记会被移走
			if (af && !(af instanceof TFile)) return this.skipEntry(e);
			let localChanged = false;
			if (af && rec) {
				// 先比内容：mtime 漂移/时钟偏差都不算改动；只有内容真的和上次同步不同才保留
				localChanged = !(await this.localMatchesRecord(af, e.path, rec));
			}
			if (af && rec && localChanged) {
				// 云端删了、本地改过：主路径跟随后端删除，本地内容留成冲突副本。
				// 绝不能再用 base=旧 hash 推回去，那等于把删除复活。
				const backup = await this.preserveLocalCopy(e.path, af);
				if (!backup) return this.skipEntry(e);
				this.stats.kept++;
				this.noteIssue("backup", e.path);
				// 不写冲突记录：主文件已经跟随后端删除，本地内容只存在于副本里，
				// 并排对比没有“两边原文”可读，写进去只会变成一条打不开的记录。
				delete this.files[e.path];
				this.dirty.delete(e.path);
				return "applied";
			}
			if (af && !rec) {
				// 同路径是目录时不要动它：可能只是类型冲突，留给用户处理
				if (!(af instanceof TFile)) return this.skipEntry(e);
				// 没有同步记录却同名：可能是删除之后用户新建的同名文件，也可能是
				// 新设备上的旧稿撞上服务端墓碑。前者应该允许作为新文件上传（服务端
				// base 为空会走 restored），后者不能推活删除，留副本。
				let rebuilt = false;
				if (af instanceof TFile) {
					try {
						const cur = await this.mtimeOf(e.path);
						rebuilt = cur > Number(e.mtime ?? 0) + 5000;
					} catch {
						rebuilt = false;
					}
				}
				if (rebuilt) {
					this.dirty.add(e.path);
					return "applied";
				}
				const backup = await this.preserveLocalCopy(e.path, af);
				if (!backup) return this.skipEntry(e);
				this.stats.kept++;
				this.noteIssue("backup", e.path);
				// 同上：本地稿已留成副本，不写打不开的冲突记录
				delete this.files[e.path];
				this.dirty.delete(e.path);
				return "applied";
			}
			if (af instanceof TFile) {
				// 同路径变成目录时千万别递归 trash，会把目录里的笔记一起埋掉
				this.beginRemoteWrite(e.path);
				this.beginRemoteDelete(e.path);
				try {
					await this.app.vault.trash(af, true);
					this.stats.del++;
				} catch (err) {
					// iOS 文件提供者有时会拒绝回收站操作。不能在这里抛整轮异常，
					// 也不能清 files 记录；把墓碑放进 deferred，下一轮继续重试。
					console.warn("[cloud-merge-sync] 拉取删除失败，保留墓碑重试", e.path, err);
					this.noteIssue("deleteRefused", e.path);
					return this.skipEntry(e);
				}
			}
			delete this.files[e.path];
			this.dirty.delete(e.path);
			return "applied";
		}

		const rec = this.files[e.path];
		const af = this.app.vault.getAbstractFileByPath(e.path);
		// 本地文件被别人删了（比如排除期间手动删的）也要补回来，所以还要看文件在不在。
		// 必须确认是 TFile：同路径变成目录时不能因为旧记录 hash 相同就 noop，否则类型冲突永远不暴露。
		if (rec && rec.hash === e.hash && af instanceof TFile) return "noop";

		if (af && rec && !(await this.localMatchesRecord(af, e.path, rec))) {
			// 本地内容确实改过：不要覆盖，标记 dirty 让下一轮 push 合并；
			// 这条项进 deferred，下一轮只重放它，不再重拉整段 manifest。
			this.dirty.add(e.path);
			return this.skipEntry(e);
		}

		let buf = await this.getBin(
			`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
		);
		this.noteTransferBytes(buf.byteLength);
		// 下载内容必须和服务端给的哈希一致，否则坏文件会被永久当成“已同步”
		// 旧服务端 / 测试桩可能给的不是 64 位 sha256，这时不做强校验
		const wantHash = /^[0-9a-f]{64}$/i.test(e.hash) ? e.hash.toLowerCase() : "";
		if (wantHash) {
			let got = await sha256Hex(buf);
			if (got && got !== wantHash) {
				buf = await this.getBin(
					`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
				);
				this.noteTransferBytes(buf.byteLength);
				got = await sha256Hex(buf);
				if (got && got !== wantHash) {
					throw new Error(`文件校验失败：${e.path}（哈希不一致，已重试一次）`);
				}
			}
		}

		// 下载可能持续很久，落盘前再看一眼本地：期间又改了就不覆盖，留给下一轮推送
		const localAf = this.app.vault.getAbstractFileByPath(e.path);
		if (localAf && rec && !(await this.localMatchesRecord(localAf, e.path, rec))) {
			this.dirty.add(e.path);
			return this.skipEntry(e);
		}

		// 没有跟踪记录、本地却有同名文件：这是“首拉会静默覆盖别人的本地文件”的高危场景。
		// 内容完全一致就直接认领；否则先备份成本地副本，再写服务端版本。
		if (localAf && !rec) {
			if (await this.localMatchesRemote(localAf, e.path, buf)) {
				const st = await this.currentStat(e.path);
				this.files[e.path] = {
					hash: e.hash,
					mtime: st ? st.mtime : Date.now(),
					size: st ? st.size : buf.byteLength,
				};
				this.stats.pull++;
				this.notePulledConflict(e.path, e.hash);
				this.refreshConflictOursHash(e.path, e.hash);
				return "applied";
			}
			let backup = "";
			try {
				this.beginRemoteWrite(e.path);
				backup = await this.backupLocalFile(e.path, localAf);
			} catch (err: any) {
				throw new Error(`本地同名文件备份失败，已跳过覆盖：${err?.message ?? err}`);
			}
			this.noteIssue("backup", e.path);
		}

		this.beginRemoteWrite(e.path);
		await this.writeBinary(e.path, buf);
		const st = await this.currentStat(e.path);
		this.files[e.path] = {
			hash: e.hash,
			mtime: st ? st.mtime : await this.mtimeOf(e.path),
			size: st ? st.size : Number(e.size ?? buf.byteLength),
		};
		this.stats.pull++;
		this.notePulledConflict(e.path, e.hash);
		this.refreshConflictOursHash(e.path, e.hash);
		return "applied";
	}

	async ensureFolderPath(path: string): Promise<void> {
		const parts = path.split("/").filter(Boolean);
		if (!parts.length) return;
		let cur = "";
		for (const seg of parts) {
			cur = cur ? cur + "/" + seg : seg;
			if (!this.app.vault.getAbstractFileByPath(cur)) {
				try {
					await this.app.vault.createFolder(cur);
				} catch {
					/* 并发已建好，忽略 */
				}
			}
		}
	}

	async ensureFolder(path: string): Promise<void> {
		const parts = path.split("/").slice(0, -1);
		if (!parts.length) return;
		await this.ensureFolderPath(parts.join("/"));
	}

	async writeBinary(path: string, buf: ArrayBuffer): Promise<void> {
		await this.ensureFolder(path);
		this.beginRemoteWrite(path);
		const af = this.app.vault.getAbstractFileByPath(path);
		if (af instanceof TFile) {
			await this.app.vault.modifyBinary(af, buf);
		} else {
			try {
				await this.app.vault.createBinary(path, buf);
			} catch (e) {
				// 磁盘已有同名但 vault 索引没有：createBinary 抛 already exists，改覆盖写
				if (!isDestExistsError(e)) throw e;
				await (this.app.vault.adapter as any).writeBinary(path, buf);
			}
		}
	}

	persistChain: Promise<void> = Promise.resolve();

	/** 队列变化 500ms 后落盘；只用于待删/待改名这类“丢了会出错”的状态 */
	schedulePersist() : void {
		return persist.schedulePersist(this);
	}

	/* ---------------------- 调度队列持久化（D4） ---------------------- */

	queuePath() : string {
		return persist.queuePath(this);
	}

	/** 读一份队列候选：不存在/损坏 → ok=false；mtime 来自 adapter.stat */
	async readQueueCandidate(
		adapter: any,
		path: string
	): Promise<QueueCandidate & { data: Partial<SyncQueue> | null }> {
		return persist.readQueueCandidate(this, adapter, path);
	}

	/** 读 sync-queue.json；缺失/损坏时用空队列重建，并强制一次全量补回旧版未落盘的 dirty */
	async loadQueue(): Promise<void> {
		return persist.loadQueue(this);
	}

	/** 原子写队列：完整 tmp + 替换 dest（目标已存在也能成功）；串行化避免并发互相覆盖 */
	persistQueue(): Promise<void> {
		return persist.persistQueue(this);
	}

	scheduleQueuePersist() : void {
		return persist.scheduleQueuePersist(this);
	}

	async flushQueue(): Promise<void> {
		return persist.flushQueue(this);
	}

	dataPath() : string {
		return persist.dataPath(this);
	}

	/** 读一份 data.json 候选：不存在/损坏 → ok=false */
	async readDataCandidate(
		adapter: any,
		path: string
	): Promise<QueueCandidate & { data: Partial<Persisted> | null }> {
		return persist.readDataCandidate(this, adapter, path);
	}

	/**
	 * 启动时若 data.json.tmp（或 bak）是更新的合法快照则用它恢复，
	 * 与 loadQueue 同策略；回写 dest 以免 Obsidian 下次 saveData 盖回旧内容。
	 */
	async recoverDataJson(fromLoad: Partial<Persisted>): Promise<Partial<Persisted>> {
		return persist.recoverDataJson(this, fromLoad);
	}

	async persist(): Promise<void> {
		return persist.persist(this);
	}

	/* ------------------------ 版本历史 ------------------------ */

	async showHistory(file: TFile): Promise<void> {
		return conflict.showHistory(this, file);
	}

	async loadDiff(fromHash: string, toHash: string): Promise<string> {
		return conflict.loadDiff(this, fromHash, toHash);
	}

	async restoreVersion(path: string, hash: string, conflictPath = ""): Promise<void> {
		return conflict.restoreVersion(this, path, hash, conflictPath);
	}

	async restoreFolder(path: string): Promise<void> {
		return conflict.restoreFolder(this, path);
	}

	showConflicts(): void {
		return conflict.showConflicts(this);
	}

	/**
	 * 删除一条冲突副本：先删服务端（带用户明确的批量删除确认头），再删本地。
	 * base 不对时服务端会回 conflict + 当前 hash，用新 hash 重试一次，避免先拉整份清单。
	 */
	async deleteConflictCopy(rec: ConflictRec, removeRecord = true): Promise<boolean> {
		return conflict.deleteConflictCopy(this, rec, removeRecord);
	}

	/**
	 * “清除全部冲突记录”不能只清数组：
	 * 先归档完全重复的副本，再移除已经找不到副本文件的记录；
	 * 内容不同的副本保留记录，交给用户逐条决定。
	 */
	async clearConflictRecords(): Promise<{ removed: number; kept: number }> {
		return conflict.clearConflictRecords(this);
	}

	/** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
	/**
	 * 只归档“内容和主文件完全相同”的冲突副本。
	 * 旧实现见到 (conflict …) 就删，内容不同的副本也会被丢；这里必须先比哈希。
	 */
	async archiveConflictCopies(): Promise<{ removed: number; kept: number }> {
		return conflict.archiveConflictCopies(this);
	}

	async fetchBlob(hash: string): Promise<ArrayBuffer> {
		return await this.getBin(
			`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
		);
	}

	showLog(): void {
		new LogModal(this).open();
	}

	showFailedFiles(): void {
		new FailedPathsModal(this).open();
	}

	async listDeleted(): Promise<any[]> {
		const d = await this.getJson(`/v1/deleted?vault=${encodeURIComponent(this.settings.vaultId)}`);
		return d.entries ?? [];
	}

	async showDeleted(): Promise<void> {
		try {
			const list = await this.listDeleted();
			new DeletedModal(this, list).open();
		} catch (e: any) {
			new Notice("取最近删除失败：" + (e?.message ?? e), 6000);
		}
	}

	async openConflictResolver(file: TFile, conflictPath = ""): Promise<void> {
		return conflict.openConflictResolver(this, file, conflictPath);
	}

	/** 打开冲突文件时提醒一次：带标记的旧稿，或“主文件干净 + 本地稿在副本里”的新冲突 */
	async checkOpenFileConflict(file: TFile): Promise<void> {
		return conflict.checkOpenFileConflict(this, file);
	}

	/* ------------------------ 设备令牌 ------------------------ */

	async listDevices(): Promise<{
		tokens: any[];
		devices: any[];
		mainDevices: any[];
		supportedDevices: boolean;
		serverVersion: string;
	}> {
		const d = await this.getJson("/v1/tokens");
		let serverVersion = String(d.server_version ?? "");
		if (!serverVersion) {
			try {
				const h = await this.getJson("/v1/health", 6000);
				serverVersion = String(h?.version ?? "");
			} catch {
				/* 老服务端没有版本字段时就算了 */
			}
		}
		return {
			tokens: d.tokens ?? [],
			devices: Array.isArray(d.devices) ? d.devices : [],
			mainDevices: d.main_devices ?? [],
			supportedDevices: Array.isArray(d.devices),
			serverVersion,
		};
	}

	async listTokens(): Promise<any[]> {
		return (await this.listDevices()).tokens;
	}

	async createToken(name: string): Promise<string> {
		const d = await this.post("/v1/tokens", { name });
		return d.token;
	}

	/** 新服务端按短 ID 精确吊销；只传名字时退回按名字（兼容旧调用） */
	async revokeToken(idOrName: string, name?: string): Promise<void> {
		const id = name !== undefined ? idOrName : "";
		const nm = name !== undefined ? name : idOrName;
		if (id) await this.post("/v1/tokens", { revoke_id: id });
		else await this.post("/v1/tokens", { revoke: nm });
	}

	showTokens(): void {
		new DeviceTokenModal(this).open();
	}

	/** 设置页「测试连接」：直接打 /v1/health，返回一句人话 */
	async testConnection(): Promise<string> {
		if (!this.settings.serverUrl) return "先填服务器地址";
		try {
			const res = await this.req(
				{ url: this.url("/v1/health"), method: "GET", headers: this.headers(), throw: false },
				12000
			);
			if (res.status === 200) {
				const v = String(res.json?.version ?? "");
				return v ? `连接正常（服务端 ${v}）` : "连接正常";
			}
			if (res.status === 401) return "通了，但令牌不对（401）";
			if (res.status === 403) return "通了，但这个令牌没有权限（403）";
			return `服务器返回 HTTP ${res.status}`;
		} catch (e: any) {
			return "连不上：" + (e?.message ?? e);
		}
	}

	/** 服务器地址 / 令牌改了：清掉失败缓存和停止状态，重启长轮询 */
	refreshConnectionSettings(): void {
		this.failedPaths.clear();
		this.clearRetry();
		this.stopWatch();
		this.startWatch();
		if (!this.syncing) this.setStatus(this.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");
	}
}

/* --------------------------- 笔记搜索 --------------------------- */
