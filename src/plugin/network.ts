import type CloudMergeSync from "../cloud-merge-sync";
import { requestUrl } from "obsidian";

export function url(plugin: CloudMergeSync, p: string) : string {
	// 更新包可能来自 GitHub 的绝对地址
	if (/^https?:\/\//i.test(p)) return p;
	return plugin.settings.serverUrl.replace(/\/+$/, "") + p;
}

export function headers(plugin: CloudMergeSync) : Record<string, string> {
	const h: Record<string, string> = {};
	if (plugin.settings.token) h["X-Sync-Token"] = plugin.settings.token;
	if (plugin.settings.deviceId) h["X-Device-Id"] = plugin.settings.deviceId;
	if (plugin.settings.deviceName) h["X-Device-Name"] = plugin.settings.deviceName;
	const platform = plugin.platformName();
	if (platform) h["X-Device-Platform"] = platform;
	return h;
}

export function platformName(plugin: CloudMergeSync) : string {
	const ua = String((globalThis as any).navigator?.userAgent ?? "");
	if (/iPad/i.test(ua)) return "iPadOS";
	if (/iPhone|iPod/i.test(ua)) return "iOS";
	if (/Android/i.test(ua)) return "Android";
	if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
	if (/Windows/i.test(ua)) return "Windows";
	if (/Linux/i.test(ua)) return "Linux";
	return "";
}

export function headersFor(plugin: CloudMergeSync, p: string) : Record<string, string> {
	if (/^https?:\/\//i.test(p)) return {};
	return plugin.headers();
}

export async function req(plugin: CloudMergeSync, opt: any, timeoutMs: number) : Promise<any> {
	let timer: any = null;
	const timeout = new Promise<never>((_, reject) => {
		timer = globalThis.setTimeout(() => reject(new Error("网络超时（连接被挂起）")), timeoutMs);
	});
	try {
		return await Promise.race([requestUrl(opt), timeout]);
	} finally {
		globalThis.clearTimeout(timer);
		plugin.lastTick = Date.now();
	}
}

export async function getJson(plugin: CloudMergeSync, p: string, timeoutMs = 30000) : Promise<any> {
	return plugin.withRetry(async () => {
		const res = await plugin.req({ url: plugin.url(p), method: "GET", headers: plugin.headersFor(p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return res.json;
	});
}

export async function getBin(plugin: CloudMergeSync, p: string, timeoutMs = 120000) : Promise<ArrayBuffer> {
	return plugin.withRetry(async () => {
		const res = await plugin.req({ url: plugin.url(p), method: "GET", headers: plugin.headersFor(p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return res.arrayBuffer;
	});
}

export async function getText(plugin: CloudMergeSync, p: string, timeoutMs = 60000) : Promise<string> {
	return plugin.withRetry(async () => {
		const res = await plugin.req({ url: plugin.url(p), method: "GET", headers: plugin.headersFor(p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return String(res.text ?? "");
	});
}
