import type CloudMergeSync from "../cloud-merge-sync";
import { Notice } from "obsidian";
import { DeletedModal } from "../ui/deleted-modal";
import { FailedPathsModal } from "../ui/failed-paths-modal";
import { LogModal } from "../ui/log-modal";
import { ops } from "./ops";
import { shortFailReason } from "../sync-logic";

export function isFatal(plugin: CloudMergeSync, e: any) : boolean {
	const raw = String(e?.message ?? e);
	if (ops.isMissingFileError(plugin, e)) return false;
	if (ops.isLocalError(plugin, e)) return false;
	const m = /HTTP (\d{3})/.exec(raw);
	if (!m) return true; // 网络错误/超时/协议异常：整轮停下来重试更稳
	const code = Number(m[1]);
	if (code === 401 || code === 403) return true;
	if (code >= 500) return true; // 507 磁盘满也走这里
	// 其余 4xx（400 坏路径、409 类型冲突/need-children、429 限流）都按单文件失败处理
	return false;
}

export function isLocalError(plugin: CloudMergeSync, e: any) : boolean {
	const raw = String(e?.message ?? e);
	// 网络/超时类单独归类：不能因为文本里带 timeout / net:: 就误判成本地写盘错误
	if (/已超时|网络超时|net::|timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|EPIPE|socket hang up|fetch failed/i.test(raw)) {
		return false;
	}
	return /ENOSPC|EACCES|EPERM|EROFS|EBUSY|EINVAL|ENAMETOOLONG|EILSEQ|ENOTDIR|EISDIR|EEXIST|already exists|destination file already exists|invalid (?:file|path|name)|filename|文件名|非法|路径不合法|file provider|NSFileProvider|iCloud|文件提供者/i.test(
		raw
	);
}

export function isMissingFileError(plugin: CloudMergeSync, e: any) : boolean {
	return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
		String(e?.message ?? e)
	);
}

export function noteFailure(plugin: CloudMergeSync, path: string, e: any) : void {
	plugin.run.stats.failed++;
	plugin.failures.failedPaths.add(path);
	try {
		plugin.list.failedReasons[path] = shortFailReason(String(e?.message ?? e ?? "同步失败"), 60);
	} catch {
		/* ignore */
	}
	ops.notifySyncListChanged(plugin);
	console.warn("[cloud-merge-sync] 单文件失败:", path, e);
}

export function noteIssue(plugin: CloudMergeSync, kind: "conflict" | "backup" | "deleteRefused" | "oversize", path: string) : void {
	plugin.run.issues[kind]++;
	if (plugin.run.issues.sample.length < 3 && !plugin.run.issues.sample.includes(path)) {
		plugin.run.issues.sample.push(path);
	}
}

export function issueSummary(plugin: CloudMergeSync) : string {
	const r = plugin.run.issues;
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

export function serverErrorText(plugin: CloudMergeSync, e: any) : string {
	const j = e?.json;
	if (j && typeof j === "object") return String(j.error ?? j.message ?? JSON.stringify(j));
	if (e?.text) return String(e.text);
	return String(e?.message ?? e);
}

export function recordLog(plugin: CloudMergeSync, ok: boolean, msg: string) : void {
	const s = plugin.run.stats;
	plugin.index.logs.unshift({
		ts: Date.now(),
		push: s.push,
		pull: s.pull,
		del: s.del,
		conflict: s.conflict,
		rev: plugin.settings.lastRev,
		ok,
		msg,
	});
	if (plugin.index.logs.length > 50) plugin.index.logs.length = 50;
	void ops.persist(plugin);
}

export function getExcludeList(plugin: CloudMergeSync) : string[] {
	return plugin.settings.excluded
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

export async function setExcludeList(plugin: CloudMergeSync, list: string[]) : Promise<void> {
	const uniq = Array.from(
		new Set(list.map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
	);
	plugin.settings.excluded = uniq.join(", ");
	// 排除项变了就从头对一遍清单，否则被跳过的文件永远补不回来。
	// 这里不能把 lastRev 清零：那会误走“首次同步”分支，把本地已经删掉的文件又从云端拉回来。
	plugin.sched.fullRescan = true;
	plugin.sched.pendingFullReconcile = true;
	await ops.persist(plugin);
	await ops.persistQueue(plugin);
}

export function isExcluded(plugin: CloudMergeSync, p: string) : boolean {
	// .git / .obsidian / .trash 不管在第几层都不同步：服务端也会拒绝这些目录，
	// 而且嵌套仓库的 .git 里全是对象文件，传上去只会刷失败。
	const segs = p.split("/");
	if (segs.includes(".git") || segs.includes(".obsidian") || segs.includes(".trash")) return true;
	return ops.getExcludeList(plugin).some((x) => p === x || p.startsWith(x + "/"));
}

export async function mtimeOf(plugin: CloudMergeSync, path: string) : Promise<number> {
	try {
		const st = await plugin.app.vault.adapter.stat(path);
		return st ? Number(st.mtime ?? 0) : 0;
	} catch {
		// 读不到就是读不到，不能返回 Date.now()；否则一次临时失败会被当成“本地刚改过”，永久跳过拉取。
		return 0;
	}
}

export async function pathExists(plugin: CloudMergeSync, p: string) : Promise<boolean> {
	if (plugin.app.vault.getAbstractFileByPath(p)) return true;
	try {
		const st = await plugin.app.vault.adapter.stat(p);
		if (st) return true;
	} catch {
		/* 文件不存在 */
	}
	try {
		const listed = await (plugin.app.vault.adapter as any).list(p);
		return !!listed;
	} catch {
		return false;
	}
}

export function showLog(plugin: CloudMergeSync) : void {
	new LogModal(plugin).open();
}

export function showFailedFiles(plugin: CloudMergeSync) : void {
	new FailedPathsModal(plugin).open();
}

export async function listDeleted(plugin: CloudMergeSync) : Promise<any[]> {
	const d = await ops.getJson(plugin, `/v1/deleted?vault=${encodeURIComponent(plugin.settings.vaultId)}`);
	return d.entries ?? [];
}

export async function showDeleted(plugin: CloudMergeSync) : Promise<void> {
	try {
		const list = await ops.listDeleted(plugin);
		new DeletedModal(plugin, list).open();
	} catch (e: any) {
		new Notice("取最近删除失败：" + (e?.message ?? e), 6000);
	}
}
