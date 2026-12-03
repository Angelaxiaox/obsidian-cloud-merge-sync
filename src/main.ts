import { Plugin, PluginSettingTab, Setting, Notice, TFile, TFolder, Modal, requestUrl } from "obsidian";import { CHANGELOG, ChangelogEntry } from "./changelog";

/* ---------------------------- 配置 ---------------------------- */

interface SyncSettings {
	serverUrl: string;
	token: string;
	vaultId: string;
	deviceName: string;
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
	excluded: string;
	lastRev: number;
	lastSync: number;
}

type UpdateMode = "auto" | "notify" | "off";
type ConflictPolicy = "manual" | "local" | "remote" | "newer";

/** 插件目录里同名/同 id 的安装副本 */
interface DupInfo {
	dir: string;
	id: string;
	version: string;
	disabled: boolean;
	self: boolean;
	sameId: boolean;
}

const DEFAULTS: SyncSettings = {
	serverUrl: "",
	token: "",
	vaultId: "main",
	deviceName: "device",
	autoSyncMinutes: 5,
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
	excluded: ".obsidian, .trash, node_modules",
	lastRev: 0,
	lastSync: 0,
};

interface FileRec {
	hash: string;
	mtime: number;
	/** 文件字节数，用于外部改名时按大小粗筛；老记录可能没有 */
	size?: number;
}

interface Persisted {
	settings: SyncSettings;
	files: Record<string, FileRec>;
	conflicts?: ConflictRec[];
	/** 最近 50 条同步记录，落盘后重启还能看 */
	logs?: SyncLogEntry[];
	/** 已同步的空目录，键是路径 */
	folders?: Record<string, true>;
}

/** 一次冲突的两份原文，用于并排对比和整份取舍 */
interface ConflictRec {
	path: string;
	oursHash: string; // 服务端当时那一版
	theirsHash: string; // 我推上去的那一版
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
async function sha256Hex(buf: ArrayBuffer): Promise<string> {
	try {
		const subtle = (globalThis as any).crypto?.subtle;
		if (!subtle) return "";
		const d = await subtle.digest("SHA-256", buf);
		return Array.from(new Uint8Array(d))
			.map((b) => b.toString(16).padStart(2, "0"))
			.join("");
	} catch {
		return "";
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

/** 按行解析 <<<<<<< / ||||||| / ======= / >>>>>>>；解析不了就原样留着 */
function parseConflictHunks(text: string): ConflictHunk[] {
	const lines = text.split("\n");
	const out: ConflictHunk[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (!lines[i].startsWith("<<<<<<<")) continue;
		let baseAt = -1;
		let sepAt = -1;
		let endAt = -1;
		for (let j = i + 1; j < lines.length; j++) {
			if (baseAt < 0 && sepAt < 0 && lines[j].startsWith("|||||||")) {
				baseAt = j;
				continue;
			}
			if (sepAt < 0 && lines[j].startsWith("=======")) {
				sepAt = j;
				continue;
			}
			if (sepAt >= 0 && lines[j].startsWith(">>>>>>>")) {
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

function sleep(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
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
	private renames: { from: string; to: string }[] = [];
	private editTimer: number | null = null;
	/** 同步中又被要求同步一次：结束后自动再跑一轮 */
	private pendingSync = false;
	/** 正在把远端内容写回本地时，忽略自己触发的事件 */
	private suppressEventsUntil = 0;
	private conflictNoticeAt: Record<string, number> = {};
	private watchStopped = true;
	private watchGen = 0;
	private watchTimer: number | null = null;

	async onload() {
		const data: Partial<Persisted> = (await this.loadData()) ?? {};
		this.settings = { ...DEFAULTS, ...(data.settings ?? {}) };
		this.files = data.files ?? {};
		this.conflicts = data.conflicts ?? [];
		this.logs = data.logs ?? [];
		this.folders = data.folders ?? {};
		// 内存里的 manifest 可能是热更新前的旧版本，读一眼磁盘上的
		void this.readDiskVersion();
		// 之前反复重载可能留下同名副本，启动后悄悄清一次（只改名停用，不删文件）
		globalThis.setTimeout(() => {
			void this.disableDuplicateInstalls().then((n) => {
				if (n > 0) new Notice(`已停用 ${n} 份重复安装的同名插件，可在设置里删除，重启后列表就干净了`, 10000);
			});
		}, 4000);

		this.statusEl = this.addStatusBarItem();
		this.setStatus(this.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");

		this.ribbonEl = this.addRibbonIcon("refresh-cw", "云同步：立即同步", () => this.sync(true));

		this.addCommand({
			id: "cloud-merge-sync-now",
			name: "立即同步",
			callback: () => this.sync(true),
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
			id: "cloud-merge-diagnostics",
			name: "复制诊断信息",
			callback: () => void this.copyDiagnostics(),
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
			callback: () => void this.checkUpdate(false),
		});

		this.addCommand({
			id: "cloud-merge-dedupe",
			name: "清理重复安装的插件副本",
			callback: () => void this.openDuplicateCleanup(),
		});

		this.addSettingTab(new SyncSettingTab(this.app, this));

		// 切回窗口/前台就同步一次 —— 观感上接近实时，且不依赖长连接
		if (typeof window !== "undefined") {
			this.registerDomEvent(window, "focus", () => this.resumeFromBackground());
			this.registerDomEvent(window, "online", () => {
				if (this.settings.autoRetry && !this.syncing) void this.sync(false);
			});
		}
		if (typeof document !== "undefined") {
			this.registerDomEvent(document, "visibilitychange", () => {
				if (!document.hidden) this.resumeFromBackground();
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
			if (this.settings.serverUrl) void this.sync(false);
			this.restartTimer();
			this.startWatch();
			// 启动后 10 秒查一次更新，之后每 6 小时一次
			globalThis.setTimeout(() => void this.checkUpdate(true), 10000);
			this.registerInterval(globalThis.setInterval(() => void this.checkUpdate(true), 6 * 3600 * 1000));
		});
	}

	onunload() {
		document.body.classList.remove("cms-settings-open");
		this.stopTimer();
		this.stopWatch();
		if (this.editTimer !== null) globalThis.clearTimeout(this.editTimer);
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
		});
		watch("delete", (f: any) => {
			if (f?.path) this.noteDeleted(f.path);
		});
		watch("rename", (f: any, oldPath: string) => {
			if (f instanceof TFile) this.noteRename(f.path, oldPath);
		});
	}

	private isSelfEvent(): boolean {
		return Date.now() < this.suppressEventsUntil;
	}

	/** 远端写盘会触发 modify/create，别把它当成用户编辑 */
	private beginRemoteWrite(): void {
		this.suppressEventsUntil = Date.now() + 1500;
	}

	private noteChange(path: string): void {
		if (this.isSelfEvent() || this.isExcluded(path)) return;
		this.dirty.add(path);
		this.scheduleEditSync();
	}

	private noteDeleted(path: string): void {
		if (this.isSelfEvent()) return;
		this.dirtyDeleted.add(path);
		this.dirty.delete(path);
		this.scheduleEditSync();
	}

	private noteRename(to: string, from: string): void {
		if (this.isSelfEvent()) return;
		this.renames.push({ from, to });
		this.dirty.add(to);
		// 改名接口失败时还要靠普通的“建新 + 删旧”兜底，所以旧路径先记着
		this.dirtyDeleted.add(from);
		this.scheduleEditSync();
	}

	private scheduleEditSync(): void {
		if (!this.settings.syncOnEdit || !this.settings.serverUrl) return;
		if (this.editTimer !== null) globalThis.clearTimeout(this.editTimer);
		this.editTimer = globalThis.setTimeout(() => {
			this.editTimer = null;
			void this.sync(false, true);
		}, 4000);
	}

	/* -------------------------- 定时器 -------------------------- */

	private timer: number | null = null;

	restartTimer() {
		this.stopTimer();
		if (this.settings.paused) return;
		const mins = Number(this.settings.autoSyncMinutes);
		if (!mins || mins <= 0) return;
		this.timer = globalThis.setInterval(() => {
			if (!this.syncing) void this.sync(false);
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
				if (res.status === 200 && res.json?.changed) {
					changed = true;
					if (this.syncing) this.pendingSync = true;
					else await this.sync(false);
				} else if (res.status === 401 || res.status === 403) {
					// 令牌被吊销/填错：长轮询没有意义，停掉，等用户改设置
					this.stopWatch();
					return;
				} else if (res.status >= 400) {
					await sleep(10000);
					continue;
				}
			} catch (e) {
				// 网络断开/服务端重启：等 10 秒再挂，不要刷屏
				if (!alive()) return;
				await sleep(10000);
				continue;
			}
			if (!alive()) return;
			// 变化处理完/超时返回后稍等一下，避免服务端出错时打成死循环
			await sleep(changed ? 800 : 1200);
		}
	}

	/* --------------------------- 请求 --------------------------- */

	private url(p: string): string {
		return this.settings.serverUrl.replace(/\/+$/, "") + p;
	}

	private headers(): Record<string, string> {
		const h: Record<string, string> = {};
		if (this.settings.token) h["X-Sync-Token"] = this.settings.token;
		return h;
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

	/** 网络抖动重试 3 次；4xx 是逻辑错误，重试没意义，直接抛 */
	private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
		let last: any = null;
		for (let i = 0; i < 3; i++) {
			try {
				return await fn();
			} catch (e: any) {
				last = e;
				const m = /HTTP (\d{3})/.exec(String(e?.message ?? e));
				if (m && Number(m[1]) < 500) throw e;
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
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status} ${res.text ?? ""}`);
			return res.json;
		});
	}

	private async getJson(p: string, timeoutMs = 30000): Promise<any> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return res.json;
		});
	}

	private async getBin(p: string, timeoutMs = 120000): Promise<ArrayBuffer> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return res.arrayBuffer;
		});
	}

	private async getText(p: string, timeoutMs = 60000): Promise<string> {
		return this.withRetry(async () => {
			const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
			if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
			return String(res.text ?? "");
		});
	}

	/* --------------------------- 同步 --------------------------- */

	stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0 };

	/** 当前同步进度：阶段、已完成/总数、已完成字节/总字节 */
	progress = { phase: "" as "" | "push" | "pull", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
	private lastPaint = 0;
	private progressNotice: any = null;

	private fmtBytes(n: number): string {
		if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
		if (n >= 1024) return Math.round(n / 1024) + "KB";
		return Math.max(0, Math.round(n)) + "B";
	}

	/** 「同步中 · 下载 已完成 1234 / 未完成 614 · 7.2MB/94.6MB」 */
	progressText(): string {
		const p = this.progress;
		if (!p.phase) return "";
		const label = p.phase === "push" ? "上传" : "下载";
		const left = Math.max(0, p.total - p.done);
		return (
			`同步中 · ${label} 已完成 ${p.done} / 未完成 ${left}` +
			` · ${this.fmtBytes(p.bytesDone)}/${this.fmtBytes(p.bytesTotal)}`
		);
	}

	/** 状态栏和手动同步的浮窗一起刷新，200ms 节流，避免刷屏拖慢同步 */
	private paint(force = false): void {
		if (!this.progress.phase) return;
		const now = Date.now();
		if (!force && now - this.lastPaint < 200) return;
		this.lastPaint = now;
		const text = this.progressText();
		this.setStatus("云同步 · " + text);
		try {
			this.progressNotice?.noticeEl?.setText?.(text);
		} catch {
			/* 浮窗在手机上可能拿不到 DOM，忽略 */
		}
	}

	private setStatus(text: string): void {
		try {
			this.statusEl?.setText(text);
		} catch {
			/* 状态栏不可用就算了 */
		}
		// 手机端没有状态栏，丝带图标的提示和呼吸灯就是唯一可见的进度
		try {
			this.ribbonEl?.setAttribute?.("aria-label", text);
			this.ribbonEl?.setAttribute?.("title", text);
			if (text.includes("同步中")) this.ribbonEl?.addClass?.("cms-ribbon-busy");
			else this.ribbonEl?.removeClass?.("cms-ribbon-busy");
		} catch {
			/* 忽略 */
		}
	}

	async sync(manual: boolean, incremental = false): Promise<void> {
		if (this.settings.paused && !manual) return;
		if (this.syncing) {
			this.pendingSync = true;
			if (manual) new Notice("正在同步中，完成后再跑一轮");
			return;
		}
		if (!this.settings.serverUrl) {
			if (manual) new Notice("先到插件设置里填服务器地址");
			return;
		}
		this.syncing = true;
		this.lastTick = Date.now();
		this.clearRetry();
		const token = ++this.runToken;
		this.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0 };
		this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
		this.setStatus("云同步 · 同步中…");
		const notice = manual ? new Notice("云同步中…", 0) : null;
		this.progressNotice = manual ? notice : null;
		let ok = false;
		try {
			// 首次同步必须先拉一遍建立基线，否则每个文件都会因为 base 为空被当成并发新建，
			// 服务端会给你刷出一堆冲突副本
			if (this.settings.lastRev === 0) {
				// 首次同步必须先完整拉到基线。拉取有任何一个文件失败都不能继续上传：
				// 手机端文件索引没加载完时，继续上传会把“本地没看到”误判成“用户删了”，
				// 从而把云端文件批量删掉。
				const pulled = await this.pullChanges();
				if (!pulled) {
					throw new Error("首次同步拉取未完成，已中止上传，避免把云端文件误判为本地删除；稍后会自动重试");
				}
				await this.pushChanges(false);
				// 首轮是“先拉基线再推”，推完必须再拉一次把 lastRev 前移，
				// 否则下一轮仍会被当成首次同步，先拉旧清单把刚改名的旧路径又建回来。
				await this.pullChanges();
			} else {
				await this.pushChanges(incremental);
				await this.pullChanges();
			}
			this.settings.lastSync = Date.now();
			await this.persist();
			this.failCount = 0;
			ok = true;
			const s = this.stats;
			let msg =
				`上传 ${s.push}｜下载 ${s.pull}｜删除 ${s.del}` +
				(s.dirs ? `｜目录 ${s.dirs}` : "") +
				(s.conflict ? `｜冲突 ${s.conflict}` : "") +
				(s.moved ? `｜重命名 ${s.moved}` : "") +
				(s.skipped ? `｜跳过 ${s.skipped}` : "") +
				(s.failed ? `｜失败 ${s.failed}` : "");
			this.recordLog(s.failed === 0, msg);
			this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
			this.setStatus(
				s.failed
					? `云同步 · 部分完成，${s.failed} 个失败`
					: s.conflict
					? `云同步 · 冲突 ${s.conflict}`
					: `云同步 · ${new Date().toLocaleTimeString().slice(0, 5)}`
			);
			if (manual || s.conflict || s.failed || s.push + s.pull + s.del + s.dirs > 0) {
				if (s.failed) msg += "；失败的文件下次同步会自动重试";
				new Notice(msg, s.conflict || s.failed ? 8000 : 4000);
			}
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
			this.setStatus("云同步 · 失败");
			const wait = this.nextRetryDelay(msg);
			if (wait > 0) {
				new Notice(`同步中断：${msg}；${Math.round(wait / 1000)} 秒后自动续传`, 8000);
			} else {
				new Notice("同步失败：" + msg, 10000);
			}
		} finally {
			if (token === this.runToken) {
				this.syncing = false;
				this.progressNotice = null;
				notice?.hide();
				// 同步过程中又有新改动 / 又被点了一次：结束后补一轮增量，不丢。
				// 有失败文件时不要自动重排，否则一个坏文件会变成死循环。
				if (
					this.pendingSync ||
					(ok && this.stats.failed === 0 && (this.dirty.size || this.dirtyDeleted.size || this.renames.length))
				) {
					this.pendingSync = false;
					globalThis.setTimeout(() => void this.sync(false, true), 600);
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

	/** 返回重试等待毫秒数；0 表示不重试（配置错或已放弃） */
	private nextRetryDelay(msg: string): number {
		if (!this.settings.autoRetry) return 0;
		// 批量删除保护是“等用户确认”的终止态，自动重试只会反复弹窗。
		if (msg.includes("安全检查：")) return 0;
		// 4xx 是配置/权限问题，重试只会一直错
		const m = /HTTP (\d{3})/.exec(msg);
		if (m && Number(m[1]) < 500) return 0;
		if (this.failCount >= 8) return 0;
		const delay = Math.min(30000, 3000 * Math.pow(2, this.failCount));
		this.failCount++;
		this.clearRetry();
		this.setStatus(`云同步 · ${Math.round(delay / 1000)} 秒后重试`);
		this.retryTimer = globalThis.setTimeout(() => {
			this.retryTimer = null;
			void this.sync(false);
		}, delay);
		return delay;
	}

	/** 从后台回来时，判断上次是不是“假死”，是就强行解锁 */
	resumeFromBackground(): void {
		if (this.syncing && Date.now() - this.lastTick > 90000) {
			this.syncing = false;
			this.setStatus("云同步 · 连接已断开，准备续传");
		}
		if (this.retryTimer !== null) {
			this.clearRetry();
			if (!this.syncing) void this.sync(false);
			return;
		}
		if (this.settings.syncOnFocus && !this.syncing) void this.sync(false);
	}

	/* ------------------------ 自动热更新 ------------------------ */

	private updateBusy = false;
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

	/**
	 * 反复自动重载会在插件目录里留下同名副本，Obsidian 会把它们当成多个插件列出来。
	 * 把多余副本的 manifest.json 改名停用（可逆，文件不动），返回处理了几个。
	 * manifest.dir 在移动端可能是空的，这时按 configDir 推 plugins 目录，仍然能扫。
	 */
	async disableDuplicateInstalls(): Promise<number> {
		const own = (this.manifest.dir || "").replace(/\/+$/, "");
		if (!own) return 0; // 不知道自己在哪时自动改名太冒险，留给设置页的手动清理
		const adapter: any = this.app.vault.adapter;
		let n = 0;
		for (const d of await this.scanDuplicates()) {
			if (!d.sameId || d.self || d.disabled) continue;
			try {
				await adapter.rename(`${d.dir}/manifest.json`, `${d.dir}/manifest.json.disabled`);
				n++;
			} catch {
				/* 单个目录失败不影响其它 */
			}
		}
		return n;
	}

	/** 插件目录的父目录 .../plugins */
	pluginsRoot(): string {
		const own = (this.manifest.dir || "").replace(/\/+$/, "");
		const m = own.match(/\/plugins\/[^/]+$/);
		if (m) return own.slice(0, own.length - m[0].length) + "/plugins";
		const cfg = (this.app.vault as any).configDir || ".obsidian";
		return `${cfg}/plugins`;
	}

	/** 扫出插件目录里所有同名或同 id 的安装（含已停用、含自己） */
	async scanDuplicates(): Promise<DupInfo[]> {
		const adapter: any = this.app.vault.adapter;
		let folders: string[] = [];
		try {
			folders = (await adapter.list(this.pluginsRoot())).folders ?? [];
		} catch {
			return [];
		}
		const self = this.pluginDir();
		const out: DupInfo[] = [];
		for (const f of folders) {
			const dir = f.replace(/\/+$/, "");
			let raw: string | null = null;
			let disabled = false;
			try {
				raw = await adapter.read(`${dir}/manifest.json`);
			} catch {
				try {
					raw = await adapter.read(`${dir}/manifest.json.disabled`);
					disabled = true;
				} catch {
					continue; // 既没有 manifest 也没有停用标记，不是插件目录
				}
			}
			let man: any = null;
			try {
				man = JSON.parse(raw ?? "");
			} catch {
				continue;
			}
			const id = String(man?.id ?? "");
			const sameId = id === this.manifest.id;
			const sameName = String(man?.name ?? "") === this.manifest.name;
			if (!sameId && !sameName) continue;
			out.push({
				dir,
				id,
				version: String(man?.version ?? "?"),
				disabled,
				self: dir === self,
				sameId,
			});
		}
		return out;
	}

	/** 删掉一个副本目录（当前正在跑的那份不给删） */
	async removeDuplicateDir(dir: string): Promise<boolean> {
		if (dir === this.pluginDir() || !dir.startsWith(this.pluginsRoot() + "/")) return false;
		try {
			await (this.app.vault.adapter as any).rmdir(dir, true);
			return true;
		} catch {
			return false;
		}
	}

	async openDuplicateCleanup(): Promise<void> {
		const dups = await this.scanDuplicates();
		new DuplicateModal(this, dups).open();
	}

	/** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
	updateMode(): UpdateMode {
		if (this.settings.updateMode === "auto" || this.settings.updateMode === "notify" || this.settings.updateMode === "off") {
			return this.settings.updateMode;
		}
		return this.settings.autoUpdate === false ? "off" : "auto";
	}

	/** 从自己的服务器拿新版本，不依赖 GitHub（国内直连经常不通） */
	async checkUpdate(silent: boolean): Promise<void> {
		if (this.updateMode() === "off" || this.updateBusy || !this.settings.serverUrl) return;
		// 一分钟内重复触发（启动检查 + 手动点击）只算一次，避免两轮下载叠在一起
		if (silent && Date.now() - this.lastCheckAt < 60000) return;
		this.lastCheckAt = Date.now();
		// 同步途中不折腾，等一分钟再来
		if (this.syncing) {
			globalThis.setTimeout(() => void this.checkUpdate(silent), 60000);
			return;
		}
		this.updateBusy = true;
		try {
			const info = await this.getJson("/v1/plugin/latest");
			const remote = String(info?.version ?? "");
			if (remote) {
				this.latestRemote = { version: remote, checkedAt: Date.now() };
				this.remoteNotes = Array.isArray(info?.notes) ? info.notes.map((x: any) => String(x)) : [];
			}
			const cur = await this.readDiskVersion();
			// 已经落盘过的版本就不再下载。热更新后内存里的 manifest 版本没变，
			// 只比对 manifest 会造成"下完又发现有新版"的死循环。
			const done = this.settings.installedVersion ?? "";
			const baseline = isNewerVersion(done, cur) ? done : cur;
			if (!remote || !isNewerVersion(remote, baseline)) {
				if (!silent) new Notice(`已是最新版本 ${cur}`);
				return;
			}
			if (this.updateMode() === "notify") {
				new Notice(`发现新版本 ${remote}，可在设置里手动更新`, 8000);
				return;
			}

			// 新版本要求的 Obsidian 比当前还高：装上去重启就加载不了，宁可不更新
			const needApp = String(info?.manifest?.minAppVersion ?? "");
			const haveApp = String((this.app as any).appVersion ?? "");
			if (needApp && haveApp && isNewerVersion(needApp, haveApp)) {
				new Notice(`新版本需要 Obsidian ${needApp}，当前是 ${haveApp}，已跳过`, 10000);
				return;
			}

			// 全程只用一条提示，避免一次更新弹四五个浮窗
			const n = new Notice(`正在更新到 ${remote}…`, 0);
			const expected = String(info?.sha256 ?? "");
			const expectSize = Number(info?.size ?? 0);
			const buf = await this.getBin("/v1/plugin/main.js", 180000);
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
			await adapter.write(
				`${dir}/manifest.json`,
				JSON.stringify(info.manifest ?? { ...this.manifest, version: remote }, null, "\t")
			);
			// 样式表一起更新，否则手机端排版还是旧样式
			try {
				const css = await this.getText("/v1/plugin/styles.css");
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
			n.hide();
			new Notice(`插件已更新到 ${remote}，重启 Obsidian 后生效`, 10000);
		} catch (e: any) {
			if (!silent) new Notice("检查更新失败：" + (e?.message ?? e), 6000);
		} finally {
			this.updateBusy = false;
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
		// 排除项变了就从头对一遍清单，否则被跳过的文件永远补不回来
		this.settings.lastRev = 0;
		await this.persist();
	}

	isExcluded(p: string): boolean {
		return this.getExcludeList().some((x) => p === x || p.startsWith(x + "/"));
	}

	private async mtimeOf(path: string): Promise<number> {
		const st = await this.app.vault.adapter.stat(path);
		return st ? st.mtime : Date.now();
	}

	/* ---------- 上传：只送改动，服务端负责合并 ---------- */

	/* ---------- 大文件分块上传 ---------- */

	private async uploadChunked(
		f: TFile,
		rec: any,
		size: number,
		readChunk: (start: number, end: number) => Promise<ArrayBuffer>
	): Promise<any> {
		const init = await this.post("/v1/upload/init", {
			vault: this.settings.vaultId,
			path: f.path,
			device: this.settings.deviceName,
			base: rec ? rec.hash : "",
			size,
			mtime: Math.round(f.stat.mtime),
		});
		const id: string = init.upload_id;
		let offset: number = init.offset || 0;
		if (init.resumed && offset > 0) {
			this.setStatus(`云同步 · 续传 ${f.name} ${Math.floor((offset / size) * 100)}%`);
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
					// 服务端已收到的偏移和本地不一致（多半是上次断在半路），对齐后重传
					offset = Number(res.json?.offset ?? offset);
					break;
				}
				if (res.status < 400) {
					offset = Number(res.json.offset);
					break;
				}
				if (++attempt >= 3) {
					throw new Error(`分块上传失败（HTTP ${res.status}），已传 ${offset}/${size}，下次同步会续传`);
				}
				await sleep(1000 * attempt);
			}
			this.setStatus(`云同步 · ${f.name} ${Math.floor((offset / size) * 100)}%`);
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

	private async applyPushResult(f: TFile, res: any): Promise<void> {
		this.stats.push++;
		if (res.status === "moved" && res.moved_from) {
			this.stats.moved++;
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
				const remoteMs = Number(res.mtime ?? 0) * 1000;
				decision = localMs > remoteMs ? "local" : "remote";
			}
			if (decision !== "manual") {
				const chosen = decision === "local" ? res.theirs_hash : res.hash;
				if (chosen) {
					try {
						await this.post("/v1/resolve", {
							vault: this.settings.vaultId,
							path: f.path,
							device: this.settings.deviceName,
							hash: chosen,
							conflict_path: res.conflict_path,
						});
						if (decision === "remote") {
							if (res.content_b64) {
								this.beginRemoteWrite();
								await this.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
							} else {
								const b = await this.fetchBlob(res.hash);
								this.beginRemoteWrite();
								await this.app.vault.modifyBinary(f, b);
							}
						}
						this.files[f.path] = {
							hash: chosen,
							mtime: decision === "local" ? Number(f.stat?.mtime ?? Date.now()) : await this.mtimeOf(f.path),
							size: Number(f.stat?.size ?? 0),
						};
						new Notice(`「${f.path}」冲突已按${decision === "local" ? "本地" : "服务端"}版本自动解决`);
						return;
					} catch (e) {
						// 自动裁决失败就退回手工，不丢内容
						console.warn("云同步：自动解决冲突失败", e);
					}
				}
			}
			new Notice(`「${f.path}」两边都改了，已保留副本：${res.conflict_path}`, 10000);
			if (res.ours_hash) {
				this.conflicts = this.conflicts.filter((c) => c.path !== f.path);
				this.conflicts.push({
					path: f.path,
					oursHash: res.ours_hash,
					theirsHash: res.theirs_hash ?? "",
					ts: Date.now(),
					conflictPath: res.conflict_path,
				});
				if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
			}
		}

		let mtime = (f as any).stat?.mtime ?? Date.now();
		if (res.content_b64) {
			// 服务端合并结果比本地新：以服务端为准写回本地
			this.beginRemoteWrite();
			await this.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
			mtime = await this.mtimeOf(f.path);
		}
		this.files[f.path] = { hash: res.hash, mtime, size: Number(f.stat?.size ?? 0) };
	}

	/** 4xx 里有些是单文件问题：跳过它继续传，不要让整轮同步陪葬 */
	private isFatal(e: any): boolean {
		const raw = String(e?.message ?? e);
		if (this.isMissingFileError(e)) return false;
		const m = /HTTP (\d{3})/.exec(raw);
		if (!m) return true; // 网络错误/超时：整轮停下来重试更稳
		const code = Number(m[1]);
		if (code === 401 || code === 403 || code === 429) return true;
		if (code >= 500) return true; // 507 磁盘满也走这里
		return false;
	}

	/** Obsidian/iOS 在文件被回收、iCloud 未下载完时抛出的“不存在”类错误 */
	private isMissingFileError(e: any): boolean {
		return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
			String(e?.message ?? e)
		);
	}

	private noteFailure(path: string, e: any): void {
		this.stats.failed++;
		console.warn("[cloud-merge-sync] 单文件失败:", path, e);
	}

	private bulkDeleteHeaders(): Record<string, string> {
		return this.settings.allowBulkDelete ? { "X-Bulk-Delete-Confirm": "1" } : {};
	}

	/**
	 * 批量删除保护。手机端 Obsidian 刚更新/刚启动时，vault 的文件索引可能还没加载完，
	 * 这时全量扫描会看到“0 个或明显变少的文件”，旧逻辑会把它们当成用户删除并推到云端。
	 * 这里在发出任何 delete 之前做一次比例检查；确认要批量删除的人可以临时打开设置里的开关。
	 */
	private assertDeleteSafety(localFiles: number, fileDeletes: string[], folderDeletes: string[] = []): void {
		if (this.settings.allowBulkDelete) return;
		const tracked = Object.keys(this.files).length;
		const trackedFolders = Object.keys(this.folders).length;
		const totalDeletes = fileDeletes.length + folderDeletes.length;
		const fail = (detail: string) => {
			throw new Error(
				`安全检查：${detail}，已中止本轮同步，未删除任何云端文件。` +
					`请确认 Obsidian 已完成加载；如确实要批量删除，请在插件设置里临时打开「允许批量删除（危险）」。`
			);
		};

		if (tracked >= 30 && localFiles === 0 && fileDeletes.length > 0) {
			fail(`本地扫描到 0 个文件，但跟踪记录里还有 ${tracked} 个，疑似 vault 索引尚未加载`);
		}
		if (tracked >= 200 && fileDeletes.length >= 50 && localFiles < tracked) {
			fail(
				`本轮要删除 ${fileDeletes.length} 个云端文件，而本地只扫描到 ${localFiles} 个（跟踪 ${tracked} 个），` +
					`疑似文件索引不完整`
			);
		}
		if (tracked >= 50) {
			const ratio = fileDeletes.length / tracked;
			if (fileDeletes.length >= 20 && (ratio >= 0.2 || localFiles < tracked * 0.6)) {
				fail(
					`本轮要删除 ${fileDeletes.length} 个云端文件（占跟踪文件 ${Math.round(ratio * 100)}%），` +
						`本地只扫描到 ${localFiles} 个`
				);
			}
			if (totalDeletes >= 30 && totalDeletes / tracked >= 0.25) {
				fail(`本轮要删除 ${totalDeletes} 个云端条目（文件+目录），占跟踪文件 ${Math.round((totalDeletes / tracked) * 100)}%`);
			}
		}
		if (trackedFolders >= 20) {
			const ratio = folderDeletes.length / trackedFolders;
			if (folderDeletes.length >= 10 && ratio >= 0.2) {
				fail(`本轮要删除 ${folderDeletes.length} 个云端目录（占跟踪目录 ${Math.round(ratio * 100)}%）`);
			}
		}
	}

	/** 同步空目录：服务端只存文件时，新建仓库后空文件夹会消失 */
	private async pushFolders(incremental: boolean): Promise<void> {
		if (incremental) return; // 增量轮不做全量目录扫描，留给定时/手动轮
		const vault: any = this.app.vault;
		const all: any[] = typeof vault.getAllLoadedFiles === "function" ? vault.getAllLoadedFiles() : [];
		const present = new Set<string>();
		for (const f of all) {
			// 真机里是 TFolder；测试桩跨模块时 instanceof 会失效，用 children 兜底
			if (!(f instanceof TFolder) && !Array.isArray((f as any).children)) continue;
			const p = String(f.path ?? "");
			if (!p || p === "/" || this.isExcluded(p)) continue;
			present.add(p);
		}
		for (const p of present) {
			if (this.folders[p]) continue;
			try {
				await this.post("/v1/folder", {
					vault: this.settings.vaultId,
					path: p,
					device: this.settings.deviceName,
				});
				this.folders[p] = true;
				this.stats.dirs++;
			} catch (e) {
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
		const folderDeletes = Object.keys(this.folders).filter((p) => !present.has(p) && !this.isExcluded(p));
		this.assertDeleteSafety(all.length, [], folderDeletes);
		for (const p of folderDeletes) {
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
				this.stats.dirs++;
			} catch (e) {
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
		}
	}

	/** 先把改名前后的对应关系告诉服务端，历史才不会在新路径上从零开始 */
	private async pushRenames(): Promise<void> {
		if (!this.renames.length) return;
		const left: { from: string; to: string }[] = [];
		for (const r of this.renames) {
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
							this.dirty.delete(np);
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
					this.dirty.delete(r.to);
					this.dirtyDeleted.delete(r.from);
					this.stats.moved++;
				} else {
					// 服务端没有旧路径（比如新文件刚改名）：退回普通的建新+删旧
					left.push(r);
				}
			} catch (e) {
				if (this.isFatal(e)) throw e;
				left.push(r);
			}
		}
		this.renames = left;
	}

	/** 全量轮里识别外部改名：旧路径已消失、新路径内容哈希相同，就走服务端 rename 迁移历史。 */
	private async detectExternalMoves(
		all: TFile[],
		deletes: string[]
	): Promise<{ deletes: Set<string>; news: Set<string> }> {
		const out = { deletes: new Set<string>(), news: new Set<string>() };
		const candidates = Array.from(new Set(deletes));
		for (const f of all) {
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

	private async pushChanges(incremental: boolean): Promise<void> {
		const token = this.runToken;
		await this.pushRenames();
		await this.pushFolders(incremental);

		const all: TFile[] = this.app.vault.getFiles();
		const seen = new Set<string>();
		const maxBytes = Math.max(0, Number(this.settings.maxFileMB ?? 0)) * 1024 * 1024;

		// 先算出这一轮真正要传的东西：进度按它算，跳过的不掺水
		let todo: TFile[] = [];
		for (const f of all) {
			if (this.isExcluded(f.path)) continue;
			seen.add(f.path);
			if (incremental && !this.dirty.has(f.path)) continue;
			const rec = this.files[f.path];
			if (rec && Math.abs(f.stat.mtime - rec.mtime) < 1 && !this.dirty.has(f.path)) continue; // 时间没动，跳过
			todo.push(f);
		}
		let deletes = (incremental ? Array.from(this.dirtyDeleted) : Object.keys(this.files).filter((p) => !seen.has(p))).filter(
			(p) => !seen.has(p) && !this.isExcluded(p)
		);

		// 外部工具（git checkout / 资源管理器 / 别的同步盘）改名不会发 rename 事件，
		// 全量轮里用“同大小 + 同哈希”把旧墓碑认成新文件，历史就不会断。
		if (!incremental && this.settings.lastRev > 0 && deletes.length && deletes.length <= 100) {
			const moved = await this.detectExternalMoves(all, deletes);
			if (moved.deletes.size) {
				deletes = deletes.filter((p) => !moved.deletes.has(p));
				todo = todo.filter((f) => !moved.news.has(f.path));
			}
		}

		this.assertDeleteSafety(all.length, deletes);

		this.progress = {
			phase: "push",
			done: 0,
			total: todo.length + deletes.length,
			bytesDone: 0,
			bytesTotal: todo.reduce((a, f) => a + (f.stat?.size ?? 0), 0),
		};
		this.paint(true);

		for (const f of todo) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const rec = this.files[f.path];
			const size = f.stat?.size ?? 0;
			if (!this.app.vault.getAbstractFileByPath(f.path)) {
				// 扫描后文件被系统回收/iCloud 暂时下架：这一轮跳过，不要把整轮同步打断。
				this.dirty.delete(f.path);
				this.progress.done++;
				this.progress.bytesDone += size;
				this.paint();
				continue;
			}
			if (maxBytes > 0 && size > maxBytes) {
				// 手机内存装不下：跳过并在结果里提示，别让整个同步卡死
				this.stats.skipped++;
				this.dirty.delete(f.path);
				this.progress.done++;
				this.progress.bytesDone += size;
				this.paint();
				continue;
			}

			try {
				let res: any;
				if (size >= BIG_THRESHOLD) {
					const reader = this.desktopReader(f.path);
					if (reader) {
						try {
							res = await this.uploadChunked(f, rec, size, reader.read);
						} finally {
							reader.close();
						}
					} else {
						const buf = await this.app.vault.readBinary(f);
						res = await this.uploadChunked(f, rec, size, async (s, e) => buf.slice(s, e));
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
				}

				await this.applyPushResult(f, res);
				this.dirty.delete(f.path);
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
			this.progress.bytesDone += size;
			this.paint();
			// 每 50 个落一次盘：中途关窗口/崩溃，下次不用从头再传
			if (this.progress.done % 50 === 0) await this.persist();
		}

		// 本地删掉的
		for (const p of deletes) {
			if (token !== this.runToken) throw new Error(SUPERSEDED);
			const rec = this.files[p];
			if (!rec) {
				this.dirtyDeleted.delete(p);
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
					// 别处改过，拒绝删除；下一轮拉取会把文件恢复回来
					new Notice(`「${p}」在别处被修改过，本次不删除`, 8000);
					this.dirtyDeleted.delete(p);
				} else {
					delete this.files[p];
					this.dirtyDeleted.delete(p);
					this.stats.del++;
				}
			} catch (e) {
				if (this.isFatal(e)) throw e;
				this.noteFailure(p, e);
			}
			this.progress.done++;
			this.paint();
		}

		if (this.stats.skipped > 0) {
			new Notice(
				`有 ${this.stats.skipped} 个文件超过单文件上限 ${this.settings.maxFileMB}MB，已跳过；可在设置里调大`,
				8000
			);
		}
		if (incremental) await this.persist();
	}

	/* ---------- 下载：服务端为准 ---------- */

	/** 首次同步"先小后大"的分界线：小于这个的先拉，用户能马上开始看笔记 */
	private static readonly SMALL_FILE = 256 * 1024;

	private async pullChanges(): Promise<boolean> {
		const token = this.runToken;
		const q = `/v1/manifest?vault=${encodeURIComponent(this.settings.vaultId)}&since=${this.settings.lastRev}`;
		const man = await this.getJson(q);
		const entries = (man.entries as any[]).filter((e) => !this.isExcluded(e.path));
		const live = entries.filter((e) => !e.deleted && !e.dir);
		const failedBefore = this.stats.failed;

		this.progress = {
			phase: "pull",
			done: 0,
			total: entries.length,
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
		// 有文件拉失败时不前移 rev：下一轮重新取这份清单，已成功的会按哈希跳过
		if (this.stats.failed === failedBefore) {
			this.settings.lastRev = man.rev;
			return true;
		}
		return false;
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
					await this.pullOne(e);
				} catch (err) {
					if (this.isFatal(err)) {
						fatal = err;
						return;
					}
					this.noteFailure(e.path, err);
				}
				this.progress.done++;
				this.progress.bytesDone += e.size ?? 0;
				this.paint();
				if (++sincePersist % 50 === 0) await this.persist();
			}
		};

		const n = Math.max(1, Math.min(concurrency, list.length));
		if (!list.length) return;
		await Promise.all(Array.from({ length: n }, () => worker()));
		if (fatal) throw fatal;
	}

	private dirDeletes = new Set<string>();

	private async cleanupDeletedDirs(): Promise<void> {
		for (const p of Array.from(this.dirDeletes)) {
			const af: any = this.app.vault.getAbstractFileByPath(p);
			if (!af || (!(af instanceof TFolder) && !Array.isArray(af.children))) {
				this.dirDeletes.delete(p);
				continue;
			}
			// 只删空目录，里面有文件就留给文件的删除逻辑
			if (af.children && af.children.length > 0) {
				this.dirDeletes.delete(p);
				continue;
			}
			try {
				this.beginRemoteWrite();
				await (this.app.vault.adapter as any).rmdir(p, false);
				this.dirDeletes.delete(p);
				this.stats.del++;
			} catch (e) {
				// 删不掉就留着，下一轮再试，别把队列清了导致永远残留
				console.warn("云同步：删除空目录失败", p, e);
			}
		}
	}

	private async pullOne(e: any): Promise<void> {
		if (e.dir) {
			if (e.deleted) {
				this.dirDeletes.add(e.path);
				delete this.folders[e.path];
				return;
			}
			await this.ensureFolderPath(e.path);
			this.folders[e.path] = true;
			this.stats.dirs++;
			return;
		}

		if (e.deleted) {
			const af = this.app.vault.getAbstractFileByPath(e.path);
			if (af) {
				this.beginRemoteWrite();
				await this.app.vault.trash(af, true);
				this.stats.del++;
			}
			delete this.files[e.path];
			return;
		}

		const rec = this.files[e.path];
		// 本地文件被别人删了（比如排除期间手动删的）也要补回来，所以还要看文件在不在
		if (rec && rec.hash === e.hash && this.app.vault.getAbstractFileByPath(e.path)) return;

		const af = this.app.vault.getAbstractFileByPath(e.path);
		if (af && rec) {
			const cur = await this.mtimeOf(e.path);
			if (Math.abs(cur - rec.mtime) > 1) return; // 拉取期间本地又改了，下轮再推
		}

		let buf = await this.getBin(
			`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
		);
		// 下载内容必须和服务端给的哈希一致，否则坏文件会被永久当成“已同步”
		// 旧服务端 / 测试桩可能给的不是 64 位 sha256，这时不做强校验
		const wantHash = /^[0-9a-f]{64}$/i.test(e.hash) ? e.hash.toLowerCase() : "";
		if (wantHash) {
			let got = await sha256Hex(buf);
			if (got && got !== wantHash) {
				buf = await this.getBin(
					`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
				);
				got = await sha256Hex(buf);
				if (got && got !== wantHash) {
					throw new Error(`文件校验失败：${e.path}（哈希不一致，已重试一次）`);
				}
			}
		}
		this.beginRemoteWrite();
		await this.writeBinary(e.path, buf);
		this.files[e.path] = { hash: e.hash, mtime: await this.mtimeOf(e.path), size: Number(e.size ?? 0) };
		this.stats.pull++;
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
		const af = this.app.vault.getAbstractFileByPath(path);
		if (af instanceof TFile) {
			await this.app.vault.modifyBinary(af, buf);
		} else {
			await this.app.vault.createBinary(path, buf);
		}
	}

	private persistChain: Promise<void> = Promise.resolve();

	async persist(): Promise<void> {
		// 小文件 4 路并发时会有多个落盘请求，串起来写，避免 data.json 互相覆盖
		const snapshot = {
			settings: this.settings,
			files: this.files,
			conflicts: this.conflicts,
			logs: this.logs,
			folders: this.folders,
		};
		const prev = this.persistChain.catch(() => undefined);
		this.persistChain = prev.then(() => this.saveData(snapshot) as Promise<void>);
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

	async restoreVersion(path: string, hash: string): Promise<void> {
		await this.post("/v1/restore", {
			vault: this.settings.vaultId,
			path,
			device: this.settings.deviceName,
			hash,
		});
		this.conflicts = this.conflicts.filter((c) => c.path !== path);
		await this.persist();
		new Notice("已恢复，正在拉取到本地…");
		await this.sync(true);
	}

	async restoreFolder(path: string): Promise<void> {
		await this.post("/v1/restore", {
			vault: this.settings.vaultId,
			path,
			device: this.settings.deviceName,
			dir: true,
		});
		await this.persist();
		new Notice("已恢复整目录，正在拉取到本地…");
		await this.sync(true);
	}

	showConflicts(): void {
		new ConflictListModal(this).open();
	}

	/** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
	async archiveConflictCopies(): Promise<number> {
		const re = / \(conflict [^/]+ \d{8}-\d{6}\)/;
		const copies = this.app.vault.getFiles().filter((f) => re.test(f.name));
		let n = 0;
		for (const f of copies) {
			try {
				await this.app.vault.trash(f, true);
				delete this.files[f.path];
				n++;
			} catch {
				/* 单个失败不影响其它 */
			}
		}
		if (n) await this.persist();
		return n;
	}

	async fetchBlob(hash: string): Promise<ArrayBuffer> {
		return await this.getBin(
			`/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
		);
	}

	showLog(): void {
		new LogModal(this).open();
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

	async openConflictResolver(file: TFile): Promise<void> {
		let text = "";
		try {
			text = await this.app.vault.read(file);
		} catch (e: any) {
			new Notice("读取文件失败：" + (e?.message ?? e));
			return;
		}
		const hunks = parseConflictHunks(text);
		if (!hunks.length) {
			new Notice("这个文件没有冲突标记");
			return;
		}
		new ConflictResolveModal(this, file, text, hunks).open();
	}

	/** 打开含冲突标记的文件时提醒一次，免得用户对着 <<<<<<< 发呆 */
	async checkOpenFileConflict(file: TFile): Promise<void> {
		const now = Date.now();
		if (now - (this.conflictNoticeAt[file.path] ?? 0) < 10 * 60 * 1000) return;
		try {
			const text: string = await (this.app.vault as any).cachedRead
				? await (this.app.vault as any).cachedRead(file)
				: await this.app.vault.read(file);
			if (!text.includes("<<<<<<<") || !text.includes(">>>>>>>")) return;
			this.conflictNoticeAt[file.path] = now;
			new Notice(`「${file.path}」有未解决的冲突，运行命令面板里的「解决当前文件的冲突」`, 10000);
		} catch {
			/* 读不到就算了 */
		}
	}

	async copyDiagnostics(): Promise<void> {
		let serverLine = "服务端健康：取不到";
		try {
			const h = await this.getJson("/v1/health", 8000);
			serverLine =
				`服务端 v${h.version ?? "?"}｜rev=${h.gc_last ? `gc@${h.gc_last}` : "gc未跑"}` +
				`｜磁盘剩余 ${h.disk_free_mb ?? "?"}MB / ${h.disk_total_mb ?? "?"}MB` +
				`｜保留 ${h.gc_days ?? "?"}d/base ${h.base_days ?? "?"}d｜限流 ${h.rate_limit ?? 0}/min`;
		} catch (e: any) {
			serverLine += "（" + String(e?.message ?? e) + "）";
		}
		const lines = [
			`Cloud Merge Sync 诊断信息`,
			`时间：${new Date().toLocaleString()}`,
			`运行版本：v${this.runningVersion()}　已安装：v${this.installedVersion()}`,
			`平台：${String((globalThis as any).navigator?.userAgent ?? "unknown")}`,
			`服务器：${this.settings.serverUrl || "(未填)"}`,
			`仓库 ID：${this.settings.vaultId}　设备名：${this.settings.deviceName}`,
			`暂停=${this.settings.paused}　实时=${this.settings.realtime}　冲突策略=${this.settings.conflictPolicy}`,
			`rev=${this.settings.lastRev}　跟踪文件=${Object.keys(this.files).length}　目录=${Object.keys(this.folders).length}`,
			`冲突记录=${this.conflicts.length}　上次同步=${this.settings.lastSync ? new Date(this.settings.lastSync).toLocaleString() : "从未"}`,
			serverLine,
			`最近记录：`,
			...this.logs.slice(0, 10).map((l) => {
				const t = new Date(l.ts).toLocaleString();
				return `${t} ${l.ok ? "✓" : "✗"} rev=${l.rev} 上传${l.push} 下载${l.pull} 删除${l.del} 冲突${l.conflict} ${l.msg ?? ""}`;
			}),
		];
		const text = lines.join("\n");
		try {
			await navigator.clipboard.writeText(text);
			new Notice("诊断信息已复制");
		} catch {
			console.log(text);
			new Notice("复制失败，诊断信息已打到开发者控制台", 8000);
		}
	}

	/* ------------------------ 设备令牌 ------------------------ */

	async listTokens(): Promise<any[]> {
		const d = await this.getJson("/v1/tokens");
		return d.tokens ?? [];
	}

	async createToken(name: string): Promise<string> {
		const d = await this.post("/v1/tokens", { name });
		return d.token;
	}

	async revokeToken(name: string): Promise<void> {
		await this.post("/v1/tokens", { revoke: name });
	}

	showTokens(): void {
		new DeviceTokenModal(this).open();
	}

	// 设置页里的"测试连接"用
	async ping(): Promise<string> {
		if (!this.settings.serverUrl) return "先填服务器地址";
		try {
			const res = await requestUrl({
				url: this.url("/v1/health"),
				method: "GET",
				headers: this.headers(),
				throw: false,
			});
			if (res.status === 200) return "连接正常";
			if (res.status === 401) return "通了，但令牌不对（401）";
			return `服务器返回 HTTP ${res.status}`;
		} catch (e: any) {
			return "连不上：" + (e?.message ?? e);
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
			if (v.missing) {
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
		if (!list.length) {
			el.createEl("p", { text: "没有未处理的冲突。同步时两边改同一行才会产生冲突。" });
			return;
		}

		el.createEl("p", {
			text: "这些文件两边都改过同一处，合并结果里带 <<<<<<< 标记。点「并排对比」看两份原文，再决定用哪份。",
		});

		const box = el.createDiv();
		list.forEach((rec) => {
			const row = box.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const name = row.createEl("span", { text: rec.path });
			name.style.flex = "1";
			name.style.fontSize = "13px";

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
				const fix = row.createEl("button", { text: "就地解决" });
				fix.onclick = () => {
					this.close();
					void this.plugin.openConflictResolver(af);
				};
			}
		});

		const clear = el.createEl("button", { text: "清除全部冲突记录" });
		clear.style.marginTop = "12px";
		clear.onclick = async () => {
			this.plugin.conflicts = [];
			await this.plugin.persist();
			this.close();
		};

		const archive = el.createEl("button", { text: "归档全部冲突副本到回收站" });
		archive.style.marginTop = "12px";
		archive.style.marginLeft = "8px";
		let armed = false;
		archive.onclick = async () => {
			if (!armed) {
				armed = true;
				archive.setText("再点一次确认归档");
				return;
			}
			archive.setText("归档中…");
			const n = await this.plugin.archiveConflictCopies();
			new Notice(n ? `已归档 ${n} 个冲突副本，可在回收站找回` : "没有找到冲突副本", 8000);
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
					text: `二进制文件，没法逐行对比。服务器那版 ${oursBuf.byteLength} 字节，我推上去的 ${theirsBuf.byteLength} 字节。`,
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

		const useMine = bar.createEl("button", { text: "整份用我这版" });
		useMine.onclick = () => this.take("mine");

		const edit = bar.createEl("button", { text: "保留合并结果，我去手改" });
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
			await this.plugin.restoreVersion(this.rec.path, hash);
			this.close();
		} catch (e: any) {
			new Notice("操作失败：" + (e?.message ?? e), 8000);
		}
	}

	private renderSideBySide(el: any, serverText: string, myText: string) {
		const a = serverText.split("\n");
		const b = myText.split("\n");

		const head = el.createDiv();
		head.style.display = "grid";
		head.style.gridTemplateColumns = "1fr 1fr";
		head.style.gap = "8px";
		head.style.fontSize = "12px";
		head.style.fontWeight = "600";
		head.createEl("div", { text: `服务器那版（${a.length} 行）` });
		head.createEl("div", { text: `我推上去的（${b.length} 行）` });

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
			text: diffCount ? `有 ${diffCount} 行不一样（左边红＝只有服务器有，右边绿＝只有我有）` : "两边内容一样",
		});
		info.style.fontSize = "12px";
		info.style.color = "var(--text-muted)";

		const grid = el.createDiv();
		grid.style.display = "grid";
		grid.style.gridTemplateColumns = "1fr 1fr";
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

	constructor(plugin: CloudMergeSync, file: TFile, text: string, hunks: ConflictHunk[]) {
		super(plugin.app);
		this.plugin = plugin;
		this.file = file;
		this.text = text;
		this.hunks = hunks;
		this.choices = hunks.map(() => "both");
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
			const bTheirs = mk("theirs", "用我的");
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
			side("我推上去的", h.theirs);
		});

		const bar = el.createDiv({ cls: "cms-conflict-actions" });
		const apply = bar.createEl("button", { cls: "mod-cta", text: "应用" });
		apply.onclick = async () => {
			apply.setText("应用中…");
			try {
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
				this.plugin.conflicts = this.plugin.conflicts.filter((c) => c.path !== this.file.path);
				await this.plugin.persist();
				new Notice("冲突已解决，记得等下一次同步把结果推上去");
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
		el.createEl("p", { text: "恢复会把服务端上的旧版本重新设为当前版本，然后同步到各设备；目录会连同里面的文件一起恢复。" });

		const box = el.createDiv();
		files.forEach((e) => {
			const row = box.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const name = row.createEl("span", { text: e.path + (e.dir ? "（目录）" : "") });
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
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "设备令牌" });
		el.createEl("p", {
			text: "每台设备用一个独立令牌：手机丢了就吊销那一台，其他设备照常用。只有主令牌能在这里建和吊销。",
		});

		const box = el.createDiv();
		box.setText("读取中…");

		const refresh = async () => {
			box.setText("读取中…");
			try {
				const list = await this.plugin.listTokens();
				box.empty();
				if (!list.length) {
					box.createEl("p", { text: "还没有设备令牌。" });
					return;
				}
				list.forEach((t: any) => {
					const row = box.createDiv();
					row.style.display = "flex";
					row.style.alignItems = "center";
					row.style.gap = "8px";
					row.style.padding = "4px 0";
					row.style.borderBottom = "1px solid var(--background-modifier-border)";

					const label = row.createEl("span", {
						text: `${t.name}　${t.masked}　${new Date(t.created * 1000).toLocaleDateString()}`,
					});
					label.style.flex = "1";
					label.style.fontSize = "12px";

					if (t.revoked) {
						const tag = row.createEl("span", { text: "已吊销" });
						tag.style.fontSize = "11px";
						tag.style.color = "var(--text-muted)";
						return;
					}

					const btn = row.createEl("button", { text: "吊销" });
					btn.onclick = async () => {
						btn.setText("吊销中…");
						try {
							await this.plugin.revokeToken(t.name);
							new Notice(`已吊销「${t.name}」`);
							await refresh();
						} catch (e: any) {
							new Notice("吊销失败：" + (e?.message ?? e), 8000);
							btn.setText("吊销");
						}
					};
				});
			} catch (e: any) {
				box.setText("读不到令牌列表：" + (e?.message ?? e) + "（当前设备用的是设备令牌？管理要用主令牌）");
			}
		};
		await refresh();

		const bar = el.createDiv();
		bar.style.display = "flex";
		bar.style.gap = "8px";
		bar.style.marginTop = "14px";

		const input = bar.createEl("input", { type: "text" });
		input.placeholder = "设备名，例如 iphone / ipad";
		input.style.flex = "1";
		const create = bar.createEl("button", { text: "创建" });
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
			create.setText("创建");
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

		// 设置页和别的插件共用同一个设置弹窗，样式只在这个 tab 显示期间生效
		document.body.classList.add("cms-settings-open");

		// 一个字段搞定配对：粘贴 http://host/obsync#token 即可，省得在手机上输 32 位令牌
		let serverInput: any = null;
		let tokenInput: any = null;
		new Setting(containerEl)
			.setName("一键配对")
			.setDesc("粘贴服务器给的配对串，格式 地址#令牌。粘完自动填好下面两项")
			.addText((t) =>
				t.setPlaceholder("http://47.111.150.105/obsync#令牌").onChange(async (v) => {
					const s = v.trim();
					const i = s.indexOf("#");
					if (i <= 0) return;
					this.plugin.settings.serverUrl = s.slice(0, i).replace(/\/+$/, "");
					this.plugin.settings.token = s.slice(i + 1).trim();
					await this.plugin.persist();
					// 直接回填两个输入框；不重建整页，避免又把设置页滚回顶部
					serverInput?.setValue(this.plugin.settings.serverUrl);
					tokenInput?.setValue(this.plugin.settings.token);
					new Notice("配对信息已填入，点下面的「测试连接」验证");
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
					this.plugin.startWatch();
				});
			});

		new Setting(containerEl)
			.setName("访问令牌")
			.setDesc("与服务端 -token 参数一致；留空表示服务端未开启校验")
			.addText((t) => {
				tokenInput = t;
				t.setValue(this.plugin.settings.token).onChange(async (v) => {
					this.plugin.settings.token = v.trim();
					await this.plugin.persist();
				});
			});

		new Setting(containerEl)
			.setName("仓库 ID")
			.setDesc("同一个 vault 的所有设备必须填一样的值")
			.addText((t) =>
				t.setValue(this.plugin.settings.vaultId).onChange(async (v) => {
					this.plugin.settings.vaultId = v.trim() || "main";
					await this.plugin.persist();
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
			.setName("自动同步间隔")
			.setDesc("0 表示只在启动时和手动触发；iOS 上系统会挂起定时器，建议靠手动或打开 App 时同步")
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
			.setDesc("manual=弹窗逐段选；local=保留本机；remote=保留服务端；newer=按最后修改时间")
			.addDropdown((d) =>
				d
					.addOption("manual", "每次问我")
					.addOption("local", "保留本机版本")
					.addOption("remote", "保留服务端版本")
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
			.setDesc("超过就跳过并提示，避免手机内存被大附件打爆；0 表示不限制")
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
				"默认关闭。关闭时，如果本地扫描到的文件数骤降、一次要删大量云端文件，插件会中止并提示；" +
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
			.setDesc("目录写「附件/待整理」，整棵子树都不传；单个文件写「日记/2026-12-02.md」。也可以右键文件选「云同步：不同步这个」");

		const helpBox = containerEl.createEl("details", { cls: "cms-exclude-help" });
		helpBox.createEl("summary", { text: "默认这三项是什么意思？" });
		const helpList = helpBox.createEl("ul");
		helpList.createEl("li", {
			text: ".obsidian：Obsidian 自己的配置目录，装着插件、主题、快捷键、窗口布局。同步它会让两台设备互相覆盖配置，插件自我更新时也会自己跟自己打架，所以默认不传。",
		});
		helpList.createEl("li", { text: ".trash：删除文件后的回收站，是本机垃圾，没有同步价值。" });
		helpList.createEl("li", {
			text: "node_modules：代码仓库的依赖目录，动辄几十万个小文件，同步会长时间卡在扫清单上。",
		});
		helpBox.createEl("p", {
			cls: "cms-exclude-help-tip",
			text: "路径都相对仓库根目录，不用写开头的斜杠。匹配按整棵子树算：填「附件」会连同「附件/2026/」一起跳过。",
		});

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
			.setName("重复安装的插件副本")
			.setDesc("之前反复重载可能留下多份同名插件。扫描后可以删掉多余的那几个文件夹，只留当前这份")
			.addButton((b) =>
				b.setButtonText("扫描并清理").onClick(async () => {
					const dups = await this.plugin.scanDuplicates();
					if (dups.length <= 1) {
						new Notice("没有发现重复安装，插件目录里只有当前这一份");
						return;
					}
					new DuplicateModal(this.plugin, dups).open();
				})
			);

		new Setting(containerEl)
			.setName("设备令牌")
			.setDesc("每台设备单独一个令牌：丢了哪台就吊销哪个，不用全家换令牌（管理需要主令牌）")
			.addButton((b) => b.setButtonText("管理").onClick(() => this.plugin.showTokens()));

		new Setting(containerEl)
			.setName("连接自检")
			.setDesc("先在每台设备上点一次，确认能连上再开同步")
			.addButton((b) =>
				b.setButtonText("测试连接").onClick(async () => {
					const msg = await this.plugin.ping();
					new Notice(msg, 6000);
					b.setButtonText(msg === "连接正常" ? "正常" : "重试");
				})
			);

		new Setting(containerEl)
			.setName("手动同步")
			.setDesc("立即执行一次：先推本地改动，再拉服务端改动")
			.addButton((b) => b.setButtonText("立即同步").setCta().onClick(() => this.plugin.sync(true)));

		// 版本信息放最下面，和其他插件的习惯一致
		const run = this.plugin.runningVersion();
		const versionSetting = new Setting(containerEl)
			.setName(`运行版本 v${run}`)
			.setDesc(this.versionDescription(run))
			.addButton((b) =>
				b.setButtonText("检查更新").onClick(async () => {
					b.setButtonText("检查中…");
					try {
						await this.plugin.checkUpdate(false);
					} finally {
						b.setButtonText("检查更新");
						// 只刷新版本文案，不调用 display()，否则设置页会滚回顶部
						versionSetting.setDesc(this.versionDescription(run));
					}
				})
			)
			.addButton((b) => b.setButtonText("更新日志").onClick(() => new ChangelogModal(this.plugin).open()));

		new Setting(containerEl)
			.setName("诊断")
			.setDesc("复制版本、平台、同步状态和最近错误，反馈问题时直接粘贴")
			.addButton((b) => b.setButtonText("复制诊断信息").onClick(() => void this.plugin.copyDiagnostics()));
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
				? `服务器最新 v${rem.version}` +
				  (rem.checkedAt ? `（${new Date(rem.checkedAt).toLocaleTimeString()} 检查）` : "") +
				  (isNewerVersion(rem.version, inst) ? "，有新版本可以更新" : "，已是最新")
				: "还没检查过服务器版本")
		);
	}
}

class DuplicateModal extends Modal {
	plugin: CloudMergeSync;
	dups: DupInfo[];

	constructor(plugin: CloudMergeSync, dups: DupInfo[]) {
		super(plugin.app);
		this.plugin = plugin;
		this.dups = dups;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-modal-dup");
		const el = this.contentEl;
		el.empty();
		el.addClass("cms-dup");

		el.createEl("h3", { text: "重复安装的插件副本" });

		const others = this.dups.filter((d) => !d.self);
		const desc = el.createEl("p", { cls: "cms-dup-desc" });
		desc.setText(
			this.dups.length > 1
				? `插件目录里一共有 ${this.dups.length} 份 Cloud Merge Sync，其中 ${this.dups.length - 1} 份是多余的。删掉它们，只留当前这份。`
				: "插件目录里只有当前这一份，没有重复安装。"
		);

		const list = el.createDiv({ cls: "cms-dup-list" });
		for (const d of this.dups) {
			const row = list.createDiv({ cls: "cms-dup-row" + (d.self ? " is-self" : "") });
			const info = row.createDiv({ cls: "cms-dup-info" });
			info.createDiv({ cls: "cms-dup-name", text: d.dir.split("/").pop() || d.dir });
			info.createDiv({ cls: "cms-dup-path", text: d.dir });
			const right = row.createDiv({ cls: "cms-dup-right" });
			right.createSpan({
				cls: "cms-dup-tag" + (d.self ? " is-self" : d.disabled ? "" : " is-dup"),
				text: d.self ? "当前" : d.disabled ? "已停用" : "多余",
			});
			right.createSpan({ cls: "cms-dup-ver", text: "v" + d.version });
			if (!d.self) {
				const btn = right.createEl("button", { cls: "cms-dup-del", text: "删除" });
				btn.addEventListener("click", async () => {
					btn.setText("删除中…");
					const ok = await this.plugin.removeDuplicateDir(d.dir);
					if (ok) {
						row.remove();
						new Notice(`已删除 ${d.dir.split("/").pop()}`);
					} else {
						btn.setText("删除");
						new Notice("删除失败，目录可能被系统占用");
					}
				});
			}
		}

		if (others.length) {
			const foot = el.createDiv({ cls: "cms-dup-foot" });
			const all = foot.createEl("button", { cls: "cms-dup-delall", text: `全部删除（${others.length} 个）` });
			let armed = false;
			all.addEventListener("click", async () => {
				if (!armed) {
					armed = true;
					all.setText(`再点一次，确认删除 ${others.length} 个`);
					return;
				}
				(all as any).disabled = true;
				let n = 0;
				for (const d of others) if (await this.plugin.removeDuplicateDir(d.dir)) n++;
				new Notice(`已删除 ${n} 个副本，重启 Obsidian 后插件列表才会变短`, 10000);
				this.close();
			});
		}

		const tip = el.createEl("p", { cls: "cms-dup-tip" });
		tip.setText("只删插件目录里的多余文件夹，不动笔记。删完要重启 Obsidian，重复条目才会从列表里消失。");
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
	parseConflictHunks,
};





