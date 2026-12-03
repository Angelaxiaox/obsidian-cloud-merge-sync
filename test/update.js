// 热更新逻辑测试：不重复下载、不自动重载、能清理重复安装
const assert = require("assert");
const PluginClass = require("./plugin.cjs").default;

const OWN = ".obsidian/plugins/obsidian-cloud-merge-sync";

function makePlugin(overrides = {}) {
	const written = [];
	const renamed = [];
	let manifestOnDisk = JSON.stringify({ id: "obsidian-cloud-merge-sync", version: "0.6.4" });
	const adapter = {
		write: async (p, d) => {
			written.push(["write", p, d.length]);
			if (p.endsWith("/manifest.json")) manifestOnDisk = d;
		},
		writeBinary: async (p, d) => void written.push(["bin", p, d.length]),
		read: async (p) => {
			if (p === `${OWN}/manifest.json`) return manifestOnDisk;
			throw new Error("not found: " + p);
		},
		list: async () => ({ files: [], folders: [OWN] }),
		rename: async (a, b) => void renamed.push([a, b]),
	};
	const app = {
		vault: { configDir: ".obsidian", adapter },
		plugins: {
			reloaded: 0,
			disablePlugin() {
				this.reloaded++;
				throw new Error("不应该自动重载");
			},
			enablePlugin() {
				this.reloaded++;
			},
		},
		workspace: { onLayoutReady() {} },
	};
	const p = new PluginClass(app, { id: "obsidian-cloud-merge-sync", version: "0.6.4", dir: OWN });
	p.settings = {
		serverUrl: "http://example",
		token: "t",
		autoUpdate: true,
		updateMode: "auto",
		installedVersion: "",
		autoRetry: true,
		autoSyncMinutes: 5,
		syncOnFocus: true,
		vaultId: "main",
		deviceName: "d",
		excluded: "",
		lastRev: 0,
		lastSync: 0,
		...(overrides.settings || {}),
	};
	p.persisted = 0;
	p.persist = async () => void p.persisted++;
	p.getJson = async () => ({
		version: "0.6.5",
		size: 100,
		has_styles: true,
		manifest: { id: "obsidian-cloud-merge-sync", version: "0.6.5", name: "Cloud Merge Sync" },
	});
	p.getBin = async () => Buffer.alloc(100);
	p.getText = async () => ".cms-log{}";
	p.latestRemote = { version: "", checkedAt: 0 };
	p.remoteNotes = [];
	return { p, written, renamed, app };
}

let pass = 0;
let fail = 0;
function check(name, cond, extra) {
	if (cond) {
		pass++;
		console.log("  OK  " + name);
	} else {
		fail++;
		console.log("  FAIL " + name + (extra !== undefined ? "  " + extra : ""));
	}
}

(async () => {
	// 1. 第一次检查：下载 + 落盘，但不重载
	{
		const { p, written, app } = makePlugin();
		await p.checkUpdate(false);
		check(
			"下载了 main.js",
			written.some((w) => (w[1] === `${OWN}/main.js.new` || w[1] === `${OWN}/main.js`) && w[0] === "bin")
		);
		check("写了 manifest", written.some((w) => w[1] === `${OWN}/manifest.json`));
		check("写了样式表", written.some((w) => w[1] === `${OWN}/styles.css`));
		check("没触发自动重载", app.plugins.reloaded === 0, app.plugins.reloaded);
		check("落盘版本记住了", p.settings.installedVersion === "0.6.5", p.settings.installedVersion);
		check("当前版本读到磁盘的", p.currentVersion() === "0.6.5", p.currentVersion());
	}

	// 2. 下载被截断：绝不能把半截 main.js 写进去
	{
		const { p, written } = makePlugin();
		p.getBin = async () => Buffer.alloc(50); // 服务器声明 100
		await p.checkUpdate(false);
		check(
			"截断的包不落盘",
			!written.some((w) => w[1] === `${OWN}/main.js` || w[1] === `${OWN}/main.js.new`),
			JSON.stringify(written.map((w) => w[1]))
		);
	}

	// 3. 哈希不对：同样不能落盘
	{
		const { p, written } = makePlugin();
		const crypto = require("crypto");
		const good = Buffer.alloc(100, 7);
		p.getBin = async () => Buffer.alloc(100, 9);
		const base = p.getJson;
		p.getJson = async () => ({
			...(await base()),
			sha256: crypto.createHash("sha256").update(good).digest("hex"),
		});
		await p.checkUpdate(false);
		check(
			"哈希不一致的包不落盘",
			!written.some((w) => w[1] === `${OWN}/main.js` || w[1] === `${OWN}/main.js.new`),
			JSON.stringify(written.map((w) => w[1]))
		);
	}

	// 4. 同版本再检查：manifest 还是 0.6.4，但已装 0.6.5，不能重复下载
	{
		const { p, written } = makePlugin();
		await p.checkUpdate(false);
		const before = written.length;
		await p.checkUpdate(false);
		const first = p.settings.installedVersion;
		p.diskVersion = ""; // 模拟内存 manifest 没刷新、磁盘也没读到
		await p.checkUpdate(false);
		check("重复检查不再下载", written.length === before, written.length - before);
		check("版本标记没被改坏", p.settings.installedVersion === first);
	}

	// 3. 只提示模式：不下载
	{
		const { p, written } = makePlugin({ settings: { updateMode: "notify" } });
		await p.checkUpdate(false);
		check("只提示模式不下载", written.length === 0, written.length);
	}

	// 4. 关闭更新：一次请求都不发
	{
		const { p, written } = makePlugin({ settings: { updateMode: "off" } });
		let called = 0;
		p.getJson = async () => {
			called++;
			return {};
		};
		await p.checkUpdate(false);
		check("关闭后不请求服务器", called === 0 && written.length === 0);
	}

	// 5. 重复安装清理：只停用别人，不动自己
	{
		const { p, renamed } = makePlugin();
		const extra = ".obsidian/plugins/obsidian-cloud-merge-sync 2";
		p.app.vault.adapter.list = async () => ({ files: [], folders: [OWN, extra] });
		p.app.vault.adapter.read = async (path) => {
			if (path.endsWith("manifest.json")) return JSON.stringify({ id: "obsidian-cloud-merge-sync", version: "0.6.4" });
			throw new Error("nope");
		};
		const n = await p.disableDuplicateInstalls();
		check("识别出 1 份重复副本", n === 1, n);
		check("只改了副本的 manifest", renamed.length === 1 && renamed[0][0].startsWith(extra), JSON.stringify(renamed));
	}

	// 6. 拿不到自身目录时不动任何文件
	{
		const { p, renamed } = makePlugin();
		p.manifest.dir = undefined;
		const n = await p.disableDuplicateInstalls();
		check("不知道自己在哪就不清理", n === 0 && renamed.length === 0);
	}

	// 7. manifest.dir 缺失时，手动扫描仍能列出副本（设置页清理靠它）
	{
		const { p } = makePlugin();
		p.manifest.dir = undefined;
		const extra = ".obsidian/plugins/cloud-merge-sync 2";
		p.app.vault.adapter.list = async () => ({ files: [], folders: [OWN, extra] });
		p.app.vault.adapter.read = async (path) => {
			if (path.endsWith("manifest.json"))
				return JSON.stringify({ id: "obsidian-cloud-merge-sync", name: "Cloud Merge Sync", version: "0.6.4" });
			throw new Error("nope");
		};
		const dups = await p.scanDuplicates();
		check("扫描到 2 份安装", dups.length === 2, dups.length);
		check(
			"认出自己那份",
			dups.some((d) => d.self && d.dir === OWN),
			JSON.stringify(dups.map((d) => [d.dir, d.self]))
		);
	}

	// 8. 删除副本：拒绝删自己，能删别人
	{
		const { p } = makePlugin();
		const extra = ".obsidian/plugins/cloud-merge-sync 2";
		const removed = [];
		p.app.vault.adapter.rmdir = async (path, recursive) => void removed.push([path, recursive]);
		check("不删当前这份", (await p.removeDuplicateDir(OWN)) === false && removed.length === 0);
		check(
			"能删副本目录",
			(await p.removeDuplicateDir(extra)) === true && removed[0][0] === extra && removed[0][1] === true
		);
	}

	console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
	process.exit(fail ? 1 : 0);
})();
