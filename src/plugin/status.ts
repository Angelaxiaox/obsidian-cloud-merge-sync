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

export function showChunkStatus(plugin: CloudMergeSync, text: string) : void {
	if (plugin.progress.phase && plugin.progress.phase !== "scan") {
		// 先按当前传输字节重算紧凑进度（含网速），再把桌面状态栏换成文件名百分比
		plugin.paint(true);
		plugin.statusEl?.setText?.(text);
		return;
	}
	plugin.setStatus(text);
}

export function displaySpeedBps(plugin: CloudMergeSync) : number | null {
	const sp = computeSpeedBps(plugin.speedSamples);
	if (sp != null && Number.isFinite(sp) && sp > 0) plugin.lastSpeedBps = sp;
	return plugin.lastSpeedBps;
}

export function fmtBytes(plugin: CloudMergeSync, n: number) : string {
	if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
	if (n >= 1024) return Math.round(n / 1024) + "KB";
	return Math.max(0, Math.round(n)) + "B";
}

export function progressText(plugin: CloudMergeSync) : string {
	const p = plugin.progress;
	if (!p.phase) return "";
	const speedBps = p.phase === "scan" ? null : plugin.displaySpeedBps();
	return formatProgressStatus({
		phase: p.phase,
		done: p.done,
		total: p.total,
		speedBps,
	});
}

export function noteTransferBytes(plugin: CloudMergeSync, n: number) : void {
	if (!plugin.syncing) return;
	if (!Number.isFinite(n) || n <= 0) return;
	plugin.transferBytes += n;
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
	if (issues) return `云同步 · 已同步 ${time}${tail} · ${issues}`;
	return `云同步 · 已同步 ${time}${tail}`;
}

export function paint(plugin: CloudMergeSync, force = false) : void {
	if (!plugin.progress.phase) return;
	const now = Date.now();
	if (!force && now - plugin.lastPaint < 200) return;
	plugin.lastPaint = now;
	if (plugin.progress.phase !== "scan") {
		plugin.speedSamples = pushSpeedSample(plugin.speedSamples, plugin.transferBytes, now);
	}
	const text = plugin.progressText();
	const p = plugin.progress;
	const parts = compactProgressParts({
		phase: p.phase,
		done: p.done,
		total: p.total,
		speedBps: p.phase === "scan" ? null : plugin.displaySpeedBps(),
	});
	plugin.setStatus("云同步 · " + text, { explorerParts: parts.length ? parts : null });
}

export function setStatus(plugin: CloudMergeSync, text: string, opts?: { explorerParts?: CompactProgressPart[] | null }) : void {
	plugin.lastStatusText = text;
	plugin.explorerProgressParts = opts?.explorerParts ?? null;
	try {
		plugin.statusEl?.setText(text);
	} catch {
		/* 状态栏不可用就算了 */
	}
	plugin.paintExplorerStatus(text);
	// 手机端没有状态栏，丝带图标的提示和呼吸灯就是桌面外的进度信号
	try {
		plugin.ribbonEl?.setAttribute?.("aria-label", text);
		plugin.ribbonEl?.setAttribute?.("title", text);
		if (text.includes("同步中") || text.includes("后台已暂停")) plugin.ribbonEl?.addClass?.("cms-ribbon-busy");
		else plugin.ribbonEl?.removeClass?.("cms-ribbon-busy");
	} catch {
		/* 忽略 */
	}
}

export function paintExplorerStatus(plugin: CloudMergeSync, text: string) : void {
	try {
		plugin.attachExplorerStatus();
		const el: any = plugin.explorerStatusEl;
		if (!el) return;
		// 底栏只显示「云同步 ·」后面的短句，更省地方
		const short = text.replace(/^云同步 · /, "");
		plugin.writeExplorerStatus(el, short);
		plugin.applyExplorerStatusClasses(el, short);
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
		parts: plugin.explorerProgressParts,
		ariaLabel: short,
	});
}

export function attachExplorerStatus(plugin: CloudMergeSync) : void {
	if (typeof document === "undefined") return;
	try {
		const host = findExplorerCountHost(document);
		if (!host) {
			plugin.explorerStatusEl = null;
			return;
		}
		const el = ensureExplorerSyncStatusEl(host);
		plugin.explorerStatusEl = el;
		if (el && plugin.lastStatusText) {
			const short = plugin.lastStatusText.replace(/^云同步 · /, "");
			plugin.writeExplorerStatus(el, short);
			plugin.applyExplorerStatusClasses(el, short);
		}
		plugin.ensureExplorerStatusObserver();
	} catch {
		plugin.explorerStatusEl = null;
	}
}

export function ensureExplorerStatusObserver(plugin: CloudMergeSync) : void {
	if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
	if (plugin.explorerStatusObserver) return;
	try {
		const obs = new MutationObserver(() => {
			// 抽屉重绘会丢掉我们的节点；下一帧补回，避免在 observer 回调里同步改 DOM 死循环
			const host = findExplorerCountHost(document);
			const missing =
				!host ||
				!plugin.explorerStatusEl ||
				!(host as any).contains?.(plugin.explorerStatusEl);
			if (!missing) return;
			globalThis.setTimeout(() => {
				plugin.attachExplorerStatus();
				if (plugin.lastStatusText) plugin.paintExplorerStatus(plugin.lastStatusText);
			}, 0);
		});
		obs.observe(document.body, { childList: true, subtree: true });
		plugin.explorerStatusObserver = obs;
	} catch {
		plugin.explorerStatusObserver = null;
	}
}

export function detachExplorerStatus(plugin: CloudMergeSync) : void {
	try {
		plugin.explorerStatusObserver?.disconnect?.();
	} catch {
		/* ignore */
	}
	plugin.explorerStatusObserver = null;
	try {
		plugin.explorerStatusEl?.remove?.();
	} catch {
		/* ignore */
	}
	plugin.explorerStatusEl = null;
}

export function refreshConflictBadge(plugin: CloudMergeSync) : void {
	try {
		const n = plugin.conflicts.length;
		if (n > 0) {
			plugin.ribbonEl?.addClass?.("cms-ribbon-conflict");
			plugin.ribbonEl?.setAttribute?.("aria-label", `云同步 · ${n} 个未处理冲突`);
		} else {
			plugin.ribbonEl?.removeClass?.("cms-ribbon-conflict");
			plugin.ribbonEl?.setAttribute?.("aria-label", "云同步：立即同步");
		}
	} catch {
		/* ribbon 不可用就算了 */
	}
}
