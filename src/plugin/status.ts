import type CloudMergeSync from "../cloud-merge-sync";
import {
	formatProgressStatus,
	compactProgressParts,
	renderExplorerStatusContent,
	computeSpeedBps,
	pushSpeedSample,
	findExplorerCountHost,
	ensureExplorerSyncStatusEl,
	type CompactProgressPart,
} from "../sync-logic";
import { ops } from "./ops";

export function showChunkStatus(plugin: CloudMergeSync, text: string) : void {
	if ((plugin as any).unloaded) return;
	if (plugin.run.progress.phase && plugin.run.progress.phase !== "scan") {
		// 先按当前传输字节重算紧凑进度（含网速），再把桌面状态栏换成文件名百分比
		ops.paint(plugin, true);
		plugin.status.statusEl?.setText?.(text);
		return;
	}
	ops.setStatus(plugin, text);
}

export function displaySpeedBps(plugin: CloudMergeSync) : number | null {
	const sp = computeSpeedBps(plugin.status.speedSamples);
	if (sp != null && Number.isFinite(sp) && sp > 0) plugin.status.lastSpeedBps = sp;
	return plugin.status.lastSpeedBps;
}

export function fmtBytes(plugin: CloudMergeSync, n: number) : string {
	if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
	if (n >= 1024) return Math.round(n / 1024) + "KB";
	return Math.max(0, Math.round(n)) + "B";
}

export function progressText(plugin: CloudMergeSync) : string {
	const p = plugin.run.progress;
	if (!p.phase) return "";
	const speedBps = p.phase === "scan" ? null : ops.displaySpeedBps(plugin);
	return formatProgressStatus({
		phase: p.phase,
		done: p.done,
		total: p.total,
		speedBps,
	});
}

export function noteTransferBytes(plugin: CloudMergeSync, n: number) : void {
	if (!plugin.run.syncing) return;
	if (!Number.isFinite(n) || n <= 0) return;
	plugin.run.transferBytes += n;
}

/** 单文件实时进度：记录当前正在下载/上传的文件，供同步列表行内小进度图标使用 */
export function setFileProgress(plugin: CloudMergeSync,
		path: string,
		action: "download" | "upload",
		done: number,
		total: number
	) : void {
	if ((plugin as any).unloaded || !path) return;
	const now = Date.now();
	const prev = plugin.run.fileProgress.get(path);
	const safeTotal = Math.max(0, Number(total) || 0);
	const safeDone = Math.max(0, Math.min(safeTotal || Number(done) || 0, Number(done) || 0));
	plugin.run.fileProgress.set(path, {
		path,
		action,
		done: safeDone,
		total: safeTotal,
		startedAt: prev?.startedAt ?? now,
		updatedAt: now,
	});
	ops.paint(plugin);
}

export function clearFileProgress(plugin: CloudMergeSync, path: string) : void {
	if (!plugin.run.fileProgress.delete(path)) return;
	if ((plugin as any).unloaded) return;
	ops.paint(plugin);
}

export function clearAllFileProgress(plugin: CloudMergeSync) : void {
	if (!plugin.run.fileProgress.size) return;
	plugin.run.fileProgress.clear();
	if ((plugin as any).unloaded) return;
	ops.paint(plugin);
}

export function activeFileProgress(plugin: CloudMergeSync) : { path: string; action: "download" | "upload"; done: number; total: number; startedAt: number; updatedAt: number } | null {
	let latest: any = null;
	for (const v of plugin.run.fileProgress.values()) {
		if (!latest || v.updatedAt > latest.updatedAt) latest = v;
	}
	return latest;
}

export function syncResultStatus(plugin: CloudMergeSync, s: { push: number; pull: number; del: number; conflict: number; failed: number }, issues = "") : string {
	const time = new Date(plugin.settings.lastSync || Date.now()).toLocaleTimeString().slice(0, 5);
	const parts: string[] = [];
	if (s.push) parts.push(`上传 ${s.push}`);
	if (s.pull) parts.push(`下载 ${s.pull}`);
	if (s.del) parts.push(`删除 ${s.del}`);
	if (s.conflict) parts.push(`冲突 ${s.conflict}`);
	const tail = parts.length ? " · " + parts.join(" / ") : "";
	if (s.failed) return `云同步 · 部分完成，${s.failed} 个失败${tail}`;
	const pending = plugin.run.deferred?.size ?? 0;
	if (pending > 0) {
		return `云同步 · 部分同步 ${time} · 待重试 ${pending} 项${tail}${issues ? " · " + issues : ""}`;
	}
	if (issues) return `云同步 · 已同步 ${time}${tail} · ${issues}`;
	return `云同步 · 已同步 ${time}${tail}`;
}

export function paint(plugin: CloudMergeSync, force = false) : void {
	if ((plugin as any).unloaded) return;
	if (!plugin.run.progress.phase) return;
	const now = Date.now();
	if (!force && now - plugin.status.lastPaint < 200) return;
	plugin.status.lastPaint = now;
	if (plugin.run.progress.phase !== "scan") {
		plugin.status.speedSamples = pushSpeedSample(plugin.status.speedSamples, plugin.run.transferBytes, now);
	}
	const text = ops.progressText(plugin);
	const p = plugin.run.progress;
	const parts = compactProgressParts({
		phase: p.phase,
		done: p.done,
		total: p.total,
		speedBps: p.phase === "scan" ? null : ops.displaySpeedBps(plugin),
	});
	ops.setStatus(plugin, "云同步 · " + text, { explorerParts: parts.length ? parts : null });
}

export function setStatus(plugin: CloudMergeSync, text: string, opts?: { explorerParts?: CompactProgressPart[] | null }) : void {
	if ((plugin as any).unloaded) return;
	plugin.status.lastStatusText = text;
	plugin.status.explorerProgressParts = opts?.explorerParts ?? null;
	try {
		plugin.status.statusEl?.setText(text);
	} catch {
		/* 状态栏不可用就算了 */
	}
	ops.paintExplorerStatus(plugin, text);
	// 手机端没有状态栏，丝带图标的提示和呼吸灯就是桌面外的进度信号
	try {
		plugin.status.ribbonEl?.setAttribute?.("aria-label", text);
		plugin.status.ribbonEl?.setAttribute?.("title", text);
		if (text.includes("同步中") || text.includes("后台已暂停")) plugin.status.ribbonEl?.addClass?.("cms-ribbon-busy");
		else plugin.status.ribbonEl?.removeClass?.("cms-ribbon-busy");
	} catch {
		/* 忽略 */
	}
	ops.notifySyncListChanged(plugin);
}

export function paintExplorerStatus(plugin: CloudMergeSync, text: string) : void {
	try {
		ops.attachExplorerStatus(plugin);
		const el: any = plugin.status.explorerStatusEl;
		if (!el) return;
		// 1.1.12：同步列表面板已经展示完整状态，面板开着时不再在文件树底栏重复一份
		const hide = ops.syncListPanelVisible(plugin);
		if (el.style) el.style.display = hide ? "none" : "";
		if (hide) return;
		// 底栏只显示「云同步 ·」后面的短句，更省地方
		const short = text.replace(/^云同步 · /, "");
		ops.writeExplorerStatus(plugin, el, short);
		ops.applyExplorerStatusClasses(plugin, el, short);
	} catch {
		/* 抽屉未打开或 DOM 不可用 */
	}
}

export function applyExplorerStatusClasses(plugin: CloudMergeSync, el: any, short: string) : void {
	el.classList?.remove?.("is-busy", "is-error", "is-ok");
	if (short.includes("失败") || short.includes("中断") || short.includes("令牌")) {
		el.classList?.add?.("is-error");
	} else if (short.includes("同步中") || short.includes("后台已暂停") || short.includes("重试") || short.includes("取消")) {
		el.classList?.add?.("is-busy");
	} else if (short.includes("已同步") || short.includes("待命") || /\d{1,2}:\d{2}/.test(short)) {
		el.classList?.add?.("is-ok");
	}
}

export function writeExplorerStatus(plugin: CloudMergeSync, el: any, short: string) : void {
	renderExplorerStatusContent(el, {
		text: short,
		parts: plugin.status.explorerProgressParts,
		ariaLabel: short,
	});
}


/** 1.1.13：手机端文件列表抽屉顶部固定放一个「同步列表」按钮，避免从「…」切回文件列表后找不到入口 */
export const MOBILE_SYNC_BUTTON_CLASS = "cms-mobile-sync-btn";

export function isPhoneLayout(): boolean {
	if (typeof document === "undefined") return false;
	const body = document.body;
	if (!body) return false;
	let minSide = 0;
	try {
		const w = Number(window.innerWidth || 0);
		const h = Number(window.innerHeight || 0);
		if (w > 0 && h > 0) minSide = Math.min(w, h);
	} catch {
		/* ignore */
	}
	// iPad 即使被 Obsidian 标成 is-mobile / is-phone 也不显示手机悬浮按钮
	if (body.classList?.contains?.("is-tablet")) return false;
	if (minSide > 600) return false;
	if (body.classList?.contains?.("is-phone")) return true;
	if (!body.classList?.contains?.("is-mobile")) return false;
	return minSide > 0 && minSide <= 500;
}

export function attachMobileSyncEntry(plugin: CloudMergeSync): void {
	if (typeof document === "undefined") return;
	try {
		// 1.1.15：这个悬浮按钮只给手机用；iPad 侧栏布局不同，塞进去会叠在右下角齿轮上。
		// 用自己挂的 body class 控制手机专用样式，避免 iPad 也被 Obsidian 的 is-mobile / is-phone 命中。
		const phone = isPhoneLayout();
		try {
			document.body?.classList?.toggle?.("cms-phone-layout", phone);
		} catch {
			/* ignore */
		}
		if (!phone) {
			document.querySelectorAll?.("." + MOBILE_SYNC_BUTTON_CLASS).forEach((n: any) => n.remove?.());
			return;
		}
		// 挂在抽屉标题栏（显示「1 ⌄」那一行）里，用绝对定位放右上角，不撑高标题栏
		const header =
			document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header") ||
			document.querySelector(".workspace-drawer-header") ||
			document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header-info") ||
			document.querySelector(".workspace-drawer-header-info");
		if (!header) return;
		let btn: any = header.querySelector("." + MOBILE_SYNC_BUTTON_CLASS);
		if (!btn) {
			btn = document.createElement("button");
			btn.className = MOBILE_SYNC_BUTTON_CLASS;
			btn.textContent = "同步列表";
			btn.setAttribute?.("aria-label", "打开同步列表");
			header.appendChild(btn);
		}
		btn.onclick = (ev: any) => {
			ev?.stopPropagation?.();
			ev?.preventDefault?.();
			void ops.openSyncListPanel(plugin);
		};
	} catch {
		/* DOM 结构不同就跳过，不影响其它入口 */
	}
}

export function attachExplorerStatus(plugin: CloudMergeSync) : void {
	if (typeof document === "undefined") return;
	try {
		attachMobileSyncEntry(plugin);
	} catch {
		/* ignore */
	}
	try {
		const host = findExplorerCountHost(document);
		if (!host) {
			plugin.status.explorerStatusEl = null;
			ops.ensureExplorerStatusObserver(plugin);
			return;
		}
		const el = ensureExplorerSyncStatusEl(host);
		plugin.status.explorerStatusEl = el;
		if (el) {
			try {
				el.setAttribute?.("title", "点击展开 / 收起同步列表");
				el.onclick = (ev: any) => {
					ev?.stopPropagation?.();
					ev?.preventDefault?.();
					void ops.toggleSyncListPanel(plugin);
				};
			} catch {
				/* ignore */
			}
		}
		if (el) {
			const hide = ops.syncListPanelVisible(plugin);
			if (el.style) el.style.display = hide ? "none" : "";
			if (hide) {
				ops.ensureExplorerStatusObserver(plugin);
				return;
			}
		}
		if (el && plugin.status.lastStatusText) {
			const short = plugin.status.lastStatusText.replace(/^云同步 · /, "");
			ops.writeExplorerStatus(plugin, el, short);
			ops.applyExplorerStatusClasses(plugin, el, short);
		}
		ops.ensureExplorerStatusObserver(plugin);
	} catch {
		plugin.status.explorerStatusEl = null;
	}
}

export function ensureExplorerStatusObserver(plugin: CloudMergeSync) : void {
	if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
	if (plugin.status.explorerStatusObserver) return;
	try {
		const obs = new MutationObserver(() => {
			// 抽屉重绘会丢掉我们的节点；下一帧补回，避免在 observer 回调里同步改 DOM 死循环
			const host = findExplorerCountHost(document);
			const el: any = plugin.status.explorerStatusEl;
			const missing = !host || !el || !(host as any).contains?.(el);
			// 1.1.13：从同步列表切回文件列表后，若节点还留着但仍是面板打开时隐藏的状态，也要恢复显示
			const staleHidden =
				!missing &&
				el?.style?.display === "none" &&
				!ops.syncListPanelVisible(plugin);
			let buttonMissing = false;
			try {
				if (isPhoneLayout()) {
					const header =
						document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header") ||
						document.querySelector(".workspace-drawer-header") ||
						document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header-info") ||
						document.querySelector(".workspace-drawer-header-info");
					buttonMissing = !!header && !header.querySelector("." + MOBILE_SYNC_BUTTON_CLASS);
				}
			} catch {
				/* ignore */
			}
			if (!missing && !staleHidden && !buttonMissing) return;
			globalThis.setTimeout(() => {
				const latest: any = plugin.status.explorerStatusEl;
				if (latest?.style && !ops.syncListPanelVisible(plugin)) latest.style.display = "";
				ops.attachExplorerStatus(plugin);
				if (plugin.status.lastStatusText) ops.paintExplorerStatus(plugin, plugin.status.lastStatusText);
			}, 0);
		});
		obs.observe(document.body, { childList: true, subtree: true });
		plugin.status.explorerStatusObserver = obs;
	} catch {
		plugin.status.explorerStatusObserver = null;
	}
}

export function detachExplorerStatus(plugin: CloudMergeSync) : void {
	try {
		plugin.status.explorerStatusObserver?.disconnect?.();
	} catch {
		/* ignore */
	}
	plugin.status.explorerStatusObserver = null;
	try {
		plugin.status.explorerStatusEl?.remove?.();
	} catch {
		/* ignore */
	}
	plugin.status.explorerStatusEl = null;
	try {
		document.querySelectorAll?.("." + MOBILE_SYNC_BUTTON_CLASS).forEach((n: any) => n.remove?.());
		document.body?.classList?.remove?.("cms-phone-layout");
	} catch {
		/* ignore */
	}
}

export function refreshConflictBadge(plugin: CloudMergeSync) : void {
	try {
		const n = plugin.conflict.records.length;
		if (n > 0) {
			plugin.status.ribbonEl?.addClass?.("cms-ribbon-conflict");
			plugin.status.ribbonEl?.setAttribute?.("aria-label", `云同步 · ${n} 个未处理冲突（点击展开同步列表）`);
		} else {
			plugin.status.ribbonEl?.removeClass?.("cms-ribbon-conflict");
			plugin.status.ribbonEl?.setAttribute?.("aria-label", "云同步：展开 / 收起同步列表");
		}
		ops.notifySyncListChanged(plugin);
	} catch {
		/* ribbon 不可用就算了 */
	}
}
