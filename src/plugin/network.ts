import type CloudMergeSync from "../cloud-merge-sync";
import { requestUrl } from "obsidian";
import { sleep } from "../types";
import { ops } from "./ops";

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
	const platform = ops.platformName(plugin);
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
	return ops.headers(plugin);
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
		plugin.sched.lastTick = Date.now();
	}
}

export async function getJson(plugin: CloudMergeSync, p: string, timeoutMs = 30000) : Promise<any> {
	return ops.withRetry(plugin, async () => {
		const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return res.json;
	});
}

export async function getBin(plugin: CloudMergeSync, p: string, timeoutMs = 120000) : Promise<ArrayBuffer> {
	return ops.withRetry(plugin, async () => {
		const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return res.arrayBuffer;
	});
}

export async function getText(plugin: CloudMergeSync, p: string, timeoutMs = 60000) : Promise<string> {
	return ops.withRetry(plugin, async () => {
		const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, timeoutMs);
		if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
		return String(res.text ?? "");
	});
}

export async function withRetry<T>(plugin: CloudMergeSync, fn: () => Promise<T>) : Promise<T> {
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

export async function post(plugin: CloudMergeSync, 
		p: string,
		payload: any,
		timeoutMs = 120000,
		extraHeaders: Record<string, string> = {}
	) : Promise<any> {
	return ops.withRetry(plugin, async () => {
		const res = await ops.req(plugin, 
			{
				url: ops.url(plugin, p),
				method: "POST",
				headers: { ...ops.headers(plugin), ...extraHeaders },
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

export async function getJsonOnce(plugin: CloudMergeSync, p: string, timeoutMs: number) : Promise<any | null> {
	try {
		const res = await ops.req(plugin, 
			{ url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false },
			timeoutMs
		);
		if (res.status >= 400) return null;
		return res.json;
	} catch {
		return null;
	}
}
