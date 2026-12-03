// 0.8.0 新能力：目录改名、外部改名、冲突自动策略、整目录恢复
const fs = require("fs");
const path = require("path");
const os = require("os");
const { makeVault } = require("./fake-vault");
const mod = require("./plugin.cjs");
const CloudMergeSync = mod.default || mod;

const BASE = process.env.BASE || "http://127.0.0.1:18789";
const TOKEN = process.env.TOKEN || "t";
const VAULT = "feat-" + Date.now().toString(36);
let pass = 0, fail = 0;
const check = (name, ok, extra) => {
	if (ok) { pass++; console.log("  OK  " + name); }
	else { fail++; console.log("  FAIL " + name + (extra !== undefined ? "  " + extra : "")); }
};

function makePlugin(root, device) {
	const app = { vault: makeVault(root), workspace: { onLayoutReady() {} } };
	const p = new CloudMergeSync(app, {});
	p.settings = {
		serverUrl: BASE, token: TOKEN, vaultId: VAULT, deviceName: device,
		autoSyncMinutes: 0, syncOnFocus: false, syncOnEdit: false, realtime: false,
		paused: false, conflictPolicy: "manual", autoRetry: false, autoUpdate: false,
		maxFileMB: 50, excluded: ".obsidian, .trash", lastRev: 0, lastSync: 0,
	};
	p.files = {};
	return p;
}
async function sync(p) {
	const before = p.settings.lastSync;
	await p.sync(true);
	return p.settings.lastSync > before;
}
const text = (root, p) => fs.readFileSync(path.join(root, p), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 40));

(async () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "obsync-feat-"));
	const Aroot = path.join(tmp, "a"), Broot = path.join(tmp, "b");
	const A = makePlugin(Aroot, "pc"), B = makePlugin(Broot, "ipad");

	fs.mkdirSync(path.join(Aroot, "dir1"), { recursive: true });
	fs.writeFileSync(path.join(Aroot, "dir1/x.md"), "x1\n");
	check("A 首次同步", await sync(A));
	check("B 首次同步", await sync(B) && fs.existsSync(path.join(Broot, "dir1/x.md")));

	console.log("\n[目录改名]");
	fs.renameSync(path.join(Aroot, "dir1"), path.join(Aroot, "dir2"));
	A.noteRename("dir2", "dir1");
	check("A 目录改名同步", await sync(A));
	check("A 跟踪记录搬到新前缀", !!A.files["dir2/x.md"] && !A.files["dir1/x.md"], JSON.stringify(Object.keys(A.files)));
	check("B 拉取改名", await sync(B) && fs.existsSync(path.join(Broot, "dir2/x.md")) && !fs.existsSync(path.join(Broot, "dir1/x.md")));
	const oldVers = await A.getJson(`/v1/versions?vault=${VAULT}&path=${encodeURIComponent("dir1/x.md")}`);
	check("目录内旧路径历史已搬空", (oldVers.versions || []).length === 0, JSON.stringify(oldVers.versions?.length));

	console.log("\n[外部工具改名]");
	fs.writeFileSync(path.join(Aroot, "old.md"), "move me\n");
	check("A 上传外部改名前文件", await sync(A));
	check("B 收到", await sync(B) && fs.existsSync(path.join(Broot, "old.md")));
	await tick();
	fs.renameSync(path.join(Aroot, "old.md"), path.join(Aroot, "new.md"));
	check("A 全量轮识别外部改名", await sync(A));
	check("A 跟踪记录搬到新路径", !!A.files["new.md"] && !A.files["old.md"], JSON.stringify(Object.keys(A.files)));
	check("B 拉到新路径", await sync(B) && fs.existsSync(path.join(Broot, "new.md")) && !fs.existsSync(path.join(Broot, "old.md")));
	const extVers = await A.getJson(`/v1/versions?vault=${VAULT}&path=${encodeURIComponent("new.md")}`);
	check("外部改名继承历史", (extVers.versions || []).length >= 1, JSON.stringify(extVers.versions?.length));

	console.log("\n[冲突自动保留本地]");
	fs.writeFileSync(path.join(Aroot, "policy.md"), "v1\n");
	check("A 建初始版", await sync(A));
	check("B 拉初始版", await sync(B));
	fs.writeFileSync(path.join(Aroot, "policy.md"), "v2 from A\n");
	check("A 推出 v2", await sync(A));
	await tick();
	fs.writeFileSync(path.join(Broot, "policy.md"), "v3 from B\n");
	B.settings.conflictPolicy = "local";
	check("B 冲突自动裁决", await sync(B));
	check("B 保留本地内容", text(Broot, "policy.md").includes("v3 from B"), JSON.stringify(text(Broot, "policy.md")));
	const man = await A.getJson(`/v1/manifest?vault=${VAULT}&since=0`);
	const head = (man.entries || []).find((e) => e.path === "policy.md");
	const bRec = B.files["policy.md"];
	check("服务端 head 落到 B 的版本", !!head && !!bRec && head.hash === bRec.hash, JSON.stringify({ head, bRec }));
	check("A 拉到 B 的版本", await sync(A) && text(Aroot, "policy.md").includes("v3 from B"), JSON.stringify(text(Aroot, "policy.md")));
	const gone = await A.listDeleted();
	check("自动裁决后没有冲突副本", !gone.some((e) => String(e.path).includes("conflict")), JSON.stringify(gone.map((e) => e.path)));

	console.log("\n[整目录恢复]");
	fs.mkdirSync(path.join(Aroot, "restore"), { recursive: true });
	fs.writeFileSync(path.join(Aroot, "restore/x.md"), "rx\n");
	check("A 上传待恢复目录", await sync(A));
	check("B 收到待恢复目录", await sync(B) && fs.existsSync(path.join(Broot, "restore/x.md")));
	fs.rmSync(path.join(Aroot, "restore"), { recursive: true, force: true });
	check("A 删除整目录", await sync(A));
	const deleted = await A.listDeleted();
	check("最近删除里有目录", deleted.some((e) => e.path === "restore" && e.dir === true), JSON.stringify(deleted));
	await A.restoreFolder("restore");
	check("A 恢复后文件回来", await sync(A) && fs.existsSync(path.join(Aroot, "restore/x.md")));
	check("B 也拉到恢复后的目录", await sync(B) && fs.existsSync(path.join(Broot, "restore/x.md")));

	console.log(`\n结果：通过 ${pass}，失败 ${fail}   vault=${VAULT}`);
	process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
