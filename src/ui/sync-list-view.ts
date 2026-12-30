/**
 * 1.1.0：同步列表面板（左侧栏视图，与文件列表同区）。
 * 只读展示：待同步（本地队列 + 云端待拉取）和已同步（files 索引）。
 * 不依赖 Node/Electron，Windows / iPad 共用。
 */
import { ItemView } from "obsidian";
import type { FileProgressView, PendingSyncItem, SyncedSyncItem } from "../sync-logic";

export const SYNC_LIST_VIEW_TYPE = "cms-sync-list";

export interface SyncListMeta {
	pendingCount: number;
	syncedCount: number;
	conflictCount: number;
	failedCount: number;
	lastSync: number;
	paused: boolean;
	syncing: boolean;
	statusText: string;
	configured: boolean;
	readonly: boolean;
	remoteCheckedAt: number;
	remoteLoading: boolean;
	remoteError: string;
	progressText: string;
	/** 1.1.9：当前正在传输的单个文件及其实时百分比 */
	currentFile?: (FileProgressView & { path: string }) | null;
}

export interface SyncListHost {
	app: any;
	onSyncListChanged(cb: () => void): () => void;
	getSyncListMeta(): SyncListMeta;
	getPendingSyncItems(query?: string): PendingSyncItem[];
	getSyncedSyncItems(query: string, offset: number, limit: number): { items: SyncedSyncItem[]; total: number };
	refreshRemotePending(force?: boolean): Promise<void>;
	sync(manual: boolean, incremental?: boolean, quiet?: boolean, trigger?: string): Promise<void>;
	showConflicts(): void;
	showFailedFiles(): void;
	openSyncListFile?(path: string): void;
	/** 1.1.14：本视图被系统「关闭」按钮直接关掉时，通知插件补回同步列表入口 */
	scheduleSyncListLeafRestore?(): void;
}

function pad2(n: number): string {
	return n < 10 ? "0" + n : String(n);
}

/** 列表里的时间：今天只显示 HH:MM，跨天显示 MM-DD HH:MM */
export function formatSyncListTime(ts: number, now = Date.now()): string {
	if (!ts || !Number.isFinite(ts) || ts <= 0) return "—";
	const d = new Date(ts);
	const n = new Date(now);
	const sameDay =
		d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
	const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
	if (sameDay) return hm;
	return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}

export function formatSyncListSize(n: number): string {
	if (!n || n <= 0) return "";
	if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
	if (n >= 1024) return Math.round(n / 1024) + "KB";
	return Math.round(n) + "B";
}

function setRingPercent(ring: any, percent: number): void {
	const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
	try {
		ring?.style?.setProperty?.("--cms-file-progress", `${pct}%`);
	} catch {
		/* 测试桩/极老 DOM 忽略 */
	}
}

function appendFileProgress(parent: any, progress: FileProgressView): any {
	const wrap = parent.createEl("span", { cls: "cms-sync-fileprog" + (progress.action === "upload" ? " is-upload" : " is-download") });
	if (!(progress.total > 0)) wrap.addClass?.("is-indeterminate");
	const ring = wrap.createEl("span", { cls: "cms-sync-fileprog-ring" });
	setRingPercent(ring, progress.percent);
	const pct = wrap.createEl("span", { cls: "cms-sync-fileprog-pct", text: `${progress.percent}%` });
	wrap.setAttribute?.("aria-label", `${progress.action === "upload" ? "上传" : "下载"}进度 ${progress.percent}%`);
	wrap.setAttribute?.("title", `${progress.action === "upload" ? "正在上传" : "正在下载"} ${progress.percent}%`);
	return wrap;
}

const PAGE_SYNCED = 100;
const PAGE_PENDING = 200;

export class SyncListView extends ItemView {
	private host: SyncListHost;
	private unsub: (() => void) | null = null;
	private renderTimer: number | null = null;
	private searchTimer: number | null = null;
	private activeTab: "pending" | "synced" = "pending";
	private query = "";
	private syncedLimit = PAGE_SYNCED;
	private pendingLimit = PAGE_PENDING;
	private pendingHasMore = false;
	private syncedHasMore = false;
	private lastAutoRemoteAt = 0;

	private root: HTMLElement | null = null;
	private pillEl: any = null;
	private summaryEl: any = null;
	private progressEl: any = null;
	private actionsEl: any = null;
	private syncBtn: any = null;
	private conflictBtn: any = null;
	private failedBtn: any = null;
	private tabPending: any = null;
	private tabSynced: any = null;
	private searchInput: any = null;
	private clearBtn: any = null;
	private hintEl: any = null;
	private listEl: any = null;
	private footEl: any = null;
	private footText: any = null;

	constructor(leaf: any, host: SyncListHost) {
		super(leaf);
		this.host = host;
	}

	getViewType(): string {
		return SYNC_LIST_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "同步列表";
	}

	getIcon(): string {
		return "refresh-cw";
	}

	async onOpen(): Promise<void> {
		const el: any = this.contentEl;
		el.empty();
		el.addClass("cms-sync-panel");
		this.buildSkeleton(el);
		this.unsub = this.host.onSyncListChanged(() => this.scheduleRender());
		this.render();
		this.maybeAutoRemote();
	}

	async onClose(): Promise<void> {
		try {
			this.unsub?.();
		} catch {
			/* ignore */
		}
		this.unsub = null;
		if (this.renderTimer !== null) {
			globalThis.clearTimeout(this.renderTimer);
			this.renderTimer = null;
		}
		if (this.searchTimer !== null) {
			globalThis.clearTimeout(this.searchTimer);
			this.searchTimer = null;
		}
		try {
			this.contentEl.empty();
		} catch {
			/* ignore */
		}
		try {
			this.host.scheduleSyncListLeafRestore?.();
		} catch {
			/* ignore */
		}
	}

	private buildSkeleton(root: any): void {
		this.root = root;

		const head = root.createDiv({ cls: "cms-sync-head" });
		// 1.1.6：同步状态胶囊挪到摘要行右侧，去掉单独的同步图标行，给列表腾高度
		const headRow = head.createDiv({ cls: "cms-sync-headrow" });
		this.summaryEl = headRow.createDiv({ cls: "cms-sync-summary" });
		this.pillEl = headRow.createEl("span", { cls: "cms-sync-pill" });

		// 1.1.12：进度条和按钮共用同一行——待命时显示按钮，同步中同一位置换成进度文字，
		// 既不重复一行、也不留空白占位，面板高度始终不变。
		const actions = head.createDiv({ cls: "cms-sync-actions" });
		this.actionsEl = actions;
		this.progressEl = actions.createDiv({ cls: "cms-sync-progress" });
		this.syncBtn = actions.createEl("button", { cls: "cms-sync-now mod-cta", text: "立即同步" });
		this.syncBtn.onclick = () => {
			if (this.host.getSyncListMeta().syncing) return;
			void this.host.sync(false, true, false, "manual");
		};
		this.conflictBtn = actions.createEl("button", { cls: "cms-sync-conflict", text: "冲突" });
		this.conflictBtn.onclick = () => this.host.showConflicts();
		this.failedBtn = actions.createEl("button", { cls: "cms-sync-failed", text: "失败" });
		this.failedBtn.onclick = () => this.host.showFailedFiles();

		const tabs = root.createDiv({ cls: "cms-sync-tabs" });
		this.tabPending = tabs.createEl("button", { cls: "cms-sync-tab", text: "待同步" });
		this.tabSynced = tabs.createEl("button", { cls: "cms-sync-tab", text: "已同步" });
		this.tabPending.onclick = () => this.setTab("pending");
		this.tabSynced.onclick = () => this.setTab("synced");

		const searchRow = root.createDiv({ cls: "cms-sync-searchrow" });
		const input = searchRow.createEl("input", { cls: "cms-sync-search", type: "search" });
		input.placeholder = "搜索文件…";
		input.setAttribute?.("aria-label", "搜索同步文件");
		input.oninput = () => {
			if (this.searchTimer !== null) globalThis.clearTimeout(this.searchTimer);
			this.searchTimer = globalThis.setTimeout(() => {
				this.searchTimer = null;
				this.query = String(input.value ?? "");
				this.syncedLimit = PAGE_SYNCED;
				this.pendingLimit = PAGE_PENDING;
				this.render();
			}, 150);
		};
		this.searchInput = input;
		this.clearBtn = searchRow.createEl("button", { cls: "cms-sync-clear", text: "清除" });
		this.clearBtn.onclick = () => {
			this.query = "";
			if (this.searchInput) this.searchInput.value = "";
			this.syncedLimit = PAGE_SYNCED;
			this.pendingLimit = PAGE_PENDING;
			this.render();
		};

		this.hintEl = root.createDiv({ cls: "cms-sync-hint" });

		this.listEl = root.createDiv({ cls: "cms-sync-list" });
		// 1.1.13：手机端底部悬浮工具条会盖住「加载更多」，滚到接近底部时自动续一页，不依赖点击
		this.listEl.onscroll = () => this.maybeLoadMore();
		const foot = root.createDiv({ cls: "cms-sync-foot" });
		this.footEl = foot;
		this.footText = foot.createEl("span", { cls: "cms-sync-foottext" });
	}

	private setTab(tab: "pending" | "synced"): void {
		if (this.activeTab === tab) return;
		this.activeTab = tab;
		if (tab === "synced") this.syncedLimit = PAGE_SYNCED;
		else this.pendingLimit = PAGE_PENDING;
		this.render();
	}

	private scheduleRender(): void {
		if (this.renderTimer !== null) return;
		this.renderTimer = globalThis.setTimeout(() => {
			this.renderTimer = null;
			this.render();
		}, 200);
	}

	private maybeAutoRemote(): void {
		let meta: SyncListMeta;
		try {
			meta = this.host.getSyncListMeta();
		} catch {
			return;
		}
		if (!meta.configured || meta.syncing || meta.readonly || meta.remoteLoading) return;
		const now = Date.now();
		if (now - this.lastAutoRemoteAt < 15000) return;
		if (now - meta.remoteCheckedAt < 15000) return;
		this.lastAutoRemoteAt = now;
		void this.host.refreshRemotePending(false);
	}

	private render(): void {
		if (!this.listEl) return;
		let meta: SyncListMeta;
		try {
			meta = this.host.getSyncListMeta();
		} catch {
			return;
		}
		this.renderHead(meta);
		this.renderTabs(meta);
		this.renderHint(meta);
		this.renderList(meta);
		this.renderFoot(meta);
		this.maybeAutoRemote();
	}

	private renderHead(meta: SyncListMeta): void {
		if (this.pillEl) {
			let text = "待命";
			let cls = "cms-sync-pill";
			if (meta.syncing) {
				text = "同步中";
				cls += " is-busy";
			} else if (meta.paused) {
				text = "已暂停";
				cls += " is-paused";
			} else if (!meta.configured) {
				text = "未配置";
				cls += " is-off";
			} else if (/失败|中断/.test(meta.statusText || "")) {
				text = "异常";
				cls += " is-error";
			}
			this.pillEl.className = cls;
			this.pillEl.setText(text);
		}
		if (this.summaryEl) {
			// 1.1.12：待同步/已同步数量只留在页签里；失败/冲突由操作行对应按钮显示；
			// 顶部摘要只保留「上次同步时间」，避免同一组数字出现三四遍。
			const last = meta.lastSync ? `上次同步 ${formatSyncListTime(meta.lastSync)}` : "从未同步";
			this.summaryEl.setText(last);
		}
		if (this.progressEl) {
			// 同步中：进度行放在按钮同一行；待命时隐藏，由「立即同步」按钮占位
			const prog = meta.syncing ? meta.progressText || "同步中…" : "";
			this.progressEl.setText(prog);
			this.progressEl.style.display = prog ? "flex" : "none";
		}
		if (this.syncBtn) {
			this.syncBtn.setText("立即同步");
			this.syncBtn.disabled = !!meta.syncing || !meta.configured;
			// 同步中按钮让位给同一行的进度文字，行高由 .cms-sync-actions 固定住，不产生布局跳动
			this.syncBtn.style.display = meta.syncing ? "none" : "";
			this.syncBtn.style.visibility = "";
		}
		if (this.conflictBtn) {
			this.conflictBtn.setText(`冲突 ${meta.conflictCount}`);
			this.conflictBtn.style.display = meta.conflictCount ? "" : "none";
		}
		if (this.failedBtn) {
			this.failedBtn.setText(`失败 ${meta.failedCount}`);
			this.failedBtn.style.display = meta.failedCount ? "" : "none";
		}
		if (this.actionsEl) this.actionsEl.style.display = "";
	}

	private renderTabs(meta: SyncListMeta): void {
		if (this.tabPending) {
			this.tabPending.setText(`待同步 ${meta.pendingCount}`);
			this.tabPending.className = "cms-sync-tab" + (this.activeTab === "pending" ? " is-active" : "");
		}
		if (this.tabSynced) {
			this.tabSynced.setText(`已同步 ${meta.syncedCount}`);
			this.tabSynced.className = "cms-sync-tab" + (this.activeTab === "synced" ? " is-active" : "");
		}
		if (this.clearBtn) {
			this.clearBtn.style.display = this.query ? "" : "none";
		}
	}

	private renderHint(meta: SyncListMeta): void {
		if (!this.hintEl) return;
		let text = "";
		let cls = "cms-sync-hint";
		if (!meta.configured) {
			text = "还没有配置同步服务器（设置 → Cloud Merge Sync）";
		} else if (meta.readonly) {
			text = "同步保护中：需要先在设置里确认重建同步基线";
			cls += " is-error";
		} else if (meta.paused) {
			text = "自动同步已暂停；手动「立即同步」仍然可用";
		} else if (meta.syncing && meta.currentFile) {
			const fp = meta.currentFile;
			this.hintEl.className = "cms-sync-hint is-active-file";
			try {
				this.hintEl.empty?.();
			} catch {
				/* ignore */
			}
			const wrap = this.hintEl.createEl("span", { cls: "cms-sync-hintfile" });
			appendFileProgress(wrap, {
				action: fp.action,
				done: fp.done,
				total: fp.total,
				percent: fp.percent,
			});
			const name = String(fp.path || "").split("/").pop() || String(fp.path || "");
			wrap.createEl("span", { cls: "cms-sync-hintname", text: name });
			wrap.setAttribute?.("title", `${fp.path} · ${fp.percent}%`);
			return;
		} else if (meta.syncing) {
			// 顶部摘要胶囊 + 进度行已经说明同步中，这里不再重复一行提示
			text = "";
		} else if (meta.remoteLoading) {
			text = "正在检查云端更新…";
		} else if (meta.remoteError) {
			text = `云端检查失败：${meta.remoteError}`;
			cls += " is-error";
		} else if (meta.remoteCheckedAt) {
			text = `云端已检查 ${formatSyncListTime(meta.remoteCheckedAt)}`;
		} else {
			// 空闲且没有检查记录时不重复写状态，行高由 CSS min-height 固定
			text = "";
		}
		this.hintEl.className = cls;
		this.hintEl.setText(text);
	}

	private maybeLoadMore(): void {
		const list = this.listEl;
		if (!list) return;
		const hasMore = this.activeTab === "pending" ? this.pendingHasMore : this.syncedHasMore;
		if (!hasMore) return;
		const sh = Number(list.scrollHeight || 0);
		const st = Number(list.scrollTop || 0);
		const ch = Number(list.clientHeight || 0);
		// 内容不够长、还没出现滚动条时不要自动加载，避免一打开就把 5000+ 条全展开
		if (ch <= 0 || sh <= ch + 24) return;
		if (sh - st - ch <= 180) this.loadMore();
	}

	private loadMore(): void {
		if (this.activeTab === "pending" && this.pendingHasMore) {
			this.pendingLimit += PAGE_PENDING;
			this.render();
		} else if (this.activeTab === "synced" && this.syncedHasMore) {
			this.syncedLimit += PAGE_SYNCED;
			this.render();
		}
	}

	private emptyRow(text: string): void {
		this.listEl.createDiv({ cls: "cms-sync-empty", text });
	}

	private pendingRow(it: PendingSyncItem): any {
		const row = this.listEl.createDiv({ cls: "cms-sync-row is-pending" + (it.progress ? " is-active" : "") });
		const top = row.createDiv({ cls: "cms-sync-rowtop" });
		top.createEl("span", { cls: `cms-sync-badge is-${it.kind}`, text: it.label });
		if (it.progress) appendFileProgress(top, it.progress);
		const size = formatSyncListSize(Number(it.size || 0));
		if (size) top.createEl("span", { cls: "cms-sync-meta", text: size });
		row.createDiv({ cls: "cms-sync-path", text: it.path });
		if (it.detail) row.createDiv({ cls: "cms-sync-meta cms-sync-detail", text: it.detail });
		row.onclick = () => this.host.openSyncListFile?.(it.path);
		return row;
	}

	private syncedRow(it: SyncedSyncItem): any {
		const row = this.listEl.createDiv({ cls: "cms-sync-row is-synced" });
		const top = row.createDiv({ cls: "cms-sync-rowtop" });
		top.createEl("span", { cls: "cms-sync-badge is-synced", text: "已同步" });
		const when = it.syncedAt
			? `同步于 ${formatSyncListTime(it.syncedAt)}`
			: `修改于 ${formatSyncListTime(Number(it.mtime || 0))}`;
		const size = formatSyncListSize(Number(it.size || 0));
		top.createEl("span", { cls: "cms-sync-meta", text: size ? `${size} · ${when}` : when });
		row.createDiv({ cls: "cms-sync-path", text: it.path });
		row.onclick = () => this.host.openSyncListFile?.(it.path);
		return row;
	}

	private renderList(_meta: SyncListMeta): void {
		const list = this.listEl;
		if (!list) return;
		const top = Number(list.scrollTop || 0);
		list.empty();

		if (this.activeTab === "pending") {
			const items = this.host.getPendingSyncItems(this.query);
			this.pendingHasMore = false;
			if (!items.length) {
				this.emptyRow(this.query ? "没有匹配的待同步项" : "没有待同步的内容，全部已同步");
			} else {
				const shown = items.slice(0, this.pendingLimit);
				for (const it of shown) this.pendingRow(it);
				this.pendingHasMore = items.length > shown.length;
				if (this.pendingHasMore) {
					const more = list.createEl("button", {
						cls: "cms-sync-more",
						text: `加载更多（还有 ${items.length - shown.length} 个）`,
					});
					more.onclick = () => this.loadMore();
				}
			}
		} else {
			const res = this.host.getSyncedSyncItems(this.query, 0, this.syncedLimit);
			this.syncedHasMore = false;
			if (!res.total) {
				this.emptyRow(this.query ? "没有匹配的已同步文件" : "还没有已同步的文件");
			} else {
				for (const it of res.items) this.syncedRow(it);
				if (res.total > res.items.length) {
					this.syncedHasMore = true;
					const more = list.createEl("button", {
						cls: "cms-sync-more",
						text: `加载更多（还有 ${res.total - res.items.length} 个）`,
					});
					more.onclick = () => this.loadMore();
				}
			}
		}
		try {
			list.scrollTop = top;
		} catch {
			/* ignore */
		}
	}

	private renderFoot(_meta: SyncListMeta): void {
		if (!this.footText || !this.footEl) return;
		const q = String(this.query || "").trim();
		// 1.1.12：数量已经在页签里，平时不再在面板底部重复显示「待同步 N 个」；
		// 只有搜索时才显示筛选结果数量。
		if (!q) {
			this.footText.setText("");
			this.footEl.style.display = "none";
			return;
		}
		this.footEl.style.display = "";
		if (this.activeTab === "pending") {
			const n = this.host.getPendingSyncItems(this.query).length;
			this.footText.setText(`搜索：待同步 ${n} 个`);
		} else {
			const res = this.host.getSyncedSyncItems(this.query, 0, 1);
			this.footText.setText(`搜索：已同步 ${res.total} 个`);
		}
	}
}
