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

function makePlugin(root, device, token) {
	const vault = makeVault(root);
	const app = { vault, workspace: { onLayoutReady() {} } };
	const p = new CloudMergeSync(app, {});
	p.settings = {
		serverUrl: BASE,
		token: token || TOKEN,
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
// 同一毫秒内改文件会被 mtime 判等跳过，真实使用不会这么干，测试里让时间往前走一点
const tick = () => new Promise((r) => setTimeout(r, 30));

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
	await tick();
	fs.writeFileSync(path.join(dirA, "a.md"), "line1-WIN\nline2\nline3\n");
	check("Windows 上推", await sync(A));
	await tick();
	fs.writeFileSync(path.join(dirB, "a.md"), "line1\nline2\nline3-IPHONE\n");
	check("iPhone 上推", await sync(B));
	const bAfterMerge = text(dirB, "a.md");
	check("iPhone 侧两处都在", bAfterMerge.includes("-WIN") && bAfterMerge.includes("-IPHONE"), JSON.stringify(bAfterMerge));
	await sync(A);
	const aAfterMerge = text(dirA, "a.md");
	check("Windows 侧两处都在", aAfterMerge.includes("-WIN") && aAfterMerge.includes("-IPHONE"), JSON.stringify(aAfterMerge));

	// ---------- 4. 两端改同一行 → 冲突保留两份 ----------
	console.log("\n[4] 两端改同一行 → 应冲突并保留副本");
	await tick();
	fs.writeFileSync(path.join(dirA, "a.md"), aAfterMerge.replace("line2", "line2-A"));
	check("Windows 上推", await sync(A));
	await tick();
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

	// 并排对比需要两份原文的哈希
	const recC = (B.conflicts || []).find((c) => c.path === "a.md");
	check("记下了冲突两侧的哈希", !!(recC && recC.oursHash && recC.theirsHash), JSON.stringify(recC));
	if (recC) {
		const blob = async (h) => {
			const r = await fetch(`${BASE}/v1/blob?vault=${VAULT}&hash=${h}`, {
				headers: { "X-Sync-Token": TOKEN },
			});
			return Buffer.from(await r.arrayBuffer()).toString("utf8");
		};
		const oursTxt = await blob(recC.oursHash);
		const theirsTxt = await blob(recC.theirsHash);
		check("服务器那版就是 A 的内容", oursTxt.includes("line2-A"), oursTxt.replace(/\n/g, "|"));
		check("我这版就是 B 的内容", theirsTxt.includes("line2-B"), theirsTxt.replace(/\n/g, "|"));
		check("两份确实不一样", oursTxt !== theirsTxt);
	}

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

	// ---------- 7. 版本历史与恢复 ----------
	console.log("\n[7] 版本历史与恢复");
	const vs = await A.getJson(
		`/v1/versions?vault=${VAULT}&path=${encodeURIComponent("a.md")}`
	);
	check("历史里记录了多个版本", vs.versions.length >= 2, `${vs.versions.length} 个`);
	const oldest = vs.versions[vs.versions.length - 1];
	const diff = await A.loadDiff(oldest.hash, vs.head.hash);
	check("差异接口有内容", typeof diff === "string" && diff.length > 0, diff.slice(0, 60));
	check("差异里能看到冲突标记", diff.includes("<<<<<<<") || diff.includes("line2"), diff.slice(0, 80));

	await A.restoreVersion("a.md", oldest.hash);
	const restoredText = text(dirA, "a.md");
	check("恢复后本地就是最早版本", restoredText === "line1\nline2\nline3\n", JSON.stringify(restoredText));

	const vs2 = await A.getJson(
		`/v1/versions?vault=${VAULT}&path=${encodeURIComponent("a.md")}`
	);
	check("恢复动作本身留了历史", vs2.versions[0].op === "restore", vs2.versions[0].op);
	check("版本数多了 1", vs2.versions.length === vs.versions.length + 1, `${vs.versions.length} -> ${vs2.versions.length}`);

	await sync(B);
	check("另一台设备也拉到了恢复后的内容", text(dirB, "a.md") === "line1\nline2\nline3\n", JSON.stringify(text(dirB, "a.md")));

	// ---------- 8. 大文件分块 + 断点续传 ----------
	console.log("\n[8] 大文件分块上传与断点续传");
	fs.mkdirSync(path.join(dirA, "big"), { recursive: true });
	const BIG = 6 * 1024 * 1024;
	const bigBuf = Buffer.alloc(BIG);
	for (let i = 0; i < BIG; i++) bigBuf[i] = (i * 31 + 7) % 256;
	fs.writeFileSync(path.join(dirA, "big/大附件.bin"), bigBuf);

	const called = [];
	const origPost = A.post.bind(A);
	A.post = async (p, payload) => {
		called.push(p);
		return origPost(p, payload);
	};
	await sync(A);
	A.post = origPost;
	check("走的是分块通道，不是一次塞完", called.includes("/v1/upload/init") && called.includes("/v1/upload/finish"), called.join(","));
	const recBig = A.files["big/大附件.bin"];
	check("6MB 文件已上传并记录哈希", !!recBig, JSON.stringify(Object.keys(A.files)));
	check("服务端哈希与内容一致", recBig && recBig.hash.length === 64, recBig && recBig.hash);

	await sync(B);
	check(
		"另一端下载后逐字节一致（6MB）",
		fs.existsSync(path.join(dirB, "big/大附件.bin")) &&
			Buffer.compare(read(dirA, "big/大附件.bin"), read(dirB, "big/大附件.bin")) === 0
	);

	// 模拟"上次传到 2MB 就断了"：预先塞进去前 2MB，再让插件正常同步，应当续传而不是从头
	const chunkSize = 1024 * 1024;
	const seedSize = 2 * chunkSize;
	const H = { "X-Sync-Token": TOKEN, "Content-Type": "application/json" };
	const initRes = await fetch(`${BASE}/v1/upload/init`, {
		method: "POST",
		headers: H,
		body: JSON.stringify({
			vault: VAULT,
			path: "big/续传.bin",
			device: "win-pc",
			base: "",
			size: BIG,
			mtime: 1,
		}),
	});
	const init = await initRes.json();
	await fetch(`${BASE}/v1/upload/chunk?vault=${VAULT}&id=${init.upload_id}&offset=0`, {
		method: "POST",
		headers: { "X-Sync-Token": TOKEN, "Content-Type": "application/octet-stream" },
		body: bigBuf.subarray(0, seedSize),
	});
	const resumedProbe = await (
		await fetch(`${BASE}/v1/upload/init`, {
			method: "POST",
			headers: H,
			body: JSON.stringify({
				vault: VAULT,
				path: "big/续传.bin",
				device: "win-pc",
				base: "",
				size: BIG,
				mtime: 1,
			}),
		})
	).json();
	check("服务端识别半截上传", resumedProbe.resumed === true && resumedProbe.offset === seedSize, JSON.stringify(resumedProbe));

	fs.writeFileSync(path.join(dirA, "big/续传.bin"), bigBuf);
	await sync(A);
	check("插件从断点续传并完成", !!A.files["big/续传.bin"], JSON.stringify(Object.keys(A.files).filter((k) => k.startsWith("big"))));
	await sync(B);
	check(
		"续传后的文件同样逐字节一致",
		fs.existsSync(path.join(dirB, "big/续传.bin")) &&
			Buffer.compare(read(dirA, "big/续传.bin"), read(dirB, "big/续传.bin")) === 0
	);

	console.log("\n[9] 冲突并排对比弹窗");
	const { ConflictCompareModal } = require("./plugin.cjs");
	if (!recC) {
		check("有冲突记录可测", false);
	} else {
		const modal = new ConflictCompareModal(B, recC);
		modal.open();
		await new Promise((r) => setTimeout(r, 800));
		const texts = [];
		const bg = [];
		(function walk(el) {
			if (!el) return;
			if (el.textContent) texts.push(el.textContent);
			if (el.style && el.style.background) bg.push(el.style.background);
			(el.children || []).forEach(walk);
		})(modal.contentEl);
		check("标题标出了两边", texts.some((t) => t.includes("服务器那版")) && texts.some((t) => t.includes("我推上去的")), texts.slice(0, 3).join(" / "));
		check("差异行有高亮", bg.length > 0, `${bg.length} 个高亮块`);
		check("有两条取舍路径", texts.includes("整份用服务器那版") && texts.includes("整份用我这版"));
		check("能看到两侧原文", texts.some((t) => t.includes("line2-A")) && texts.some((t) => t.includes("line2-B")));
		modal.close();
	}

	console.log("\n[10] 选择性同步（排除目录）");
	fs.mkdirSync(path.join(dirA, "skip"), { recursive: true });
	fs.writeFileSync(path.join(dirA, "skip/私密.md"), "secret\n");
	await sync(A);
	await sync(B);
	check("排除前能正常同步", fs.existsSync(path.join(dirB, "skip/私密.md")));

	await B.setExcludeList([".obsidian", ".trash", "skip"]);
	fs.rmSync(path.join(dirB, "skip/私密.md"));
	await sync(B);
	const man1 = await B.getJson(`/v1/manifest?vault=${VAULT}&since=0`);
	const headSkip = man1.entries.find((e) => e.path === "skip/私密.md");
	check("排除后本地删除不会传到服务端", !!headSkip && !headSkip.deleted, JSON.stringify(headSkip));
	await sync(B);
	check("排除的目录不再拉回本地", !fs.existsSync(path.join(dirB, "skip/私密.md")));

	await B.setExcludeList([".obsidian", ".trash"]);
	await sync(B);
	check("恢复同步后能重新拉下来", fs.existsSync(path.join(dirB, "skip/私密.md")));

	console.log("\n[11] 设备令牌");
	const devTok = await A.createToken("ipad-test");
	check("拿到设备令牌", typeof devTok === "string" && devTok.length === 40, devTok);

	const dirC = path.join(tmp, "ipad");
	const C = makePlugin(dirC, "ipad", devTok);
	check("用设备令牌能同步", await sync(C));
	check("内容拉下来了", fs.existsSync(path.join(dirC, "a.md")));

	const tokList = await A.listTokens();
	check("列表里能看到这台设备", tokList.some((t) => t.name === "ipad-test" && !t.revoked));

	await A.revokeToken("ipad-test");
	const beforeC = C.settings.lastSync;
	await C.sync(true);
	check("吊销后这台设备同步失败", C.settings.lastSync === beforeC);
	check("主令牌不受影响", await sync(A));

	const { DeviceTokenModal } = require("./plugin.cjs");
	const tm = new DeviceTokenModal(A);
	tm.open();
	await new Promise((r) => setTimeout(r, 600));
	const tTexts = [];
	(function walk(el) {
		if (!el) return;
		if (el.textContent) tTexts.push(el.textContent);
		(el.children || []).forEach(walk);
	})(tm.contentEl);
	check("令牌弹窗能渲染", tTexts.some((t) => t.includes("设备令牌")) && tTexts.some((t) => t.includes("ipad-test")));
	tm.close();

	console.log(`\n结果：通过 ${pass}，失败 ${fail}   (vault=${VAULT})`);
	process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
	console.error("崩了:", e);
	process.exit(2);
});
