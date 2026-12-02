// 端到端：用真实文件系统模拟 Windows / iPhone 两个 vault，直接打线上服务器
const fs = require("fs");
const path = require("path");
const os = require("os");
const { makeVault, walk } = require("./fake-vault");
const mod = require("./plugin.cjs");
const CloudMergeSync = mod.default || mod;

const BASE = process.env.BASE || "http://47.111.150.105/obsync";
const TOKEN = (
	process.env.TOKEN ||
	fs.readFileSync(path.join(__dirname, "..", "..", ".sync-token.txt"), "utf8")
).trim();
const VAULT = process.env.VAULT || "e2e-" + Date.now().toString(36);

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
	if (ok) {
		pass++;
		console.log("  \u2705 " + name);
	} else {
		fail++;
		console.log("  \u274c " + name + (extra ? "  → " + extra : ""));
	}
}

function makePlugin(root, device) {
	const vault = makeVault(root);
	const app = { vault, workspace: { onLayoutReady() {} } };
	const p = new CloudMergeSync(app, {});
	p.settings = {
		serverUrl: BASE,
		token: TOKEN,
		vaultId: VAULT,
		deviceName: device,
		autoSyncMinutes: 0,
		excluded: ".obsidian, .trash",
		lastRev: 0,
		lastSync: 0,
	};
	p.files = {};
	return p;
}

async function sync(p) {
	const before = p.settings.lastSync;
	await p.sync(true);
	return p.settings.lastSync > before;
}

const read = (root, p) => fs.readFileSync(path.join(root, p));
const text = (root, p) => read(root, p).toString("utf8");

(async () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "obsync-e2e-"));
	const dirA = path.join(tmp, "win");
	const dirB = path.join(tmp, "iphone");
	console.log(`vault=${VAULT}  临时目录=${tmp}`);

	// ---------- 1. Windows 建仓库并首次上传 ----------
	console.log("\n[1] Windows 首次同步（全量上传）");
	fs.mkdirSync(path.join(dirA, "folder"), { recursive: true });
	fs.mkdirSync(path.join(dirA, "img"), { recursive: true });
	fs.mkdirSync(path.join(dirA, "中文"), { recursive: true });
	fs.writeFileSync(path.join(dirA, "a.md"), "line1\nline2\nline3\n");
	fs.writeFileSync(path.join(dirA, "folder/b.md"), "b1\nb2\n");
	fs.writeFileSync(path.join(dirA, "中文/笔记.md"), "中文内容\n");
	const bin = Buffer.alloc(2048);
	for (let i = 0; i < bin.length; i++) bin[i] = i % 256; // 含 0x00，验证二进制安全
	fs.writeFileSync(path.join(dirA, "img/test.bin"), bin);

	const A = makePlugin(dirA, "win-pc");
	check("首次同步完成", await sync(A));
	check("4 个文件已纳入跟踪", Object.keys(A.files).length === 4, JSON.stringify(Object.keys(A.files)));

	// ---------- 2. iPhone 空仓库全量下载 ----------
	console.log("\n[2] iPhone 新建空仓库 → 首次同步（应全量下载）");
	const B = makePlugin(dirB, "iphone");
	check("iPhone 首次同步完成", await sync(B));
	check("文件数一致", walk(dirB).length === 4, walk(dirB).join(","));
	check("目录结构保留 folder/b.md", fs.existsSync(path.join(dirB, "folder/b.md")));
	check("中文路径正常", text(dirB, "中文/笔记.md").trim() === "中文内容");
	check("二进制逐字节一致", Buffer.compare(read(dirA, "img/test.bin"), read(dirB, "img/test.bin")) === 0);

	// ---------- 3. 两端改不同段落 → 云端合并 ----------
	console.log("\n[3] 两端改同一文件的不同行 → 应合并，不覆盖");
	fs.writeFileSync(path.join(dirA, "a.md"), "line1-WIN\nline2\nline3\n");
	check("Windows 上推", await sync(A));
	fs.writeFileSync(path.join(dirB, "a.md"), "line1\nline2\nline3-IPHONE\n");
	check("iPhone 上推", await sync(B));
	const bAfterMerge = text(dirB, "a.md");
	check("iPhone 侧两处都在", bAfterMerge.includes("-WIN") && bAfterMerge.includes("-IPHONE"), JSON.stringify(bAfterMerge));
	await sync(A);
	const aAfterMerge = text(dirA, "a.md");
	check("Windows 侧两处都在", aAfterMerge.includes("-WIN") && aAfterMerge.includes("-IPHONE"), JSON.stringify(aAfterMerge));

	// ---------- 4. 两端改同一行 → 冲突保留两份 ----------
	console.log("\n[4] 两端改同一行 → 应冲突并保留副本");
	fs.writeFileSync(path.join(dirA, "a.md"), aAfterMerge.replace("line2", "line2-A"));
	check("Windows 上推", await sync(A));
	fs.writeFileSync(path.join(dirB, "a.md"), aAfterMerge.replace("line2", "line2-B"));
	check("iPhone 上推", await sync(B));
	const conflicted = text(dirB, "a.md");
	check("本地出现冲突标记", conflicted.includes("<<<<<<<") && conflicted.includes(">>>>>>>"), conflicted.slice(0, 120));
	const copies = walk(dirB).filter((p) => p.includes("conflict"));
	check("生成冲突副本", copies.length === 1, copies.join(","));
	if (copies.length === 1) {
		const cp = text(dirB, copies[0]);
		check("副本是 iPhone 自己那份", cp.includes("line2-B"));
	}
	await sync(A);
	check("Windows 拉到了冲突标记", text(dirA, "a.md").includes("<<<<<<<"));

	// ---------- 5. 删除传播 ----------
	console.log("\n[5] Windows 删除文件 → iPhone 应跟着删");
	fs.rmSync(path.join(dirA, "folder/b.md"));
	check("Windows 上推删除", await sync(A));
	await sync(B);
	check("iPhone 上已不存在", !fs.existsSync(path.join(dirB, "folder/b.md")));

	// ---------- 6. 重复同步无副作用 ----------
	console.log("\n[6] 再同步一次应无事发生");
	const revBefore = A.settings.lastRev;
	await sync(A);
	check("rev 不变", A.settings.lastRev === revBefore, `${revBefore} -> ${A.settings.lastRev}`);

	console.log(`\n结果：通过 ${pass}，失败 ${fail}   (vault=${VAULT})`);
	process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
	console.error("崩了:", e);
	process.exit(2);
});
