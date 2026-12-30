import type CloudMergeSync from "../cloud-merge-sync";
import { requestUrl } from "obsidian";
import { sleep, SUPERSEDED } from "../types";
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
	if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
	let timer: any = null;
	const timeout = new Promise<never>((_, reject) => {
		timer = globalThis.setTimeout(() => reject(new Error("网络超时（连接被挂起）")), timeoutMs);
	});
	try {
		const res = await Promise.race([requestUrl(opt), timeout]);
		if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
		return res;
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

export type BinDownloadOptions = {
	/** 文件总大小（manifest 给出）；大于分块阈值时按 Range 分块下载，避免大文件撞固定超时 */
	size?: number;
	/** 每收到一块回调累计字节数；用于单文件进度图标和实时网速 */
	onProgress?: (done: number, total: number) => void;
	/** 同步取消/插件卸载时尽快停掉后续分块 */
	shouldStop?: () => boolean;
};

const BIN_CHUNK = 1024 * 1024;
/** 估算超时：按最低 50KB/s 留 1.5 倍余量，单块最低 60 秒 */
function binTimeoutFor(bytes: number) : number {
	return Math.max(60000, Math.ceil((Math.max(1, bytes) / (50 * 1024)) * 1000 * 1.5));
}

async function getBinChunked(plugin: CloudMergeSync, p: string, opts: BinDownloadOptions, total: number) : Promise<ArrayBuffer> {
	const out = new Uint8Array(total);
	let offset = 0;
	opts.onProgress?.(0, total);
	while (offset < total) {
		if ((plugin as any).unloaded || opts.shouldStop?.()) throw new Error(SUPERSEDED);
		const end = Math.min(offset + BIN_CHUNK, total) - 1;
		const expect = end - offset + 1;
		const timeoutMs = Math.max(120000, binTimeoutFor(expect));
		let done = false;
		let lastErr: any = null;
		for (let attempt = 1; attempt <= 3; attempt++) {
			if ((plugin as any).unloaded || opts.shouldStop?.()) throw new Error(SUPERSEDED);
			try {
				const headers = { ...ops.headersFor(plugin, p), Range: `bytes=${offset}-${end}` };
				const res = await ops.req(plugin,
					{ url: ops.url(plugin, p), method: "GET", headers, throw: false },
					timeoutMs
				);
				if (res.status >= 400) {
					const err: any = new Error(`${p} -> HTTP ${res.status}`);
					err.status = res.status;
					throw err;
				}
				const ab = res.arrayBuffer as ArrayBuffer;
				const bytes = new Uint8Array(ab);
				if (res.status === 200) {
					// 服务端不支持 Range：返回的是完整文件
					if (bytes.byteLength >= total && offset === 0) {
						out.set(bytes.subarray(0, total), 0);
						offset = total;
						opts.onProgress?.(total, total);
						return out.buffer;
					}
					if (bytes.byteLength === total) {
						out.set(bytes.subarray(offset, end + 1), offset);
						offset += expect;
						opts.onProgress?.(offset, total);
						done = true;
						break;
					}
					throw new Error(`分块下载响应异常（HTTP 200，${bytes.byteLength}/${total}）`);
				}
				if (bytes.byteLength < expect) {
					throw new Error(`分块下载不完整（${offset}/${total}）`);
				}
				out.set(bytes.subarray(0, expect), offset);
				offset += expect;
				opts.onProgress?.(offset, total);
				done = true;
				break;
			} catch (e: any) {
				lastErr = e;
				const msg = String(e?.message ?? e);
				if (msg === SUPERSEDED) throw e;
				if ((plugin as any).unloaded || opts.shouldStop?.()) throw new Error(SUPERSEDED);
				const st = Number(e?.status ?? 0);
				if (st && st < 500 && st !== 429) throw e;
				if (attempt < 3) await sleep(500 * attempt);
			}
		}
		if (!done) throw lastErr ?? new Error(`分块下载失败（${offset}/${total}）`);
	}
	return out.buffer;
}

export async function getBin(plugin: CloudMergeSync, p: string, timeoutMs = 120000, opts: BinDownloadOptions = {}) : Promise<ArrayBuffer> {
	const size = Math.max(0, Math.floor(Number(opts.size ?? 0) || 0));
	if (size > BIN_CHUNK) return getBinChunked(plugin, p, opts, size);
	const wait = Math.max(timeoutMs || 0, size > 0 ? binTimeoutFor(size) : 120000);
	return ops.withRetry(plugin, async () => {
		const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, wait);
		if (res.status >= 400) {
			const err: any = new Error(`${p} -> HTTP ${res.status}`);
			err.status = res.status;
			throw err;
		}
		const ab = res.arrayBuffer as ArrayBuffer;
		opts.onProgress?.(ab.byteLength, size || ab.byteLength);
		return ab;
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
		if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
		try {
			return await fn();
		} catch (e: any) {
			last = e;
			const raw = String(e?.message ?? e);
			if (raw === SUPERSEDED || (plugin as any).unloaded) throw e;
			const m = /HTTP (\d{3})/.exec(raw);
			const code = m ? Number(m[1]) : 0;
			if (code === 429) {
				// 服务端按 IP 限流：优先按 Retry-After 等，别立刻重试把配额打得更狠
				const h = e?.headers ?? {};
				const ra = Number(h["retry-after"] ?? h["Retry-After"] ?? 0);
				if (i < 2) {
					await sleep(Math.min(30000, ra > 0 ? ra * 1000 : 5000 * (i + 1)));
					if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
					continue;
				}
			}
			if (code && code < 500 && code !== 429) throw e;
			if (i < 2) {
				await sleep(500 * (i + 1));
				if ((plugin as any).unloaded) throw new Error(SUPERSEDED);
			}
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
