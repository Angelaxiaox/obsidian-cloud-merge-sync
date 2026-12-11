import { Plugin, PluginSettingTab, Setting, Notice, TFile, TFolder, Modal, requestUrl } from "obsidian";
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

/* ---------------------------- 配置 ---------------------------- */

interface SyncSettings {
	serverUrl: string;
	token: string;
	vaultId: string;
	deviceName: string;
	/** 插件生成的设备标识，服务端用它区分同名设备（MAC 在 iOS/浏览器里拿不到） */
	deviceId: string;
	autoSyncMinutes: number;
	syncOnFocus: boolean;
	syncOnEdit: boolean;
	/** 长轮询监听服务端 rev，其他设备一改就能尽快拉下来 */
	realtime: boolean;
	/** 暂停自动同步；手动“立即同步”仍然可用 */
	paused: boolean;
	/** 冲突默认怎么处理：manual=弹窗逐段，local=保留本地，remote=保留服务端，newer=按修改时间 */
	conflictPolicy: ConflictPolicy;
	autoRetry: boolean;
	autoUpdate: boolean;
	/** 单文件上限（MB），超过就跳过并在同步结果里提示，避免手机内存被打爆 */
	maxFileMB: number;
	/** 允许一次同步删除大量云端文件；默认关闭，防止手机端索引未加载完时误删 */
	allowBulkDelete?: boolean;
	/** auto=自动装、notify=只提示、off=不检查 */
	updateMode?: UpdateMode;
	/** 已经落盘过的最新版本，防止热更新后 manifest 版本没刷新导致重复下载 */
	installedVersion?: string;
	/** 上次实际启动的插件版本；升级后强制全量对账一次，清掉旧版本漏掉的墓碑 */
	lastRunVersion?: string;
	excluded: string;
	/** 搜索面板最近用过的词，纯本地，不参与同步 */
	searchHistory?: string[];
	lastRev: number;
	lastSync: number;
	/** 上次同步时的服务器+仓库标识；变了就重置游标和索引，避免拿旧库游标拉新库 */
	connKey?: string;
	/** 上次成功全量对账的时间；用来兜底 lastRev 越过墓碑导致的永久残留 */
	lastFullRescan?: number;
	/** 每日全量对账间隔（小时）；半主动调度器用，默认 24 */
	fullReconcileHours?: number;
	/** semi-active=新调度（增量常态、全量兜底）；legacy=回滚旧的全量行为 */
	schedulerMode?: "semi-active" | "legacy";
}

type UpdateMode = "auto" | "notify" | "off";
type ConflictPolicy = "manual" | "local" | "remote" | "newer";

const DEFAULTS: SyncSettings = {
	serverUrl: "",
	token: "",
	vaultId: "main",
	deviceName: "device",
	deviceId: "",
	autoSyncMinutes: 30,
	syncOnFocus: true,
	syncOnEdit: true,
	realtime: true,
	paused: false,
	conflictPolicy: "manual",
	autoRetry: true,
	autoUpdate: true,
	maxFileMB: 50,
	allowBulkDelete: false,
	updateMode: "auto",
	installedVersion: "",
	lastRunVersion: "",
	excluded: ".git, .obsidian, .trash, node_modules",
	searchHistory: [],
	lastRev: 0,
	lastSync: 0,
	lastFullRescan: 0,
	connKey: "",
	fullReconcileHours: 24,
	schedulerMode: "semi-active",
};

interface FileRec {
	hash: string;
	mtime: number;
	/** 文件字节数，用于外部改名时按大小粗筛；老记录可能没有 */
	size?: number;
}

/** 类型化的待删意图：文件/目录分开，增量轮不扫全树也能正确处理 */
type PendingDelete = { path: string; kind: "file" | "folder" };

/**
 * sync-queue.json：只放新增的调度字段（D4）。
 * dirtyDeleted/renames/pendingPull 仍只存 data.json，回滚到旧版本不丢队列。
 */
interface SyncQueue {
	version: number;
	dirty: string[];
	folderDirty: string[];
	pendingInferredDeletes: string[];
	/** 服务端已删、但本地还没清掉的目录；重启后必须继续清理，不能当成新目录上传 */
	remoteDeletedDirs?: string[];
	pendingFullReconcile: boolean;
	lastFullReconcile: number;
	lastFullAttempt: number;
	schedulerVersion: number;
	readOnlyGate: string;
	vaultEpoch: string;
	pendingEpoch: string;
	/** D3：用户选择「留本地」的路径，重建基线后不静默上传 */
	heldLocal?: string[];
	/** D3：重建基线后的首轮推送要把本地独有文件交给用户决策 */
	baselineOrphansPending?: boolean;
	/** 升级/排除项变更后的 since=0 拉取意图；原先只在内存，杀进程就丢 */
	fullRescan?: boolean;
	/** 最近一次全量失败时刻；退避期内 watch/心跳先走增量 */
	lastFullFailAt?: number;
	fullFailStreak?: number;
	fullBackoffMs?: number;
}

interface Persisted {
	settings: SyncSettings;
	files: Record<string, FileRec>;
	conflicts?: ConflictRec[];
	/** 最近 50 条同步记录，落盘后重启还能看 */
	logs?: SyncLogEntry[];
	/** 已同步的空目录，键是路径 */
	folders?: Record<string, true>;
	/** 还没得到服务端确认的本地删除；重启后必须继续删，不能只靠内存。0.11.0 起类型化，兼容旧 string[] */
	dirtyDeleted?: (PendingDelete | string)[];
	/** 还没得到服务端确认的本地重命名 */
	renames?: { from: string; to: string }[];
	/** 上一轮 manifest 里因本地脏/读不到而跳过的项，重启后继续重放 */
	pendingPull?: any[];
}

/** 一次冲突的两份原文，用于并排对比和整份取舍 */
interface ConflictRec {
	path: string;
	oursHash: string; // 服务端当时那一版
	theirsHash: string; // 本地推上去的那一版
	ts: number;
	conflictPath?: string;
}

/* -------------------------- 编解码工具 -------------------------- */

function abToB64(buf: ArrayBuffer): string {
	const bytes = new Uint8Array(buf);
	let bin = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as any);
	}
	return btoa(bin);
}

function b64ToAb(b64: string): ArrayBuffer {
	const bin = atob(b64);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return bytes.buffer;
}

/** 用 WebCrypto 算 SHA-256；环境不支持时返回空串，调用方跳过校验而不是报错 */
async function sha256Hex(buf: ArrayBuffer | Uint8Array): Promise<string> {
	try {
		const subtle = (globalThis as any).crypto?.subtle;
		if (!subtle) return "";
		const data: ArrayBuffer =
			buf instanceof Uint8Array
				? (buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer)
				: buf;
		const d = await subtle.digest("SHA-256", data);
		return Array.from(new Uint8Array(d))
			.map((b) => b.toString(16).padStart(2, "0"))
			.join("");
	} catch {
		return "";
	}
}

/** 和服务端 isBinary 对齐：前 8KB 有 NUL 就当二进制，不做换行归一化 */
function isLikelyText(bytes: Uint8Array): boolean {
	const n = Math.min(bytes.length, 8192);
	for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
	return true;
}

/** 服务端会把合法 UTF-8 文本的 BOM/CRLF 归一化；客户端比较时用同一套规则，否则换行差异会被当成修改 */
async function hashForCompare(path: string, buf: ArrayBuffer | Uint8Array): Promise<string> {
	const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
	if (!isLikelyText(bytes)) return sha256Hex(buf);
	try {
		const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
		return sha256Hex(new TextEncoder().encode(normalized));
	} catch {
		return sha256Hex(buf);
	}
}

/** 冲突标记的一段：git merge-file --diff3 会带 base 段 */
interface ConflictHunk {
	start: number;
	end: number;
	ours: string[];
	base: string[];
	theirs: string[];
}

/** 冲突标记必须整行匹配：行首 7 个符号后只能是空格或行尾，避免 Markdown 的 ======= 下划线被误判 */
const CONFLICT_START = /^<{7}( |$)/;
const CONFLICT_BASE = /^\|{7}( |$)/;
const CONFLICT_SEP = /^={7}( |$)/;
const CONFLICT_END = /^>{7}( |$)/;

/** 按行解析 <<<<<<< / ||||||| / ======= / >>>>>>>；解析不了就原样留着 */
function parseConflictHunks(text: string): ConflictHunk[] {
	const lines = text.split("\n");
	const out: ConflictHunk[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (!CONFLICT_START.test(lines[i])) continue;
		let baseAt = -1;
		let sepAt = -1;
		let endAt = -1;
		for (let j = i + 1; j < lines.length; j++) {
			if (baseAt < 0 && sepAt < 0 && CONFLICT_BASE.test(lines[j])) {
				baseAt = j;
				continue;
			}
			if (sepAt < 0 && CONFLICT_SEP.test(lines[j])) {
				sepAt = j;
				continue;
			}
			if (sepAt >= 0 && CONFLICT_END.test(lines[j])) {
				endAt = j;
				break;
			}
		}
		if (endAt < 0 || sepAt < 0) continue;
		out.push({
			start: i,
			end: endAt,
			ours: lines.slice(i + 1, baseAt >= 0 ? baseAt : sepAt),
			base: baseAt >= 0 ? lines.slice(baseAt + 1, sepAt) : [],
			theirs: lines.slice(sepAt + 1, endAt),
		});
		i = endAt;
	}
	return out;
}

/* 超过这个大小就走分块上传，断了能续 */
const BIG_THRESHOLD = 4 * 1024 * 1024;
const CHUNK_SIZE = 1024 * 1024;
/** 这一轮同步被新一轮接管时的内部信号 */
const SUPERSEDED = "__superseded__";
/** 插件发布在 GitHub：服务器没放新包时，用它兜底检查更新 */
const GITHUB_REPO = "Angelaxiaox/obsidian-cloud-merge-sync";
const GITHUB_DL_LATEST = `https://github.com/${GITHUB_REPO}/releases/latest/download`;

function sleep(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
}

/** 生成一个稳定的设备标识；没有 randomUUID 的老环境用时间 + 随机数兜底 */
function makeDeviceId(): string {
	const g: any = globalThis as any;
	try {
		if (g.crypto?.randomUUID) return String(g.crypto.randomUUID());
	} catch {
		/* 忽略 */
	}
	return "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** a/b/c = 3；目录删除要先子后父，按深度倒序 */
function pathDepth(p: string): number {
	return p.split("/").filter(Boolean).length;
}

/** a 比 b 新返回 true */
function isNewerVersion(a: string, b: string): boolean {
	const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
	const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const x = pa[i] ?? 0;
		const y = pb[i] ?? 0;
		if (x !== y) return x > y;
	}
	return false;
}

/* ---------------------------- 主体 ---------------------------- */

interface SyncLogEntry {
	ts: number;
	push: number;
	pull: number;
	del: number;
	conflict: number;
	rev: number;
	ok: boolean;
	msg?: string;
}

export default class CloudMergeSync extends Plugin {
	settings: SyncSettings = { ...DEFAULTS };
	files: Record<string, FileRec> = {};
	conflicts: ConflictRec[] = [];
	syncing = false;
	/** 每次同步自增；老的一轮发现变了就自己退出，避免两轮同时改文件 */
	runToken = 0;
	/** 用户点了取消：等旧轮真正退出后再放开 syncing，避免新旧两轮同时写 */
	private cancelRequested = false;
	/** 当前轮 / 被取消轮的 token，防止旧轮 finally 误伤新轮 */
	private currentToken = 0;
	private cancelToken = 0;
	/** 服务器上的最新版本，设置页和更新日志用 */
	latestRemote: { version: string; checkedAt: number } = { version: "", checkedAt: 0 };
	/** 服务器给的新版本说明，用于本地还没有这版时显示改了什么 */
	remoteNotes: string[] = [];
	statusEl: any = null;
	ribbonEl: any = null;
	logs: SyncLogEntry[] = [];
	folders: Record<string, true> = {};
	/** 编辑后待推送的路径；增量同步只处理它们 */
	private dirty = new Set<string>();
	private dirtyDeleted = new Set<string>();
	/** 新建的空目录待服务端确认；增量轮逐个创建，不做全树扫描 */
	private folderDirty = new Set<string>();
	/** 启动/resume 对账发现的本地缺失路径：不直接删，交给删除核对与闸门（A3） */
	private pendingInferredDeletes = new Set<string>();
	/** D3：留本地、不上传；用户再编辑则从集合拿掉并按普通 dirty 推 */
	private heldLocal = new Set<string>();
	/** D3：确认重建基线后，首轮（及中断后的续跑）要把本地独有文件交给用户决策 */
	private baselineOrphansPending = false;
	/** 最近一次 since=0/forceFull 清单里的 live 文件路径，供 D3 决策用 */
	private lastFullManifestLive = new Set<string>();
	/** 需要一次全量对账；持久化，成功才清（I5） */
	private pendingFullReconcile = false;
	private lastFullReconcile = 0;
	private lastFullAttempt = 0;
	/** 全量失败退避：避免 iOS 被 watch 立刻再打 since=0 */
	private lastFullFailAt = 0;
	private fullFailStreak = 0;
	private fullBackoffMs = 0;
	/** watch/清单见到的服务端 rev，用来判断「只落后一小段，先增量」 */
	private lastKnownServerRev = 0;
	private schedulerVersion = 0;
	/** 只读闸门：rollback/epoch/tombstone-gap；用户确认前不推送不删除（D2） */
	private readOnlyGate = "";
	private vaultEpoch = "";
	private pendingEpoch = "";
	private queuePersistTimer: number | null = null;
	private queueChain: Promise<void> = Promise.resolve();
	/** 显式删除 >100 条的会话级确认：确认后带确认头续删，不重复弹窗（D6） */
	private bulkDeleteConfirmed = false;
	private lastLocalScanAt = 0;
	private renames: { from: string; to: string }[] = [];
	private editTimer: number | null = null;
	/** 同步中又被要求同步一次：结束后自动再跑一轮 */
	private pendingSync = false;
	/** 排队的那一轮是否是手动同步；手动排队要跑全量，不能降级成增量 */
	private pendingManual = false;
	/** 补跑是否沿用 quiet（D9：watch 排队不得变成弹窗） */
	private pendingQuiet = true;
	/** 补跑沿用原来的 trigger，避免 watch 被改成 edit 后误升级/弹窗 */
	private pendingTrigger = "";
	/** 本轮拉取里因本地脏/读不到而跳过的文件数；有跳过就不前移 lastRev */
	private pullSkipped = 0;
	/** 本轮拉取失败（非致命）的路径：这些路径先不要上传，避免拿旧 base 盲目合并 */
	private pullFailed = new Set<string>();
	/** 补跑那一轮的 600ms 定时器，卸载时要能清掉 */
	private pendingSyncTimer: number | null = null;
	/** 排除项改了要重扫一遍：pull since=0 + 全量 push；不碰 lastRev，避免误走“首次同步”把本地删掉的文件拉回来。持久化，杀进程不丢。 */
	private fullRescan = false;
	/** 本会话里反复失败的文件；换服务器/令牌后清空，别一直躲着它们 */
	failedPaths = new Set<string>();
	/** 收到 409 need-children 的目录：同一轮只提示一次，避免刷屏 */
	private folderNeedChildrenNotified = new Set<string>();
	/** 正在把远端内容写回本地时，忽略自己触发的事件 */
	private suppressEventsUntil = 0;
	/** 按路径的写盘抑制：大文件写盘可能超过全局窗口，不能让它变成“用户编辑” */
	private remoteWriteUntil = new Map<string, number>();
	/** 插件主动 trash/rmdir 的路径：只抑制这些删除事件，不能吞掉 5 秒内用户对同一路径的真删除 */
	private remoteDeleteUntil = new Map<string, number>();
	/** 本轮因本地脏/读不到而跳过的 manifest 项；下一轮只重放这些，不再重放整段 */
	private deferred = new Map<string, any>();
	private skippedEntries: any[] = [];
	/** 本轮问题计数：冲突/备份/拒绝删除/超限，结束时合并成一条提示 */
	private runIssues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] as string[] };
	private persistTimer: number | null = null;
	private conflictNoticeAt: Record<string, number> = {};
	private conflictNoticeCount = 0;
	private watchStopped = true;
	private watchGen = 0;
	private watchTimer: number | null = null;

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
	private attachSearchAction(): void {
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
	private registerVaultEvents(): void {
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

	private isSelfEvent(path?: string): boolean {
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
	private beginRemoteWrite(path?: string): void {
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
	private isSelfDelete(path?: string): boolean {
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
	private beginRemoteDelete(path?: string): void {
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

	private noteChange(path: string): void {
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

	private noteDeleted(path: string): void {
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

	private noteRename(to: string, from: string): void {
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
	private noteFolderRename(to: string, from: string): void {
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

	private scheduleEditSync(): void {
		if (!this.settings.syncOnEdit || !this.settings.serverUrl) return;
		if (this.editTimer !== null) globalThis.clearTimeout(this.editTimer);
		this.editTimer = globalThis.setTimeout(() => {
			this.editTimer = null;
			// 编辑触发的同步不弹成功提示，否则每写一段就弹一条
			void this.sync(false, true, true, "edit");
		}, 4000);
	}

	/** 新建空目录：入队等增量轮创建，不再依赖 localFolders() 全树扫描（A5） */
	private noteFolderCreate(path: string): void {
		if (!path || this.isSelfEvent(path) || this.isExcluded(path)) return;
		const restored = this.remoteDeletedDirs.delete(path);
		if (restored) this.scheduleQueuePersist();
		if (this.folders[path] || this.folderDirty.has(path)) return;
		this.folderDirty.add(path);
		this.scheduleQueuePersist();
		this.scheduleEditSync();
	}

	/** 永不参与上传的路径：排除项/冲突副本/本地备份/D3 留本地 */
	private isUnpushablePath(p: string): boolean {
		return (
			this.isExcluded(p) ||
			this.isConflictCopyPath(p) ||
			this.isLocalBackupPath(p) ||
			this.heldLocal.has(p)
		);
	}

	/** 哈希确认的观测口径：hash_calls / hashed_bytes（B4 验收用） */
	private async hashOf(buf: ArrayBuffer, path: string): Promise<string> {
		this.stats.hashCalls++;
		this.stats.hashedBytes += buf.byteLength;
		return hashForCompare(path, buf);
	}

	/**
	 * 元数据 sweep：纯内存 mtime+size 比对，不读文件内容、不做目录树 IO（A11）。
	 * 命中差异才进 dirty，哈希确认留到上传前。外部工具改盘会更新 Obsidian 索引，因此能被捕获。
	 */
	private statSweep(): number {
		const t0 = Date.now();
		let added = 0;
		for (const f of this.app.vault.getFiles()) {
			if (this.isUnpushablePath(f.path)) continue;
			const rec = this.files[f.path];
			if (!rec) {
				if (!this.dirty.has(f.path)) {
					this.dirty.add(f.path);
					added++;
				}
				continue;
			}
			const size = f.stat?.size ?? 0;
			const sizeChanged = typeof rec.size === "number" && size !== rec.size;
			if (sizeChanged || Math.abs((f.stat?.mtime ?? 0) - rec.mtime) > 2000) {
				if (!this.dirty.has(f.path)) {
					this.dirty.add(f.path);
					added++;
				}
			}
		}
		this.stats.sweepMs = Date.now() - t0;
		if (added) this.scheduleQueuePersist();
		return added;
	}

	/**
	 * 启动/resume 本地对账（A3/A12）：补回关闭期间的外部改动、校验队列。
	 * 只补记 dirty，不做删除推断；离线可执行；哈希确认带 3 秒/200 文件预算（C5）。
	 */
	private async localReconcile(mode: "startup" | "resume"): Promise<void> {
		if (this.settings.schedulerMode === "legacy") return;
		// 1 分钟内刚扫过：只做元数据 sweep 的快速返回，不是正确性依赖
		if (mode === "resume" && Date.now() - this.lastLocalScanAt < 60_000) {
			this.statSweep();
			return;
		}
		const t0 = Date.now();
		let hashBudget = 200;
		const hashDeadline = t0 + 3000;
		const localFiles = this.app.vault.getFiles();
		const localFolders = new Set<string>();
		for (const f of this.app.vault.getAllLoadedFiles()) {
			if (f instanceof TFolder) localFolders.add(f.path);
		}
		// 1. 本地扫描：新增/改动进 dirty；mtime 漂移的小文件按预算哈希确认。
		// >4MB 沿用 2 秒容差，超差标 dirty 交给分块续传吸收，禁止整份哈希大文件（D8）。
		for (const f of localFiles) {
			if (this.isUnpushablePath(f.path)) continue;
			const rec = this.files[f.path];
			const size = f.stat?.size ?? 0;
			if (!rec) {
				this.dirty.add(f.path);
				continue;
			}
			const sizeChanged = typeof rec.size === "number" && size !== rec.size;
			const drift = Math.abs((f.stat?.mtime ?? 0) - rec.mtime);
			if (!sizeChanged && drift <= 2000) continue;
			if (!sizeChanged && size <= BIG_THRESHOLD && hashBudget > 0 && Date.now() < hashDeadline) {
				hashBudget--;
				try {
					const h = await this.hashOf(await this.app.vault.readBinary(f), f.path);
					if (h && h === rec.hash) {
						rec.mtime = f.stat.mtime;
						rec.size = size;
						continue;
					}
				} catch {
					/* 读不到就按可能改了处理 */
				}
			}
			this.dirty.add(f.path);
		}
		// 2. dirty 校验：本地缺失的移除；有跟踪记录的交给全量删除核对，不直接删
		for (const p of Array.from(this.dirty)) {
			if (this.isUnpushablePath(p)) {
				this.dirty.delete(p);
				continue;
			}
			if (!this.app.vault.getAbstractFileByPath(p)) {
				this.dirty.delete(p);
				if (this.files[p]) this.pendingInferredDeletes.add(p);
			}
		}
		// 3. 删除意图校验：本地已重建 → 取消意图；内容与基线不同则改标 dirty（防误删重建文件）
		for (const p of Array.from(this.dirtyDeleted)) {
			await this.settleDeleteIntent(p);
		}
		// 4. 改名校验（A3 第 6 步）
		const keptRenames: { from: string; to: string }[] = [];
		for (const r of this.renames) {
			const fromExists = !!this.app.vault.getAbstractFileByPath(r.from);
			const toExists = !!this.app.vault.getAbstractFileByPath(r.to);
			if (!fromExists && toExists) {
				keptRenames.push(r);
				continue;
			}
			if (fromExists && !toExists) continue; // 改名已撤销
			if (!fromExists && !toExists) {
				if (this.files[r.from]) this.pendingInferredDeletes.add(r.from);
				continue;
			}
			// 两者都在：内容相同丢弃，不同保留并标 dirty
			let same = false;
			try {
				const a = this.app.vault.getAbstractFileByPath(r.from);
				const b = this.app.vault.getAbstractFileByPath(r.to);
				if (a instanceof TFile && b instanceof TFile && a.stat.size === b.stat.size) {
					const ha = await this.hashOf(await this.app.vault.readBinary(a), a.path);
					const hb = await this.hashOf(await this.app.vault.readBinary(b), b.path);
					same = !!ha && ha === hb;
				}
			} catch {
				/* 算不出按不同处理 */
			}
			if (!same) {
				keptRenames.push(r);
				this.dirty.add(r.to);
			}
		}
		this.renames = keptRenames;
		// 5. 目录新建意图校验：目录已不在或已同步过的清掉
		for (const p of Array.from(this.folderDirty)) {
			if (!localFolders.has(p) || this.folders[p]) this.folderDirty.delete(p);
		}
		// 6. 轻量删除核对（A3）：跟踪记录里有、本次扫描没看到的，先记入 pending。
		// 不在这里发删除。超过 20 条多半是索引没加载完，交给全量对账的闸门，不在启动时记几千条。
		const localPathSet = new Set<string>(localFiles.map((f) => String(f.path)));
		const inferred = candidateInferredDeletes(
			Object.keys(this.files),
			localPathSet,
			(p) => this.isUnpushablePath(p) || this.dirtyDeleted.has(p),
			this.pendingInferredDeletes,
			20
		);
		if (!inferred.overCap) {
			for (const p of inferred.candidates) {
				if (!(await this.pathExists(p))) this.pendingInferredDeletes.add(p);
			}
		}
		this.lastLocalScanAt = Date.now();
		await this.persist();
		await this.persistQueue();
	}

	/** 启动对账第 3 步：处理一条待删意图。文件夹和文件分开，避免把空壳当成用户重建。 */
	private async settleDeleteIntent(p: string): Promise<void> {
		const af: any = this.app.vault.getAbstractFileByPath(p);
		if (!af) return;
		const isFolder =
			af instanceof TFolder ||
			(!(af instanceof TFile) && (Array.isArray(af.children) || !!this.folders[p]));
		if (isFolder) {
			// 文件夹删除意图：只有真空壳要主动删掉，不能因为“目录还存在”就取消删除。
			// 里面有内容说明用户重新放了东西，才按重建处理。
			let counts: { files: number; folders: number };
			try {
				counts = await this.listDirCounts(p);
			} catch {
				return; // 读不到就保留意图，下一轮再试
			}
			if (counts.files === 0 && counts.folders === 0) {
				try {
					this.beginRemoteWrite(p);
					this.beginRemoteDelete(p);
					await (this.app.vault.adapter as any).rmdir(p, false);
				} catch (e) {
					console.warn("云同步：启动清理空目录失败，保留删除意图", p, e);
				}
				return; // 空壳已删或删失败，两种情况都保留删除意图
			}
			this.dirtyDeleted.delete(p);
			this.stats.kept++;
			return;
		}
		this.dirtyDeleted.delete(p);
		if (af instanceof TFile) {
			const rec = this.files[p];
			let same = false;
			if (rec) {
				try {
					same = await this.localMatchesRecord(af, p, rec);
				} catch {
					same = false;
				}
			}
			if (!same) this.dirty.add(p);
		}
		this.stats.kept++;
	}

	/* -------------------------- 定时器 -------------------------- */

	private timer: number | null = null;

	/** watch 连续失败 ≥3 次降级为 5 分钟轮询；成功一轮后自动恢复实时（Phase 2） */
	private watchFailures = 0;
	private watchDegraded = false;
	/** 本会话确认服务端没有 /v1/path-status（404 后不再打，直接 since=0） */
	private pathStatusMissing = false;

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
	private watchBackoff(): boolean {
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

	private async watchLoop(gen: number): Promise<void> {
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

	private url(p: string): string {
		// 更新包可能来自 GitHub 的绝对地址
		if (/^https?:\/\//i.test(p)) return p;
		return this.settings.serverUrl.replace(/\/+$/, "") + p;
	}

	private headers(): Record<string, string> {
		const h: Record<string, string> = {};
		if (this.settings.token) h["X-Sync-Token"] = this.settings.token;
		if (this.settings.deviceId) h["X-Device-Id"] = this.settings.deviceId;
		if (this.settings.deviceName) h["X-Device-Name"] = this.settings.deviceName;
		const platform = this.platformName();
		if (platform) h["X-Device-Platform"] = platform;
		return h;
	}

	/** 服务器用来显示“什么设备”，不追求精确 */
	private platformName(): string {
		const ua = String((globalThis as any).navigator?.userAgent ?? "");
		if (/iPad/i.test(ua)) return "iPadOS";
		if (/iPhone|iPod/i.test(ua)) return "iOS";
		if (/Android/i.test(ua)) return "Android";
		if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
		if (/Windows/i.test(ua)) return "Windows";
		if (/Linux/i.test(ua)) return "Linux";
		return "";
	}

	/** 绝对地址（GitHub）不带同步令牌，避免把令牌发给第三方 */
	private headersFor(p: string): Record<string, string> {
		if (/^https?:\/\//i.test(p)) return {};
		return this.headers();
	}

	/** 最近一次有网络活动的时刻：判活用，iOS 挂起后靠它识别“假死” */
	lastTick = Date.now();

	/**
	 * 带超时的请求。iOS 切后台会把 JS 冻住，请求既不返回也不报错，
	 * 没有超时的话 syncing 会永远卡在 true，回前台就再也不同步了。
	 */
	private async req(opt: any, timeoutMs: number): Promise<any> {
		let timer: any = null;
		const timeout = new Promise<never>((_, reject) => {
			timer = globalThis.setTimeout(() => reject(new Error("网络超时（连接被挂起）")), timeoutMs);
		});
		try {
			return await Promise.race([requestUrl(opt), timeout]);
		} finally {
			globalThis.clearTimeout(timer);
			this.lastTick = Date.now();
		}
	}

	/** 网络抖动重试 3 次；4xx 是逻辑错误，重试没意义，直接抛。429 例外：它是限流，等一会儿再来。 */
	private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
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

	private async post(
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
	private async getJsonOnce(p: string, timeoutMs: number): Promise<any | null> {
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

	private async getJson(p: string, timeoutMs = 30000): Promise<any> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return res.json;
		});
	}

	private async getBin(p: string, timeoutMs = 120000): Promise<ArrayBuffer> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return res.arrayBuffer;
		});
	}

	private async getText(p: string, timeoutMs = 60000): Promise<string> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return String(res.text ?? "");
		});
	}

	/* --------------------------- 同步 --------------------------- */

	stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0, hashCalls: 0, hashedBytes: 0, sweepMs: 0, manifestEntries: 0, trigger: "", mode: "" };

	/** 当前同步进度：阶段、已完成/总数、已完成字节/总字节 */
	progress = { phase: "" as "" | "scan" | "push" | "pull", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
	private lastPaint = 0;
	private progressNotice: any = null;
	private progressTextEl: HTMLElement | null = null;
	/** 手机抽屉文件数旁的同步状态节点 */
	private explorerStatusEl: HTMLElement | null = null;
	private explorerStatusObserver: MutationObserver | null = null;
	private speedSamples: SpeedSample[] = [];
	/** 0.11.7：上一次算出的有效网速；这一刻算不出新速度时继续显示它，避免底栏网速时有时无 */
	private lastSpeedBps: number | null = null;
	private lastStatusText = "";
	/** 手机底栏的紧凑进度分段（只在进度刷新时有值）；其他状态为 null，底栏照旧显示纯文本 */
	private explorerProgressParts: CompactProgressPart[] | null = null;
	private backgroundPaused = false;

	/**
	 * 0.11.7：分块上传的「文件名 百分比」只写桌面状态栏。
	 * 手机底栏若正在显示紧凑进度（↓/↑ ✓ ○ 网速），保留紧凑进度，不让它被文件名百分比整行替换。
	 */
	private showChunkStatus(text: string): void {
		if (this.progress.phase && this.progress.phase !== "scan") {
			// 先按当前传输字节重算紧凑进度（含网速），再把桌面状态栏换成文件名百分比
			this.paint(true);
			this.statusEl?.setText?.(text);
			return;
		}
		this.setStatus(text);
	}

	/** 新速度算得出就更新并返回；算不出（窗口内没有新字节）就返回上一次的速度 */
	private displaySpeedBps(): number | null {
		const sp = computeSpeedBps(this.speedSamples);
		if (sp != null && Number.isFinite(sp) && sp > 0) this.lastSpeedBps = sp;
		return this.lastSpeedBps;
	}

	private fmtBytes(n: number): string {
		if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
		if (n >= 1024) return Math.round(n / 1024) + "KB";
		return Math.max(0, Math.round(n)) + "B";
	}

	/** 「同步中 · 下载 已同步 1234 / 待同步 614 · 120KB/s」 */
	progressText(): string {
		const p = this.progress;
		if (!p.phase) return "";
		const speedBps = p.phase === "scan" ? null : this.displaySpeedBps();
		return formatProgressStatus({
			phase: p.phase,
			done: p.done,
			total: p.total,
			speedBps,
		});
	}

	/** 本轮同步真正经网络传输的字节（下载 blob、上传成功的内容），只用来算速度 */
	private transferBytes = 0;

	private noteTransferBytes(n: number): void {
		if (!this.syncing) return;
		if (!Number.isFinite(n) || n <= 0) return;
		this.transferBytes += n;
	}

	/** 同步结束后的底栏短句：「已同步 10:52 · 上传 2 / 下载 5」；有失败则「部分完成，N 个失败」 */
	syncResultStatus(s: { push: number; pull: number; del: number; conflict: number; failed: number }, issues = ""): string {
		const time = new Date(this.settings.lastSync || Date.now()).toLocaleTimeString().slice(0, 5);
		const parts: string[] = [];
		if (s.push) parts.push(`上传 ${s.push}`);
		if (s.pull) parts.push(`下载 ${s.pull}`);
		if (s.del) parts.push(`删除 ${s.del}`);
		if (s.conflict) parts.push(`冲突 ${s.conflict}`);
		const tail = parts.length ? " · " + parts.join(" / ") : "";
		if (s.failed) return `云同步 · 部分完成，${s.failed} 个失败${tail}`;
		if (issues) return `云同步 · 已同步 ${time}${tail} · ${issues}`;
		return `云同步 · 已同步 ${time}${tail}`;
	}

	/** 状态栏 + 手机文件数底栏一起刷新，200ms 节流 */
	private paint(force = false): void {
		if (!this.progress.phase) return;
		const now = Date.now();
		if (!force && now - this.lastPaint < 200) return;
		this.lastPaint = now;
		if (this.progress.phase !== "scan") {
			this.speedSamples = pushSpeedSample(this.speedSamples, this.transferBytes, now);
		}
		const text = this.progressText();
		const p = this.progress;
		const parts = compactProgressParts({
			phase: p.phase,
			done: p.done,
			total: p.total,
			speedBps: p.phase === "scan" ? null : this.displaySpeedBps(),
		});
		this.setStatus("云同步 · " + text, { explorerParts: parts.length ? parts : null });
	}

	private setStatus(text: string, opts?: { explorerParts?: CompactProgressPart[] | null }): void {
		this.lastStatusText = text;
		this.explorerProgressParts = opts?.explorerParts ?? null;
		try {
			this.statusEl?.setText(text);
		} catch {
			/* 状态栏不可用就算了 */
		}
		this.paintExplorerStatus(text);
		// 手机端没有状态栏，丝带图标的提示和呼吸灯就是桌面外的进度信号
		try {
			this.ribbonEl?.setAttribute?.("aria-label", text);
			this.ribbonEl?.setAttribute?.("title", text);
			if (text.includes("同步中") || text.includes("后台已暂停")) this.ribbonEl?.addClass?.("cms-ribbon-busy");
			else this.ribbonEl?.removeClass?.("cms-ribbon-busy");
		} catch {
			/* 忽略 */
		}
	}

	/** 把状态写到手机抽屉「N 个文件，M 个文件夹」旁；找不到底栏不报错 */
	private paintExplorerStatus(text: string): void {
		try {
			this.attachExplorerStatus();
			const el: any = this.explorerStatusEl;
			if (!el) return;
			// 底栏只显示「云同步 ·」后面的短句，更省地方
			const short = text.replace(/^云同步 · /, "");
			this.writeExplorerStatus(el, short);
			this.applyExplorerStatusClasses(el, short);
		} catch {
			/* 抽屉未打开或 DOM 不可用 */
		}
	}

	/** 底栏颜色状态（按原来的长句判断）：失败红、进行中紫、完成灰 */
	private applyExplorerStatusClasses(el: any, short: string): void {
		el.classList?.remove?.("is-busy", "is-error", "is-ok");
		if (short.includes("失败") || short.includes("中断") || short.includes("令牌")) {
			el.classList?.add?.("is-error");
		} else if (short.includes("同步中") || short.includes("后台已暂停") || short.includes("重试") || short.includes("取消")) {
			el.classList?.add?.("is-busy");
		} else if (short.includes("已同步") || short.includes("待命") || /\d{1,2}:\d{2}/.test(short)) {
			el.classList?.add?.("is-ok");
		}
	}

	/**
	 * 写底栏内容：进度中用紧凑分段（↓ ✓35 ○76 120KB/s，分段上色），其他状态仍是纯文本。
	 * 颜色状态类仍按原来的长句判断，所以「同步中」去掉后进度照样是紫色。
	 */
	private writeExplorerStatus(el: any, short: string): void {
		renderExplorerStatusContent(el, {
			text: short,
			parts: this.explorerProgressParts,
			ariaLabel: short,
		});
	}

	/**
	 * 挂到 .workspace-drawer-header-info（手机左侧抽屉文件数那一行）。
	 * 桌面没有这个节点时静默跳过；抽屉重建后靠 MutationObserver / layout-change 补回。
	 */
	private attachExplorerStatus(): void {
		if (typeof document === "undefined") return;
		try {
			const host = findExplorerCountHost(document);
			if (!host) {
				this.explorerStatusEl = null;
				return;
			}
			const el = ensureExplorerSyncStatusEl(host);
			this.explorerStatusEl = el;
			if (el && this.lastStatusText) {
				const short = this.lastStatusText.replace(/^云同步 · /, "");
				this.writeExplorerStatus(el, short);
				this.applyExplorerStatusClasses(el, short);
			}
			this.ensureExplorerStatusObserver();
		} catch {
			this.explorerStatusEl = null;
		}
	}

	private ensureExplorerStatusObserver(): void {
		if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
		if (this.explorerStatusObserver) return;
		try {
			const obs = new MutationObserver(() => {
				// 抽屉重绘会丢掉我们的节点；下一帧补回，避免在 observer 回调里同步改 DOM 死循环
				const host = findExplorerCountHost(document);
				const missing =
					!host ||
					!this.explorerStatusEl ||
					!(host as any).contains?.(this.explorerStatusEl);
				if (!missing) return;
				globalThis.setTimeout(() => {
					this.attachExplorerStatus();
					if (this.lastStatusText) this.paintExplorerStatus(this.lastStatusText);
				}, 0);
			});
			obs.observe(document.body, { childList: true, subtree: true });
			this.explorerStatusObserver = obs;
		} catch {
			this.explorerStatusObserver = null;
		}
	}

	private detachExplorerStatus(): void {
		try {
			this.explorerStatusObserver?.disconnect?.();
		} catch {
			/* ignore */
		}
		this.explorerStatusObserver = null;
		try {
			this.explorerStatusEl?.remove?.();
		} catch {
			/* ignore */
		}
		this.explorerStatusEl = null;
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

	private refreshConflictBadge(): void {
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

	private connectionKey(): string {
		return `${String(this.settings.serverUrl || "").replace(/\/+$/, "")}\n${this.settings.vaultId}`;
	}

	/**
	 * 服务器或仓库 ID 变了必须重置游标和本地索引：
	 * 旧 lastRev 拉到新库会跳过全部历史，旧 files 索引还会把新库文件误判成删除。
	 * 只在 sync 开头做一次，避免设置页每敲一个字符就清一次索引。
	 */
	private async ensureConnectionState(): Promise<void> {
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
	private async setReadOnlyGate(reason: string, serverEpoch = ""): Promise<void> {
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
	private enqueueSync(manual: boolean, quiet: boolean, trigger: string): void {
		const next = queueSyncRequest(this.queuedSyncSnapshot(), { manual, quiet, trigger });
		this.pendingSync = next.pending;
		this.pendingManual = next.manual;
		this.pendingQuiet = next.quiet;
		this.pendingTrigger = next.trigger;
	}

	private queuedSyncSnapshot(): QueuedSync {
		return {
			pending: this.pendingSync,
			manual: this.pendingManual,
			quiet: this.pendingQuiet,
			trigger: this.pendingTrigger,
		};
	}

	private resetQueuedSync(): void {
		this.pendingSync = EMPTY_QUEUED_SYNC.pending;
		this.pendingManual = EMPTY_QUEUED_SYNC.manual;
		this.pendingQuiet = EMPTY_QUEUED_SYNC.quiet;
		this.pendingTrigger = EMPTY_QUEUED_SYNC.trigger;
	}

	private scheduleQueuedRerun(): void {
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

	private retryTimer: number | null = null;
	private failCount = 0;

	clearRetry(): void {
		if (this.retryTimer !== null) {
			globalThis.clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	/** 返回重试等待毫秒数；0 表示不重试（配置错或已放弃）。D8：1s/2s/5s/10s/30s＋抖动 */
	private nextRetryDelay(msg: string): number {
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
	private noteFullFailure(): void {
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

	private updateBusy = false;
	private updateUserClicked = false;
	private lastCheckAt = 0;
	/** 磁盘上 manifest.json 的版本。热更新后就地重载时，内存里的 manifest 还是旧的，只能自己读盘 */
	private diskVersion = "";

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
	private async githubRelease(): Promise<any | null> {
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

	private recordLog(ok: boolean, msg: string): void {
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

	private async mtimeOf(path: string): Promise<number> {
		try {
			const st = await this.app.vault.adapter.stat(path);
			return st ? Number(st.mtime ?? 0) : 0;
		} catch {
			// 读不到就是读不到，不能返回 Date.now()；否则一次临时失败会被当成“本地刚改过”，永久跳过拉取。
			return 0;
		}
	}

	/** 索引里看不到不代表文件没了：删除前直接问文件系统 */
	private async pathExists(p: string): Promise<boolean> {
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

	private async uploadChunked(
		f: TFile,
		rec: any,
		size: number,
		readChunk: (start: number, end: number) => Promise<ArrayBuffer>,
		sha256 = ""
	): Promise<any> {
		const init = await this.post("/v1/upload/init", {
			vault: this.settings.vaultId,
			path: f.path,
			device: this.settings.deviceName,
			base: rec ? rec.hash : "",
			size,
			mtime: Math.round(f.stat.mtime),
			// 整个文件的 sha256；服务端 finish 时会拿它校验拼接结果，旧服务端会忽略
			sha256: sha256 || undefined,
		});
		const id: string = init.upload_id;
		let offset: number = init.offset || 0;
		if (init.resumed && offset > 0) {
			this.showChunkStatus(`云同步 · 续传 ${f.name} ${Math.floor((offset / size) * 100)}%`);
		}

		while (offset < size) {
			const end = Math.min(offset + CHUNK_SIZE, size);
			const slice = await readChunk(offset, end);
			let attempt = 0;
			for (;;) {
				let res: any;
				try {
					// 必须走 this.req：iOS 切后台时裸 requestUrl 会永远不返回，syncing 就卡死了
					res = await this.req(
						{
							url: this.url(
								`/v1/upload/chunk?vault=${encodeURIComponent(this.settings.vaultId)}` +
									`&id=${id}&offset=${offset}`
							),
							method: "POST",
							headers: this.headers(),
							contentType: "application/octet-stream",
							body: slice,
							throw: false,
						},
						120000
					);
				} catch (e) {
					if (++attempt >= 3) throw e;
					await sleep(1000 * attempt);
					continue;
				}
				if (res.status === 409) {
					// 服务端已收到的偏移和本地不一致（多半是上次断在半路），对齐后重传。
					// 如果服务端反复给同一个 offset，说明不是断点问题，直接失败，别在这里空转。
					const n = Number(res.json?.offset);
					if (!Number.isFinite(n) || n < 0) {
						throw new Error("分块上传对不上偏移（HTTP 409 且没有 offset），下次同步会续传");
					}
					if (n === offset && ++attempt >= 3) {
						throw new Error(`分块上传偏移无法对齐（${offset}/${size}），下次同步会续传`);
					}
					offset = n;
					break;
				}
				if (res.status < 400) {
					const next = Number(res.json.offset);
					// 服务端确认接收的新增字节才计入速度；续传里已在服务端的部分不算
					if (Number.isFinite(next) && next > offset) this.noteTransferBytes(next - offset);
					else if (!Number.isFinite(next)) this.noteTransferBytes(slice.byteLength);
					offset = next;
					break;
				}
				if (++attempt >= 3) {
					throw new Error(`分块上传失败（HTTP ${res.status}），已传 ${offset}/${size}，下次同步会续传`);
				}
				await sleep(1000 * attempt);
			}
			this.showChunkStatus(`云同步 · ${f.name} ${Math.floor((offset / size) * 100)}%`);
		}

		return await this.post("/v1/upload/finish", { vault: this.settings.vaultId, id });
	}

	/**
	 * 桌面端直接按偏移读磁盘，避免为了分块上传先把整个大文件 readBinary 进内存。
	 * 手机端没有 Node fs，返回 null，调用方退回原来的整份读取（受 maxFileMB 保护）。
	 */
	private desktopReader(path: string): { read: (start: number, end: number) => Promise<ArrayBuffer>; close: () => void } | null {
		try {
			const g: any = globalThis as any;
			const req = g.require ?? g.window?.require;
			if (!req) return null;
			const fs = req("fs");
			const base = (this.app.vault.adapter as any)?.getBasePath?.();
			if (!fs || !base) return null;
			const full = String(base).replace(/[\\/]+$/, "") + "/" + path;
			if (!fs.existsSync(full)) return null;
			const fd = fs.openSync(full, "r");
			const B = g.Buffer ?? g.window?.Buffer ?? req("buffer")?.Buffer;
			if (!B || typeof fs.readSync !== "function") {
				fs.closeSync(fd);
				return null;
			}
			return {
				read: async (start: number, end: number) => {
					const len = end - start;
					const b = B.allocUnsafe(len);
					let off = 0;
					while (off < len) {
						const n = fs.readSync(fd, b, off, len - off, start + off);
						if (!n) throw new Error("读取本地文件提前结束");
						off += n;
					}
					return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
				},
				close: () => {
					try {
						fs.closeSync(fd);
					} catch {
						/* 忽略 */
					}
				},
			};
		} catch {
			return null;
		}
	}

	/** 流式算整个文件的 sha256：桌面端有 Node crypto；算不出来就返回空串，不带字段 */
	private async hashReader(
		reader: { read: (start: number, end: number) => Promise<ArrayBuffer> },
		size: number
	): Promise<string> {
		try {
			const g: any = globalThis as any;
			const req = g.require ?? g.window?.require;
			const crypto = req?.("crypto");
			if (!crypto?.createHash) return "";
			const h = crypto.createHash("sha256");
			for (let off = 0; off < size; off += CHUNK_SIZE) {
				h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
			}
			return String(h.digest("hex"));
		} catch {
			return "";
		}
	}

	/** 当前本地状态；读不到返回 null（按“已变化”处理，宁可下轮重推也不覆盖新编辑） */
	private async currentStat(path: string): Promise<{ mtime: number; size: number } | null> {
		try {
			const st = await (this.app.vault.adapter as any).stat(path);
			return st ? { mtime: Number(st.mtime ?? 0), size: Number(st.size ?? 0) } : null;
		} catch {
			return null;
		}
	}

	/**
	 * 应用上传结果。beforeMtime/beforeSize 是上传前记下的本地状态：
	 * 上传期间用户又改了文件时不要覆写本地，也不要清 dirty，下一轮重新推送。
	 * 返回 true 表示结果已应用到本地；false 表示本地在传输期间又变了。
	 */
	private async applyPushResult(f: TFile, res: any, beforeMtime?: number, beforeSize?: number): Promise<boolean> {
		// status 为 ok/created/restored/merged/kept/recovered 都按成功处理：
		// 只有带 conflict_path 的响应需要裁决，recovered（head blob 丢失后自愈）直接记新 hash。
		this.stats.push++;
		if (res.status === "moved" && res.moved_from) {
			this.stats.moved++;
		}
		const start = await this.currentStat(f.path);
		// 大文件 mtime 回写漂移可到几百毫秒，和上传快路径保持 2 秒容差；
		// 小文件仍用 2ms，避免把真实的快速连续编辑当成没变。
		const racedTol = Number(beforeSize ?? 0) > BIG_THRESHOLD ? 2000 : 2;
		const raced =
			beforeMtime !== undefined &&
			(!start || Math.abs(start.mtime - beforeMtime) > racedTol || start.size !== beforeSize);
		if (res.status === "deleted-remotely") {
			// 服务端已经是墓碑：旧设备不能把它推活；本地没改就跟随删除，改过就留副本
			if (raced) {
				// 上传期间本地又改了，别拿旧判断去删当前文件
				this.dirty.add(f.path);
				return false;
			}
			await this.handleDeletedRemotely(f, res);
			return true;
		}
		if (res.conflict_path) {
			this.stats.conflict++;
			// 自动策略：local=保留本地，remote=保留服务端，newer=按 mtime
			const policy = this.settings.conflictPolicy ?? "manual";
			let decision: "manual" | "local" | "remote" = "manual";
			if (policy === "local") decision = "local";
			else if (policy === "remote") decision = "remote";
			else if (policy === "newer") {
				const localMs = Number(f.stat?.mtime ?? 0);
				// 新服务端统一毫秒；旧服务端给的是秒，这里兼容一下
				const remoteMs = Number(res.mtime ?? 0);
				const rms = remoteMs > 0 && remoteMs < 1e12 ? remoteMs * 1000 : remoteMs;
				decision = localMs > rms ? "local" : "remote";
			}
			if (decision !== "manual") {
				// local=本地推上去的那版；remote=服务端合并前的干净版本（ours_hash），没有才退回 hash
				const chosen = decision === "local" ? res.theirs_hash : res.ours_hash || res.hash;
				if (chosen) {
					try {
						// 先把干净的服务端正文取到再改 head：取不到就退回手工，不会出现“服务端已裁决、本地还是合并版”
						let remoteBuf: ArrayBuffer | null = null;
						if (decision === "remote" && !raced) {
							// 必须取 ours_hash 的干净正文：res.content_b64 是带冲突标记的合并结果
							remoteBuf = await this.fetchBlob(chosen);
						}
						await this.post("/v1/resolve", {
							vault: this.settings.vaultId,
							path: f.path,
							device: this.settings.deviceName,
							hash: chosen,
							conflict_path: res.conflict_path,
						});
						if (remoteBuf) {
							this.beginRemoteWrite(f.path);
							await this.app.vault.modifyBinary(f, remoteBuf);
						}
						// 服务端已把副本立墓碑（新版）或按冲突删除（旧版）；本地副本要跟着清，
						// 否则下一轮拉取/扫描会把冲突记录补回来，表现为“解决了又出现”。
						if (res.conflict_path) {
							try {
								await this.deleteConflictCopy({
									path: f.path,
									conflictPath: String(res.conflict_path),
									oursHash: chosen,
									theirsHash: "",
									ts: Date.now(),
								});
							} catch (e) {
								console.warn("云同步：自动解决后清理冲突副本失败", e);
							}
						}
						const now = raced ? start : await this.currentStat(f.path);
						this.files[f.path] = {
							hash: chosen,
							mtime: now ? now.mtime : Date.now(),
							size: now ? now.size : Number(f.stat?.size ?? 0),
						};
						// 自动裁决成功不单独弹窗，计入本轮摘要
						this.noteIssue("conflict", f.path);
						return !raced;
					} catch (e) {
						// 自动裁决失败就退回手工，不丢内容
						console.warn("云同步：自动解决冲突失败", e);
					}
				}
			}
			this.noteIssue("conflict", f.path);
			if (res.ours_hash) {
				const cp = String(res.conflict_path ?? "");
				const same = cp ? this.conflicts.find((c) => c.conflictPath === cp) : undefined;
				if (same) {
					same.path = f.path;
					same.oursHash = res.ours_hash;
					same.theirsHash = res.theirs_hash ?? "";
					same.ts = Date.now();
				} else {
					const legacy = this.conflicts.find((c) => c.path === f.path && !c.conflictPath);
					if (legacy) {
						legacy.conflictPath = cp;
						legacy.oursHash = res.ours_hash;
						legacy.theirsHash = res.theirs_hash ?? "";
						legacy.ts = Date.now();
					} else {
						this.conflicts.push({
							path: f.path,
							oursHash: res.ours_hash,
							theirsHash: res.theirs_hash ?? "",
							ts: Date.now(),
							conflictPath: cp,
						});
					}
				}
				if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
			}
		}

		if (res.content_b64 && !raced) {
			// 服务端合并结果比本地新：以服务端为准写回本地；上传期间本地又被编辑过就留到下一轮
			this.beginRemoteWrite(f.path);
			await this.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
		}
		const now = raced ? start : await this.currentStat(f.path);
		this.files[f.path] = {
			hash: res.hash,
			mtime: now ? now.mtime : (f as any).stat?.mtime ?? Date.now(),
			size: now ? now.size : Number(f.stat?.size ?? 0),
		};
		return !raced;
	}

	/** 服务端返回 deleted-remotely：不复活墓碑；本地没改就删，改过就留本地副本 */
	private async handleDeletedRemotely(f: TFile, res: any): Promise<void> {
		const rec = this.files[f.path];
		let same = false;
		try {
			const buf = await this.app.vault.readBinary(f);
			const h = await hashForCompare(f.path, buf);
			same = !!h && (h === res.hash || (!!rec && h === rec.hash));
		} catch {
			same = false;
		}
		if (same) {
			this.beginRemoteWrite(f.path);
			this.beginRemoteDelete(f.path);
			try {
				await this.app.vault.trash(f, true);
				this.stats.del++;
			} catch (e) {
				// iOS 文件提供者/回收站偶尔会拒绝删除。这里绝不能清 files 记录：
				// 记录一清，下一轮扫描就会把这个“还躺在本地”的旧文件当成用户新建，
				// 再上传一次，服务端刚建好的墓碑就被推活了。保留记录 + 墓碑重试。
				console.warn("[cloud-merge-sync] 本地删除失败，保留墓碑下轮重试", f.path, e);
				this.deferred.set(f.path, { path: f.path, deleted: true, hash: res.hash, mtime: res.mtime });
				this.noteIssue("deleteRefused", f.path);
				this.dirty.delete(f.path);
				return;
			}
			delete this.files[f.path];
			this.dirty.delete(f.path);
			this.deferred.delete(f.path);
			return;
		}
		const copy = await this.preserveLocalCopy(f.path, f);
		if (!copy) {
			// 备份失败：保留现状，下一轮再试，绝不直接删本地
			this.noteIssue("backup", f.path);
			this.dirty.add(f.path);
			return;
		}
		this.stats.kept++;
		this.noteIssue("backup", f.path);
		// 服务端是墓碑、本地是改过的版本：内容在 copy 里，不写没有对比意义的冲突记录
		delete this.files[f.path];
		this.dirty.delete(f.path);
		this.deferred.delete(f.path);
	}

	/** 只有网络/超时、鉴权失败和 5xx 才值得中断整轮；4xx 和本地写盘错误都只影响单个文件 */
	private isFatal(e: any): boolean {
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
	private isLocalError(e: any): boolean {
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
	private isMissingFileError(e: any): boolean {
		return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
			String(e?.message ?? e)
		);
	}

	private noteFailure(path: string, e: any): void {
		this.stats.failed++;
		this.failedPaths.add(path);
		console.warn("[cloud-merge-sync] 单文件失败:", path, e);
	}

	/** 逐文件的问题只计数，结束时合并成一条提示，避免一轮弹十几个窗 */
	private noteIssue(kind: "conflict" | "backup" | "deleteRefused" | "oversize", path: string): void {
		this.runIssues[kind]++;
		if (this.runIssues.sample.length < 3 && !this.runIssues.sample.includes(path)) {
			this.runIssues.sample.push(path);
		}
	}

	private issueSummary(): string {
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

	private bulkDeleteHeaders(): Record<string, string> {
		return this.settings.allowBulkDelete ? { "X-Bulk-Delete-Confirm": "1" } : {};
	}

	/** 服务端批量删除保护：优先按 JSON code 识别（0.11.8+），兼容旧文案正则 */
	private isBulkDeleteBlocked(e: any): boolean {
		return (
			Number(e?.status) === 409 &&
			(e?.json?.code === "batch-delete-protect" ||
				/批量删除保护/.test(String(e?.json?.error ?? e?.text ?? e?.message ?? "")))
		);
	}

	/** 尽量取服务端 JSON 里的 error 文案，取不到再退回整条消息 */
	private serverErrorText(e: any): string {
		const j = e?.json;
		if (j && typeof j === "object") return String(j.error ?? j.message ?? JSON.stringify(j));
		if (e?.text) return String(e.text);
		return String(e?.message ?? e);
	}

	/**
	 * 按路径问服务端状态：优先 POST /v1/path-status（{ vault, paths }，每批 ≤2048），
	 * 旧服务端 404/405/501 或响应缺字段时退回 GET manifest?since=0。
	 */
	private async queryRemotePaths(
		paths: string[],
		opts: { needEntry?: boolean } = {}
	): Promise<RemotePathInfo[]> {
		const unique = Array.from(new Set(paths.filter(Boolean)));
		if (!unique.length) return [];
		if (!this.pathStatusMissing) {
			try {
				const merged: RemotePathInfo[] = [];
				for (const batch of chunkPaths(unique, PATH_STATUS_BATCH)) {
					const body = await this.post(PATH_STATUS_ENDPOINT, {
						vault: this.settings.vaultId,
						paths: batch,
					});
					const parsed = parsePathStatusResponse(body, batch);
					if (!parsed) {
						const err: any = new Error("path-status 响应无法解析");
						err.status = 400;
						throw err;
					}
					const manRev = Number(body?.rev);
					if (manRev > 0) this.lastKnownServerRev = Math.max(this.lastKnownServerRev, manRev);
					merged.push(...parsed);
				}
				if (!opts.needEntry || pathStatusesReadyForPull(merged)) return merged;
				console.warn("[cloud-merge-sync] path-status 缺 hash，改用完整清单");
			} catch (e: any) {
				const status = Number(e?.status ?? 0);
				if (isPathStatusUnsupported(status)) {
					this.pathStatusMissing = true;
					console.warn("[cloud-merge-sync] 服务端没有 path-status，改用完整清单");
				} else if (status === 401 || status === 403) {
					throw e;
				} else if (this.isFatal(e) && status !== 400) {
					throw e;
				} else {
					console.warn("[cloud-merge-sync] path-status 失败，改用完整清单:", e);
				}
			}
		}
		return this.queryRemotePathsViaManifest(unique);
	}

	private async queryRemotePathsViaManifest(paths: string[]): Promise<RemotePathInfo[]> {
		const man = await this.getJson(
			`/v1/manifest?vault=${encodeURIComponent(this.settings.vaultId)}&since=0`
		);
		const entries = Array.isArray(man?.entries) ? man.entries : [];
		this.lastFullManifestLive = new Set<string>();
		for (const e of entries) {
			if (!e?.deleted && !e?.dir && e?.path) this.lastFullManifestLive.add(String(e.path));
		}
		const manRev = Number(man.rev);
		if (manRev > 0) this.lastKnownServerRev = Math.max(this.lastKnownServerRev, manRev);
		return pathStatusFromManifest(entries, paths);
	}

	/**
	 * 推断删除达到阈值时，先按服务端权威状态核对，不再靠“本地没有”直接删云端：
	 * - 服务端还活着：拉回本地（空目录建出来）；
	 * - 服务端是墓碑：只清本地索引，不再发删除；
	 * - 服务端没有：清掉陈旧索引。
	 * 这样 12 个 manifest + 11 个 _resources 目录不会再凑成 23 条把整轮同步卡死。
	 */
	private async repairInferredMissing(fileDeletes: string[], folderDeletes: string[]): Promise<Set<string>> {
		const repaired = new Set<string>();
		const token = this.runToken;
		const all = Array.from(new Set([...fileDeletes, ...folderDeletes]));
		if (!all.length) return repaired;
		const infos = await this.queryRemotePaths(all, { needEntry: true });
		const byPath = new Map(infos.map((i) => [i.path, i]));
		for (const p of all) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const info = byPath.get(p) ?? { path: p, kind: "absent" as const, dir: false };
			if (info.kind === "absent") {
				delete this.files[p];
				delete this.folders[p];
				repaired.add(p);
				continue;
			}
			const entry = info.entry ?? {
				path: p,
				deleted: info.kind === "deleted",
				dir: info.dir,
			};
			try {
				await this.pullOne(entry);
				repaired.add(p);
			} catch (err) {
				if (this.isFatal(err)) throw err;
				this.noteFailure(p, err);
				// 拉不回来也不能退化成“删云端”；保留服务端，下一轮继续核对。
				repaired.add(p);
			}
		}
		await this.cleanupDeletedDirs();
		return repaired;
	}

	/**
	 * 批量删除保护。手机端 Obsidian 刚更新/刚启动时，vault 的文件索引可能还没加载完，
	 * 这时全量扫描会看到“0 个或明显变少的文件”，旧逻辑会把它们当成用户删除并推到云端。
	 * 这里在发出任何 delete 之前做一次比例检查；文件和目录合并计算，分母是跟踪文件数 + 目录数。
	 * 确认要批量删除的人可以临时打开设置里的开关。
	 */
	private assertDeleteSafety(
		localFiles: number,
		localEntries: number,
		fileDeletes: string[],
		folderDeletes: string[] = []
	): void {
		if (this.settings.allowBulkDelete) return;
		const trackedFiles = Object.keys(this.files).length;
		const trackedFolders = Object.keys(this.folders).length;
		const tracked = trackedFiles + trackedFolders;
		const totalDeletes = fileDeletes.length + folderDeletes.length;
		const fail = (detail: string) => {
			throw new Error(
				`安全检查：${detail}，已中止本轮同步，未删除任何云端文件。` +
					`请确认 Obsidian 已完成加载；如确实要批量删除，请在插件设置里临时打开「允许批量删除（危险）」。`
			);
		};

		// 绝对阈值（C7）：推断删除 >20 条先停，让人确认；
		// 大库再加 5% 比例线（tracked>=100 才启用，避免小库删 1 个就被拦）。
		if (totalDeletes > 20) {
			throw new Error(
				`安全检查：本轮推断出 ${totalDeletes} 个删除（超过单轮上限 20 条），已中止，未删除任何云端文件。` +
					`这多半是本地索引缺失，或文件在 Obsidian 外被删。请先用清理清单逐条核对，确认后再处理；不要直接打开「允许批量删除」。`
			);
		}
		if (tracked >= 100 && totalDeletes / tracked > 0.05) {
			fail(
				`本轮推断出 ${totalDeletes} 个删除，占跟踪条目 ${Math.round((totalDeletes / tracked) * 100)}%（超过 5%），疑似索引不完整`
			);
		}

		// 已经同步过、却一个本地文件/目录都扫不到：十有八九是索引没加载完，整轮直接中止
		if (this.settings.lastRev > 0 && tracked > 0 && localEntries === 0) {
			fail(`本地扫描到 0 个文件/目录，但跟踪记录里还有 ${tracked} 个，疑似 vault 索引尚未加载`);
		}
		if (tracked >= 30 && localFiles === 0 && totalDeletes > 0) {
			fail(`本地扫描到 0 个文件，但跟踪记录里还有 ${tracked} 个，疑似 vault 索引尚未加载`);
		}
		if (tracked >= 200 && totalDeletes >= 50 && localFiles < trackedFiles) {
			fail(
				`本轮要删除 ${totalDeletes} 个云端条目，而本地只扫描到 ${localFiles} 个（跟踪 ${tracked} 个），` +
					`疑似文件索引不完整`
			);
		}
		if (tracked >= 50) {
			const ratio = totalDeletes / tracked;
			if (totalDeletes >= 20 && (ratio >= 0.2 || localFiles < trackedFiles * 0.6)) {
				fail(
					`本轮要删除 ${totalDeletes} 个云端条目（文件+目录，占跟踪条目 ${Math.round(ratio * 100)}%），` +
						`本地只扫描到 ${localFiles} 个`
				);
			}
			if (totalDeletes >= 30 && ratio >= 0.25) {
				fail(
					`本轮要删除 ${totalDeletes} 个云端条目（文件+目录），占跟踪条目 ${Math.round(ratio * 100)}%`
				);
			}
		}
		if (trackedFolders >= 20) {
			const ratio = folderDeletes.length / trackedFolders;
			if (folderDeletes.length >= 10 && ratio >= 0.2) {
				fail(`本轮要删除 ${folderDeletes.length} 个云端目录（占跟踪目录 ${Math.round(ratio * 100)}%）`);
			}
		}
	}

	/** 本地目录树：目录集合 + getAllLoadedFiles 数量，供建目录和删除闸门共用 */
	private localFolders(): { dirs: Set<string>; loaded: number } {
		const vault: any = this.app.vault;
		const all: any[] = typeof vault.getAllLoadedFiles === "function" ? vault.getAllLoadedFiles() : [];
		const dirs = new Set<string>();
		for (const f of all) {
			// 真机里是 TFolder；测试桩跨模块时 instanceof 会失效，用 children 兜底
			if (!(f instanceof TFolder) && !Array.isArray((f as any).children)) continue;
			const p = String(f.path ?? "");
			if (!p || p === "/" || this.isExcluded(p)) continue;
			dirs.add(p);
		}
		return { dirs, loaded: all.length };
	}

	/** 同步空目录：服务端只存文件时，新建仓库后空文件夹会消失 */
	private async pushFolders(incremental: boolean, dirs: Set<string>): Promise<void> {
		if (incremental) return; // 增量轮不做全量目录扫描，留给定时/手动轮
		const token = this.runToken;
		const candidates = Array.from(dirs).filter((p) => !this.folders[p] && !this.isExcluded(p));
		if (!candidates.length) return;
		// 上传前先问服务端：本地目录在服务端可能已经是“删除墓碑”。
		// 旧逻辑直接 POST /v1/folder，会把 iPad 刚删掉的目录重新建回来（问题 A/B）。
		let byPath = new Map<string, RemotePathInfo>();
		try {
			const infos = await this.queryRemotePaths(candidates);
			byPath = new Map(infos.map((i) => [i.path, i]));
		} catch (e) {
			// 查不到状态就不猜：本轮跳过目录上传，下一轮再试，宁可慢也不复活墓碑。
			console.warn("[cloud-merge-sync] 目录上传前查询路径状态失败，跳过本轮目录创建:", e);
			return;
		}
		for (const p of candidates) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (this.folders[p]) continue;
			const info = byPath.get(p);
			const explicit = this.folderDirty.has(p);
			if (info?.kind === "live" && info.dir) {
				// 服务端已经是存活目录：记上，不必再 POST。
				this.folders[p] = true;
				this.folderDirty.delete(p);
				this.remoteDeletedDirs.delete(p);
				continue;
			}
			if (info?.kind === "deleted" && info.dir && !explicit && !info.hasLiveChildren) {
				// 服务端刚删掉的目录，本地只是旧空壳：跳过并排队清理，绝不推活。
				this.remoteDeletedDirs.add(p);
				this.scheduleQueuePersist();
				console.warn("[cloud-merge-sync] 服务端已删除该目录，跳过本地空壳上传:", p);
				continue;
			}
			if (info?.kind === "deleted" && !info.dir && !explicit) {
				// 已删除的文件路径，不能当目录恢复；留给用户明确新建目录。
				console.warn("[cloud-merge-sync] 服务端同路径是已删除文件，跳过目录创建:", p);
				continue;
			}
			if (!info) {
				console.warn("[cloud-merge-sync] 路径状态缺少条目，跳过目录创建:", p);
				continue;
			}
			try {
				const res = await this.post("/v1/folder", {
					vault: this.settings.vaultId,
					path: p,
					device: this.settings.deviceName,
					explicit,
				});
				if (res?.status === "deleted-remotely") {
					// 旧服务端不认识 explicit，或新服务端判定为空壳墓碑：按删除处理。
					this.remoteDeletedDirs.add(p);
					this.folderDirty.delete(p);
					this.scheduleQueuePersist();
					continue;
				}
				this.folders[p] = true;
				this.folderDirty.delete(p);
				this.remoteDeletedDirs.delete(p);
				this.stats.dirs++;
			} catch (e) {
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
	}

	/**
	 * 删除本地已不存在的目录：必须放在文件删除之后，且先子后父。
	 * 目录下还有跟踪文件（删除失败、被改动、冲突）时保留目录，下一轮再试；
	 * 服务端返回 409 need-children 说明里面还有存活子项，同样保留、不要循环重试。
	 */
	private async pushFolderDeletes(folderDeletes: string[]): Promise<void> {
		if (!folderDeletes.length) return;
		const token = this.runToken;
		// 目录删除前 POST /v1/path-status：has_live_files（旧完整清单 !deleted && !dir）
		// 或 has_live_children（409 need-children）任一为真就整目录跳过，保留 dirtyDeleted。
		let childByPath: Map<string, RemotePathInfo> | null = null;
		try {
			const infos = await this.queryRemotePaths(folderDeletes);
			childByPath = new Map(infos.map((i) => [i.path, i]));
		} catch (e) {
			console.warn("[cloud-merge-sync] 目录删除前查询路径状态失败，退回逐个删除:", e);
		}
		let aborted = false;
		for (const p of folderDeletes) {
			if (aborted) break;
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (!this.folders[p]) continue;
			// 扫描后本地又建回来了：不删
			if (this.app.vault.getAbstractFileByPath(p)) continue;
			const prefix = p + "/";
			if (Object.keys(this.files).some((f) => f === p || f.startsWith(prefix))) continue;
			if (childByPath) {
				const skip = folderShouldSkipDelete(childByPath.get(p));
				if (skip === true) {
					console.warn("[cloud-merge-sync] 目录仍有服务端存活子项，保留待删:", p);
					continue;
				}
			}
			try {
				await this.post(
					"/v1/delete",
					{
						vault: this.settings.vaultId,
						path: p,
						device: this.settings.deviceName,
						base: "",
					},
					120000,
					this.bulkDeleteHeaders()
				);
				delete this.folders[p];
				this.dirtyDeleted.delete(p);
				this.remoteDeletedDirs.delete(p);
				for (const k of Array.from(this.deferred.keys())) {
					if (k === p || k.startsWith(p + "/")) this.deferred.delete(k);
				}
				this.folderNeedChildrenNotified.delete(p);
				this.stats.dirs++;
			} catch (e: any) {
				if (this.isBulkDeleteBlocked(e)) {
					this.stats.failed++;
					new Notice(`服务端拒绝批量删除：${this.serverErrorText(e)}`, 10000);
					aborted = true;
					break;
				}
				if (Number(e?.status) === 409 && e?.json?.status === "need-children") {
					// 服务端还有存活子项（多半是别的设备刚写进来的）：保留删除意图，
					// 下一轮先处理子项；不要清 dirtyDeleted，否则这个目录永远删不掉。
					const info = e.json ?? {};
					const children: string[] = Array.isArray(info.children) ? info.children.map((x: any) => String(x)) : [];
					const childCount = Number(info.child_count ?? children.length);
					console.warn("[cloud-merge-sync] 目录已保留（need-children）:", p, {
						child_count: childCount,
						children,
					});
					if (!this.folderNeedChildrenNotified.has(p)) {
						this.folderNeedChildrenNotified.add(p);
						const err = String(
							info.error ?? "目录里还有未同步或已被改动的文件，已保留；请先处理这些文件"
						);
						new Notice(`「${p}」${err}${childCount > 0 ? `（服务端还有 ${childCount} 个存活子项）` : ""}`, 10000);
					}
					continue;
				}
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
	}

	/** 先把改名前后的对应关系告诉服务端，历史才不会在新路径上从零开始 */
	private async pushRenames(): Promise<void> {
		if (!this.renames.length) return;
		const token = this.runToken;
		const list = this.renames;
		// 无论结果如何都从队列里移除：not-found / 网络失败交给普通的“建新 + 删旧”兜底，
		// 留在 left 里会被每 600ms 的补跑无限重发，形成自激循环。
		this.renames = [];
		for (const r of list) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (this.isExcluded(r.from) || this.isExcluded(r.to)) continue;
			try {
				const res = await this.post("/v1/rename", {
					vault: this.settings.vaultId,
					from: r.from,
					to: r.to,
					device: this.settings.deviceName,
				});
				if (res?.status === "moved" || res?.status === "kept") {
					// 目录改名：服务端会递归迁移，客户端也要把前缀下的跟踪记录一起搬
					const fromPrefix = r.from + "/";
					for (const p of Object.keys(this.files)) {
						if (p === r.from || p.startsWith(fromPrefix)) {
							const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
							this.files[np] = this.files[p];
							delete this.files[p];
							// 改名后、同步前可能又编辑过新路径：不能清 dirty，
							// 只把旧路径的脏标记搬到新路径；内容没变时上传前会按哈希自动清掉。
							if (this.dirty.has(p)) {
								this.dirty.delete(p);
								this.dirty.add(np);
							}
							this.dirtyDeleted.delete(p);
						}
					}
					for (const p of Object.keys(this.folders)) {
						if (p === r.from || p.startsWith(fromPrefix)) {
							const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
							this.folders[np] = true;
							delete this.folders[p];
						}
					}
					if (this.folders[r.from]) {
						delete this.folders[r.from];
						this.folders[r.to] = true;
					}
					// 不改 this.dirty：改名后、同步前的编辑仍要按 dirty 推送；
					// 只是改名、内容没变时，pushChanges 会按哈希比对后自动清掉。
					this.dirtyDeleted.delete(r.from);
					this.stats.moved++;
				} else {
					// 服务端没有旧路径（比如新建后立刻改名）：丢弃改名请求，退回普通建新+删旧
					console.warn("[cloud-merge-sync] 服务端没有旧路径，改名按新建+删除处理:", r.from, "→", r.to);
				}
			} catch (e) {
				if (this.isFatal(e)) throw e;
				console.warn("[cloud-merge-sync] 改名失败，按新建+删除处理:", r.from, "→", r.to, e);
			}
		}
	}

	/** 全量轮里识别外部改名：旧路径已消失、新路径内容哈希相同，就走服务端 rename 迁移历史。 */
	private async detectExternalMoves(
		all: TFile[],
		deletes: string[]
	): Promise<{ deletes: Set<string>; news: Set<string> }> {
		const out = { deletes: new Set<string>(), news: new Set<string>() };
		const token = this.runToken;
		const candidates = Array.from(new Set(deletes));
		for (const f of all) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (this.files[f.path] || this.isExcluded(f.path)) continue;
			const size = Number(f.stat?.size ?? 0);
			if (!size) continue;
			// 旧记录可能没有 size：有 size 的按大小粗筛，没有的保留为候选
			const sameSize = candidates.filter((p) => {
				const rec = this.files[p];
				return rec && (!rec.size || rec.size === size);
			});
			if (!sameSize.length) continue;
			const h = await this.hashForMove(f.path, size);
			if (!h) continue;
			const old = sameSize.find((p) => this.files[p]?.hash === h);
			if (!old) continue;
			try {
				const res = await this.post("/v1/rename", {
					vault: this.settings.vaultId,
					from: old,
					to: f.path,
					device: this.settings.deviceName,
				});
				if (res?.status === "moved" || res?.status === "kept") {
					this.files[f.path] = { ...this.files[old], size };
					delete this.files[old];
					this.dirty.delete(f.path);
					this.dirtyDeleted.delete(old);
					out.deletes.add(old);
					out.news.add(f.path);
					this.stats.moved++;
				}
			} catch (e) {
				if (this.isFatal(e)) throw e;
			}
		}
		return out;
	}

	/** 只用于改名识别：桌面端流式算，手机端小文件退回内存。 */
	private async hashForMove(path: string, size: number): Promise<string> {
		try {
			const reader = this.desktopReader(path);
			if (reader) {
				try {
					const g: any = globalThis as any;
					const req = g.require ?? g.window?.require;
					const crypto = req?.("crypto");
					if (crypto?.createHash) {
						const h = crypto.createHash("sha256");
						for (let off = 0; off < size; off += CHUNK_SIZE) {
							h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
						}
						return String(h.digest("hex"));
					}
				} finally {
					reader.close();
				}
			}
			if (size <= 8 * 1024 * 1024) {
				const f = this.app.vault.getAbstractFileByPath(path) as TFile;
				if (f) return await sha256Hex(await this.app.vault.readBinary(f));
			}
		} catch {
			/* 算不出来就跳过改名识别，按普通新文件上传 */
		}
		return "";
	}

	/** 上传循环：全量轮与增量轮共用；成功后按 applyPushResult 决定是否清 dirty */
	private async uploadFiles(todo: TFile[], maxBytes: number): Promise<void> {
		const token = this.runToken;
		for (const f of todo) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const rec = this.files[f.path];
			const size = f.stat?.size ?? 0;
			if (!this.app.vault.getAbstractFileByPath(f.path)) {
				// 扫描后文件被系统回收/iCloud 暂时下架：这一轮跳过，不要把整轮同步打断。
				this.dirty.delete(f.path);
				this.progress.done++;
				this.paint();
				continue;
			}
			if (maxBytes > 0 && size > maxBytes) {
				// 手机内存装不下：跳过并在结果里提示，别让整个同步卡死
				this.stats.skipped++;
				this.noteIssue("oversize", f.path);
				this.dirty.delete(f.path);
				this.progress.done++;
				this.paint();
				continue;
			}

			try {
				let res: any;
				// 上传前记下本地状态：传的过程中用户又改了文件，结果就不能直接覆盖本地
				const beforeMtime = Number(f.stat?.mtime ?? 0);
				const beforeSize = Number(f.stat?.size ?? 0);
				if (size >= BIG_THRESHOLD) {
					const reader = this.desktopReader(f.path);
					if (reader) {
						try {
							const sha = await this.hashReader(reader, size);
							res = await this.uploadChunked(f, rec, size, reader.read, sha);
						} finally {
							reader.close();
						}
					} else {
						const buf = await this.app.vault.readBinary(f);
						res = await this.uploadChunked(f, rec, size, async (s, e) => buf.slice(s, e), await sha256Hex(buf));
					}
				} else {
					const buf = await this.app.vault.readBinary(f);
					res = await this.post("/v1/file", {
						vault: this.settings.vaultId,
						path: f.path,
						device: this.settings.deviceName,
						base: rec ? rec.hash : "",
						content_b64: abToB64(buf),
						mtime: Math.round(f.stat.mtime),
					});
					// 服务端已收到内容（含冲突响应）才算传输；抛错的不算
					this.noteTransferBytes(buf.byteLength);
				}

				const applied = await this.applyPushResult(f, res, beforeMtime, beforeSize);
				if (applied) {
					this.dirty.delete(f.path);
				} else {
					// 上传期间本地又被编辑：保持 dirty，下一轮用新的 base 重新推送
					this.dirty.add(f.path);
					console.warn("[cloud-merge-sync] 上传期间文件又被修改，已保留本地新内容:", f.path);
				}
			} catch (e) {
				if (this.isMissingFileError(e)) {
					// 文件在扫描之后消失（多半是 iOS 文件提供方临时回收），下轮重新扫描即可。
					this.dirty.delete(f.path);
				} else if (this.isFatal(e)) {
					throw e;
				} else {
					this.noteFailure(f.path, e);
				}
			}
			this.progress.done++;
			this.paint();
			// 每 50 个落一次盘：中途关窗口/崩溃，下次不用从头再传
			if (this.progress.done % 50 === 0) await this.persist();
		}
	}

	/** 增量轮创建新目录：只处理 folderDirty 队列，不做全树扫描（A5） */
	private async pushFolderCreates(): Promise<void> {
		const token = this.runToken;
		for (const p of Array.from(this.folderDirty)) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (this.isExcluded(p) || this.folders[p]) {
				this.folderDirty.delete(p);
				continue;
			}
			const af: any = this.app.vault.getAbstractFileByPath(p);
			if (!(af instanceof TFolder) && !Array.isArray(af?.children)) {
				this.folderDirty.delete(p);
				continue;
			}
			try {
				const res = await this.post("/v1/folder", {
					vault: this.settings.vaultId,
					path: p,
					device: this.settings.deviceName,
					explicit: true,
				});
				if (res?.status === "deleted-remotely") {
					// 用户明确建的目录，不能被当成空壳清掉；留队列下一轮再试。
					console.warn("[cloud-merge-sync] 服务端仍判目录为已删除，保留新建意图:", p);
					continue;
				}
				this.folders[p] = true;
				this.folderDirty.delete(p);
				this.remoteDeletedDirs.delete(p);
				this.stats.dirs++;
			} catch (e) {
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
	}

	/**
	 * 显式删除（D6）：只发 dirtyDeleted 里的文件意图，不做推断删除。
	 * ≤100 条沿用“等一个 10.5 秒窗口续删”；>100 条弹一次确认，确认后带确认头续删到清空。
	 * 无跟踪记录的路径用空 base 问服务端：没有条目→kept 清意图；有条目→conflict 拉回，绝不盲删。
	 * 返回 false 表示本轮删除被中止（调用方不再继续目录删除）。
	 */
	private async pushExplicitDeletes(): Promise<boolean> {
		const token = this.runToken;
		const list = Array.from(this.dirtyDeleted).filter(
			(p) => !this.folders[p] && !this.isExcluded(p) && !this.pullFailed.has(p)
		);
		if (!list.length) return true;
		let confirmed = !!this.settings.allowBulkDelete || this.bulkDeleteConfirmed;
		let aborted = false;
		const waited = new Set<string>();
		for (const p of list) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			if (!this.dirtyDeleted.has(p)) continue;
			const rec = this.files[p];
			const base = rec ? rec.hash : "";
			try {
				let res: any;
				let waitedForWindow = false;
				for (;;) {
					try {
						res = await this.post(
							"/v1/delete",
							{
								vault: this.settings.vaultId,
								path: p,
								device: this.settings.deviceName,
								base,
							},
							120000,
							confirmed ? { "X-Bulk-Delete-Confirm": "1" } : this.bulkDeleteHeaders()
						);
						break;
					} catch (e: any) {
						if (!this.isBulkDeleteBlocked(e)) throw e;
						if (confirmed) throw e; // 带确认头仍被闸：按异常中止，不无限重试
						if (list.length > 100 && !this.bulkDeleteConfirmed) {
							const ok = await new BulkDeleteConfirmModal(this.app, list.length).openAndWait();
							if (token !== this.runToken) throw new Error(SUPERSEDED);
							if (!ok) {
								aborted = true;
								break;
							}
							this.bulkDeleteConfirmed = true;
							confirmed = true;
							continue;
						}
						if (!waitedForWindow && !waited.has(p)) {
							waitedForWindow = true;
							waited.add(p);
							new Notice("服务端批量删除保护：等待 10 秒窗口后继续删除剩余条目…", 8000);
							await sleep(10_500);
							if (token !== this.runToken) throw new Error(SUPERSEDED);
							continue;
						}
						throw e;
					}
				}
				if (aborted) break;
				if (res.status === "conflict") {
					// 别处改过，拒绝删除：把远端当前版本拉回来，避免下一轮再撞
					this.noteIssue("deleteRefused", p);
					this.dirtyDeleted.delete(p);
					this.deferred.delete(p);
					try {
						await this.pullOne({ path: p, hash: res.hash, mtime: res.mtime, deleted: false });
					} catch (e: any) {
						this.noteFailure(p, e);
					}
				} else {
					delete this.files[p];
					this.dirtyDeleted.delete(p);
					this.deferred.delete(p);
					this.stats.del++;
				}
			} catch (e: any) {
				if (this.isBulkDeleteBlocked(e)) {
					this.stats.failed++;
					new Notice(`服务端拒绝批量删除：${this.serverErrorText(e)}`, 10000);
					aborted = true;
					break;
				}
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
			this.progress.done++;
			this.paint();
			if (this.progress.done % 50 === 0) {
				await this.persist();
				await this.persistQueue();
			}
		}
		return !aborted;
	}

	/**
	 * D3：重建基线后，本地有而完整远端清单没有的文件进待决策列表，禁止静默上传。
	 * 中断后续跑也会再问一次（baselineOrphansPending 落在 sync-queue.json）。
	 */
	private async ensureBaselineOrphanDecisions(): Promise<void> {
		if (!this.baselineOrphansPending) return;
		let remote = this.lastFullManifestLive;
		if (!remote.size) {
			try {
				// 孤儿 = 本地文件不在远端存活文件集。问本地路径的 live/deleted/absent
				// 与拉完整清单再做差集等价，不需要远端独有文件。tombstone/目录都不算 live。
				const localFiles = this.app.vault.getFiles().map((f) => String(f.path)).filter(Boolean);
				const infos = await this.queryRemotePaths(localFiles);
				// 退回 since=0 时 viaManifest 会填完整 live 集；按路径查询只覆盖本地路径，不要写进 lastFullManifestLive
				remote = this.lastFullManifestLive.size ? this.lastFullManifestLive : remoteLiveFromPathStatus(infos);
			} catch (e) {
				if (this.isFatal(e)) throw e;
				// 拿不到状态就先不推这些路径，留到下一轮再问，避免静默当新建上传
				return;
			}
		}
		const localPaths = this.app.vault.getFiles().map((f) => f.path);
		const orphans = collectBaselineOrphans(localPaths, remote, (p) => this.isUnpushablePath(p));
		if (orphans.length) {
			const decisions = await new BaselineOrphanModal(this.app, orphans).openAndWait();
			await this.applyBaselineDecisions(orphans, decisions);
		}
		this.baselineOrphansPending = false;
		await this.persistQueue();
	}

	private async applyBaselineDecisions(
		paths: string[],
		decisions: Record<string, BaselineDecision>
	): Promise<void> {
		const state = {
			heldLocal: this.heldLocal,
			dirty: this.dirty,
			exclude: this.getExcludeList(),
		};
		for (const p of paths) {
			const d = decisions[p] || "keep";
			applyBaselineDecisionState(p, d, state);
			// 远端没有 head：清掉旧基线哈希，避免「内容与旧记录相同」被当成 noop 而不上传
			if (d === "upload") delete this.files[p];
		}
		this.heldLocal = state.heldLocal;
		this.dirty = state.dirty;
		if (state.exclude.join(", ") !== this.getExcludeList().join(", ")) {
			await this.setExcludeList(state.exclude);
		}
		await this.persistQueue();
	}

	/**
	 * 消费 pendingInferredDeletes：先按服务端清单核对，再过删除闸门，最后才发 delete。
	 * 增量轮用这条轻量路径；全量轮把集合并进推断删除走同一套闸门。
	 */
	private async processInferredFileDeletes(
		paths: string[],
		localFiles: number,
		localEntries: number
	): Promise<void> {
		const token = this.runToken;
		let deletes: string[] = [];
		for (const p of paths) {
			if (this.isExcluded(p) || this.folders[p] || this.pullFailed.has(p) || !this.files[p]) {
				this.pendingInferredDeletes.delete(p);
				continue;
			}
			if (await this.pathExists(p)) {
				this.pendingInferredDeletes.delete(p);
				continue;
			}
			deletes.push(p);
		}
		if (!deletes.length) return;
		if (!this.settings.allowBulkDelete && deletes.length <= 200) {
			const repaired = await this.repairInferredMissing(deletes, []);
			if (repaired.size) {
				deletes = deletes.filter((p) => !repaired.has(p));
				for (const p of repaired) this.pendingInferredDeletes.delete(p);
				new Notice(
					`检测到 ${repaired.size} 个本地缺失的服务端条目，已按服务端清单核对（能拉回的已拉回，未删除云端文件）`,
					8000
				);
			}
		}
		if (!deletes.length) return;
		this.assertDeleteSafety(localFiles, localEntries, deletes, []);
		for (const p of deletes) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const rec = this.files[p];
			if (!rec) {
				this.pendingInferredDeletes.delete(p);
				continue;
			}
			try {
				const res = await this.post(
					"/v1/delete",
					{
						vault: this.settings.vaultId,
						path: p,
						device: this.settings.deviceName,
						base: rec.hash,
					},
					120000,
					this.bulkDeleteHeaders()
				);
				if (res.status === "conflict") {
					this.noteIssue("deleteRefused", p);
					this.pendingInferredDeletes.delete(p);
					try {
						await this.pullOne({ path: p, hash: res.hash, mtime: res.mtime, deleted: false });
					} catch (e: any) {
						this.noteFailure(p, e);
					}
				} else {
					delete this.files[p];
					this.deferred.delete(p);
					this.pendingInferredDeletes.delete(p);
					this.stats.del++;
				}
			} catch (e: any) {
				if (this.isBulkDeleteBlocked(e)) {
					this.stats.failed++;
					new Notice(`服务端拒绝批量删除：${this.serverErrorText(e)}`, 10000);
					break;
				}
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
	}

	/**
	 * 增量推送（A6）：只处理 dirty/dirtyDeleted/renames/folderDirty 队列。
	 * 不调用 getFiles()/getAllLoadedFiles()/localFolders()，不做推断删除，
	 * 不调用 detectExternalMoves()/repairInferredMissing()。
	 */
	private async pushDirty(): Promise<void> {
		const token = this.runToken;
		await this.ensureBaselineOrphanDecisions();
		await this.pushRenames();
		await this.pushFolderCreates();
		const maxBytes = Math.max(0, Number(this.settings.maxFileMB ?? 0)) * 1024 * 1024;
		const todo: TFile[] = [];
		for (const p of Array.from(this.dirty)) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			// 冲突副本/备份/排除项：清掉脏标记，永不上传（D5/I9）
			if (this.isUnpushablePath(p)) {
				this.dirty.delete(p);
				continue;
			}
			if (this.pullFailed.has(p)) continue;
			const af = this.app.vault.getAbstractFileByPath(p);
			if (!(af instanceof TFile)) {
				this.dirty.delete(p);
				if (this.files[p]) this.pendingInferredDeletes.add(p);
				continue;
			}
			const rec = this.files[p];
			const size = af.stat?.size ?? 0;
			const sizeMatches = rec && typeof rec.size === "number" && size === rec.size;
			const mtimeClose = rec && Math.abs((af.stat?.mtime ?? 0) - rec.mtime) <= 2000;
			// 小文件：size 相同就哈希确认（不只 2 秒 mtime 窗）。rename 失败后 tmp 里可能堆了
			// 上千条 mtime 漂移 dirty，直接上传会把未改内容当成本地改动推上去。
			if (sizeMatches && (mtimeClose || size <= BIG_THRESHOLD)) {
				if (size > BIG_THRESHOLD) {
					// 大文件元数据未变（2 秒容差内）：不哈希，直接清脏
					this.dirty.delete(p);
					continue;
				}
				// 小文件哈希确认：内容没变就清脏，避免 mtime 漂移导致每轮重传
				try {
					const h = await this.hashOf(await this.app.vault.readBinary(af), p);
					if (h && h === rec.hash) {
						rec.mtime = af.stat.mtime;
						this.dirty.delete(p);
						continue;
					}
				} catch {
					/* 读不到就按修改处理 */
				}
			}
			todo.push(af);
		}
		const pendingFileDeletes = Array.from(this.dirtyDeleted).filter((p) => !this.folders[p]).length;
		this.progress = {
			phase: "push",
			done: 0,
			total: todo.length + pendingFileDeletes,
			bytesDone: 0,
			bytesTotal: todo.reduce((a, f) => a + (f.stat?.size ?? 0), 0),
		};
		this.paint(true);
		await this.uploadFiles(todo, maxBytes);
		await this.persist();
		const deleteOk = await this.pushExplicitDeletes();
		// 目录删除：只处理显式意图，先子后父；不做全树推断
		const folderDeletes = Array.from(this.dirtyDeleted)
			.filter((p) => this.folders[p] && !this.pullFailed.has(p))
			.sort((a, b) => pathDepth(b) - pathDepth(a));
		if (deleteOk && folderDeletes.length) {
			await this.pushFolderDeletes(folderDeletes);
			this.paint();
		}
		for (const p of Array.from(this.dirtyDeleted)) {
			if (this.isExcluded(p)) this.dirtyDeleted.delete(p);
		}
		if (this.pendingInferredDeletes.size) {
			const files = this.app.vault.getFiles();
			let loaded = files.length;
			for (const f of this.app.vault.getAllLoadedFiles()) {
				if (f instanceof TFolder || Array.isArray((f as any)?.children)) loaded++;
			}
			await this.processInferredFileDeletes(Array.from(this.pendingInferredDeletes), files.length, loaded);
		}
		await this.persist();
		await this.persistQueue();
	}

	private async pushChanges(incremental: boolean): Promise<void> {
		const token = this.runToken;
		await this.ensureBaselineOrphanDecisions();
		await this.pushRenames();
		const tree = this.localFolders();
		await this.pushFolders(incremental, tree.dirs);

		const all: TFile[] = this.app.vault.getFiles();
		// 先把“扫描”这个阶段显示出来。原来要等 todo 建完才设置 progress，
		// 2000 个文件时前面十几秒像卡死；现在每扫 100 个就刷一次。
		this.progress = { phase: "scan", done: 0, total: all.length, bytesDone: 0, bytesTotal: 0 };
		this.paint(true);
		const seen = new Set<string>();
		const maxBytes = Math.max(0, Number(this.settings.maxFileMB ?? 0)) * 1024 * 1024;

		// 先算出这一轮真正要传的东西：进度按它算，跳过的不掺水
		let todo: TFile[] = [];
		let scanned = 0;
		for (const f of all) {
			if (this.isExcluded(f.path)) continue;
			seen.add(f.path);
			// 冲突副本是“保留本地稿”的产物，不是用户新建的普通笔记。
			// 如果把它当普通文件上传，服务端刚清掉的墓碑会被旧设备原样推活，
			// 于是 (conflict ...) 文件在手机/桌面之间反复复活。这里只保留本地，不上传。
			if (this.isConflictCopyPath(f.path) || this.isLocalBackupPath(f.path) || this.heldLocal.has(f.path))
				continue;
			scanned++;
			if (scanned % 100 === 0) {
				this.progress.done = scanned;
				this.paint();
				// 让出事件循环，否则 2000 个文件的同步循环会把界面完全堵住，
				// 状态栏根本来不及重绘，看起来还是“卡住”。
				await sleep(0);
			}
			if (incremental && !this.dirty.has(f.path)) continue;
			const rec = this.files[f.path];
			const size = f.stat?.size ?? 0;
			if (rec && !this.dirty.has(f.path)) {
				// 快速路径：mtime + size 都没变，直接跳过，不算哈希。
				// 大文件放宽到 2 秒：iOS/文件提供者回写 mtime 经常差几毫秒到几百毫秒，
				// 按 2ms 判定会让 5 个大附件每轮都重传。
				const driftLimit = size > BIG_THRESHOLD ? 2000 : 2;
				if (
					typeof rec.size === "number" &&
					Math.abs(f.stat.mtime - rec.mtime) < driftLimit &&
					rec.size === f.stat.size
				) {
					continue;
				}
				// 慢路径：mtime 漂移（iOS 常见）但内容没变时，用原始哈希确认；
				// 只对 4MB 以下文件做，避免在手机上整份读大附件。
				if (size <= BIG_THRESHOLD) {
					try {
						const buf = await this.app.vault.readBinary(f);
						const h = await hashForCompare(f.path, buf);
						if (h && h === rec.hash) {
							rec.mtime = f.stat.mtime;
							rec.size = f.stat.size;
							continue;
						}
					} catch {
						// 读不到就按“可能改了”处理，交给上传路径重试/报错
					}
				}
			} else if (rec && this.dirty.has(f.path) && size <= BIG_THRESHOLD) {
				// 被标脏但内容与服务端记录一致：清掉脏标记，避免每轮重复上传
				try {
					const buf = await this.app.vault.readBinary(f);
					const h = await hashForCompare(f.path, buf);
					if (h && h === rec.hash) {
						rec.mtime = f.stat.mtime;
						rec.size = f.stat.size;
						this.dirty.delete(f.path);
						continue;
					}
				} catch {
					// 读不到就继续按修改处理
				}
			}
			todo.push(f);
		}
		// 本轮拉取失败的路径先不推：本地 base 可能已过期，等下一轮拉成功再传
		if (this.pullFailed.size) {
			todo = todo.filter((f) => !this.pullFailed.has(f.path));
		}
		this.progress.done = all.length;
		this.paint(true);
		const explicitDeletes = Array.from(this.dirtyDeleted).filter(
			(p) => !this.isExcluded(p) && !this.folders[p]
		);
		const inferredDeletes = incremental
			? []
			: mergeInferredDeletes(
					Object.keys(this.files).filter((p) => !seen.has(p) && !this.isExcluded(p)),
					this.pendingInferredDeletes,
					(p) => this.isExcluded(p)
			  );
		// 显式删除不能被 seen 抹掉：pull 刚复活的文件也在 seen 里，但它仍然该删
		let deletes = Array.from(new Set([...explicitDeletes, ...inferredDeletes]));

		// 外部工具（git checkout / 资源管理器 / 别的同步盘）改名不会发 rename 事件，
		// 全量轮里用“同大小 + 同哈希”把旧墓碑认成新文件，历史就不会断。
		if (!incremental && this.settings.lastRev > 0 && deletes.length && deletes.length <= 100) {
			const moved = await this.detectExternalMoves(all, deletes);
			if (moved.deletes.size) {
				deletes = deletes.filter((p) => !moved.deletes.has(p));
				todo = todo.filter((f) => !moved.news.has(f.path));
			}
		}

		// 索引可能没加载全（手机/电脑刚启动时都遇到过）：删除前直接问文件系统，
		// 路径还在就绝不能当成“用户删了”，否则会误删云端文件。
		const rescued: string[] = [];
		if (deletes.length) {
			const gone: string[] = [];
			for (const p of deletes) {
				if (!(await this.pathExists(p))) {
					gone.push(p);
					continue;
				}
				const rec = this.files[p];
				const explicit = this.dirtyDeleted.has(p);
				let same = false;
				if (explicit && rec) {
					const af = this.app.vault.getAbstractFileByPath(p);
					if (af instanceof TFile) {
						try {
							same = await this.localMatchesRecord(af, p, rec);
						} catch {
							same = false;
						}
					}
				}
				if (explicit && rec && same) {
					// 路径是 pull/外部工具刚复活的旧内容：用户确实要删，继续删
					gone.push(p);
					continue;
				}
				if (explicit && rec && !same) {
					// 删除后用户又建/改过：撤销删除，别把新内容删掉
					this.dirtyDeleted.delete(p);
					this.stats.kept++;
					continue;
				}
				if (explicit && !rec) {
					// 没有同步记录却还存在：删除事件之后又被重建了，撤销删除意图
					this.dirtyDeleted.delete(p);
					this.stats.kept++;
					continue;
				}
				// 没有显式删除意图：多半是索引没加载全，先不删
				seen.add(p);
				rescued.push(p);
			}
			deletes = gone;
		}

		// 目录删除放到文件删除之后（先子后父）；这里先只算清单，和文件删除一起过闸门
		let folderDeletes = incremental
			? []
			: Object.keys(this.folders)
					.filter((p) => !tree.dirs.has(p) && !this.isExcluded(p))
					.sort((a, b) => pathDepth(b) - pathDepth(a));
		// 拉取失败的路径本轮不能当删除：本地可能只是没拉下来，base 已过期。
		// 上传列表上面已经过滤，这里把文件删除和目录删除也一起过滤。
		if (this.pullFailed.size) {
			deletes = deletes.filter((p) => !this.pullFailed.has(p));
			folderDeletes = folderDeletes.filter((p) => !this.pullFailed.has(p));
		}
		if (folderDeletes.length) {
			const goneFolders: string[] = [];
			for (const p of folderDeletes) {
				if (!(await this.pathExists(p))) {
					goneFolders.push(p);
					continue;
				}
				const af: any = this.app.vault.getAbstractFileByPath(p);
				const empty = af && Array.isArray(af.children) ? af.children.length === 0 : false;
				if (this.dirtyDeleted.has(p) && empty) {
					// 显式删的目录被 pull 只复活了空壳：先清掉本地空壳，再交给服务端删
					try {
						this.beginRemoteWrite(p);
						this.beginRemoteDelete(p);
						await (this.app.vault.adapter as any).rmdir(p, false);
					} catch {
						/* 删不掉就让下一轮再试 */
					}
					goneFolders.push(p);
					continue;
				}
				rescued.push(p);
			}
			folderDeletes = goneFolders;
		}
		if (rescued.length) {
			this.stats.kept += rescued.length;
			console.warn(`[cloud-merge-sync] 索引没加载全，已跳过 ${rescued.length} 个删除`, rescued.slice(0, 5));
		}
		// 推断删除先按服务端清单核对：能拉回就拉回，是墓碑就只清索引，
		// 绝不把“本地索引缺失”直接变成云端删除。任何数量都要核对，
		// 否则 12–19 条会从 20 条闸门下漏过去（0.9.19 的缺口）。
		const inferredFileDeletes = deletes.filter((p) => !this.dirtyDeleted.has(p));
		const inferredFolderDeletes = folderDeletes.filter((p) => !this.dirtyDeleted.has(p));
		const inferredTotal = inferredFileDeletes.length + inferredFolderDeletes.length;
		if (!this.settings.allowBulkDelete && inferredTotal > 0 && inferredTotal <= 200) {
			const repaired = await this.repairInferredMissing(inferredFileDeletes, inferredFolderDeletes);
			if (repaired.size) {
				deletes = deletes.filter((p) => !repaired.has(p));
				folderDeletes = folderDeletes.filter((p) => !repaired.has(p));
				new Notice(
					`检测到 ${repaired.size} 个本地缺失的服务端条目，已按服务端清单核对（能拉回的已拉回，未删除云端文件）`,
					8000
				);
			}
		}
		// 安全检查只盯“剩下的推断删除”（索引没加载全的典型症状）。
		// 用户亲手删的文件/目录有 dirtyDeleted 意图，不能因为一次删得多就被闸门挡住。
		this.assertDeleteSafety(
			all.length,
			tree.loaded,
			deletes.filter((p) => !this.dirtyDeleted.has(p)),
			folderDeletes.filter((p) => !this.dirtyDeleted.has(p))
		);

		this.progress = {
			phase: "push",
			done: 0,
			total: todo.length + deletes.length,
			bytesDone: 0,
			bytesTotal: todo.reduce((a, f) => a + (f.stat?.size ?? 0), 0),
		};
		this.paint(true);

		await this.uploadFiles(todo, maxBytes);

		// 上传阶段结束就先落一次盘，别等删除和目录阶段全跑完
		await this.persist();

		// 显式删除统一走 D6 策略（≤100 等窗口、>100 一次确认后续删）；
		// 推断删除只在显式阶段未被中止时继续，且绝不自动重试（I11）。
		const explicitBefore = new Set(Array.from(this.dirtyDeleted));
		let deleteAborted = !(await this.pushExplicitDeletes());
		for (const p of deletes) {
			if (deleteAborted) break;
			if (explicitBefore.has(p)) continue; // 显式意图已在上一阶段处理
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const rec = this.files[p];
			if (!rec) {
				this.deferred.delete(p);
				this.progress.done++;
				this.paint();
				continue;
			}
			try {
				const res = await this.post(
					"/v1/delete",
					{
						vault: this.settings.vaultId,
						path: p,
						device: this.settings.deviceName,
						base: rec.hash,
					},
					120000,
					this.bulkDeleteHeaders()
				);
				if (res.status === "conflict") {
					// 别处改过，拒绝删除。把远端当前版本拉回来，否则 files 里的旧记录
					// 会让下一轮全量推送再次推断出同一条删除，来回撞死。
					this.noteIssue("deleteRefused", p);
					this.deferred.delete(p);
					try {
						await this.pullOne({
							path: p,
							hash: res.hash,
							mtime: res.mtime,
							deleted: false,
						});
					} catch (e: any) {
						this.noteFailure(p, e);
					}
				} else {
					delete this.files[p];
					this.deferred.delete(p);
					this.stats.del++;
				}
			} catch (e: any) {
				// 服务端批量删除保护：本轮剩余 delete 立即中止，别继续撞闸门
				if (this.isBulkDeleteBlocked(e)) {
					this.stats.failed++;
					new Notice(`服务端拒绝批量删除：${this.serverErrorText(e)}`, 10000);
					deleteAborted = true;
					break;
				}
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
			this.progress.done++;
			this.paint();
			// 删除也会推进 files / dirtyDeleted，每 50 条落一次盘
			if (this.progress.done % 50 === 0) await this.persist();
		}

		// 文件删除之后才删目录：先子后父，父目录只有在没有跟踪文件残留时才会被删
		if (!deleteAborted) {
			await this.pushFolderDeletes(folderDeletes);
			this.paint();
		}

		// 已排除的路径不再保留删除意图；其余待删必须等 service 端确认，不能因为“文件又出现”就清掉
		for (const p of Array.from(this.dirtyDeleted)) {
			if (this.isExcluded(p)) this.dirtyDeleted.delete(p);
		}

		await this.persist();
	}

	/* ---------- 下载：服务端为准 ---------- */

	/** 首次同步"先小后大"的分界线：小于这个的先拉，用户能马上开始看笔记 */
	private static readonly SMALL_FILE = 256 * 1024;

	private async pullChanges(forceFull = false): Promise<boolean> {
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
	private async pullBatch(list: any[], concurrency: number): Promise<void> {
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
	private remoteDeletedDirs = new Set<string>();

	private async listDirCounts(p: string): Promise<{ files: number; folders: number }> {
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
	private async cleanupDeletedDirs(): Promise<void> {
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
	private isConflictCopyPath(path: string): boolean {
		return !!this.conflictMainPath(path);
	}

	/** 从 `note (conflict iphone 20261206-221256).md` 反推主文件路径；不是冲突副本返回空串 */
	private conflictMainPath(copyPath: string): string {
		const slash = copyPath.lastIndexOf("/");
		const dir = slash >= 0 ? copyPath.slice(0, slash + 1) : "";
		const name = slash >= 0 ? copyPath.slice(slash + 1) : copyPath;
		const m = /^(.*) \(conflict [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(name);
		if (!m) return "";
		return dir + m[1] + (m[2] ?? "");
	}

	/** `note (local ipad 20261209-090000).md`：trash 失败时保留的本地备份，只留本地，不上传 */
	private isLocalBackupPath(path: string): boolean {
		const name = path.slice(path.lastIndexOf("/") + 1);
		return /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.test(name);
	}

	/** 同一个主文件已经有一份内容相同的 (local …) 备份时直接复用，避免每次 trash 失败都再生成一份 */
	private async findExistingLocalBackup(path: string, af: any): Promise<string> {
		const slash = path.lastIndexOf("/");
		const dir = slash >= 0 ? path.slice(0, slash) : "";
		const name = slash >= 0 ? path.slice(slash + 1) : path;
		const dot = name.lastIndexOf(".");
		const base = dot > 0 ? name.slice(0, dot) : name;
		const ext = dot > 0 ? name.slice(dot) : "";
		const size = Number(af?.stat?.size ?? 0);
		let hash = "";
		try {
			hash = await hashForCompare(path, await this.app.vault.readBinary(af));
		} catch {
			return "";
		}
		if (!hash) return "";
		for (const f of this.app.vault.getFiles()) {
			if (f.path === path) continue;
			const fdir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
			if (fdir !== dir) continue;
			const fname = f.path.slice(f.path.lastIndexOf("/") + 1);
			const m = /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(fname);
			if (!m) continue;
			if (m[1] !== base || (m[2] ?? "") !== ext) continue;
			if (Number(f.stat?.size ?? 0) !== size) continue;
			try {
				const h = await hashForCompare(f.path, await this.app.vault.readBinary(f));
				if (h && h === hash) return f.path;
			} catch {
				/* 读不到就继续找 */
			}
		}
		return "";
	}

	/** 拉到冲突副本时补一条冲突记录，保证另一台设备也能在「未处理的冲突」里看到 */
	private notePulledConflict(copyPath: string, copyHash: string): void {
		const mainPath = this.conflictMainPath(copyPath);
		if (!mainPath) return;
		if (this.conflicts.some((c) => c.conflictPath === copyPath)) return;
		const mainRec = this.files[mainPath];
		// 旧记录没有 conflictPath：升级时把它补成当前副本；有 conflictPath 的不同副本
		// 必须各留一条，否则旧副本会从 UI 消失、变成删不掉的孤儿。
		const legacy = this.conflicts.find((c) => c.path === mainPath && !c.conflictPath);
		if (legacy) {
			legacy.conflictPath = copyPath;
			legacy.theirsHash = copyHash;
			legacy.oursHash = mainRec?.hash ?? legacy.oursHash;
			legacy.ts = Date.now();
			return;
		}
		this.conflicts.push({
			path: mainPath,
			oursHash: mainRec?.hash ?? "",
			theirsHash: copyHash,
			ts: Date.now(),
			conflictPath: copyPath,
		});
		if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
	}

	/** 主文件后到/后更新时，把冲突记录里的服务端版本补齐，避免对比弹窗取不到 ours */
	private refreshConflictOursHash(path: string, hash: string): void {
		if (!hash) return;
		for (const c of this.conflicts) {
			// 主文件后来被别的设备更新过时，oursHash 要跟着更新；
			// 只补空值会让“整份用服务器版”退回到冲突发生时的旧稿。
			if (c.path === path) c.oursHash = hash;
		}
	}

	/** 同目录备份名：名称 (local 设备 yyyyMMdd-HHmmss).扩展名 */
	private backupPathFor(path: string): string {
		const slash = path.lastIndexOf("/");
		const dir = slash >= 0 ? path.slice(0, slash) : "";
		const name = slash >= 0 ? path.slice(slash + 1) : path;
		const dot = name.lastIndexOf(".");
		const base = dot > 0 ? name.slice(0, dot) : name;
		const ext = dot > 0 ? name.slice(dot) : "";
		const dev = String(this.settings.deviceName || "device").replace(/[\\/:*?"<>|\s]+/g, "_") || "device";
		const d = new Date();
		const p2 = (n: number) => String(n).padStart(2, "0");
		const stamp =
			`${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}` +
			`-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
		const prefix = dir ? dir + "/" : "";
		let target = `${prefix}${base} (local ${dev} ${stamp})${ext}`;
		for (let i = 2; this.app.vault.getAbstractFileByPath(target); i++) {
			target = `${prefix}${base} (local ${dev} ${stamp}-${i})${ext}`;
		}
		return target;
	}

	/** 首拉遇到同名本地文件：复制成同目录副本；没有 vault.copy 就 readBinary + createBinary */
	private async backupLocalFile(path: string, af: any): Promise<string> {
		const target = this.backupPathFor(path);
		const vault: any = this.app.vault;
		this.beginRemoteWrite(target);
		if (typeof vault.copy === "function") {
			await vault.copy(af, target);
			return target;
		}
		const buf = await vault.readBinary(af);
		await this.writeBinary(target, buf);
		return target;
	}

	/** 本地内容是否和服务端一致：文本走归一化哈希；读不到时退回 mtime，宁可少覆盖 */
	private async localMatchesRecord(af: any, path: string, rec: FileRec): Promise<boolean> {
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
	private async localMatchesRemote(af: any, path: string, buf: ArrayBuffer): Promise<boolean> {
		try {
			const lh = await hashForCompare(path, await this.app.vault.readBinary(af));
			if (!lh) return false;
			const rh = await hashForCompare(path, buf);
			return !!rh && lh === rh;
		} catch {
			return false;
		}
	}

	private hasPendingDeleteAncestor(p: string): boolean {
		let i = p.indexOf("/");
		while (i > 0) {
			if (this.dirtyDeleted.has(p.slice(0, i))) return true;
			i = p.indexOf("/", i + 1);
		}
		return false;
	}

	private skipEntry(e: any): "skipped" {
		this.skippedEntries.push(e);
		return "skipped";
	}

	/** 把本地文件复制成同目录副本，再把主路径删掉；失败返回空串，调用方必须 skip，不能继续删 */
	private async preserveLocalCopy(path: string, af: any): Promise<string> {
		try {
			this.beginRemoteWrite(path);
			// 同一主文件已有内容相同的 (local …) 备份就复用：trash 反复失败时不越攒越多
			const existing = await this.findExistingLocalBackup(path, af);
			const backup = existing || (await this.backupLocalFile(path, af));
			this.beginRemoteWrite(path);
			this.beginRemoteDelete(path);
			await this.app.vault.trash(af, true);
			this.stats.del++;
			return backup;
		} catch (e) {
			console.warn("[cloud-merge-sync] 保留本地副本失败，暂不处理这条删除:", path, e);
			return "";
		}
	}

	private async pullOne(e: any): Promise<"applied" | "noop" | "skipped"> {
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

	private async ensureFolderPath(path: string): Promise<void> {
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

	private async ensureFolder(path: string): Promise<void> {
		const parts = path.split("/").slice(0, -1);
		if (!parts.length) return;
		await this.ensureFolderPath(parts.join("/"));
	}

	private async writeBinary(path: string, buf: ArrayBuffer): Promise<void> {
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

	private persistChain: Promise<void> = Promise.resolve();

	/** 队列变化 500ms 后落盘；只用于待删/待改名这类“丢了会出错”的状态 */
	private schedulePersist(): void {
		if (this.persistTimer !== null) return;
		this.persistTimer = globalThis.setTimeout(() => {
			this.persistTimer = null;
			void this.persist();
		}, 500);
	}

	/* ---------------------- 调度队列持久化（D4） ---------------------- */

	private queuePath(): string {
		return `${this.pluginDir()}/sync-queue.json`;
	}

	/** 读一份队列候选：不存在/损坏 → ok=false；mtime 来自 adapter.stat */
	private async readQueueCandidate(
		adapter: any,
		path: string
	): Promise<QueueCandidate & { data: Partial<SyncQueue> | null }> {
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

	/** 读 sync-queue.json；缺失/损坏时用空队列重建，并强制一次全量补回旧版未落盘的 dirty */
	private async loadQueue(): Promise<void> {
		const adapter: any = this.app.vault.adapter;
		const p = this.queuePath();
		const dest = await this.readQueueCandidate(adapter, p);
		const tmp = await this.readQueueCandidate(adapter, p + QUEUE_TMP_SUFFIX);
		const bak = await this.readQueueCandidate(adapter, p + QUEUE_BAK_SUFFIX);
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
			this.pendingFullReconcile = true;
			this.lastFullReconcile = Number(this.settings.lastFullRescan ?? 0);
			this.schedulerVersion = 1;
			await this.persistQueue();
			return;
		}
		this.dirty = new Set(Array.isArray(q.dirty) ? q.dirty : []);
		this.folderDirty = new Set(Array.isArray(q.folderDirty) ? q.folderDirty : []);
		this.pendingInferredDeletes = new Set(Array.isArray(q.pendingInferredDeletes) ? q.pendingInferredDeletes : []);
		this.remoteDeletedDirs = new Set(Array.isArray(q.remoteDeletedDirs) ? q.remoteDeletedDirs.map(String) : []);
		this.heldLocal = new Set(Array.isArray(q.heldLocal) ? q.heldLocal : []);
		this.baselineOrphansPending = !!q.baselineOrphansPending;
		this.pendingFullReconcile = !!q.pendingFullReconcile;
		this.lastFullReconcile = Number(q.lastFullReconcile ?? 0);
		this.lastFullAttempt = Number(q.lastFullAttempt ?? 0);
		if (q.fullRescan) this.fullRescan = true;
		this.lastFullFailAt = Number(q.lastFullFailAt ?? 0);
		this.fullFailStreak = Number(q.fullFailStreak ?? 0);
		this.fullBackoffMs = Number(q.fullBackoffMs ?? 0);
		this.schedulerVersion = Number(q.schedulerVersion ?? 0);
		this.readOnlyGate = String(q.readOnlyGate ?? "");
		this.vaultEpoch = String(q.vaultEpoch ?? "");
		this.pendingEpoch = String(q.pendingEpoch ?? "");
		const needRewrite = which === "tmp" || which === "bak" || this.schedulerVersion < 1;
		if (this.schedulerVersion < 1) {
			this.schedulerVersion = 1;
			this.pendingFullReconcile = true;
		}
		if (needRewrite) await this.persistQueue();
	}

	/** 原子写队列：完整 tmp + 替换 dest（目标已存在也能成功）；串行化避免并发互相覆盖 */
	private persistQueue(): Promise<void> {
		const snapshot: SyncQueue = {
			version: 1,
			dirty: Array.from(this.dirty),
			folderDirty: Array.from(this.folderDirty),
			pendingInferredDeletes: Array.from(this.pendingInferredDeletes),
			remoteDeletedDirs: Array.from(this.remoteDeletedDirs),
			heldLocal: Array.from(this.heldLocal),
			baselineOrphansPending: this.baselineOrphansPending,
			pendingFullReconcile: this.pendingFullReconcile,
			lastFullReconcile: this.lastFullReconcile,
			lastFullAttempt: this.lastFullAttempt,
			fullRescan: this.fullRescan,
			lastFullFailAt: this.lastFullFailAt,
			fullFailStreak: this.fullFailStreak,
			fullBackoffMs: this.fullBackoffMs,
			schedulerVersion: this.schedulerVersion,
			readOnlyGate: this.readOnlyGate,
			vaultEpoch: this.vaultEpoch,
			pendingEpoch: this.pendingEpoch,
		};
		const prev = this.queueChain.catch(() => undefined);
		this.queueChain = prev.then(async () => {
			const adapter: any = this.app.vault.adapter;
			await atomicWriteText(adapter, this.queuePath(), JSON.stringify(snapshot));
		});
		return this.queueChain;
	}

	private scheduleQueuePersist(): void {
		if (this.queuePersistTimer !== null) return;
		this.queuePersistTimer = globalThis.setTimeout(() => {
			this.queuePersistTimer = null;
			void this.persistQueue().catch(() => undefined);
		}, 1000);
	}

	private async flushQueue(): Promise<void> {
		if (this.queuePersistTimer !== null) {
			globalThis.clearTimeout(this.queuePersistTimer);
			this.queuePersistTimer = null;
		}
		if (this.persistTimer !== null) {
			globalThis.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		try {
			// 切后台时 data.json（游标/files）和 sync-queue 都要落盘，回前台才能从断点续
			await this.persist();
		} catch {
			try {
				await this.persistQueue();
			} catch {
				/* 落盘失败不阻止退出 */
			}
		}
	}

	private dataPath(): string {
		return `${this.pluginDir()}/data.json`;
	}

	/** 读一份 data.json 候选：不存在/损坏 → ok=false */
	private async readDataCandidate(
		adapter: any,
		path: string
	): Promise<QueueCandidate & { data: Partial<Persisted> | null }> {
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

	/**
	 * 启动时若 data.json.tmp（或 bak）是更新的合法快照则用它恢复，
	 * 与 loadQueue 同策略；回写 dest 以免 Obsidian 下次 saveData 盖回旧内容。
	 */
	private async recoverDataJson(fromLoad: Partial<Persisted>): Promise<Partial<Persisted>> {
		const adapter: any = this.app.vault.adapter;
		const p = this.dataPath();
		const dest = await this.readDataCandidate(adapter, p);
		const tmp = await this.readDataCandidate(adapter, p + QUEUE_TMP_SUFFIX);
		const bak = await this.readDataCandidate(adapter, p + QUEUE_BAK_SUFFIX);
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

	async persist(): Promise<void> {
		// 小文件 4 路并发时会有多个落盘请求，串起来写，避免 data.json 互相覆盖
		const snapshot = {
			settings: this.settings,
			files: this.files,
			conflicts: this.conflicts,
			logs: this.logs,
			folders: this.folders,
			dirtyDeleted: Array.from(this.dirtyDeleted).map((p) => ({
				path: p,
				kind: this.folders[p] ? "folder" : "file",
			})),
			renames: this.renames,
			pendingPull: Array.from(this.deferred.values()),
		};
		const prev = this.persistChain.catch(() => undefined);
		// checkpoint 顺序（D4）：先 data.json（确认结果），后 sync-queue.json（清意图）。
		// 崩溃留下 dirty 会重推，服务端同 hash 幂等；崩溃留下旧 files[] 由 sweep/启动对账补回。
		this.persistChain = prev.then(async () => {
			try {
				await (this.saveData(snapshot) as Promise<void>);
			} catch (e) {
				// Obsidian saveData 走 rename/write，iOS 可能抛 Destination file already exists!
				if (!isDestExistsError(e)) throw e;
				const adapter: any = this.app.vault.adapter;
				await atomicWriteText(adapter, this.dataPath(), JSON.stringify(snapshot));
				console.warn("[cloud-merge-sync] saveData 因目标已存在失败，已改用原子写 data.json");
			}
			await this.persistQueue();
		});
		return this.persistChain;
	}

	/* ------------------------ 版本历史 ------------------------ */

	async showHistory(file: TFile): Promise<void> {
		try {
			const q =
				`/v1/versions?vault=${encodeURIComponent(this.settings.vaultId)}` +
				`&path=${encodeURIComponent(file.path)}`;
			const data = await this.getJson(q);
			new HistoryModal(this, file.path, data).open();
		} catch (e: any) {
			new Notice("取历史失败：" + (e?.message ?? e), 6000);
		}
	}

	async loadDiff(fromHash: string, toHash: string): Promise<string> {
		const q =
			`/v1/diff?vault=${encodeURIComponent(this.settings.vaultId)}` +
			`&from=${encodeURIComponent(fromHash)}&to=${encodeURIComponent(toHash)}`;
		const d = await this.getJson(q);
		return d.diff ?? "";
	}

	async restoreVersion(path: string, hash: string, conflictPath = ""): Promise<void> {
		await this.post("/v1/restore", {
			vault: this.settings.vaultId,
			path,
			device: this.settings.deviceName,
			hash,
		});
		let copyDeleted = true;
		if (conflictPath) {
			copyDeleted = await this.deleteConflictCopy({
				path,
				conflictPath,
				oursHash: hash,
				theirsHash: "",
				ts: Date.now(),
			}, false);
		}
		// 只有明确带副本路径时才清对应记录；从历史版本恢复没有副本信息，
		// 不能把该文件的其他冲突记录一起抹掉，否则副本还在一处、UI 里却看不到。
		if (copyDeleted && conflictPath) {
			this.conflicts = this.conflicts.filter((c) => c.conflictPath !== conflictPath);
		}
		await this.persist();
		this.refreshConflictBadge();
		new Notice(copyDeleted ? "已恢复，正在拉取到本地…" : "已恢复主文件，但冲突副本删除失败，可在冲突列表里重试", 8000);
		// 恢复只影响这一个文件：走增量拉取，不扫全库（D9）
		await this.sync(false, true, true, "restore");
	}

	async restoreFolder(path: string): Promise<void> {
		const res = await this.post("/v1/restore", {
			vault: this.settings.vaultId,
			path,
			device: this.settings.deviceName,
			dir: true,
		});
		await this.persist();
		const n = Number(res?.count ?? 0);
		new Notice(n > 1 ? `已恢复整目录（含 ${n - 1} 个子项），正在拉取到本地…` : "已恢复整目录，正在拉取到本地…");
		// 目录恢复同样走增量：服务端 rev 已前进，since 游标会把目录和子项拉下来（D9）
		await this.sync(false, true, true, "restore");
	}

	showConflicts(): void {
		new ConflictListModal(this).open();
	}

	/**
	 * 删除一条冲突副本：先删服务端（带用户明确的批量删除确认头），再删本地。
	 * base 不对时服务端会回 conflict + 当前 hash，用新 hash 重试一次，避免先拉整份清单。
	 */
	async deleteConflictCopy(rec: ConflictRec, removeRecord = true): Promise<boolean> {
		const copyPath = String(rec.conflictPath ?? "");
		if (!copyPath) return true;
		const af = this.app.vault.getAbstractFileByPath(copyPath);
		if (af && !(af instanceof TFile)) {
			new Notice("本地同路径是目录，不能按冲突副本删除；请先确认这个目录是什么", 8000);
			return false;
		}
		let base = this.files[copyPath]?.hash ?? "";
		if (!base && af instanceof TFile) {
			try {
				base = await hashForCompare(copyPath, await this.app.vault.readBinary(af));
			} catch {
				base = "";
			}
		}
		try {
			let res: any = await this.post(
				"/v1/delete",
				{ vault: this.settings.vaultId, path: copyPath, device: this.settings.deviceName, base },
				120000,
				{ "X-Bulk-Delete-Confirm": "1" }
			);
			if (res?.status === "conflict" && res.hash) {
				res = await this.post(
					"/v1/delete",
					{ vault: this.settings.vaultId, path: copyPath, device: this.settings.deviceName, base: String(res.hash) },
					120000,
					{ "X-Bulk-Delete-Confirm": "1" }
				);
			}
			if (res?.status === "conflict") {
				new Notice("副本在服务端已经变了，先同步一次再删", 6000);
				return false;
			}
			if (res?.status === "need-children") {
				new Notice("这个副本路径在服务端是目录，不能按文件删除", 8000);
				return false;
			}
		} catch (e: any) {
			new Notice("删除副本失败：" + (e?.message ?? e), 8000);
			return false;
		}
		let localRemoved = !af;
		if (af instanceof TFile) {
			try {
				this.beginRemoteWrite(copyPath);
				this.beginRemoteDelete(copyPath);
				await this.app.vault.trash(af, true);
				this.stats.del++;
				localRemoved = true;
			} catch (e) {
				// 本地删不掉就留着记录，下一轮墓碑会再删一次
				console.warn("[cloud-merge-sync] 冲突副本本地删除失败，等墓碑重试", copyPath, e);
			}
		}
		if (localRemoved) delete this.files[copyPath];
		this.dirty.delete(copyPath);
		this.dirtyDeleted.delete(copyPath);
		this.deferred.delete(copyPath);
		if (removeRecord) {
			if (!localRemoved) {
				await this.persist();
				this.refreshConflictBadge();
				new Notice("副本已从云端删除，但本地文件删不掉；记录保留，稍后可再试", 8000);
				return false;
			}
			// 只删这一条副本的记录；同一主文件的其他副本记录必须保留
			this.conflicts = this.conflicts.filter((c) => {
				if (c.conflictPath) return c.conflictPath !== copyPath;
				return c.path !== rec.path;
			});
			await this.persist();
			this.refreshConflictBadge();
		}
		return localRemoved;
	}

	/**
	 * “清除全部冲突记录”不能只清数组：
	 * 先归档完全重复的副本，再移除已经找不到副本文件的记录；
	 * 内容不同的副本保留记录，交给用户逐条决定。
	 */
	async clearConflictRecords(): Promise<{ removed: number; kept: number }> {
		const archived = await this.archiveConflictCopies();
		const before = this.conflicts.length;
		this.conflicts = this.conflicts.filter((c) => {
			if (!c.conflictPath) return false;
			return !!this.app.vault.getAbstractFileByPath(c.conflictPath);
		});
		const dropped = before - this.conflicts.length;
		await this.persist();
		this.refreshConflictBadge();
		// kept 要报“磁盘上还剩多少副本”，不是“还剩多少条记录”：
		// 大文件副本、没有记录的历史副本都不会进 conflicts。
		const remaining = this.app.vault.getFiles().filter((f) => !!this.conflictMainPath(f.path)).length;
		return { removed: archived.removed + dropped, kept: remaining };
	}

	/** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
	/**
	 * 只归档“内容和主文件完全相同”的冲突副本。
	 * 旧实现见到 (conflict …) 就删，内容不同的副本也会被丢；这里必须先比哈希。
	 */
	async archiveConflictCopies(): Promise<{ removed: number; kept: number }> {
		const copies = this.app.vault.getFiles().filter((f) => !!this.conflictMainPath(f.path));
		let removed = 0;
		let kept = 0;
		for (const f of copies) {
			const mainPath = this.conflictMainPath(f.path);
			const main = this.app.vault.getAbstractFileByPath(mainPath);
			if (!(main instanceof TFile)) {
				kept++;
				continue;
			}
			if ((f.stat?.size ?? 0) > BIG_THRESHOLD || (main.stat?.size ?? 0) > BIG_THRESHOLD) {
				// 大文件不在 iPad 上整份读两遍；交给服务端离线 cleanup
				kept++;
				continue;
			}
			let copyHash = "";
			try {
				copyHash = await hashForCompare(f.path, await this.app.vault.readBinary(f));
				const mainHash = await hashForCompare(mainPath, await this.app.vault.readBinary(main));
				if (!copyHash || !mainHash || copyHash !== mainHash) {
					kept++;
					continue;
				}
			} catch {
				kept++;
				continue;
			}
			const rec = this.files[f.path];
			try {
				// 先删服务端：本地先删会被下一轮 pull 原样拉回来
				const res = await this.post(
					"/v1/delete",
					{
						vault: this.settings.vaultId,
						path: f.path,
						device: this.settings.deviceName,
						base: rec?.hash ?? copyHash,
					},
					120000,
					this.bulkDeleteHeaders()
				);
				if (res.status === "conflict" || res.status === "need-children") {
					kept++;
					continue;
				}
			} catch (e: any) {
				if (this.isBulkDeleteBlocked(e)) {
					// 服务端批量删除闸门：剩下的留给离线 cleanup 命令，别在这里硬撞
					kept += copies.length - removed - kept;
					break;
				}
				kept++;
				continue;
			}
			try {
				this.beginRemoteWrite(f.path);
				this.beginRemoteDelete(f.path);
				await this.app.vault.trash(f, true);
			} catch {
				// 本地删不掉：服务端已删，保留 files 记录等下一轮墓碑重试，不能谎报清理成功
				kept++;
				continue;
			}
			delete this.files[f.path];
			this.dirty.delete(f.path);
			this.dirtyDeleted.delete(f.path);
			this.deferred.delete(f.path);
			this.conflicts = this.conflicts.filter((c) => c.conflictPath !== f.path);
			removed++;
		}
		if (removed) await this.persist();
		return { removed, kept };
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
		let text = "";
		try {
			text = await this.app.vault.read(file);
		} catch (e: any) {
			new Notice("读取文件失败：" + (e?.message ?? e));
			return;
		}
		const hunks = parseConflictHunks(text);
		const rec = this.conflicts.find((c) =>
			conflictPath ? c.conflictPath === conflictPath : c.path === file.path
		);
		if (!hunks.length) {
			// 0.10.x 的真冲突主文件保留服务端干净版，本来就没有 <<<<<<<；
			// 本地稿在 (conflict …) 副本里，直接进并排对比，别再说“没有冲突标记”。
			if (rec?.conflictPath) {
				if (!rec.oursHash) rec.oursHash = this.files[rec.path]?.hash ?? "";
				new ConflictCompareModal(this, rec).open();
				return;
			}
			new Notice("这个文件没有冲突标记，也没有找到对应的冲突副本记录");
			return;
		}
		new ConflictResolveModal(this, file, text, hunks, conflictPath || rec?.conflictPath || "").open();
	}

	/** 打开冲突文件时提醒一次：带标记的旧稿，或“主文件干净 + 本地稿在副本里”的新冲突 */
	async checkOpenFileConflict(file: TFile): Promise<void> {
		const now = Date.now();
		if (now - (this.conflictNoticeAt[file.path] ?? 0) < 10 * 60 * 1000) return;
		try {
			const text: string = await (this.app.vault as any).cachedRead
				? await (this.app.vault as any).cachedRead(file)
				: await this.app.vault.read(file);
			const hasMarkers = text.includes("<<<<<<<") && text.includes(">>>>>>>");
			const rec = this.conflicts.find((c) => c.path === file.path && !!c.conflictPath);
			if (!hasMarkers && !rec) return;
			this.conflictNoticeAt[file.path] = now;
			new Notice(
				hasMarkers
					? `「${file.path}」有未解决的冲突，运行命令面板里的「解决当前文件的冲突」`
					: `「${file.path}」有未处理的冲突，本地稿在副本里；运行「解决当前文件的冲突」可并排对比`,
				10000
			);
		} catch {
			/* 读不到就算了 */
		}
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

interface SearchHit {
	file: TFile;
	line: number;
	text: string;
}

/** 长行只留命中处前后一段，避免整行塞进结果列表 */
function clipSearchLine(text: string, q: string): string {
	const clean = text.replace(/\t/g, " ").trim();
	if (clean.length <= 110) return clean;
	const idx = clean.toLowerCase().indexOf(q.toLowerCase());
	if (idx < 0) return clean.slice(0, 110) + "…";
	const start = Math.max(0, idx - 34);
	const end = Math.min(clean.length, idx + q.length + 48);
	return (start > 0 ? "…" : "") + clean.slice(start, end) + (end < clean.length ? "…" : "");
}

/** 把一行里的命中词标成 <mark>，其余按纯文本插入 */
function appendSearchHighlight(parent: HTMLElement, text: string, q: string): void {
	const ql = q.toLowerCase();
	if (!ql) {
		parent.appendChild(document.createTextNode(text));
		return;
	}
	const lower = text.toLowerCase();
	let i = 0;
	let guard = 0;
	while (i < text.length && guard++ < 300) {
		const j = lower.indexOf(ql, i);
		if (j < 0) break;
		if (j > i) parent.appendChild(document.createTextNode(text.slice(i, j)));
		const mark = document.createElement("mark");
		mark.textContent = text.slice(j, j + q.length);
		parent.appendChild(mark);
		i = j + q.length;
	}
	if (i < text.length) parent.appendChild(document.createTextNode(text.slice(i)));
}

/**
 * 输入即搜的面板：不用回车、不用点搜索按钮。
 * 当前笔记 / 全部笔记两种范围；全库按批读入，结果只追加不重建，列表不闪跳。
 */
/** 显式删除 >100 条时的一次性确认（D6）：确认后本轮带确认头续删到清空 */
class BulkDeleteConfirmModal extends Modal {
	private resolve: (v: boolean) => void = () => {};
	private count: number;

	constructor(app: any, count: number) {
		super(app);
		this.count = count;
	}

	openAndWait(): Promise<boolean> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}

	onOpen(): void {
		this.modalEl?.addClass?.("cms-modal");
		this.contentEl.createEl("h3", { text: "确认批量删除" });
		this.contentEl.createEl("p", {
			text: `即将删除 ${this.count} 个云端文件（都是你本地显式删除的意图）。服务端有批量删除保护，确认后本轮会带确认标记继续删除，直到清空。`,
		});
		this.contentEl.createEl("p", {
			text: "中途失败会保留剩余队列，不会重复弹窗。取消则保留全部待删意图，下次同步再处理。",
			cls: "setting-item-description",
		});
		const row = this.contentEl.createDiv({ cls: "modal-button-container" });
		const cancel = row.createEl("button", { text: "取消" });
		cancel.onclick = () => {
			this.resolve(false);
			this.close();
		};
		const ok = row.createEl("button", { text: "确认删除", cls: "mod-warning" });
		ok.onclick = () => {
			this.resolve(true);
			this.close();
		};
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(false);
	}
}

/**
 * D3：重建基线后「本地有、远端完整清单没有」的待决策列表。
 * 关窗未选的路径按「留本地」处理，禁止静默上传。
 */
class BaselineOrphanModal extends Modal {
	private resolve: (v: Record<string, BaselineDecision>) => void = () => {};
	private paths: string[];
	private decisions: Record<string, BaselineDecision> = {};
	private settled = false;

	constructor(app: any, paths: string[]) {
		super(app);
		this.paths = paths;
	}

	openAndWait(): Promise<Record<string, BaselineDecision>> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}

	private finish(all?: BaselineDecision): void {
		if (this.settled) return;
		this.settled = true;
		const out: Record<string, BaselineDecision> = {};
		for (const p of this.paths) {
			out[p] = all ?? this.decisions[p] ?? "keep";
		}
		this.resolve(out);
		this.close();
	}

	onOpen(): void {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "这些文件云端没有" });
		el.createEl("p", {
			text: `重建基线后，发现 ${this.paths.length} 个文件在本地有、但当前云端完整清单里没有（删除记录可能已过期）。请选择怎么处理，不会自动上传。`,
		});
		el.createEl("p", {
			text: "留本地：只留在这台设备。排除：加入不同步列表。上传：作为新文件传到云端。关掉窗口等于全部留本地。",
			cls: "setting-item-description",
		});

		const bulk = el.createDiv({ cls: "modal-button-container" });
		const keepAll = bulk.createEl("button", { text: "全部留本地" });
		keepAll.onclick = () => this.finish("keep");
		const exclAll = bulk.createEl("button", { text: "全部排除" });
		exclAll.onclick = () => this.finish("exclude");
		const upAll = bulk.createEl("button", { text: "全部上传", cls: "mod-cta" });
		upAll.onclick = () => this.finish("upload");

		const box = el.createDiv();
		box.style.maxHeight = "min(50vh, 420px)";
		box.style.overflowY = "auto";
		box.style.margin = "8px 0 12px";

		const paintRow = (row: any, path: string) => {
			const cur = this.decisions[path] || "";
			row.empty();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.flexWrap = "wrap";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";
			const name = row.createEl("span", { text: path });
			name.style.flex = "1 1 180px";
			name.style.fontSize = "13px";
			name.style.wordBreak = "break-all";
			if (cur) {
				name.style.color = "var(--text-muted)";
				const mark = row.createEl("span", {
					text: cur === "keep" ? "留本地" : cur === "exclude" ? "排除" : "上传",
				});
				mark.style.fontSize = "11px";
				mark.style.color = "var(--text-muted)";
			}
			const mk = (label: string, d: BaselineDecision, cls?: string) => {
				const b = row.createEl("button", { text: label });
				if (cls) b.addClass?.(cls);
				if (cur === d) b.setAttribute?.("disabled", "true");
				b.onclick = () => {
					this.decisions[path] = d;
					paintRow(row, path);
				};
			};
			mk("留本地", "keep");
			mk("排除", "exclude");
			mk("上传", "upload");
		};

		for (const p of this.paths) {
			const row = box.createDiv();
			paintRow(row, p);
		}

		const row = el.createDiv({ cls: "modal-button-container" });
		const cancel = row.createEl("button", { text: "全部留本地并关闭" });
		cancel.onclick = () => this.finish("keep");
		const done = row.createEl("button", { text: "完成", cls: "mod-cta" });
		done.onclick = () => this.finish();
	}

	onClose(): void {
		this.contentEl.empty();
		if (this.settled) return;
		this.settled = true;
		const out: Record<string, BaselineDecision> = {};
		for (const p of this.paths) out[p] = this.decisions[p] ?? "keep";
		this.resolve(out);
	}
}

class NoteSearchModal extends Modal {
	plugin: CloudMergeSync;
	scope: "current" | "vault" = "current";
	hits: SearchHit[] = [];
	/** 已经铺到列表里的条数，渐进搜索时只往后追加 */
	rendered = 0;
	/** 列表里还是上一次的结果，等新结果第一批到达时再整体替换 */
	staleList = false;
	selected = 0;
	truncated = false;
	searching = false;
	composing = false;
	seq = 0;
	query = "";
	timer: number | null = null;
	paintTimer: number | null = null;
	rememberTimer: number | null = null;
	inputEl: any = null;
	listEl: any = null;
	statusEl: any = null;
	scopeBtns: Record<string, any> = {};

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
		const f = plugin.app.workspace.getActiveFile();
		this.scope = f && f.extension === "md" ? "current" : "vault";
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-search-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "搜索笔记" });

		// 输入框：input 事件直接触发搜索，边打边出结果
		const box = el.createDiv({ cls: "cms-search-box" });
		this.inputEl = box.createEl("input", {
			type: "text",
			placeholder: "输入关键词，边打边搜…",
		});
		// 中文输入法组合期间不搜拼音串，选完字立刻搜
		this.inputEl.addEventListener("compositionstart", () => {
			this.composing = true;
		});
		this.inputEl.addEventListener("compositionend", () => {
			this.composing = false;
			this.schedule(0);
		});
		this.inputEl.addEventListener("input", () => {
			if (!this.composing) this.schedule(120);
		});
		this.inputEl.addEventListener("keydown", (e: KeyboardEvent) => this.onKey(e));

		// 范围切换
		const scopeBar = el.createDiv({ cls: "cms-search-scope" });
		const mk = (key: "current" | "vault", label: string) => {
			const b = scopeBar.createEl("button", { text: label });
			// 点按钮不抢输入框焦点：键盘不收起，面板高度就不会跳
			b.tabIndex = -1;
			b.addEventListener("pointerdown", (e: Event) => e.preventDefault());
			b.addEventListener("mousedown", (e: Event) => e.preventDefault());
			b.onclick = () => {
				if (this.scope === key) return;
				this.scope = key;
				this.schedule(0);
			};
			this.scopeBtns[key] = b;
		};
		mk("current", "当前笔记");
		mk("vault", "全部笔记");

		this.statusEl = el.createDiv({ cls: "cms-search-status" });
		this.listEl = el.createDiv({ cls: "cms-search-list" });

		this.renderAll();
		// 移动端弹窗动画结束后再聚焦，键盘才不会把布局顶乱
		window.setTimeout(() => this.inputEl?.focus?.(), 80);
	}

	onClose() {
		if (this.timer) window.clearTimeout(this.timer);
		if (this.paintTimer) window.clearTimeout(this.paintTimer);
		if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
		this.timer = null;
		this.paintTimer = null;
		this.rememberTimer = null;
		this.contentEl.empty();
	}

	private onKey(e: KeyboardEvent) {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			this.move(1);
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			this.move(-1);
		} else if (e.key === "Enter") {
			e.preventDefault();
			const hit = this.hits[this.selected];
			if (hit) void this.openHit(hit);
		}
	}

	private move(delta: number) {
		if (!this.hits.length) return;
		this.selected = (this.selected + delta + this.hits.length) % this.hits.length;
		this.paintSelection();
	}

	/** 每次按键重置计时器：连续输入只搜最后一次，延迟很短，手感仍是实时 */
	private schedule(delay: number) {
		if (this.timer) window.clearTimeout(this.timer);
		if (this.rememberTimer) {
			window.clearTimeout(this.rememberTimer);
			this.rememberTimer = null;
		}
		this.query = (this.inputEl?.value ?? "").trim();
		this.timer = window.setTimeout(() => void this.search(), delay);
	}

	private hasCurrentNote(): boolean {
		const f = this.app.workspace.getActiveFile();
		return !!f && f.extension === "md";
	}

	private async search() {
		const q = this.query.toLowerCase();
		this.seq++;
		const seq = this.seq;
		this.hits = [];
		this.rendered = 0;
		this.selected = 0;
		this.truncated = false;
		this.paintScope();
		if (!q) {
			this.searching = false;
			this.renderAll();
			return;
		}
		this.searching = true;
		// 先不清空：等第一批新结果到了再整体替换，切换范围时不闪空白
		this.staleList = !!(this.listEl && this.listEl.children.length);
		this.updateStatus();

		const active = this.app.workspace.getActiveFile();
		const files: TFile[] =
			this.scope === "current"
				? active && active.extension === "md"
					? [active]
					: []
				: [].concat(this.app.vault.getMarkdownFiles?.() ?? []);
		if (!files.length) {
			this.searching = false;
			this.updateStatus();
			return;
		}
		files.sort((a, b) => String(a.path).localeCompare(String(b.path)));

		const maxTotal = 300;
		const maxPerFile = 20;
		const batch = 8;
		for (let i = 0; i < files.length; i += batch) {
			const slice = files.slice(i, i + batch);
			const texts = await Promise.all(
				slice.map(async (f) => {
					try {
						// 当前打开的编辑稿优先，未保存的改动也能搜到
						if (this.scope === "current") {
							const view = this.app.workspace.activeLeaf?.view;
							if (view?.file?.path === f.path && view.editor?.getValue) {
								return String(view.editor.getValue());
							}
						}
						return await this.app.vault.cachedRead(f);
					} catch {
						return "";
					}
				})
			);
			if (seq !== this.seq) return; // 又敲了新的关键词，这批作废
			for (let k = 0; k < slice.length && this.hits.length < maxTotal; k++) {
				const lines = String(texts[k] ?? "").split(/\r?\n/);
				let per = 0;
				for (let n = 0; n < lines.length && per < maxPerFile && this.hits.length < maxTotal; n++) {
					if (lines[n] && lines[n].toLowerCase().indexOf(q) >= 0) {
						this.hits.push({ file: slice[k], line: n, text: lines[n] });
						per++;
					}
				}
			}
			if (this.hits.length >= maxTotal) {
				this.truncated = true;
				break;
			}
			this.schedulePaint();
		}
		if (seq !== this.seq) return;
		this.searching = false;
		if (!this.hits.length && this.staleList) {
			this.listEl?.empty?.();
			this.staleList = false;
		}
		this.paintProgress();
		this.scheduleRemember();
	}

	private updateStatus() {
		if (!this.statusEl) return;
		if (!this.query) {
			this.statusEl.setText("输入关键词，边打边搜");
			return;
		}
		if (this.scope === "current" && !this.hasCurrentNote()) {
			this.statusEl.setText("当前没有打开的笔记，点「全部笔记」搜全库");
			return;
		}
		if (this.searching) {
			this.statusEl.setText(`搜索中…　已找到 ${this.hits.length} 条`);
			return;
		}
		if (!this.hits.length) {
			this.statusEl.setText(`没有找到「${this.query}」`);
			return;
		}
		this.statusEl.setText(
			`共 ${this.hits.length} 条${this.truncated ? "（已达上限，只显示前 300 条）" : ""}　↑↓ 选择，Enter 跳转`
		);
	}

	private paintScope() {
		for (const key of ["current", "vault"]) {
			const b = this.scopeBtns[key];
			if (b) b.classList.toggle("is-active", this.scope === key);
		}
	}

	/** 关键词/范围变化时整表重建；空输入时显示最近搜索 */
	private renderAll() {
		this.paintScope();
		this.staleList = false;
		if (!this.query) {
			this.updateStatus();
			this.renderHistory();
			return;
		}
		if (!this.listEl) return;
		this.listEl.empty();
		this.rendered = 0;
		this.listEl.scrollTop = 0;
		this.appendRows();
		this.updateStatus();
	}

	/** 渐进结果最多 60ms 刷一次，避免每批都重排 */
	private schedulePaint() {
		if (this.paintTimer) return;
		this.paintTimer = window.setTimeout(() => {
			this.paintTimer = null;
			this.paintProgress();
		}, 60);
	}

	/** 搜索过程中只往后追加，不从头上重建，列表不会跳 */
	private paintProgress() {
		if (!this.listEl) return;
		this.appendRows();
		this.updateStatus();
	}

	private appendRows() {
		if (!this.listEl || !this.hits.length || this.rendered >= this.hits.length) return;
		if (this.staleList) {
			this.listEl.empty();
			this.listEl.scrollTop = 0;
			this.staleList = false;
		}
		const frag = document.createDocumentFragment();
		for (let idx = this.rendered; idx < this.hits.length; idx++) {
			const hit = this.hits[idx];
			const row = document.createElement("div");
			row.className = "cms-search-hit" + (idx === this.selected ? " is-selected" : "");
			const meta = document.createElement("div");
			meta.className = "cms-search-meta";
			meta.textContent =
				(this.scope === "current"
					? String((hit.file as any).basename ?? hit.file.name ?? "") + " · "
					: String(hit.file.path) + " · ") + `第 ${hit.line + 1} 行`;
			const line = document.createElement("div");
			line.className = "cms-search-line";
			appendSearchHighlight(line, clipSearchLine(hit.text, this.query), this.query);
			row.appendChild(meta);
			row.appendChild(line);
			row.addEventListener("click", () => void this.openHit(hit));
			row.addEventListener("mouseenter", () => {
				this.selected = idx;
				this.paintSelection();
			});
			frag.appendChild(row);
		}
		this.rendered = this.hits.length;
		this.listEl.appendChild(frag);
	}

	private paintSelection() {
		if (!this.listEl) return;
		const rows = this.listEl.children;
		for (let i = 0; i < rows.length; i++) {
			const row = rows[i] as HTMLElement;
			row.classList.toggle("is-selected", i === this.selected);
		}
		const cur = rows[this.selected] as HTMLElement | undefined;
		cur?.scrollIntoView?.({ block: "nearest" });
	}

	/* ---------- 最近搜索 ---------- */

	private renderHistory() {
		if (!this.listEl) return;
		this.listEl.empty();
		this.rendered = 0;
		const list = this.plugin.settings.searchHistory ?? [];
		if (!list.length) {
			const empty = document.createElement("div");
			empty.className = "cms-search-empty";
			empty.textContent = "还没有搜索记录";
			this.listEl.appendChild(empty);
			return;
		}
		const head = document.createElement("div");
		head.className = "cms-search-history-head";
		head.textContent = "最近搜索";
		this.listEl.appendChild(head);
		list.forEach((word) => {
			const row = document.createElement("div");
			row.className = "cms-search-history-item";
			const label = document.createElement("span");
			label.textContent = word;
			const del = document.createElement("button");
			del.className = "cms-search-history-del";
			del.textContent = "×";
			del.addEventListener("click", (e) => {
				e.stopPropagation();
				this.removeHistory(word);
			});
			row.appendChild(label);
			row.appendChild(del);
			row.addEventListener("click", () => {
				if (this.inputEl) this.inputEl.value = word;
				this.query = word;
				this.schedule(0);
				this.inputEl?.focus?.();
			});
			this.listEl.appendChild(row);
		});
		const clear = document.createElement("button");
		clear.className = "cms-search-history-clear";
		clear.textContent = "清空搜索记录";
		clear.addEventListener("click", () => this.clearHistory());
		this.listEl.appendChild(clear);
	}

	private rememberQuery(word: string) {
		const w = String(word ?? "").trim();
		if (!w) return;
		const list = this.plugin.settings.searchHistory ?? [];
		if (list[0] === w) return;
		this.plugin.settings.searchHistory = [w, ...list.filter((x) => x !== w)].slice(0, 12);
		void this.plugin.persist();
	}

	private removeHistory(word: string) {
		this.plugin.settings.searchHistory = (this.plugin.settings.searchHistory ?? []).filter((x) => x !== word);
		void this.plugin.persist();
		this.renderHistory();
	}

	private clearHistory() {
		this.plugin.settings.searchHistory = [];
		void this.plugin.persist();
		this.renderHistory();
	}

	/** 停下来 0.9 秒还没改词，说明这次搜索是认真的，记进历史 */
	private scheduleRemember() {
		if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
		const word = this.query;
		if (!word || !this.hits.length) return;
		this.rememberTimer = window.setTimeout(() => {
			this.rememberTimer = null;
			if (this.query === word) this.rememberQuery(word);
		}, 900);
	}

	private async openHit(hit: SearchHit) {
		const line = hit.line;
		this.rememberQuery(this.query);
		this.close();
		try {
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(hit.file, { eState: { line } });
			const view: any = this.app.workspace.activeLeaf?.view;
			if (view?.getMode?.() === "source" && view.editor?.setCursor) {
				try {
					view.editor.setCursor({ line, ch: 0 });
					view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
				} catch {
					/* 只读视图忽略 */
				}
			}
		} catch (e: any) {
			new Notice("打开失败：" + (e?.message ?? e));
		}
	}
}

/* --------------------------- 版本历史弹窗 --------------------------- */

class HistoryModal extends Modal {
	plugin: CloudMergeSync;
	path: string;
	data: any;

	constructor(plugin: CloudMergeSync, path: string, data: any) {
		super(plugin.app);
		this.plugin = plugin;
		this.path = path;
		this.data = data;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "版本历史：" + this.path });

		const head = this.data?.head;
		const versions: any[] = this.data?.versions ?? [];

		if (!versions.length) {
			el.createEl("p", { text: "这个文件在服务端还没有历史版本。" });
			return;
		}

		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.maxHeight = "300px";
		pre.style.overflow = "auto";
		pre.style.fontSize = "12px";
		pre.style.background = "var(--background-secondary)";
		pre.style.padding = "8px";
		pre.setText("点某一版本的「看差异」，这里显示和当前版本的对比");

		const list = el.createDiv();
		versions.forEach((v) => {
			const row = list.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "4px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const when = new Date((v.ts || 0) * 1000).toLocaleString();
			const label = row.createEl("span", {
				text: `${when}　${v.op}　${v.device}　${v.size}B${v.missing ? "　正文已清理" : ""}`,
			});
			label.style.flex = "1";
			label.style.fontSize = "12px";
			if (v.missing) label.style.color = "var(--text-muted)";

			const diffBtn = row.createEl("button", { text: "看差异" });
			if (v.missing) diffBtn.disabled = true;
			diffBtn.onclick = async () => {
				pre.setText("加载中…");
				try {
					pre.setText(await this.plugin.loadDiff(v.hash, head ? head.hash : v.hash));
				} catch (e: any) {
					pre.setText("取差异失败：" + (e?.message ?? e));
				}
			};

			const restoreBtn = row.createEl("button", { text: "恢复" });
			if (!v.hash) {
				restoreBtn.setText("无正文");
				restoreBtn.disabled = true;
			} else if (v.missing) {
				restoreBtn.setText("已过期");
				restoreBtn.disabled = true;
			} else if (head && v.hash === head.hash) {
				restoreBtn.setText("当前版本");
				restoreBtn.disabled = true;
			}
			restoreBtn.onclick = async () => {
				restoreBtn.setText("恢复中…");
				try {
					await this.plugin.restoreVersion(this.path, v.hash);
					this.close();
				} catch (e: any) {
					new Notice("恢复失败：" + (e?.message ?? e), 8000);
					restoreBtn.setText("恢复");
				}
			};
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 冲突并排对比 --------------------------- */

/** 按行做 LCS 对齐，返回左右两列该显示什么 */
function alignLines(
	a: string[],
	b: string[]
): { l: string | null; r: string | null; kind: "eq" | "del" | "add" }[] {
	const n = a.length;
	const m = b.length;
	const W = m + 1;
	const dp = new Int32Array((n + 1) * W);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			dp[i * W + j] =
				a[i] === b[j]
					? dp[(i + 1) * W + j + 1] + 1
					: Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
		}
	}
	const out: { l: string | null; r: string | null; kind: "eq" | "del" | "add" }[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (a[i] === b[j]) {
			out.push({ l: a[i], r: b[j], kind: "eq" });
			i++;
			j++;
		} else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) {
			out.push({ l: a[i], r: null, kind: "del" });
			i++;
		} else {
			out.push({ l: null, r: b[j], kind: "add" });
			j++;
		}
	}
	while (i < n) out.push({ l: a[i++], r: null, kind: "del" });
	while (j < m) out.push({ l: null, r: b[j++], kind: "add" });
	return out;
}

function decodeText(buf: ArrayBuffer): { ok: boolean; text: string } {
	const bytes = new Uint8Array(buf);
	const n = Math.min(bytes.length, 8192);
	for (let i = 0; i < n; i++) {
		if (bytes[i] === 0) return { ok: false, text: "" };
	}
	try {
		return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
	} catch {
		return { ok: false, text: "" };
	}
}

class ConflictListModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "未处理的冲突" });

		const list = this.plugin.conflicts;
		if (list.length) {
			el.createEl("p", {
				text: "这些文件两边都改过同一处。主文件保留服务端干净版，本地改动在 (conflict …) 副本里；点「并排对比」看两份原文，再决定用哪份。",
			});

			const box = el.createDiv();
			list.forEach((rec) => {
				const row = box.createDiv();
				row.style.display = "flex";
				row.style.alignItems = "center";
				row.style.flexWrap = "wrap";
				row.style.gap = "8px";
				row.style.padding = "6px 0";
				row.style.borderBottom = "1px solid var(--background-modifier-border)";

				const name = row.createEl("span", { text: rec.path });
				name.style.flex = "1 1 220px";
				name.style.fontSize = "13px";
				name.style.wordBreak = "break-all";

				const when = row.createEl("span", {
					text: new Date(rec.ts).toLocaleString(),
				});
				when.style.fontSize = "11px";
				when.style.color = "var(--text-muted)";

				const btn = row.createEl("button", { text: "并排对比" });
				btn.onclick = () => {
					this.close();
					new ConflictCompareModal(this.plugin, rec).open();
				};
				const af = this.plugin.app.vault.getAbstractFileByPath(rec.path);
				if (af instanceof TFile || typeof (af as any)?.extension === "string") {
					const fix = row.createEl("button", { text: "处理" });
					fix.onclick = () => {
						this.close();
						void this.plugin.openConflictResolver(af, rec.conflictPath ?? "");
					};
				}
				if (rec.conflictPath) {
					const del = row.createEl("button", { text: "删除副本" });
					let delArmed = false;
					del.onclick = async () => {
						if (!delArmed) {
							delArmed = true;
							del.setText("再点一次删除");
							globalThis.setTimeout(() => {
								if (!delArmed) return;
								delArmed = false;
								del.setText("删除副本");
							}, 5000);
							return;
						}
						delArmed = false;
						del.setText("删除中…");
						const ok = await this.plugin.deleteConflictCopy(rec);
						if (ok) {
							this.close();
							if (this.plugin.conflicts.length) this.plugin.showConflicts();
						} else {
							del.setText("删除副本");
						}
					};
				}
			});
		} else {
			el.createEl("p", { text: "没有未处理的冲突记录。下面仍可清理遗留的 (conflict …) 副本。" });
		}

		const clear = el.createEl("button", { text: "清理可清记录与重复副本" });
		clear.style.marginTop = "12px";
		let clearArmed = false;
		clear.onclick = async () => {
			if (!clearArmed) {
				clearArmed = true;
				clear.setText("再点一次确认清理");
				globalThis.setTimeout(() => {
					if (!clearArmed) return;
					clearArmed = false;
					clear.setText("清理可清记录与重复副本");
				}, 5000);
				return;
			}
			clearArmed = false;
			clear.setText("清理中…");
			clear.disabled = true;
			const r = await this.plugin.clearConflictRecords();
			new Notice(
				`已清理 ${r.removed} 条记录/副本；${r.kept} 个内容不同的副本仍保留，可逐条删除`,
				8000
			);
			this.close();
			if (this.plugin.conflicts.length) this.plugin.showConflicts();
		};


		const archive = el.createEl("button", { text: "清理完全重复的冲突副本" });
		archive.style.marginTop = "12px";
		archive.style.marginLeft = "8px";
		let armed = false;
		archive.onclick = async () => {
			if (!armed) {
				armed = true;
				archive.setText("再点一次确认归档");
				return;
			}
			archive.setText("清理中…");
			archive.disabled = true;
			const r = await this.plugin.archiveConflictCopies();
			new Notice(
				r.removed || r.kept
					? `已清理 ${r.removed} 个完全重复的冲突副本；${r.kept} 个内容不同或主文件缺失，已保留`
					: "没有找到冲突副本",
				8000
			);
			this.close();
		};
	}

	onClose() {
		this.contentEl.empty();
	}
}

class ConflictCompareModal extends Modal {
	plugin: CloudMergeSync;
	rec: ConflictRec;

	constructor(plugin: CloudMergeSync, rec: ConflictRec) {
		super(plugin.app);
		this.plugin = plugin;
		this.rec = rec;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "冲突对比：" + this.rec.path });
		this.modalEl?.addClass?.("mod-conflict-compare");
		const body = el.createDiv();
		body.setText("加载两份原文…");

		try {
			const [oursBuf, theirsBuf] = await Promise.all([
				this.plugin.fetchBlob(this.rec.oursHash),
				this.rec.theirsHash ? this.plugin.fetchBlob(this.rec.theirsHash) : Promise.resolve(new ArrayBuffer(0)),
			]);
			body.empty();

			const ours = decodeText(oursBuf);
			const theirs = decodeText(theirsBuf);
			if (!ours.ok || !theirs.ok) {
				body.createEl("p", {
					text: `二进制文件，没法逐行对比。服务器那版 ${oursBuf.byteLength} 字节，本地推上去的 ${theirsBuf.byteLength} 字节。`,
				});
			} else {
				this.renderSideBySide(body, ours.text, theirs.text);
			}
		} catch (e: any) {
			body.setText("取原文失败：" + (e?.message ?? e));
		}

		const bar = el.createDiv();
		bar.style.display = "flex";
		bar.style.gap = "8px";
		bar.style.marginTop = "12px";
		bar.style.flexWrap = "wrap";

		const useServer = bar.createEl("button", { text: "整份用服务器那版" });
		useServer.onclick = () => this.take("server");

		const useMine = bar.createEl("button", { text: "整份用本地版" });
		useMine.onclick = () => this.take("mine");

		const edit = bar.createEl("button", { text: "保留当前主文件，手动修改" });
		edit.onclick = async () => {
			const f = this.plugin.app.vault.getAbstractFileByPath(this.rec.path);
			const ws: any = this.plugin.app.workspace;
			if (f) await ws.getLeaf(false).openFile(f);
			this.close();
		};
	}

	private async take(side: "server" | "mine") {
		const hash = side === "server" ? this.rec.oursHash : this.rec.theirsHash;
		if (!hash) {
			new Notice("没有这一版的内容");
			return;
		}
		try {
			await this.plugin.restoreVersion(this.rec.path, hash, this.rec.conflictPath ?? "");
			this.close();
		} catch (e: any) {
			new Notice("操作失败：" + (e?.message ?? e), 8000);
		}
	}

	private renderSideBySide(el: any, serverText: string, myText: string) {
		const a = serverText.split("\n");
		const b = myText.split("\n");

		const head = el.createDiv({ cls: "cms-conflict-head" });
		head.style.display = "grid";
		head.style.gap = "8px";
		head.style.fontSize = "12px";
		head.style.fontWeight = "600";
		head.createEl("div", { text: `服务器那版（${a.length} 行）` });
		head.createEl("div", { text: `本地推上去的（${b.length} 行）` });

		if (a.length > 800 || b.length > 800) {
			el.createEl("p", { text: "文件太长（超过 800 行），改用差异摘要显示。" });
			const pre = el.createEl("pre");
			pre.style.whiteSpace = "pre-wrap";
			pre.style.fontSize = "12px";
			pre.style.maxHeight = "480px";
			pre.style.overflow = "auto";
			pre.style.background = "var(--background-secondary)";
			pre.style.padding = "8px";
			pre.setText("加载中…");
			this.plugin
				.loadDiff(this.rec.oursHash, this.rec.theirsHash)
				.then((d) => pre.setText(d || "（没有可见差异）"))
				.catch((e) => pre.setText("取差异失败：" + (e?.message ?? e)));
			return;
		}

		const rows = alignLines(a, b);
		const diffCount = rows.filter((r) => r.kind !== "eq").length;

		const info = el.createEl("p", {
			text: diffCount ? `有 ${diffCount} 行不一样（左边红＝只有服务器有，右边绿＝只有本地有）` : "两边内容一样",
		});
		info.style.fontSize = "12px";
		info.style.color = "var(--text-muted)";

		const grid = el.createDiv({ cls: "cms-conflict-cols" });
		grid.style.display = "grid";
		grid.style.gap = "0 8px";
		grid.style.fontFamily = "var(--font-monospace)";
		grid.style.fontSize = "12px";
		grid.style.maxHeight = "480px";
		grid.style.overflow = "auto";
		grid.style.border = "1px solid var(--background-modifier-border)";
		grid.style.padding = "6px";

		rows.forEach((r) => {
			const left = grid.createDiv({ text: r.l === null ? "" : r.l });
			const right = grid.createDiv({ text: r.r === null ? "" : r.r });
			left.style.whiteSpace = "pre-wrap";
			right.style.whiteSpace = "pre-wrap";
			if (r.kind === "del") left.style.background = "rgba(255,80,80,0.18)";
			if (r.kind === "add") right.style.background = "rgba(80,200,120,0.18)";
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 冲突就地解决 --------------------------- */

class ConflictResolveModal extends Modal {
	plugin: CloudMergeSync;
	file: TFile;
	text: string;
	hunks: ConflictHunk[];
	choices: ("ours" | "theirs" | "both")[];
	conflictPath: string;

	constructor(plugin: CloudMergeSync, file: TFile, text: string, hunks: ConflictHunk[], conflictPath = "") {
		super(plugin.app);
		this.plugin = plugin;
		this.file = file;
		this.text = text;
		this.hunks = hunks;
		this.choices = hunks.map(() => "both");
		this.conflictPath = conflictPath;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-conflict-resolve");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: `解决冲突：${this.file.path}` });
		el.createEl("p", {
			text: `共 ${this.hunks.length} 处冲突。逐段选择要保留的内容，点“应用”后直接改正文。`,
		});

		const list = el.createDiv({ cls: "cms-conflict-list" });
		this.hunks.forEach((h, i) => {
			const box = list.createDiv({ cls: "cms-conflict-hunk" });
			const head = box.createDiv({ cls: "cms-conflict-hunk-head" });
			head.createSpan({ cls: "cms-conflict-hunk-no", text: `第 ${i + 1} 处` });
			const btns = head.createDiv({ cls: "cms-conflict-hunk-btns" });
			const mk = (key: "ours" | "theirs" | "both", text: string) => {
				const b = btns.createEl("button", { text });
				const paint = () => {
					btns.querySelectorAll?.("button").forEach((x: any) => x.removeClass?.("is-on"));
					b.addClass?.("is-on");
				};
				b.onclick = () => {
					this.choices[i] = key;
					paint();
				};
				return b;
			};
			const bOurs = mk("ours", "用服务器那版");
			const bTheirs = mk("theirs", "用本地");
			const bBoth = mk("both", "两边都要");
			// 默认两边都要，至少不会丢内容
			(bBoth as any).addClass?.("is-on");

			const cols = box.createDiv({ cls: "cms-conflict-cols" });
			const side = (title: string, lines: string[]) => {
				const col = cols.createDiv({ cls: "cms-conflict-col" });
				col.createDiv({ cls: "cms-conflict-col-title", text: title });
				const pre = col.createEl("pre", { cls: "cms-conflict-pre" });
				const body = lines.join("\n");
				pre.setText(body.length > 600 ? body.slice(0, 600) + "\n…" : body || "（空）");
			};
			side("服务器那版", h.ours);
			side("本地推上去的", h.theirs);
		});

		const bar = el.createDiv({ cls: "cms-conflict-actions" });
		const apply = bar.createEl("button", { cls: "mod-cta", text: "应用" });
		apply.onclick = async () => {
			apply.setText("应用中…");
			try {
				// 打开弹窗时读的是快照；期间被同步/别的编辑器改过就不能按旧行号整份覆盖
				const nowText = await this.plugin.app.vault.read(this.file);
				if (nowText !== this.text) {
					new Notice("文件在解决过程中已被修改，已中止；请重新打开冲突解决", 10000);
					apply.setText("应用");
					return;
				}
				const lines = this.text.split("\n");
				// 从后往前替换，前面的行号不会被后面的改动顶偏
				for (let i = this.hunks.length - 1; i >= 0; i--) {
					const h = this.hunks[i];
					const pick = this.choices[i];
					const repl =
						pick === "ours" ? h.ours : pick === "theirs" ? h.theirs : [...h.ours, ...h.theirs];
					lines.splice(h.start, h.end - h.start + 1, ...repl);
				}
				await this.plugin.app.vault.modify(this.file, lines.join("\n"));
				const rec = this.plugin.conflicts.find((c) =>
					this.conflictPath ? c.conflictPath === this.conflictPath : c.path === this.file.path
				);
				let copyDeleted = true;
				if (rec?.conflictPath) {
					copyDeleted = await this.plugin.deleteConflictCopy(rec, false);
				}
				if (copyDeleted) {
					const usedCopy = this.conflictPath || rec?.conflictPath || "";
					this.plugin.conflicts = this.plugin.conflicts.filter((c) => {
						if (usedCopy) return c.conflictPath !== usedCopy;
						return c.path !== this.file.path;
					});
				}
				await this.plugin.persist();
				new Notice(
					copyDeleted
						? "冲突已解决，记得等下一次同步把结果推上去"
						: "正文已保存，但副本删除失败，可在冲突列表里重试",
					copyDeleted ? 4000 : 10000
				);
				this.close();
			} catch (e: any) {
				new Notice("应用失败：" + (e?.message ?? e), 8000);
				apply.setText("应用");
			}
		};
		const cancel = bar.createEl("button", { text: "取消" });
		cancel.onclick = () => this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 最近删除 --------------------------- */

class DeletedModal extends Modal {
	plugin: CloudMergeSync;
	list: any[];

	constructor(plugin: CloudMergeSync, list: any[]) {
		super(plugin.app);
		this.plugin = plugin;
		this.list = list;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "最近删除的文件 / 目录" });
		const files = this.list;
		if (!files.length) {
			el.createEl("p", { text: "服务端没有还在保留期内的删除记录。" });
			return;
		}
		el.createEl("p", { text: "恢复会把服务端上的旧版本重新设为当前版本，然后同步到各设备；目录会连同里面的文件一起恢复，包括更早单独删除、但仍在保留期内的子项。" });

		const box = el.createDiv();
		files.forEach((e) => {
			const row = box.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const restoreCount = Number(e.restore_count ?? 0);
			const label = e.dir
				? `${e.path}（目录${restoreCount > 0 ? `，将恢复 ${restoreCount} 个子项` : ""}）`
				: e.path;
			const name = row.createEl("span", { text: label });
			name.style.flex = "1";
			name.style.fontSize = "13px";
			const meta = row.createEl("span", {
				text: `${new Date((e.updated || 0) * 1000).toLocaleString()}　${e.device || ""}`,
			});
			meta.style.fontSize = "11px";
			meta.style.color = "var(--text-muted)";
			const btn = row.createEl("button", { text: e.dir ? "恢复目录" : "恢复" });
			btn.onclick = async () => {
				btn.setText("恢复中…");
				try {
					if (e.dir) await this.plugin.restoreFolder(e.path);
					else await this.plugin.restoreVersion(e.path, e.hash);
					this.close();
				} catch (err: any) {
					new Notice("恢复失败：" + (err?.message ?? err), 8000);
					btn.setText(e.dir ? "恢复目录" : "恢复");
				}
			};
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 同步失败文件弹窗 --------------------------- */

class FailedPathsModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "同步失败的文件" });
		const paths = Array.from(this.plugin.failedPaths).sort();
		if (!paths.length) {
			el.createEl("p", { text: "当前没有失败记录。失败的文件会在下次同步自动重试。" });
			return;
		}
		el.createEl("p", {
			text: `共 ${paths.length} 个。失败的文件下一轮会自动重试；如果一直失败，先确认文件是否被别的程序占用、是否超过单文件上限。`,
		});
		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.fontSize = "12px";
		pre.style.maxHeight = "360px";
		pre.style.overflow = "auto";
		pre.setText(paths.join("\n"));
		const btn = el.createEl("button", { text: "复制全部路径" });
		btn.onclick = async () => {
			const text = paths.join("\n");
			try {
				await navigator.clipboard.writeText(text);
				new Notice(`已复制 ${paths.length} 个路径`);
			} catch {
				try {
					const ta = document.createElement("textarea");
					ta.value = text;
					document.body.appendChild(ta);
					ta.select();
					document.execCommand("copy");
					ta.remove();
					new Notice(`已复制 ${paths.length} 个路径`);
				} catch {
					new Notice("复制失败，请手动选中上面的路径", 6000);
				}
			}
		};
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 同步日志弹窗 --------------------------- */

class LogModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "最近同步记录" });

		if (!this.plugin.logs.length) {
			el.createEl("p", { text: "还没有记录。" });
			return;
		}

		const lines = this.plugin.logs.map((l) => {
			const t = new Date(l.ts).toLocaleString();
			const mark = l.ok ? "✓" : "✗";
			return `${t}  ${mark}  rev=${l.rev}  上传${l.push} 下载${l.pull} 删除${l.del} 冲突${l.conflict}\n    ${l.msg ?? ""}`;
		});
		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.fontSize = "12px";
		pre.style.maxHeight = "420px";
		pre.style.overflow = "auto";
		pre.setText(lines.join("\n\n"));
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 设备令牌弹窗 --------------------------- */

class DeviceTokenModal extends Modal {
	plugin: CloudMergeSync;
	freshToken = "";

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-tokens");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "设备令牌" });
		el.createEl("p", {
			cls: "cms-token-intro",
			text: "每台设备一个令牌，丢了就解除那一台。IP 是服务器看到的地址；MAC 在 iOS 和浏览器里拿不到，用插件生成的设备标识代替。",
		});
		el.createEl("p", {
			cls: "cms-token-intro",
			text: "用主令牌的设备也会列出来（标「主令牌」，不能单独吊销）。想让某台设备能被单独吊销，就给它建一个独立令牌并在那台设备上替换。",
		});

		const box = el.createDiv();
		box.setText("读取中…");

		const fmt = (ts: any) => {
			const n = Number(ts ?? 0);
			return n > 0 ? new Date(n * 1000).toLocaleString() : "—";
		};

		const refresh = async () => {
			box.setText("读取中…");
			try {
				const data = await this.plugin.listDevices();
				box.empty();

				const addRevoke = (row: any, id: string, name: string) => {
					const btn = row.createEl("button", { text: "解除授权" });
					let armed = false;
					btn.onclick = async () => {
						if (!armed) {
							armed = true;
							btn.setText("再点一次确认");
							globalThis.setTimeout(() => {
								if (!armed) return;
								armed = false;
								try {
									btn.setText("解除授权");
								} catch {
									/* 按钮可能已经被重绘掉 */
								}
							}, 5000);
							return;
						}
						armed = false;
						btn.setText("处理中…");
						try {
							await this.plugin.revokeToken(id, name);
							new Notice(`已解除「${name}」的授权`);
							await refresh();
						} catch (e: any) {
							new Notice("解除授权失败：" + (e?.message ?? e), 8000);
							btn.setText("解除授权");
						}
					};
				};

				const active = data.tokens.filter((x: any) => !x.revoked);
				const history = data.tokens.filter((x: any) => x.revoked);

				if (data.supportedDevices) {
					const devices = data.devices;
					const used = new Set(devices.map((d: any) => d.token_id).filter(Boolean));
					const idle = active.filter((x: any) => !used.has(x.id));

					box.createEl("h4", { text: `设备（${devices.length}）` });
					if (!devices.length) {
						box.createEl("p", {
							cls: "cms-token-empty",
							text: "还没有设备记录。设备连过一次服务器后就会出现。",
						});
					}
					devices.forEach((d: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(d.name || d.token_name || "未命名设备"));
						if (d.main) name.createSpan({ cls: "cms-token-tag is-main", text: "主令牌" });
						if (d.device_id && d.device_id === this.plugin.settings.deviceId) {
							name.createSpan({ cls: "cms-token-tag", text: "本机" });
						}
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = d.device_id ? String(d.device_id).slice(0, 12) : "—";
						const plat = d.platform ? `　${d.platform}` : "";
						meta.setText(`IP ${d.ip || "—"}　设备 ${dev}${plat}　最近 ${fmt(d.last_seen)}`);
						if (d.main) {
							row.createEl("span", { cls: "cms-token-note", text: "主令牌不可单独吊销" });
						} else if (d.token_id) {
							addRevoke(row, String(d.token_id), String(d.token_name || d.name || ""));
						}
					});

					box.createEl("h4", { text: `未使用的令牌（${idle.length}）` });
					if (!idle.length) {
						box.createEl("p", { cls: "cms-token-empty", text: "没有多余令牌。" });
					}
					idle.forEach((x: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(x.name ?? ""));
						const meta = info.createDiv({ cls: "cms-token-meta" });
						meta.setText(`${x.masked ?? ""}　创建 ${fmt(x.created)}　可能是同一设备的重复或旧令牌`);
						addRevoke(row, String(x.id ?? ""), String(x.name ?? ""));
					});
				} else {
					box.createEl("p", {
						cls: "cms-token-warn",
						text: `服务端 ${data.serverVersion || "版本未知"} 太旧，显示不了主令牌设备。升级到 0.11.4 后，Windows 和手机才会出现在这里。`,
					});
					box.createEl("h4", { text: `已授权设备令牌（${active.length}）` });
					if (!active.length) {
						box.createEl("p", { cls: "cms-token-empty", text: "还没有设备令牌。" });
					}
					active.forEach((x: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(x.name ?? ""));
						if (x.device_id && x.device_id === this.plugin.settings.deviceId) {
							name.createSpan({ cls: "cms-token-tag", text: "本机" });
						}
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = x.device_id ? String(x.device_id).slice(0, 12) : String(x.id ?? x.masked ?? "—");
						meta.setText(`IP ${x.last_ip || "—"}　设备 ${dev}　最近 ${fmt(x.last_seen)}`);
						addRevoke(row, String(x.id ?? ""), String(x.name ?? ""));
					});
					data.mainDevices.forEach((d: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(d.name || "未命名设备"));
						name.createSpan({ cls: "cms-token-tag is-main", text: "主令牌" });
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = d.device_id ? String(d.device_id).slice(0, 12) : "—";
						meta.setText(`IP ${d.ip || "—"}　设备 ${dev}　最近 ${fmt(d.last_seen)}`);
						row.createEl("span", { cls: "cms-token-note", text: "不可单独吊销" });
					});
				}

				const detail = box.createEl("details", { cls: "cms-token-history" });
				detail.createEl("summary", { text: `授权历史（${history.length}）` });
				if (!history.length) {
					detail.createEl("p", { cls: "cms-token-empty", text: "没有已吊销的记录。" });
				}
				history.forEach((x: any) => {
					const row = detail.createDiv({ cls: "cms-token-histrow" });
					row.setText(`${x.name}　${x.masked ?? ""}　创建 ${fmt(x.created)}　已吊销`);
				});
			} catch (e: any) {
				box.setText("读不到令牌列表：" + (e?.message ?? e) + "（当前设备用的是设备令牌？管理要用主令牌）");
			}
		};
		await refresh();

		const bar = el.createDiv({ cls: "cms-token-create" });
		const input = bar.createEl("input", { type: "text" });
		input.placeholder = "设备名，例如 iphone / ipad";
		const create = bar.createEl("button", { text: "新增" });
		create.onclick = async () => {
			const name = input.value.trim();
			if (!name) return;
			create.setText("创建中…");
			try {
				this.freshToken = await this.plugin.createToken(name);
				input.value = "";
				await refresh();
				showFresh();
			} catch (e: any) {
				new Notice("创建失败：" + (e?.message ?? e), 8000);
			}
			create.setText("新增");
		};

		const freshBox = el.createDiv();
		const showFresh = () => {
			freshBox.empty();
			if (!this.freshToken) return;
			const wrap = freshBox.createDiv();
			wrap.style.marginTop = "12px";
			wrap.style.padding = "8px";
			wrap.style.background = "var(--background-secondary)";
			wrap.createEl("div", { text: "新令牌（只显示这一次，复制到那台设备的设置里）：" });
			const code = wrap.createEl("code", { text: this.freshToken });
			code.style.display = "block";
			code.style.margin = "6px 0";
			code.style.userSelect = "all";
			const copy = wrap.createEl("button", { text: "复制" });
			copy.onclick = async () => {
				try {
					await navigator.clipboard.writeText(this.freshToken);
					copy.setText("已复制");
				} catch {
					new Notice("复制失败，手动选中吧");
				}
			};
		};
		showFresh();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 设置页 --------------------------- */

class SyncSettingTab extends PluginSettingTab {
	plugin: CloudMergeSync;

	constructor(app: any, plugin: CloudMergeSync) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("cms-settings");

		// 只读闸门（D2）：回滚/换库/墓碑过期时给一个明确的恢复入口
		if (this.plugin.gateReason()) {
			const why =
				this.plugin.gateReason() === "epoch"
					? "服务器仓库被重建（换库）"
					: this.plugin.gateReason() === "rollback"
					? "服务器版本回退"
					: "离线过久，部分删除记录已过期";
			new Setting(containerEl)
				.setName("⚠️ 同步保护中")
				.setDesc(
					`${why}。确认前不会推送或删除。确认后按服务端清单重建基线（同内容不重下）；本地有而云端没有的文件会让你选择留本地 / 排除 / 上传，不会静默推回云端。`
				)
				.addButton((b) =>
					b
						.setButtonText("确认并重建同步基线")
						.setWarning()
						.onClick(async () => {
							await this.plugin.confirmRebuildBaseline();
							this.display();
						})
				);
		}

		// 设置页和别的插件共用同一个设置弹窗，样式只在这个 tab 显示期间生效
		document.body.classList.add("cms-settings-open");

		// 一个字段搞定配对：粘贴 http://host/obsync#token 即可，省得在手机上输 32 位令牌
		let serverInput: any = null;
		let tokenInput: any = null;
		new Setting(containerEl)
			.setName("一键配对")
			.setDesc("粘贴服务器给的配对串，格式 地址#令牌。粘完自动填好下面两项")
			.addText((t) =>
				t.setPlaceholder("https://sync.example.com/obsync#令牌").onChange(async (v) => {
					const s = v.trim();
					const i = s.indexOf("#");
					if (i <= 0) return;
					this.plugin.settings.serverUrl = s.slice(0, i).replace(/\/+$/, "");
					this.plugin.settings.token = s.slice(i + 1).trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
					// 直接回填两个输入框；不重建整页，避免又把设置页滚回顶部
					serverInput?.setValue(this.plugin.settings.serverUrl);
					tokenInput?.setValue(this.plugin.settings.token);
					new Notice("配对信息已填入，点「立即同步」开始同步");
				})
			);

		new Setting(containerEl)
			.setName("服务器地址")
			.setDesc("例如 https://sync.example.com ，不带结尾斜杠")
			.addText((t) => {
				serverInput = t;
				t.setValue(this.plugin.settings.serverUrl).onChange(async (v) => {
					this.plugin.settings.serverUrl = v.trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
				});
			})
			.addButton((b) =>
				b.setButtonText("测试连接").onClick(async () => {
					b.setButtonText("测试中…");
					const msg = await this.plugin.testConnection();
					new Notice(msg, 6000);
					b.setButtonText("测试连接");
				})
			);

		new Setting(containerEl)
			.setName("访问令牌")
			.setDesc("与服务端 -token 参数一致；留空表示服务端未开启校验")
			.addText((t) => {
				tokenInput = t;
				t.setValue(this.plugin.settings.token).onChange(async (v) => {
					this.plugin.settings.token = v.trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
				});
			});

		new Setting(containerEl)
			.setName("仓库 ID")
			.setDesc("同一个 vault 的所有设备必须填一样的值")
			.addText((t) =>
				t.setValue(this.plugin.settings.vaultId).onChange(async (v) => {
					this.plugin.settings.vaultId = v.trim() || "main";
					await this.plugin.persist();
					// 立即重启长轮询；游标/索引的重置在下一轮 sync 开头做，避免逐字符清空
					this.plugin.refreshConnectionSettings();
				})
			);

		new Setting(containerEl)
			.setName("设备名")
			.setDesc("冲突副本会带上这个名字，方便认领")
			.addText((t) =>
				t.setValue(this.plugin.settings.deviceName).onChange(async (v) => {
					this.plugin.settings.deviceName = v.trim() || "device";
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("自动检查间隔（仅增量）")
			.setDesc("分钟。心跳只拉服务端增量＋推本地改动队列，不扫全库；整库核对由下面的「每日全量对账」负责。0 表示只在启动和手动触发")
			.addDropdown((d) => {
				const cur = this.plugin.settings.autoSyncMinutes;
				// 只留常用档位：iPad 上原生下拉的每一项都占一行，档位越多弹层越高
				const opts = Array.from(new Set([0, 5, 15, 30, 60, 120, 360, cur])).sort((a, b) => a - b);
				const label = (n: number) => (n === 0 ? "只在启动和手动" : n < 60 ? `${n} 分钟` : `${n / 60} 小时`);
				for (const n of opts) d.addOption(String(n), label(n));
				d.setValue(String(cur)).onChange(async (v) => {
					const n = Number(v);
					if (!Number.isFinite(n) || n < 0) return;
					this.plugin.settings.autoSyncMinutes = n;
					await this.plugin.persist();
					this.plugin.restartTimer();
				});
			});

		new Setting(containerEl)
			.setName("每日全量对账")
			.setDesc("隔多久做一次整库核对（扫描本地＋服务端清单对比）。到期后在活跃时自动执行，也可随时手动「全量对账」")
			.addDropdown((d) =>
				d
					.addOption("12", "每 12 小时")
					.addOption("24", "每 24 小时")
					.addOption("48", "每 48 小时")
					.addOption("168", "每 7 天")
					.setValue(String(this.plugin.settings.fullReconcileHours ?? 24))
					.onChange(async (v) => {
						const n = Number(v);
						if (!Number.isFinite(n) || n <= 0) return;
						this.plugin.settings.fullReconcileHours = n;
						await this.plugin.persist();
					})
			);

		new Setting(containerEl)
			.setName("调度模式")
			.setDesc("半主动＝心跳只跑增量（推荐，省电省流量）；旧版兼容＝回到每次定时都全库扫描的旧行为，仅用于排查问题")
			.addDropdown((d) =>
				d
					.addOption("semi-active", "半主动（推荐）")
					.addOption("legacy", "旧版兼容（定时全量）")
					.setValue(this.plugin.settings.schedulerMode ?? "semi-active")
					.onChange(async (v) => {
						this.plugin.settings.schedulerMode = v === "legacy" ? "legacy" : "semi-active";
						await this.plugin.persist();
						this.plugin.restartTimer();
					})
			);

		new Setting(containerEl)
			.setName("切回窗口就同步")
			.setDesc("打开 Obsidian 或切回前台时立刻同步一次，观感接近实时")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.syncOnFocus).onChange(async (v) => {
					this.plugin.settings.syncOnFocus = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("编辑后自动同步")
			.setDesc("停笔 4 秒后只把改过的文件推上去；不扫全库，手机上也轻")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.syncOnEdit).onChange(async (v) => {
					this.plugin.settings.syncOnEdit = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("近实时监听")
			.setDesc("用 25 秒长轮询盯着服务端 rev，别的设备一改就尽快拉；关掉就只靠定时同步")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.realtime).onChange(async (v) => {
					this.plugin.settings.realtime = v;
					await this.plugin.persist();
					this.plugin.startWatch();
				})
			);

		new Setting(containerEl)
			.setName("冲突默认处理")
			.setDesc(
				"manual=弹窗逐段选；local=保留本机版本；remote=保留服务端版本（合并前的干净版本，不带冲突标记）；newer=按最后修改时间"
			)
			.addDropdown((d) =>
				d
					.addOption("manual", "每次询问")
					.addOption("local", "保留本机版本")
					.addOption("remote", "保留服务端版本（干净版）")
					.addOption("newer", "保留较新的版本")
					.setValue(this.plugin.settings.conflictPolicy ?? "manual")
					.onChange(async (v) => {
						this.plugin.settings.conflictPolicy = v as ConflictPolicy;
						await this.plugin.persist();
					})
			);

		new Setting(containerEl)
			.setName("暂停自动同步")
			.setDesc("暂停后定时同步和实时监听都停，手动「立即同步」仍然可用")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.paused).onChange(async (v) => {
					this.plugin.settings.paused = v;
					await this.plugin.persist();
					this.plugin.startWatch();
					this.plugin.restartTimer();
				})
			);

		new Setting(containerEl)
			.setName("单文件上限（MB）")
			.setDesc("超过就跳过并提示；手机端 ≥4MB 的文件会整份读入内存，建议不超过 30MB；0 表示不限制")
			.addText((t) =>
				t.setValue(String(this.plugin.settings.maxFileMB ?? 50)).onChange(async (v) => {
					const n = Number(v);
					this.plugin.settings.maxFileMB = Number.isFinite(n) && n >= 0 ? n : 50;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("断线自动续传")
			.setDesc("网络中断后自动重试并接着传，已完成的文件不会重传（最多重试 8 次）")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.autoRetry).onChange(async (v) => {
					this.plugin.settings.autoRetry = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("允许批量删除（危险）")
			.setDesc(
				"默认关闭。关闭时，如果本地扫描到的文件数骤降、一次要删大量云端文件或目录，插件会中止并提示；" +
					"只有确认要在云端批量删除时才临时打开。"
			)
			.addToggle((t) =>
				t.setValue(Boolean(this.plugin.settings.allowBulkDelete)).onChange(async (v) => {
					this.plugin.settings.allowBulkDelete = v;
					await this.plugin.persist();
				})
			);

		let modeDrop: any = null;
		new Setting(containerEl)
			.setName("自动检查更新")
			.setDesc("启动后查一次，之后每 6 小时查一次；关掉就完全不联网问版本")
			.addToggle((t) =>
				t.setValue(this.plugin.updateMode() !== "off").onChange(async (v) => {
					const cur = this.plugin.updateMode();
					this.plugin.settings.updateMode = v ? (cur === "notify" ? "notify" : "auto") : "off";
					this.plugin.settings.autoUpdate = v;
					await this.plugin.persist();
					modeDrop?.setDisabled?.(!v);
					if (v) void this.plugin.checkUpdate(true);
				})
			);

		new Setting(containerEl)
			.setName("发现新版本后")
			.setDesc("自动下载只写文件，不会重载插件；下完重启 Obsidian 生效")
			.addDropdown((d) => {
				modeDrop = d;
				d.addOption("auto", "自动下载")
					.addOption("notify", "只提示，不下载")
					.setValue(this.plugin.updateMode() === "notify" ? "notify" : "auto")
					.setDisabled(this.plugin.updateMode() === "off")
					.onChange(async (v) => {
						this.plugin.settings.updateMode = v as UpdateMode;
						this.plugin.settings.autoUpdate = true;
						await this.plugin.persist();
					});
			});

		new Setting(containerEl)
			.setName("不同步的目录 / 文件")
			.setDesc("这些内容不会上传也不会下载。填目录会跳过整棵子树，也可以右键文件选「云同步：不同步这个」");

		const excludeTip = containerEl.createEl("p", { cls: "cms-exclude-tip" });
		excludeTip.setText(
			"默认不同步 .obsidian（Obsidian 的配置和已装插件）、.trash（回收站）、node_modules（代码依赖）。" +
				"路径按仓库根目录写，填目录会连同子目录一起跳过。"
		);

		const listBox = containerEl.createDiv();
		listBox.style.marginBottom = "18px";

		const renderExcludes = () => {
			listBox.empty();
			const list = this.plugin.getExcludeList();

			if (!list.length) {
				const empty = listBox.createEl("p", { text: "（还没有排除项）" });
				empty.style.color = "var(--text-muted)";
				empty.style.fontSize = "12px";
				empty.style.margin = "4px 0";
			}

			list.forEach((x) => {
				const row = listBox.createDiv();
				row.style.display = "flex";
				row.style.alignItems = "center";
				row.style.gap = "8px";
				row.style.padding = "3px 0";
				const name = row.createEl("span", { text: x });
				name.style.flex = "1";
				const del = row.createEl("button", { text: "移除" });
				del.onclick = async () => {
					await this.plugin.setExcludeList(list.filter((y) => y !== x));
					renderExcludes();
				};
			});

			const addRow = listBox.createDiv();
			addRow.style.display = "flex";
			addRow.style.gap = "8px";
			addRow.style.marginTop = "8px";
			const input = addRow.createEl("input", { type: "text" });
			input.placeholder = "目录或文件路径，例如 附件/待整理";
			input.style.flex = "1";
			const add = addRow.createEl("button", { text: "添加" });
			const doAdd = async () => {
				const v = input.value.trim();
				if (!v) return;
				await this.plugin.setExcludeList([...this.plugin.getExcludeList(), v]);
				renderExcludes();
			};
			add.onclick = doAdd;
			input.onkeydown = (ev: any) => {
				if (ev.key === "Enter") void doAdd();
			};
		};
		renderExcludes();

		new Setting(containerEl)
			.setName("设备令牌")
			.setDesc("每台设备单独一个令牌：丢了哪台就吊销哪个，不用全家换令牌（管理需要主令牌）")
			.addButton((b) => b.setButtonText("管理").onClick(() => this.plugin.showTokens()));

		new Setting(containerEl)
			.setName("手动同步")
			.setDesc("立即同步＝增量（推改动队列＋拉服务端增量，秒级）；全量对账＝扫描整个仓库核对，耗时长，按需使用")
			.addButton((b) => b.setButtonText("立即同步").setCta().onClick(() => this.plugin.sync(false, true, false, "manual")))
			.addButton((b) => b.setButtonText("全量对账").onClick(() => this.plugin.sync(true, false, false, "manual-full")));

		// 版本信息放最下面，和其他插件的习惯一致
		const run = this.plugin.runningVersion();
		const pendingRestart = this.plugin.installedVersion() !== run;
		const versionSetting = new Setting(containerEl)
			.setName(`运行版本 v${run}`)
			.setDesc(this.versionDescription(run))
			.addButton((b) =>
				b.setButtonText(pendingRestart ? "重启后生效" : "检查更新").onClick(async () => {
					const pending = this.plugin.installedVersion();
					if (pending !== this.plugin.runningVersion()) {
						new UpdateReadyModal(this.plugin, pending).open();
						return;
					}
					b.setButtonText("检查中…");
					const loading = new Notice("正在检查更新…", 0);
					try {
						await this.plugin.checkUpdate(false, true);
					} finally {
						loading.hide();
						const stillPending = this.plugin.installedVersion() !== this.plugin.runningVersion();
						b.setButtonText(stillPending ? "重启后生效" : "检查更新");
						// 只刷新版本文案，不调用 display()，否则设置页会滚回顶部
						versionSetting.setDesc(this.versionDescription(run));
					}
				})
			)
			.addButton((b) => b.setButtonText("更新日志").onClick(() => new ChangelogModal(this.plugin).open()));

		new Setting(containerEl)
			.setName("关于")
			.setDesc("项目介绍、版本和 GitHub")
			.addButton((b) => b.setButtonText("查看").onClick(() => new AboutModal(this.plugin).open()));

	}

	hide(): void {
		document.body.classList.remove("cms-settings-open");
		super.hide();
	}

	/** 设置页里的版本文案；检查更新后只刷新这一行，不重建整页 */
	private versionDescription(run: string): string {
		const inst = this.plugin.installedVersion();
		const rem = this.plugin.latestRemote;
		return (
			(inst !== run ? `已安装 v${inst}，重启 Obsidian 后生效；` : "") +
			(rem.version
				? isNewerVersion(rem.version, inst)
					? `发现新版本 v${rem.version}，可以更新` +
					  (rem.checkedAt ? `（${new Date(rem.checkedAt).toLocaleTimeString()} 检查）` : "")
					: "已是最新"
				: "还没检查过更新")
		);
	}
}

class UpdateReadyModal extends Modal {
	plugin: CloudMergeSync;
	version: string;

	constructor(plugin: CloudMergeSync, version: string) {
		super(plugin.app);
		this.plugin = plugin;
		this.version = version;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-update");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "更新已下载" });
		el.createEl("p", { text: `Cloud Merge Sync ${this.version} 已经写好了，重启 Obsidian 后生效。` });
		el.createEl("p", {
			cls: "cms-update-hint",
			text: "重启方法：完全退出 Obsidian（iPad / iPhone 从后台划掉），再重新打开。",
		});
		const foot = el.createDiv({ cls: "cms-update-foot" });
		const reload = foot.createEl("button", { text: "立即重启", cls: "mod-cta" });
		reload.onclick = () => {
			try {
				const done = (this.app as any).commands?.executeCommandById?.("app:reload");
				if (done !== true) throw new Error("reload command unavailable");
			} catch {
				new Notice("自动重启不可用：请完全退出 Obsidian（iPad/iPhone 从后台划掉）再重新打开", 10000);
			}
		};
		const ok = foot.createEl("button", { text: "稍后再说" });
		ok.onclick = () => this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

class AboutModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-about");
		const el = this.contentEl;
		el.empty();
		el.createEl("h2", { text: "Cloud Merge Sync" });
		el.createEl("div", { cls: "cms-about-ver", text: `v${this.plugin.runningVersion()}` });
		el.createEl("p", {
			text: "这个插件把笔记同步到自建的 obsync 服务端。改动先上传，合并由服务端完成，冲突的两份都会留着。",
		});
		const ul = el.createEl("ul", { cls: "cms-about-list" });
		for (const item of [
			"Windows / iPad / iPhone 共用一套笔记",
			"服务端三方合并：两边改不同行会自动合",
			"冲突时主文件保留服务端干净版，本地改动留独立副本",
			"删除保护：别处改过的文件不会被误删",
			"版本历史和最近删除可以恢复",
			"大文件分块上传，断了能续传",
		]) {
			ul.createEl("li", { text: item });
		}
		el.createEl("div", { cls: "cms-about-meta", text: "作者 Angelaxiaox　MIT License" });
		const foot = el.createDiv({ cls: "cms-about-foot" });
		const gh = foot.createEl("button", { text: "GitHub", cls: "mod-cta" });
		gh.onclick = () => window.open("https://github.com/Angelaxiaox/obsidian-cloud-merge-sync", "_blank");
	}

	onClose() {
		this.contentEl.empty();
	}
}

class ChangelogModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-modal-log");
		const el = this.contentEl;
		el.empty();
		el.addClass("cms-log");

		const cur = this.plugin.runningVersion();
		const rem = this.plugin.latestRemote;

		const head = el.createDiv({ cls: "cms-log-head" });
		const headText = head.createDiv({ cls: "cms-log-headtext" });
		const headRow = headText.createDiv({ cls: "cms-log-headrow" });
		headRow.createDiv({ cls: "cms-log-title", text: "更新日志" });
		headRow.createDiv({ cls: "cms-log-ver", text: "v" + cur });

		// 状态行放进头部，跟着标题一起固定，滚正文也不会消失
		const meta = headText.createDiv({ cls: "cms-log-meta" });
		if (rem.version) {
			const newer = isNewerVersion(rem.version, cur);
			meta.createSpan({ cls: "cms-log-chip" + (newer ? " is-new" : ""), text: newer ? `可更新至 v${rem.version}` : "已是最新" });
			if (rem.checkedAt) meta.createSpan({ cls: "cms-log-hint", text: new Date(rem.checkedAt).toLocaleString() + " 检查" });
		} else {
			meta.createSpan({ cls: "cms-log-chip", text: "未检查更新" });
			meta.createSpan({ cls: "cms-log-hint", text: "可在设置页点“检查更新”" });
		}

		// 关闭按钮交给 Obsidian 自己那个：自绘一个只会和它并排出现两个 ✕
		const list = el.createDiv({ cls: "cms-log-list" });
		const draw = (e: ChangelogEntry) => {
			const box = list.createEl("section", { cls: "cms-log-entry" });
			if (e.version === cur) box.addClass("is-current");
			const h = box.createDiv({ cls: "cms-log-entry-head" });
			h.createSpan({ cls: "cms-log-tag", text: "v" + e.version });
			if (e.date) h.createSpan({ cls: "cms-log-date", text: e.date });
			if (e.version === cur) h.createSpan({ cls: "cms-log-badge", text: "当前" });
			else if (isNewerVersion(e.version, cur)) h.createSpan({ cls: "cms-log-badge is-new", text: "新版" });
			const ul = box.createEl("ul", { cls: "cms-log-items" });
			for (const it of e.items) ul.createEl("li", { text: it });
			if (e.fixes?.length) {
				box.createDiv({ cls: "cms-log-sub", text: "修复" });
				const fu = box.createEl("ul", { cls: "cms-log-items is-fix" });
				for (const it of e.fixes) fu.createEl("li", { text: it });
			}
		};

		const all = this.plugin.changelogEntries();
		for (const e of all) draw(e);

		list.scrollTop = 0;
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* 测试用：导出弹窗，方便脱离 Obsidian 跑一遍渲染 */
export {
	ConflictListModal,
	ConflictCompareModal,
	ConflictResolveModal,
	DeletedModal,
	DeviceTokenModal,
	ChangelogModal,
	BaselineOrphanModal,
	parseConflictHunks,
};
export {
	queueSyncRequest,
	queuedRerunArgs,
	collectBaselineOrphans,
	applyBaselineDecisionState,
	folderDirtyAfterDelete,
	shouldIgnoreNoteEvent,
	mergeInferredDeletes,
	candidateInferredDeletes,
	shouldRunFull,
	isLightSyncTrigger,
	nextFullBackoffMs,
	isSoftWatchHttpStatus,
	isSoftWatchError,
	PATH_STATUS_BATCH,
	PATH_STATUS_ENDPOINT,
	parsePathStatusResponse,
	pathStatusFromManifest,
	folderShouldSkipDelete,
	EMPTY_QUEUED_SYNC,
} from "./sync-logic";

