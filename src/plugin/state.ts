import type { FileRec, ConflictRec, SyncLogEntry } from "../types";
import type { CompactProgressPart, SpeedSample } from "../sync-logic";

/** 落在 data.json 里的路径索引与日志 */
export type IndexState = {
	files: Record<string, FileRec>;
	folders: Record<string, true>;
	logs: SyncLogEntry[];
};

export function createIndexState(): IndexState {
	return { files: {}, folders: {}, logs: [] };
}

/** 待推送 / 待删除 / 改名队列（sync-queue.json 主体） */
export type QueueState = {
	dirty: Set<string>;
	dirtyDeleted: Set<string>;
	folderDirty: Set<string>;
	pendingInferredDeletes: Set<string>;
	heldLocal: Set<string>;
	renames: { from: string; to: string }[];
	remoteDeletedDirs: Set<string>;
	bulkDeleteConfirmed: boolean;
	persistTimer: number | null;
	chain: Promise<void>;
};

export function createQueueState(): QueueState {
	return {
		dirty: new Set(),
		dirtyDeleted: new Set(),
		folderDirty: new Set(),
		pendingInferredDeletes: new Set(),
		heldLocal: new Set(),
		renames: [],
		remoteDeletedDirs: new Set(),
		bulkDeleteConfirmed: false,
		persistTimer: null,
		chain: Promise.resolve(),
	};
}

/** data.json 落盘定时器与串行链 */
export type PersistState = {
	timer: number | null;
	chain: Promise<void>;
};

export function createPersistState(): PersistState {
	return { timer: null, chain: Promise.resolve() };
}

export type ConflictState = {
	records: ConflictRec[];
	noticeAt: Record<string, number>;
	noticeCount: number;
};

export function createConflictState(): ConflictState {
	return { records: [], noticeAt: {}, noticeCount: 0 };
}

export type RunStats = {
	push: number;
	pull: number;
	del: number;
	conflict: number;
	moved: number;
	dirs: number;
	failed: number;
	skipped: number;
	kept: number;
	hashCalls: number;
	hashedBytes: number;
	sweepMs: number;
	manifestEntries: number;
	trigger: string;
	mode: string;
};

export type RunProgress = {
	phase: "" | "scan" | "push" | "pull";
	done: number;
	total: number;
	bytesDone: number;
	bytesTotal: number;
};

/** 单个文件正在传输时的实时进度（用于同步列表行内小进度图标） */
export type FileSyncProgress = {
	path: string;
	action: "download" | "upload";
	done: number;
	total: number;
	startedAt: number;
	updatedAt: number;
};

export type RunIssues = {
	conflict: number;
	backup: number;
	deleteRefused: number;
	oversize: number;
	sample: string[];
};

/** 当前一轮同步的运行时状态 */
export type RunState = {
	syncing: boolean;
	token: number;
	cancelRequested: boolean;
	currentToken: number;
	cancelToken: number;
	pendingSync: boolean;
	pendingManual: boolean;
	pendingQuiet: boolean;
	pendingTrigger: string;
	pendingTimer: number | null;
	pullSkipped: number;
	pullFailed: Set<string>;
	deferred: Map<string, any>;
	skippedEntries: any[];
	issues: RunIssues;
	stats: RunStats;
	progress: RunProgress;
	/** 当前正在传输的单个文件：按路径记录，下载分块/上传分块时实时刷新 */
	fileProgress: Map<string, FileSyncProgress>;
	transferBytes: number;
	backgroundPaused: boolean;
};

export function createRunState(): RunState {
	return {
		syncing: false,
		token: 0,
		cancelRequested: false,
		currentToken: 0,
		cancelToken: 0,
		pendingSync: false,
		pendingManual: false,
		pendingQuiet: true,
		pendingTrigger: "",
		pendingTimer: null,
		pullSkipped: 0,
		pullFailed: new Set(),
		deferred: new Map(),
		skippedEntries: [],
		issues: { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] },
		stats: {
			push: 0,
			pull: 0,
			del: 0,
			conflict: 0,
			moved: 0,
			dirs: 0,
			failed: 0,
			skipped: 0,
			kept: 0,
			hashCalls: 0,
			hashedBytes: 0,
			sweepMs: 0,
			manifestEntries: 0,
			trigger: "",
			mode: "",
		},
		progress: { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 },
		fileProgress: new Map(),
		transferBytes: 0,
		backgroundPaused: false,
	};
}

/** 调度 / watch / 全量对账 / 只读闸门 */
export type ScheduleState = {
	timer: number | null;
	watchStopped: boolean;
	watchGen: number;
	watchTimer: number | null;
	watchFailures: number;
	watchDegraded: boolean;
	retryTimer: number | null;
	failCount: number;
	lastTick: number;
	editTimer: number | null;
	baselineOrphansPending: boolean;
	lastFullManifestLive: Set<string>;
	pendingFullReconcile: boolean;
	lastFullReconcile: number;
	lastFullAttempt: number;
	lastFullFailAt: number;
	fullFailStreak: number;
	fullBackoffMs: number;
	lastKnownServerRev: number;
	schedulerVersion: number;
	fullRescan: boolean;
	lastLocalScanAt: number;
	readOnlyGate: string;
	vaultEpoch: string;
	pendingEpoch: string;
	pathStatusMissing: boolean;
};

export function createScheduleState(): ScheduleState {
	return {
		timer: null,
		watchStopped: true,
		watchGen: 0,
		watchTimer: null,
		watchFailures: 0,
		watchDegraded: false,
		retryTimer: null,
		failCount: 0,
		lastTick: Date.now(),
		editTimer: null,
		baselineOrphansPending: false,
		lastFullManifestLive: new Set(),
		pendingFullReconcile: false,
		lastFullReconcile: 0,
		lastFullAttempt: 0,
		lastFullFailAt: 0,
		fullFailStreak: 0,
		fullBackoffMs: 0,
		lastKnownServerRev: 0,
		schedulerVersion: 0,
		fullRescan: false,
		lastLocalScanAt: 0,
		readOnlyGate: "",
		vaultEpoch: "",
		pendingEpoch: "",
		pathStatusMissing: false,
	};
}

export type StatusState = {
	statusEl: any;
	ribbonEl: any;
	lastPaint: number;
	progressNotice: any;
	progressTextEl: HTMLElement | null;
	explorerStatusEl: HTMLElement | null;
	explorerStatusObserver: MutationObserver | null;
	speedSamples: SpeedSample[];
	lastSpeedBps: number | null;
	lastStatusText: string;
	explorerProgressParts: CompactProgressPart[] | null;
};

export function createStatusState(): StatusState {
	return {
		statusEl: null,
		ribbonEl: null,
		lastPaint: 0,
		progressNotice: null,
		progressTextEl: null,
		explorerStatusEl: null,
		explorerStatusObserver: null,
		speedSamples: [],
		lastSpeedBps: null,
		lastStatusText: "",
		explorerProgressParts: null,
	};
}

/** 远端写盘 / 插件自删时忽略保险库事件 */
export type GuardState = {
	suppressUntil: number;
	remoteWriteUntil: Map<string, number>;
	remoteDeleteUntil: Map<string, number>;
};

export function createGuardState(): GuardState {
	return {
		suppressUntil: 0,
		remoteWriteUntil: new Map(),
		remoteDeleteUntil: new Map(),
	};
}

export type FailureState = {
	failedPaths: Set<string>;
	folderNeedChildrenNotified: Set<string>;
};

export function createFailureState(): FailureState {
	return {
		failedPaths: new Set(),
		folderNeedChildrenNotified: new Set(),
	};
}

/** 1.1.0：同步列表面板（左侧栏视图）与远端待下载只读缓存 */
export type SyncListState = {
	listeners: Set<() => void>;
	notifyTimer: number | null;
	failedReasons: Record<string, string>;
	remoteEntries: any[];
	/** 1.1.3：本轮 pull 正在处理的云端条目；拉取阶段待同步列表只认它，不再把本地对账种子当成待上传 */
	pullEntries: any[];
	/** 1.1.9：拉取失败时保留的真实剩余待下载条目（含跳过/失败项），避免失败后回退成 5000+ 未核对 dirty */
	pendingSnapshot: any[];
	/** 1.1.9：最近一轮同步还没进入上传校验阶段就失败了，此时不把未核对的本地 dirty 当成待同步 */
	hideUnverifiedDirty: boolean;
	remoteCheckedAt: number;
	remoteError: string;
	remoteLoading: boolean;
	/** 打开同步列表前左侧栏是否本来就展开：收起时据此决定要不要把左栏一起折叠 */
	leftSidebarWasOpen: boolean;
	/** 1.1.13：切换视图后同步列表页签被系统替换掉时，延迟补建一个非激活页签，防止入口消失 */
	leafRestoreTimer: number | null;
};

export function createSyncListState(): SyncListState {
	return {
		listeners: new Set(),
		notifyTimer: null,
		failedReasons: {},
		remoteEntries: [],
		pullEntries: [],
		pendingSnapshot: [],
		hideUnverifiedDirty: false,
		remoteCheckedAt: 0,
		remoteError: "",
		remoteLoading: false,
		leftSidebarWasOpen: true,
		leafRestoreTimer: null,
	};
}

export type UpdateState = {
	latestRemote: { version: string; checkedAt: number };
	remoteNotes: string[];
	busy: boolean;
	userClicked: boolean;
	lastCheckAt: number;
	diskVersion: string;
};

export function createUpdateState(): UpdateState {
	return {
		latestRemote: { version: "", checkedAt: 0 },
		remoteNotes: [],
		busy: false,
		userClicked: false,
		lastCheckAt: 0,
		diskVersion: "",
	};
}
