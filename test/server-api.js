// 新服务端接口冒烟：目录、改名搬历史、最近删除、blob Range
const BASE = process.env.BASE || "http://127.0.0.1:18787";
const TOKEN = process.env.TOKEN || "t";
const VAULT = process.env.VAULT || "api-" + Date.now().toString(36);

let pass = 0;
let fail = 0;
function check(name, ok, extra) {
	if (ok) {
		pass++;
		console.log("  OK  " + name);
	} else {
		fail++;
		console.log("  FAIL " + name + (extra !== undefined ? "  " + extra : ""));
	}
}

async function call(path, opt = {}) {
	const res = await fetch(BASE + path, {
		...opt,
		headers: { "X-Sync-Token": TOKEN, "Content-Type": "application/json", ...(opt.headers || {}) },
	});
	const text = await res.text();
	let body = null;
	try {
		body = JSON.parse(text);
	} catch {
		body = text;
	}
	return { status: res.status, body, headers: res.headers };
}

const post = (p, data) => call(p, { method: "POST", body: JSON.stringify(data) });
const get = (p) => call(p);

(async () => {
	const put = async (p, content, base = "") => {
		const r = await post("/v1/file", {
			vault: VAULT,
			path: p,
			device: "test",
			base,
			content_b64: Buffer.from(content).toString("base64"),
			mtime: Date.now(),
		});
		if (r.status !== 200) throw new Error(p + " -> " + r.status + " " + JSON.stringify(r.body));
		return r.body;
	};

	const a1 = await put("a.md", "one\n");
	const a2 = await put("a.md", "one\ntwo\n", a1.hash);
	check("文件写入/更新", a2.rev > a1.rev);

	const folder = await post("/v1/folder", { vault: VAULT, path: "空目录", device: "test" });
	check("空目录写入", folder.status === 200 && folder.body?.status === "created", JSON.stringify(folder.body));

	let man = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const dirEntry = (man.body?.entries || []).find((e) => e.path === "空目录");
	check("manifest 带 dir 标记", dirEntry && dirEntry.dir === true, JSON.stringify(dirEntry));
	check("目录没有哈希", dirEntry && !dirEntry.hash);

	// 删目录要连里面的文件一起立墓碑
	await post("/v1/folder", { vault: VAULT, path: "箱", device: "test" });
	await put("箱/文件.md", "inside\n");
	const delDir = await post("/v1/delete", { vault: VAULT, path: "箱", device: "test", base: "" });
	check("目录删除成功", delDir.status === 200 && delDir.body?.status === "deleted", JSON.stringify(delDir.body));
	const manDel = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const delDirHead = (manDel.body?.entries || []).find((e) => e.path === "箱");
	const delFileHead = (manDel.body?.entries || []).find((e) => e.path === "箱/文件.md");
	check("目录墓碑", !!delDirHead && delDirHead.deleted === true, JSON.stringify(delDirHead));
	check("目录内文件也立墓碑", !!delFileHead && delFileHead.deleted === true, JSON.stringify(delFileHead));

	const ren = await post("/v1/rename", { vault: VAULT, from: "a.md", to: "b.md", device: "test" });
	check("改名成功", ren.status === 200 && ren.body?.status === "moved", JSON.stringify(ren.body));
	const manRen = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const oldHead = (manRen.body?.entries || []).find((e) => e.path === "a.md");
	check("旧路径留下墓碑", !!oldHead && oldHead.deleted === true, JSON.stringify(oldHead));
	const oldVers = await get(`/v1/versions?vault=${VAULT}&path=a.md`);
	check("旧路径历史已搬空", (oldVers.body?.versions || []).length === 0, JSON.stringify(oldVers.body));
	const newVers = await get(`/v1/versions?vault=${VAULT}&path=b.md`);
	check("新路径继承历史", (newVers.body?.versions || []).length >= 2, JSON.stringify(newVers.body?.versions?.length));

	const del = await post("/v1/delete", { vault: VAULT, path: "b.md", device: "test", base: ren.body.hash });
	check("删除成功", del.status === 200 && del.body?.status === "deleted", JSON.stringify(del.body));
	const gone = await get(`/v1/deleted?vault=${VAULT}`);
	check("最近删除里能查到", (gone.body?.entries || []).some((e) => e.path === "b.md"), JSON.stringify(gone.body));
	check("改名墓碑不进最近删除", !(gone.body?.entries || []).some((e) => e.path === "a.md"), JSON.stringify(gone.body));

	const blob = await fetch(`${BASE}/v1/blob?vault=${VAULT}&hash=${a2.hash}`, {
		headers: { "X-Sync-Token": TOKEN, Range: "bytes=0-2" },
	});
	const part = Buffer.from(await blob.arrayBuffer()).toString();
	check("blob 支持 Range", blob.status === 206 && part === "one", `${blob.status} ${JSON.stringify(part)}`);

	// 分块 finish 幂等：响应丢了再重试，不能 404
	const big = Buffer.alloc(2 * 1024 * 1024, 65);
	const init = await post("/v1/upload/init", {
		vault: VAULT, path: "big.bin", device: "test", base: "", size: big.length, mtime: Date.now(),
	});
	const id = init.body?.upload_id;
	const chunkRes = await fetch(`${BASE}/v1/upload/chunk?vault=${VAULT}&id=${id}&offset=0`, {
		method: "POST",
		headers: { "X-Sync-Token": TOKEN, "Content-Type": "application/octet-stream" },
		body: big,
	});
	check("分块写入", chunkRes.status === 200);
	const f1 = await post("/v1/upload/finish", { vault: VAULT, id, device: "test" });
	const f2 = await post("/v1/upload/finish", { vault: VAULT, id, device: "test" });
	check("finish 幂等重试仍成功", f1.status === 200 && f2.status === 200 && f1.body?.hash === f2.body?.hash,
		`${f1.status}/${f2.status} ${JSON.stringify(f1.body)} ${JSON.stringify(f2.body)}`);

	// 目录改名：子孙路径与历史要一起搬
	await post("/v1/folder", { vault: VAULT, path: "r", device: "test" });
	await post("/v1/folder", { vault: VAULT, path: "r/sub", device: "test" });
	const r1 = await put("r/a.md", "a\n");
	const rb = await put("r/sub/b.md", "b\n");
	const renDir = await post("/v1/rename", { vault: VAULT, from: "r", to: "r2", device: "test" });
	check("目录改名成功", renDir.status === 200 && renDir.body?.status === "moved", JSON.stringify(renDir.body));
	const manMove = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const movedA = (manMove.body?.entries || []).find((e) => e.path === "r2/a.md");
	const movedB = (manMove.body?.entries || []).find((e) => e.path === "r2/sub/b.md");
	const oldA = (manMove.body?.entries || []).find((e) => e.path === "r/a.md");
	check("目录改名搬走子文件", !!movedA && !!movedB && !movedA.deleted && !movedB.deleted, JSON.stringify({ movedA, movedB }));
	check("目录改名旧子路径留墓碑", !!oldA && oldA.deleted === true, JSON.stringify(oldA));
	const movedVers = await get(`/v1/versions?vault=${VAULT}&path=r2/sub/b.md`);
	check("目录改名继承子文件历史", (movedVers.body?.versions || []).length >= 1, JSON.stringify(movedVers.body?.versions?.length));

	// 整目录删除 + 恢复
	await post("/v1/folder", { vault: VAULT, path: "restore", device: "test" });
	await put("restore/x.md", "x\n");
	await post("/v1/delete", { vault: VAULT, path: "restore", device: "test", base: "" });
	const gone2 = await get(`/v1/deleted?vault=${VAULT}`);
	check("最近删除包含目录", (gone2.body?.entries || []).some((e) => e.path === "restore" && e.dir === true), JSON.stringify(gone2.body));
	const restoreDir = await post("/v1/restore", { vault: VAULT, path: "restore", device: "test", dir: true });
	check("整目录恢复成功", restoreDir.status === 200 && restoreDir.body?.count >= 2, JSON.stringify(restoreDir.body));
	const manRestored = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const restoredFile = (manRestored.body?.entries || []).find((e) => e.path === "restore/x.md");
	check("整目录恢复带回文件", !!restoredFile && !restoredFile.deleted, JSON.stringify(restoredFile));

	// 冲突裁决：客户端选本地版本，head 要真正落到该 hash
	const c0 = await put("resolve.md", "v1\n");
	const c1 = await put("resolve.md", "v2\n", c0.hash);
	const c2 = await post("/v1/file", {
		vault: VAULT, path: "resolve.md", device: "test", base: c0.hash,
		content_b64: Buffer.from("v3\n").toString("base64"), mtime: Date.now(),
	});
	check("构造出冲突", c2.status === 200 && !!c2.body?.conflict_path, JSON.stringify(c2.body));
	const resolved = await post("/v1/resolve", {
		vault: VAULT, path: "resolve.md", device: "test",
		hash: c2.body?.theirs_hash, conflict_path: c2.body?.conflict_path,
	});
	check("冲突裁决成功", resolved.status === 200 && resolved.body?.hash === c2.body?.theirs_hash, JSON.stringify(resolved.body));
	const manResolved = await get(`/v1/manifest?vault=${VAULT}&since=0`);
	const resHead = (manResolved.body?.entries || []).find((e) => e.path === "resolve.md");
	check("裁决后 head 是选中的版本", resHead?.hash === c2.body?.theirs_hash, JSON.stringify(resHead));
	const gone3 = await get(`/v1/deleted?vault=${VAULT}`);
	check("裁决后冲突副本不再列出", !(gone3.body?.entries || []).some((e) => e.path === c2.body?.conflict_path), JSON.stringify(gone3.body));

	// 长轮询：有变化立即回，没变化超时回
	const w1 = await get(`/v1/watch?vault=${VAULT}&since=0&timeout=2`);
	check("watch 有变化立即返回", w1.status === 200 && w1.body?.changed === true, JSON.stringify(w1.body));
	const curRev = w1.body?.rev ?? 0;
	const w2 = await get(`/v1/watch?vault=${VAULT}&since=${curRev}&timeout=1`);
	check("watch 无变化超时返回", w2.status === 200 && w2.body?.changed === false, JSON.stringify(w2.body));

	console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
	process.exit(fail ? 1 : 0);
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
