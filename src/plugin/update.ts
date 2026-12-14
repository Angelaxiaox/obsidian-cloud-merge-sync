import type CloudMergeSync from "../cloud-merge-sync";
import { Notice } from "obsidian";
import { sha256Hex, GITHUB_DL_LATEST, isNewerVersion, type UpdateMode } from "../types";
import { UpdateReadyModal } from "../ui/update-ready-modal";
import { CHANGELOG, type ChangelogEntry } from "../changelog";
import { ops } from "./ops";

export function runningVersion(plugin: CloudMergeSync) : string {
	return plugin.manifest.version;
}

export function installedVersion(plugin: CloudMergeSync) : string {
	return plugin.updates.diskVersion && isNewerVersion(plugin.updates.diskVersion, plugin.manifest.version)
		? plugin.updates.diskVersion
		: plugin.manifest.version;
}

export function currentVersion(plugin: CloudMergeSync) : string {
	return ops.installedVersion(plugin);
}

export function pluginDir(plugin: CloudMergeSync) : string {
	const cfg = (plugin.app.vault as any).configDir || ".obsidian";
	const id = plugin.manifest.id;
	const own = (plugin.manifest.dir || "").replace(/\/+$/, "");
	if (own && own.endsWith(`/plugins/${id}`)) return own;
	return `${cfg}/plugins/${id}`;
}

export async function readDiskVersion(plugin: CloudMergeSync) : Promise<string> {
	try {
		const raw: string = await (plugin.app.vault.adapter as any).read(`${ops.pluginDir(plugin)}/manifest.json`);
		const v = JSON.parse(raw)?.version;
		if (typeof v === "string" && v) plugin.updates.diskVersion = v;
	} catch {
		/* 读不到就沿用内存里的 */
	}
	return ops.currentVersion(plugin);
}

export function updateMode(plugin: CloudMergeSync) : UpdateMode {
	if (plugin.settings.updateMode === "auto" || plugin.settings.updateMode === "notify" || plugin.settings.updateMode === "off") {
		return plugin.settings.updateMode;
	}
	return plugin.settings.autoUpdate === false ? "off" : "auto";
}

export async function githubRelease(plugin: CloudMergeSync) : Promise<any | null> {
	const manifestUrl = `${GITHUB_DL_LATEST}/manifest.json`;
	try {
		const man = await ops.getJsonOnce(plugin, manifestUrl, 6000);
		const ver = String(man?.version ?? "");
		if (!ver) return null;
		return {
			source: "github",
			version: ver,
			manifest: man,
			mainUrl: `${GITHUB_DL_LATEST}/main.js`,
			stylesUrl: `${GITHUB_DL_LATEST}/styles.css`,
			size: 0,
			sha256: "",
		};
	} catch {
		return null;
	}
}

export async function checkUpdate(plugin: CloudMergeSync, silent: boolean, manual = false) : Promise<void> {
	if (plugin.updates.busy) {
		// 已经在查：这一次点击并进当前这一轮，不再排第二轮。
		// 若当前是静默自动检查，结束时仍把结果告诉用户。
		if (manual) plugin.updates.userClicked = true;
		return;
	}
	// 手动检查不受「自动检查更新」开关影响，否则点了按钮会毫无反应
	if (!manual && ops.updateMode(plugin) === "off") return;
	// 一分钟内重复触发（启动检查 + 手动点击）只算一次，避免两轮下载叠在一起
	if (silent && Date.now() - plugin.updates.lastCheckAt < 60000) return;
	plugin.updates.lastCheckAt = Date.now();
	// 自动检查碰上同步就稍后再问。手动点「检查更新」当场查这一次，不排到同步结束后再查。
	if (plugin.run.syncing && !manual) {
		globalThis.setTimeout(() => void ops.checkUpdate(plugin, silent, manual), 60000);
		return;
	}
	plugin.updates.busy = true;
	if (manual) plugin.updates.userClicked = true;
	let updNotice: Notice | null = null;
	try {
		// 服务器和 GitHub 同时问，任何一个慢都不拖住另一个
		const [info, gh] = await Promise.all([
			ops.getJsonOnce(plugin, "/v1/plugin/latest", 6000),
			ops.githubRelease(plugin),
		]);
		const srvVer = String(info?.version ?? "");
		const ghVer = String(gh?.version ?? "");
		let remote = "";
		let pack: any = null;
		if (srvVer) {
			remote = srvVer;
			pack = {
				source: "server",
				version: srvVer,
				manifest: info?.manifest ?? null,
				mainUrl: "/v1/plugin/main.js",
				stylesUrl: "/v1/plugin/styles.css",
				size: Number(info?.size ?? 0),
				sha256: String(info?.sha256 ?? ""),
			};
		}
		if (ghVer && (!remote || isNewerVersion(ghVer, remote))) {
			remote = ghVer;
			pack = gh;
		}
		if (remote) {
			plugin.updates.latestRemote = { version: remote, checkedAt: Date.now() };
			plugin.updates.remoteNotes =
				pack?.source === "server" && Array.isArray(info?.notes) ? info.notes.map((x: any) => String(x)) : [];
		}
		if (!remote) {
			if (!silent || plugin.updates.userClicked) new Notice("检查更新失败：服务器和 GitHub 都连不上", 6000);
			return;
		}
		const cur = await ops.readDiskVersion(plugin);
		// 已经落盘过的版本就不再下载。热更新后内存里的 manifest 版本没变，
		// 只比对 manifest 会造成"下完又发现有新版"的死循环。
		const done = plugin.settings.installedVersion ?? "";
		const baseline = isNewerVersion(done, cur) ? done : cur;
		if (!remote || !isNewerVersion(remote, baseline)) {
			if (!silent || plugin.updates.userClicked) new Notice(`已是最新版本 ${cur}`);
			return;
		}
		if (ops.updateMode(plugin) === "notify" && !manual && !plugin.updates.userClicked) {
			new Notice(`发现新版本 ${remote}，可在设置里手动更新`, 8000);
			return;
		}

		// 新版本要求的 Obsidian 比当前还高：装上去重启就加载不了，宁可不更新
		const needApp = String(pack?.manifest?.minAppVersion ?? "");
		const haveApp = String((plugin.app as any).appVersion ?? "");
		if (needApp && haveApp && isNewerVersion(needApp, haveApp)) {
			new Notice(`新版本需要 Obsidian ${needApp}，当前是 ${haveApp}，已跳过`, 10000);
			return;
		}

		// 全程只用一条提示，避免一次更新弹四五个浮窗
		updNotice = new Notice(`正在更新到 ${remote}…`, 0);
		const expected = String(pack?.sha256 ?? "");
		const expectSize = Number(pack?.size ?? 0);
		const buf = await ops.getBin(plugin, pack.mainUrl, 180000);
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
		const dir = ops.pluginDir(plugin);
		const adapter: any = plugin.app.vault.adapter;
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
		const manOk = pack?.manifest && pack.manifest.id === plugin.manifest.id ? pack.manifest : null;
		await adapter.write(
			`${dir}/manifest.json`,
			JSON.stringify(manOk ?? { ...plugin.manifest, version: remote }, null, "\t")
		);
		// 样式表一起更新，否则手机端排版还是旧样式
		try {
			const css = await ops.getText(plugin, pack.stylesUrl);
			if (css.trim()) await adapter.write(`${dir}/styles.css`, css);
		} catch {
			/* 老服务端没有这个文件就算了 */
		}

		// 先记下落盘版本：就算 Obsidian 没刷新内存里的 manifest，也不会反复下载
		plugin.settings.installedVersion = remote;
		plugin.updates.diskVersion = remote;
		await ops.persist(plugin);

		// 只写盘，不自动重载。从插件自己的回调里 disable/enable 会把设置页顶掉，
		// 移动端还会在插件列表里留下重复条目，并把自己再触发一遍。
		updNotice.hide();
		if (!silent || plugin.updates.userClicked) {
			try {
				new UpdateReadyModal(plugin, remote).open();
			} catch {
				new Notice(`插件已更新到 ${remote}，重启 Obsidian 后生效`, 10000);
			}
		} else {
			new Notice(`插件已更新到 ${remote}，重启 Obsidian 后生效`, 10000);
		}
	} catch (e: any) {
		if (!silent || plugin.updates.userClicked) {
			new Notice(`更新失败：${e?.message ?? e}；可以在 BRAT 里点 Check for updates 更新`, 12000);
		}
	} finally {
		try {
			updNotice?.hide();
		} catch {
			/* 提示可能已经关了 */
		}
		plugin.updates.busy = false;
		plugin.updates.userClicked = false;
	}
}

export function changelogEntries(plugin: CloudMergeSync) : ChangelogEntry[] {
	const list = CHANGELOG.map((e) => ({ ...e, items: [...e.items] }));
	const remoteVer = plugin.updates.latestRemote.version;
	if (remoteVer && plugin.updates.remoteNotes.length) {
		const hit = list.find((e) => e.version === remoteVer);
		if (hit) hit.items = [...plugin.updates.remoteNotes];
		else list.unshift({ version: remoteVer, date: "", items: [...plugin.updates.remoteNotes] });
	}
	return list;
}
