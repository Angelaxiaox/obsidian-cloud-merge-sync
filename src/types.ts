/* ---------------------------- 配置 ---------------------------- */

export interface SyncSettings {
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

export type UpdateMode = "auto" | "notify" | "off";
export type ConflictPolicy = "manual" | "local" | "remote" | "newer";

export const DEFAULTS: SyncSettings = {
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

export interface FileRec {
	hash: string;
	mtime: number;
	/** 文件字节数，用于外部改名时按大小粗筛；老记录可能没有 */
	size?: number;
	/** 1.1.0：最近一次和服务器确认同步的本地时间（只存 data.json，不上传） */
	syncedAt?: number;
}

/** 类型化的待删意图：文件/目录分开，增量轮不扫全树也能正确处理 */
export type PendingDelete = { path: string; kind: "file" | "folder" };

/**
 * sync-queue.json：只放新增的调度字段（D4）。
 * dirtyDeleted/renames/pendingPull 仍只存 data.json，回滚到旧版本不丢队列。
 */
export interface SyncQueue {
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

export interface Persisted {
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
export interface ConflictRec {
	path: string;
	oursHash: string; // 服务端当时那一版
	theirsHash: string; // 本地推上去的那一版
	ts: number;
	conflictPath?: string;
}

/* -------------------------- 编解码工具 -------------------------- */

export function abToB64(buf: ArrayBuffer): string {
	const bytes = new Uint8Array(buf);
	let bin = "";
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as any);
	}
	return btoa(bin);
}

export function b64ToAb(b64: string): ArrayBuffer {
	const bin = atob(b64);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return bytes.buffer;
}

/** 用 WebCrypto 算 SHA-256；环境不支持时返回空串，调用方跳过校验而不是报错 */
export async function sha256Hex(buf: ArrayBuffer | Uint8Array): Promise<string> {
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
export function isLikelyText(bytes: Uint8Array): boolean {
	const n = Math.min(bytes.length, 8192);
	for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
	return true;
}

/** 服务端会把合法 UTF-8 文本的 BOM/CRLF 归一化；客户端比较时用同一套规则，否则换行差异会被当成修改 */
export async function hashForCompare(path: string, buf: ArrayBuffer | Uint8Array): Promise<string> {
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
export interface ConflictHunk {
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
export function parseConflictHunks(text: string): ConflictHunk[] {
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
export const BIG_THRESHOLD = 4 * 1024 * 1024;
export const CHUNK_SIZE = 1024 * 1024;
/** 首次同步「先小后大」的分界：小于这个的先拉，用户能马上开始看笔记 */
export const SMALL_FILE = 256 * 1024;
/** 这一轮同步被新一轮接管时的内部信号 */
export const SUPERSEDED = "__superseded__";
/** 插件发布在 GitHub：服务器没放新包时，用它兜底检查更新 */
export const GITHUB_REPO = "Angelaxiaox/obsidian-cloud-merge-sync";
export const GITHUB_DL_LATEST = `https://github.com/${GITHUB_REPO}/releases/latest/download`;

export function sleep(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
}

/** 生成一个稳定的设备标识；没有 randomUUID 的老环境用时间 + 随机数兜底 */
export function makeDeviceId(): string {
	const g: any = globalThis as any;
	try {
		if (g.crypto?.randomUUID) return String(g.crypto.randomUUID());
	} catch {
		/* 忽略 */
	}
	return "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** a/b/c = 3；目录删除要先子后父，按深度倒序 */
export function pathDepth(p: string): number {
	return p.split("/").filter(Boolean).length;
}

/** a 比 b 新返回 true */
export function isNewerVersion(a: string, b: string): boolean {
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

export interface SyncLogEntry {
	ts: number;
	push: number;
	pull: number;
	del: number;
	conflict: number;
	rev: number;
	ok: boolean;
	msg?: string;
}

