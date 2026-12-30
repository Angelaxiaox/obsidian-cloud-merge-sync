import type CloudMergeSync from "../cloud-merge-sync";
import { DeviceTokenModal } from "../ui/device-token-modal";
import { ops } from "./ops";

export async function listDevices(plugin: CloudMergeSync) : Promise<{
		tokens: any[];
		devices: any[];
		mainDevices: any[];
		supportedDevices: boolean;
		serverVersion: string;
	}> {
	const d = await ops.getJson(plugin, "/v1/tokens");
	let serverVersion = String(d.server_version ?? "");
	if (!serverVersion) {
		try {
			const h = await ops.getJson(plugin, "/v1/health", 6000);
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

export async function listTokens(plugin: CloudMergeSync) : Promise<any[]> {
	return (await ops.listDevices(plugin)).tokens;
}

export async function createToken(plugin: CloudMergeSync, name: string) : Promise<string> {
	const d = await ops.post(plugin, "/v1/tokens", { name });
	return d.token;
}

export async function revokeToken(plugin: CloudMergeSync, idOrName: string, name?: string) : Promise<void> {
	const id = name !== undefined ? idOrName : "";
	const nm = name !== undefined ? name : idOrName;
	if (id) await ops.post(plugin, "/v1/tokens", { revoke_id: id });
	else await ops.post(plugin, "/v1/tokens", { revoke: nm });
}

export function showTokens(plugin: CloudMergeSync) : void {
	new DeviceTokenModal(plugin).open();
}

export async function testConnection(plugin: CloudMergeSync) : Promise<string> {
	if (!plugin.settings.serverUrl) return "先填服务器地址";
	try {
		const res = await ops.req(plugin, 
			{ url: ops.url(plugin, "/v1/health"), method: "GET", headers: ops.headers(plugin), throw: false },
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

export function refreshConnectionSettings(plugin: CloudMergeSync) : void {
	plugin.failures.failedPaths.clear();
	plugin.list.failedReasons = {};
	plugin.list.remoteEntries = [];
	plugin.list.remoteCheckedAt = 0;
	plugin.list.remoteError = "";
	ops.clearRetry(plugin);
	ops.stopWatch(plugin);
	ops.startWatch(plugin);
	if (!plugin.run.syncing) ops.setStatus(plugin, plugin.settings.paused ? "云同步 · 已暂停" : "云同步 · 待命");
}
