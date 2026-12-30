import { Plugin, Notice, TFile } from "obsidian";
import { ChangelogEntry } from "./changelog";
import { type CompactProgressPart, type PendingSyncItem, type SyncedSyncItem } from "./sync-logic";
import type { SyncListMeta } from "./ui/sync-list-view";
import {
	DEFAULTS,
	type SyncSettings,
	type UpdateMode,
	type ConflictRec,
	type Persisted,
	makeDeviceId,
} from "./types";
import { NoteSearchModal, SyncSettingTab } from "./ui";
import { SyncListView, SYNC_LIST_VIEW_TYPE } from "./ui/sync-list-view";
import * as errors from "./plugin/errors";
import * as events from "./plugin/events";
import * as tokens from "./plugin/tokens";
import * as update from "./plugin/update";
import * as schedule from "./plugin/schedule";
import * as pull from "./plugin/pull";
import * as push from "./plugin/push";
import * as conflictMod from "./plugin/conflict";
import * as statusMod from "./plugin/status";
import * as persist from "./plugin/persist";
import * as listMod from "./plugin/list";
import "./plugin/bind-ops";
import {
	createIndexState,
	createQueueState,
	createPersistState,
	createConflictState,
	createRunState,
	createScheduleState,
	createStatusState,
	createGuardState,
	createFailureState,
	createSyncListState,
	createUpdateState,
	type IndexState,
	type QueueState,
	type PersistState,
	type ConflictState,
	type RunState,
	type ScheduleState,
	type StatusState,
	type GuardState,
	type FailureState,
	type SyncListState,
	type UpdateState,
} from "./plugin/state";

export default class CloudMergeSync extends Plugin {
	/** 1.1.9：插件卸载/热更新后置 true，阻止旧实例的同步循环继续下载、刷新 DOM 或重新挂重试定时器 */
	unloaded = false;
	settings: SyncSettings = { ...DEFAULTS };
	index: IndexState = createIndexState();
	queue: QueueState = createQueueState();
	persistState: PersistState = createPersistState();
	conflict: ConflictState = createConflictState();
	run: RunState = createRunState();
	sched: ScheduleState = createScheduleState();
	status: StatusState = createStatusState();
	guards: GuardState = createGuardState();
	failures: FailureState = createFailureState();
	list: SyncListState = createSyncListState();
	updates: UpdateState = createUpdateState();

	async onload() {
		this.unloaded = false;
		let data: Partial<Persisted> = (await this.loadData()) ?? {};
		data = await this.recoverDataJson(data);
		this.settings = { ...DEFAULTS, ...(data.settings ?? {}) };
		// 先把索引和待办全部装回来，再做任何 persist：
		// persist 的 snapshot 会立刻抓 this.index.files/conflicts 的引用，提前落盘会把旧索引写成空对象。
		this.index.files = data.files ?? {};
		this.conflict.records = data.conflicts ?? [];
		this.index.logs = data.logs ?? [];
		this.index.folders = data.folders ?? {};
		// 待删/待改名必须跨重启保留，否则“删除后重启”会被 pull 原样拉回来。
		// 0.11.0 起落盘是类型化的 PendingDelete[]，旧 string[] 兼容读入。
		this.queue.dirtyDeleted = new Set(
			(data.dirtyDeleted ?? [])
				.map((x: any) => (typeof x === "string" ? x : String(x?.path ?? "")))
				.filter(Boolean)
		);
		this.queue.renames = Array.isArray(data.renames) ? data.renames : [];
		this.run.deferred = new Map(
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
			this.sched.fullRescan = true;
			// 持久化 pending：全量没跑完就退出时，下次启动仍要补（6.2）
			this.sched.pendingFullReconcile = true;
			void this.persistQueue();
			needPersist = true;
		}
		if (needPersist) void this.persist();
		// 内存里的 manifest 可能是热更新前的旧版本，读一眼磁盘上的
		void this.readDiskVersion();
		this.status.statusEl = this.addStatusBarItem();
		this.setStatus(this.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");
		try {
			this.status.statusEl?.addClass?.("cms-status-clickable");
			this.status.statusEl?.setAttribute?.("title", "点击展开 / 收起同步列表");
			if (this.status.statusEl) this.registerDomEvent(this.status.statusEl, "click", () => void this.toggleSyncListPanel());
		} catch {
			/* 状态栏不可用就算了 */
		}

		// 1.1.0：同步列表放左侧栏（与文件列表同区）；丝带按钮负责展开 / 收起
		this.registerView(SYNC_LIST_VIEW_TYPE, (leaf: any) => new SyncListView(leaf, this));
		this.registerRibbon();
		this.registerCommands();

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

		this.attachSearchAction();
		this.attachExplorerStatus();
		this.registerEvent(
			(this.app.workspace as any).on("layout-change", () => {
				this.attachSearchAction();
				listMod.scheduleEnsureSyncListLeaf(this);
				this.attachExplorerStatus();
			})
		);
		try {
			this.registerEvent(
				(this.app.workspace as any).on("active-leaf-change", () => {
					listMod.scheduleEnsureSyncListLeaf(this);
					this.attachExplorerStatus();
				})
			);
		} catch {
			/* 老版本没有 active-leaf-change */
		}

		this.addSettingTab(new SyncSettingTab(this.app, this));

		// 切回窗口/前台就同步一次 —— 观感上接近实时，且不依赖长连接
		if (typeof window !== "undefined") {
			this.registerDomEvent(window, "focus", () => this.resumeFromBackground());
			this.registerDomEvent(window, "online", () => {
				if (this.settings.autoRetry && !this.run.syncing)
					void this.sync(false, this.settings.schedulerMode !== "legacy", true, "online");
			});
			this.registerDomEvent(window, "beforeunload", () => {
				void this.flushQueue();
			});
		}
		if (typeof document !== "undefined") {
			this.registerDomEvent(document, "visibilitychange", () => {
				if (document.hidden) {
					if (this.run.syncing) {
						this.run.backgroundPaused = true;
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
			listMod.ensureSyncListLeaf(this);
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

	registerRibbon(): void {
		// 1.1.0：丝带按钮负责展开 / 收起左侧的同步列表面板；“立即同步”在面板顶部按钮和命令面板里。
		this.status.ribbonEl = this.addRibbonIcon("refresh-cw", "云同步：展开 / 收起同步列表", () => {
			void this.toggleSyncListPanel();
		});
		this.refreshConflictBadge();
	}

	registerCommands(): void {
		this.addCommand({
			id: "cloud-merge-sync-list",
			name: "展开 / 收起同步列表",
			callback: () => void this.toggleSyncListPanel(),
		});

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

		this.addCommand({
			id: "cloud-merge-sync-status",
			name: "查看同步状态",
			callback: () => {
				const n = Object.keys(this.index.files).length;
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
		// 1.1.9：先彻底作废当前同步轮次，避免热更新/重启后旧实例的 pull/upload 循环继续下载和重试
		this.unloaded = true;
		this.run.cancelRequested = true;
		this.run.token++;
		this.run.currentToken = this.run.token;
		this.run.syncing = false;
		this.run.fileProgress.clear();
		this.clearRetry();
		if (this.run.pendingTimer !== null) {
			globalThis.clearTimeout(this.run.pendingTimer);
			this.run.pendingTimer = null;
		}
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
		if (this.sched.editTimer !== null) {
			globalThis.clearTimeout(this.sched.editTimer);
			this.sched.editTimer = null;
		}
		if (this.run.pendingTimer !== null) {
			globalThis.clearTimeout(this.run.pendingTimer);
			this.run.pendingTimer = null;
		}
		if (this.persistState.timer !== null) {
			globalThis.clearTimeout(this.persistState.timer);
			this.persistState.timer = null;
		}
		if (this.queue.persistTimer !== null) {
			globalThis.clearTimeout(this.queue.persistTimer);
			this.queue.persistTimer = null;
		}
		this.status.progressNotice = null;
		this.detachExplorerStatus();
		if (this.list.notifyTimer !== null) {
			globalThis.clearTimeout(this.list.notifyTimer);
			this.list.notifyTimer = null;
		}
		if (this.list.leafRestoreTimer !== null) {
			globalThis.clearTimeout(this.list.leafRestoreTimer);
			this.list.leafRestoreTimer = null;
		}
		try {
			(this.app.workspace as any).detachLeavesOfType?.(SYNC_LIST_VIEW_TYPE);
		} catch {
			/* 测试环境/旧版本没有 workspace */
		}
		try {
			await this.persist();
			await this.flushQueue();
		} catch {
			/* 卸载时落盘失败不阻止退出 */
		}
	}

	/** 监听仓库改动：停笔 4 秒后只把改动过的文件推上去 */
	registerVaultEvents(): void {
		return events.registerVaultEvents(this);
	}

	/**
	 * 启动/resume 本地对账（A3/A12）：补回关闭期间的外部改动、校验队列。
	 * 只补记 dirty，不做删除推断；离线可执行；哈希确认带 3 秒/200 文件预算（C5）。
	 */
	async localReconcile(mode: "startup" | "resume"): Promise<void> {
		return push.localReconcile(this, mode);
	}

	/* -------------------------- 定时器 -------------------------- */

	restartTimer() {
		return schedule.restartTimer(this);
	}

	stopTimer() {
		return schedule.stopTimer(this);
	}

	/**
	 * 长轮询监听：服务端最多挂 25 秒，有变化立刻返回。
	 * 比 WebSocket 简单，requestUrl 和手机端都能用；失败就退回定时同步。
	 */
	startWatch(): void {
		return schedule.startWatch(this);
	}

	stopWatch(): void {
		return schedule.stopWatch(this);
	}

	/* --------------------------- 同步 --------------------------- */

	setStatus(text: string, opts?: { explorerParts?: CompactProgressPart[] | null }) : void {
		return statusMod.setStatus(this, text, opts);
	}

	/**
	 * 挂到 .workspace-drawer-header-info（手机左侧抽屉文件数那一行）。
	 * 桌面没有这个节点时静默跳过；抽屉重建后靠 MutationObserver / layout-change 补回。
	 */
	scheduleSyncListLeafRestore(): void {
		listMod.scheduleEnsureSyncListLeaf(this);
	}

	attachExplorerStatus() : void {
		return statusMod.attachExplorerStatus(this);
	}

	detachExplorerStatus() : void {
		return statusMod.detachExplorerStatus(this);
	}

	/** 取消当前轮：推进 runToken，让所有循环在下一个检查点退出 */
	cancelSync(): void {
		return schedule.cancelSync(this);
	}

	refreshConflictBadge(): void {
		return statusMod.refreshConflictBadge(this);
	}

	connectionKey(): string {
		return schedule.connectionKey(this);
	}

	/**
	 * 服务器或仓库 ID 变了必须重置游标和本地索引：
	 * 旧 lastRev 拉到新库会跳过全部历史，旧 files 索引还会把新库文件误判成删除。
	 * 只在 sync 开头做一次，避免设置页每敲一个字符就清一次索引。
	 */
	async ensureConnectionState(): Promise<void> {
		return schedule.ensureConnectionState(this);
	}

	/** 用户确认后重建基线：采纳新 epoch、游标归零、跑一次全量（保留 files 索引，同 hash 不重下） */
	async confirmRebuildBaseline(): Promise<void> {
		return schedule.confirmRebuildBaseline(this);
	}

	/** 同步中再来一轮：记下 quiet/trigger，补跑时沿用（D9） */
	enqueueSync(manual: boolean, quiet: boolean, trigger: string): void {
		return schedule.enqueueSync(this, manual, quiet, trigger);
	}

	/** 设置页用：当前闸门原因 */
	gateReason(): string {
		return schedule.gateReason(this);
	}

	async sync(manual: boolean, incremental = false, quiet = false, trigger = ""): Promise<void> {
		return schedule.sync(this, manual, incremental, quiet, trigger);
	}

	/* ---------------------- 断线自动续传 ---------------------- */

	clearRetry(): void {
		return schedule.clearRetry(this);
	}

	/** 从后台回来时，判断上次是不是“假死”，是就强行解锁；然后先本地对账再增量（A12/C5） */
	resumeFromBackground(): void {
		return schedule.resumeFromBackground(this);
	}

	/* ------------------------ 自动热更新 ------------------------ */

	/** 正在跑的代码版本（热更新写盘后重启前，这个版本不会变） */
	runningVersion(): string {
		return update.runningVersion(this);
	}

	/** 磁盘上已安装的版本：热更新后会比 runningVersion 新，提示“重启生效” */
	installedVersion(): string {
		return update.installedVersion(this);
	}

	/** 兼容旧调用：更新基线看的是磁盘版本，不是正在跑的版本 */
	currentVersion(): string {
		return update.currentVersion(this);
	}

	/** 插件自己所在的目录。manifest.dir 可能是空的，这时按 configDir 推一个，绝不写到别处 */
	pluginDir(): string {
		return update.pluginDir(this);
	}

	/** 热更新会改写 manifest.json，但 Obsidian 不会刷新内存里的 manifest，这里补一刀 */
	async readDiskVersion(): Promise<string> {
		return update.readDiskVersion(this);
	}

	/** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
	updateMode(): UpdateMode {
		return update.updateMode(this);
	}

	/** 从服务器或 GitHub 拿新版本。manual=true 表示用户主动点了「检查更新」 */
	async checkUpdate(silent: boolean, manual = false): Promise<void> {
		return update.checkUpdate(this, silent, manual);
	}

	/** 合并内置说明与服务器给的最新说明 */
	changelogEntries(): ChangelogEntry[] {
		return update.changelogEntries(this);
	}

	getExcludeList(): string[] {
		return errors.getExcludeList(this);
	}

	async setExcludeList(list: string[]): Promise<void> {
		return errors.setExcludeList(this, list);
	}

	/* ---------------------- 调度队列持久化（D4） ---------------------- */

	queuePath() : string {
		return persist.queuePath(this);
	}

	/** 读 sync-queue.json；缺失/损坏时用空队列重建，并强制一次全量补回旧版未落盘的 dirty */
	async loadQueue(): Promise<void> {
		return persist.loadQueue(this);
	}

	/** 原子写队列：完整 tmp + 替换 dest（目标已存在也能成功）；串行化避免并发互相覆盖 */
	persistQueue(): Promise<void> {
		return persist.persistQueue(this);
	}

	async flushQueue(): Promise<void> {
		return persist.flushQueue(this);
	}

	dataPath() : string {
		return persist.dataPath(this);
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
		return conflictMod.showHistory(this, file);
	}

	async loadDiff(fromHash: string, toHash: string): Promise<string> {
		return conflictMod.loadDiff(this, fromHash, toHash);
	}

	async restoreVersion(path: string, hash: string, conflictPath = ""): Promise<void> {
		return conflictMod.restoreVersion(this, path, hash, conflictPath);
	}

	async restoreFolder(path: string): Promise<void> {
		return conflictMod.restoreFolder(this, path);
	}

	showConflicts(): void {
		return conflictMod.showConflicts(this);
	}

	/**
	 * 删除一条冲突副本：先删服务端（带用户明确的批量删除确认头），再删本地。
	 * base 不对时服务端会回 conflict + 当前 hash，用新 hash 重试一次，避免先拉整份清单。
	 */
	async deleteConflictCopy(rec: ConflictRec, removeRecord = true): Promise<boolean> {
		return conflictMod.deleteConflictCopy(this, rec, removeRecord);
	}

	/**
	 * “清除全部冲突记录”不能只清数组：
	 * 先归档完全重复的副本，再移除已经找不到副本文件的记录；
	 * 内容不同的副本保留记录，交给用户逐条决定。
	 */
	async clearConflictRecords(): Promise<{ removed: number; kept: number }> {
		return conflictMod.clearConflictRecords(this);
	}

	/** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
	/**
	 * 只归档“内容和主文件完全相同”的冲突副本。
	 * 旧实现见到 (conflict …) 就删，内容不同的副本也会被丢；这里必须先比哈希。
	 */
	async archiveConflictCopies(): Promise<{ removed: number; kept: number }> {
		return conflictMod.archiveConflictCopies(this);
	}

	async fetchBlob(hash: string): Promise<ArrayBuffer> {
		return pull.fetchBlob(this, hash);
	}

	showLog(): void {
		return errors.showLog(this);
	}

	showFailedFiles(): void {
		return errors.showFailedFiles(this);
	}

	async listDeleted(): Promise<any[]> {
		return errors.listDeleted(this);
	}

	async showDeleted(): Promise<void> {
		return errors.showDeleted(this);
	}

	async openConflictResolver(file: TFile, conflictPath = ""): Promise<void> {
		return conflictMod.openConflictResolver(this, file, conflictPath);
	}

	/** 打开冲突文件时提醒一次：带标记的旧稿，或“主文件干净 + 本地稿在副本里”的新冲突 */
	async checkOpenFileConflict(file: TFile): Promise<void> {
		return conflictMod.checkOpenFileConflict(this, file);
	}

	/* ------------------------ 设备令牌 ------------------------ */

	async listDevices(): Promise<{
		tokens: any[];
		devices: any[];
		mainDevices: any[];
		supportedDevices: boolean;
		serverVersion: string;
	}> {
		return tokens.listDevices(this);
	}

	async listTokens(): Promise<any[]> {
		return tokens.listTokens(this);
	}

	async createToken(name: string): Promise<string> {
		return tokens.createToken(this, name);
	}

	/** 新服务端按短 ID 精确吊销；只传名字时退回按名字（兼容旧调用） */
	async revokeToken(idOrName: string, name?: string): Promise<void> {
		return tokens.revokeToken(this, idOrName, name);
	}

	showTokens(): void {
		return tokens.showTokens(this);
	}

	/** 设置页「测试连接」：直接打 /v1/health，返回一句人话 */
	async testConnection(): Promise<string> {
		return tokens.testConnection(this);
	}

	/** 服务器地址 / 令牌改了：清掉失败缓存和停止状态，重启长轮询 */
	refreshConnectionSettings(): void {
		return tokens.refreshConnectionSettings(this);
	}

	/* ---------------------- 同步列表（1.1.0） ---------------------- */

	onSyncListChanged(cb: () => void): () => void {
		return listMod.onSyncListChanged(this, cb);
	}

	getPendingSyncItems(query = ""): PendingSyncItem[] {
		return listMod.getPendingSyncItems(this, query);
	}

	getSyncedSyncItems(query = "", offset = 0, limit = 100): { items: SyncedSyncItem[]; total: number } {
		return listMod.getSyncedSyncItems(this, query, offset, limit);
	}

	getSyncListMeta(): SyncListMeta {
		return listMod.getSyncListMeta(this);
	}

	async refreshRemotePending(force = false): Promise<void> {
		return listMod.refreshRemotePending(this, force);
	}

	openSyncListFile(path: string): void {
		return listMod.openSyncListFile(this, path);
	}

	syncListPanelVisible(): boolean {
		return listMod.syncListPanelVisible(this);
	}

	async openSyncListPanel(): Promise<void> {
		return listMod.openSyncListPanel(this);
	}

	async closeSyncListPanel(): Promise<void> {
		return listMod.closeSyncListPanel(this);
	}

	async toggleSyncListPanel(): Promise<void> {
		return listMod.toggleSyncListPanel(this);
	}
}

/* --------------------------- 笔记搜索 --------------------------- */
