import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync, { BaselineOrphanModal } from "../src/main";
import { TFile, TFolder, notices } from "obsidian";
import { buildPendingSyncItems, mergeInferredDeletes, PATH_STATUS_BATCH, PATH_STATUS_ENDPOINT } from "../src/sync-logic";
import * as deleteOps from "../src/plugin/delete-ops";
import * as errors from "../src/plugin/errors";
import * as events from "../src/plugin/events";
import * as pull from "../src/plugin/pull";
import * as push from "../src/plugin/push";
import * as status from "../src/plugin/status";
import * as network from "../src/plugin/network";
import * as listMod from "../src/plugin/list";
import { SyncListView } from "../src/ui/sync-list-view";
import { SUPERSEDED } from "../src/types";

function officialPathStatus(order: string[], extra: Record<string, Record<string, unknown>> = {}) {
	return {
		rev: 42,
		vault_epoch: "test-epoch",
		entries: order.map((path) => ({
			path,
			status: extra[path]?.status ?? "absent",
			has_live_files: extra[path]?.has_live_files ?? false,
			live_file_count: extra[path]?.live_file_count ?? 0,
			has_live_children: extra[path]?.has_live_children ?? false,
			live_child_count: extra[path]?.live_child_count ?? 0,
			...extra[path],
		})),
	};
}

function assertPathStatusBody(body: any) {
	assert.ok(body && typeof body === "object");
	assert.equal("children" in body, false, "server does not define children");
	assert.equal(typeof body.vault, "string");
	assert.ok(Array.isArray(body.paths));
	assert.ok(body.paths.length <= PATH_STATUS_BATCH);
}

function mockApp(files: { path: string }[] = []) {
	const byPath = new Map(files.map((f) => [f.path, f]));
	return {
		vault: {
			configDir: ".obsidian",
			getFiles: () => files,
			getAllLoadedFiles: () => files,
			getAbstractFileByPath: (p: string) => byPath.get(p) ?? null,
			adapter: {
				async exists() {
					return false;
				},
				async read() {
					return "";
				},
				async write() {},
				async rename() {},
				async remove() {},
				async stat() {
					return null;
				},
				async list() {
					return null;
				},
			},
		},
		workspace: {
			on() {
				return {};
			},
			getActiveFile() {
				return null;
			},
			getLeavesOfType() {
				return [];
			},
		},
	};
}

function plugin(files: { path: string }[] = []): CloudMergeSync {
	const p = new CloudMergeSync(mockApp(files), { id: "obsidian-cloud-merge-sync", version: "0.11.5" });
	(p as any).schedulePersist = () => {};
	(p as any).scheduleQueuePersist = () => {};
	(p as any).scheduleEditSync = () => {};
	p.settings.serverUrl = "";
	p.settings.syncOnEdit = false;
	return p;
}

describe("noteDeleted (issue 4)", () => {
	it("ignores conflict copies and (local) backups like noteChange", () => {
		const p = plugin();
		events.noteDeleted(p, "Note (conflict phone 20261209-120000).md");
		events.noteDeleted(p, "Note (local ipad 20261209-090000).md");
		assert.equal((p as any).queue.dirtyDeleted.size, 0);
	});

	it("records a normal file delete", () => {
		const p = plugin();
		(p as any).queue.dirty.add("a.md");
		events.noteDeleted(p, "a.md");
		assert.ok((p as any).queue.dirtyDeleted.has("a.md"));
		assert.ok(!(p as any).queue.dirty.has("a.md"));
	});

	it("clears folderDirty for the path and descendants", () => {
		const p = plugin();
		(p as any).queue.folderDirty = new Set(["proj", "proj/sub", "other"]);
		events.noteDeleted(p, "proj");
		assert.deepEqual(Array.from((p as any).queue.folderDirty).sort(), ["other"]);
	});
});

describe("queued watch rerun (issue 2)", () => {
	it("watch while syncing keeps quiet and trigger=watch", () => {
		const p = plugin();
		p.run.syncing = true;
		(p as any).enqueueSync(false, true, "watch");
		assert.equal((p as any).run.pendingSync, true);
		assert.equal((p as any).run.pendingQuiet, true);
		assert.equal((p as any).run.pendingTrigger, "watch");
		assert.equal((p as any).run.pendingManual, false);
	});

	it("does not let a later edit overwrite an already-queued watch trigger", () => {
		const p = plugin();
		p.run.syncing = true;
		(p as any).enqueueSync(false, true, "watch");
		(p as any).enqueueSync(false, true, "edit");
		assert.equal((p as any).run.pendingTrigger, "watch");
		assert.equal((p as any).run.pendingQuiet, true);
	});
});

describe("D3 baseline decisions (issue 1)", () => {
	it("keep stores heldLocal so later push would skip the file", () => {
		const p = plugin();
		(p as any).queue.dirty.add("ghost.md");
		(p as any).index.files["ghost.md"] = { hash: "abc", mtime: 1, size: 3 };
		return push.applyBaselineDecisions(p, ["ghost.md"], { "ghost.md": "keep" }).then(() => {
			assert.ok((p as any).queue.heldLocal.has("ghost.md"));
			assert.ok(push.isUnpushablePath(p, "ghost.md"));
			assert.ok(!(p as any).queue.dirty.has("ghost.md"));
			assert.equal((p as any).index.files["ghost.md"].hash, "abc");
		});
	});

	it("upload clears the old files index so hash-noop cannot skip PutFile", () => {
		const p = plugin();
		(p as any).index.files["ghost.md"] = { hash: "abc", mtime: 1, size: 3 };
		return push.applyBaselineDecisions(p, ["ghost.md"], { "ghost.md": "upload" }).then(() => {
			assert.ok((p as any).queue.dirty.has("ghost.md"));
			assert.equal((p as any).index.files["ghost.md"], undefined);
			assert.ok(!(p as any).queue.heldLocal.has("ghost.md"));
		});
	});

	it("closing the orphan modal without choosing defaults to keep", () => {
		const modal = new BaselineOrphanModal({} as any, ["a.md", "b.md"]);
		const pending = modal.openAndWait();
		modal.close();
		return pending.then((d) => {
			assert.equal(d["a.md"], "keep");
			assert.equal(d["b.md"], "keep");
		});
	});
});

describe("pendingInferredDeletes consume (issue 3)", () => {
	it("full-push merge list includes pending paths not already inferred", () => {
		const pending = new Set(["gone.md"]);
		const merged = mergeInferredDeletes(["other.md"], pending, () => false);
		assert.ok(merged.includes("gone.md"));
		assert.ok(merged.includes("other.md"));
	});

	it("drops pending when the file is still on disk, and never POSTs delete", async () => {
		const p = plugin([{ path: "still.md" }]);
		(p as any).index.files["still.md"] = { hash: "x", mtime: 1, size: 1 };
		(p as any).queue.pendingInferredDeletes = new Set(["still.md"]);
		(p as any).post = async () => {
			throw new Error("must not POST /v1/delete for a path that still exists");
		};
		await deleteOps.processInferredFileDeletes(p, ["still.md"], 1, 1);
		assert.equal((p as any).queue.pendingInferredDeletes.size, 0);
	});
});

describe("TFile stub", () => {
	it("can construct TFile", () => {
		const f = new TFile();
		f.path = "x.md";
		assert.equal(f.path, "x.md");
	});
});

function livePlugin(): {
	p: CloudMergeSync;
	files: TFile[];
	byPath: Map<string, TFile>;
	disk: Map<string, string>;
} {
	const files: TFile[] = [];
	const byPath = new Map<string, TFile>();
	const blobs = new Map<string, ArrayBuffer>();
	const disk = new Map<string, string>();
	const diskMtime = new Map<string, number>();
	let clock = 1_000_000;
	const app = {
		vault: {
			configDir: ".obsidian",
			getFiles: () => files.slice(),
			getAllLoadedFiles: () => files.slice(),
			getAbstractFileByPath: (p: string) => byPath.get(p) ?? null,
			async createBinary(path: string, buf: ArrayBuffer) {
				const f = new TFile();
				f.path = path;
				f.name = path.split("/").pop() || path;
				f.stat = { mtime: Date.now(), ctime: Date.now(), size: buf.byteLength };
				files.push(f);
				byPath.set(path, f);
				blobs.set(path, buf);
				return f;
			},
			async modifyBinary(file: TFile, buf: ArrayBuffer) {
				blobs.set(file.path, buf);
				file.stat.size = buf.byteLength;
				file.stat.mtime = Date.now();
			},
			async createFolder() {},
			async readBinary(f: TFile) {
				return blobs.get(f.path) ?? new ArrayBuffer(0);
			},
			async trash() {},
			adapter: {
				async exists(path: string) {
					return disk.has(path);
				},
				async read(path: string) {
					return disk.get(path) ?? "";
				},
				async write(path: string, data: string) {
					clock += 1000;
					disk.set(path, data);
					diskMtime.set(path, clock);
				},
				async rename(from: string, to: string) {
					if (disk.has(to)) throw new Error("Destination file already exists!");
					clock += 1000;
					disk.set(to, disk.get(from) ?? "");
					diskMtime.set(to, diskMtime.get(from) ?? clock);
					disk.delete(from);
					diskMtime.delete(from);
				},
				async remove(path: string) {
					disk.delete(path);
					diskMtime.delete(path);
				},
				async stat(p: string) {
					if (disk.has(p)) return { mtime: diskMtime.get(p) ?? 0, size: (disk.get(p) ?? "").length };
					const f = byPath.get(p);
					return f ? { mtime: f.stat.mtime, size: f.stat.size } : null;
				},
				async list() {
					return null;
				},
			},
		},
		workspace: {
			on() {
				return {};
			},
			getActiveFile() {
				return null;
			},
			getLeavesOfType() {
				return [];
			},
		},
	};
	const p = new CloudMergeSync(app, { id: "obsidian-cloud-merge-sync", version: "0.11.5" });
	p.settings.serverUrl = "http://127.0.0.1:9";
	p.settings.vaultId = "main";
	p.settings.token = "test";
	p.settings.schedulerMode = "semi-active";
	p.settings.autoRetry = false;
	p.settings.paused = false;
	p.settings.connKey = (p as any).connectionKey();
	(p as any).schedulePersist = () => {};
	(p as any).scheduleQueuePersist = () => {};
	(p as any).scheduleEditSync = () => {};
	return { p, files, byPath, disk };
}

function restoreManifest(since: number) {
	const all = [
		{ path: "img/a.png", hash: "img9337", size: 12, mtime: 1, rev: 9337, deleted: false },
		{ path: "img/b.png", hash: "img9336", size: 12, mtime: 1, rev: 9336, deleted: false },
		{ path: "左传/005-定公五年.md", hash: "md9338", size: 40, mtime: 2, rev: 9338, deleted: false },
		{ path: "左传/_校記.md", hash: "note9339", size: 8, mtime: 3, rev: 9339, deleted: false },
	];
	return {
		rev: 9339,
		entries: all.filter((e) => e.rev > since),
		vault_epoch: "",
		full_required: false,
	};
}

describe("watch + fullRescan pulls restored file incrementally (incident 9337/9338)", () => {
	it("does not GET since=0; downloads the restored md and advances lastRev", async () => {
		const { p, byPath } = livePlugin();
		p.settings.lastRev = 9337;
		(p as any).sched.fullRescan = true;
		(p as any).sched.pendingFullReconcile = true;
		(p as any).sched.lastKnownServerRev = 9339;

		const seenSince: number[] = [];
		const blobGets: string[] = [];
		(p as any).getJson = async (q: string) => {
			const since = Number(new URL("http://x" + q).searchParams.get("since") ?? "0");
			seenSince.push(since);
			if (String(q).includes("/v1/manifest")) return restoreManifest(since);
			throw new Error("unexpected GET " + q);
		};
		(p as any).getBin = async (q: string) => {
			const hash = String(new URL("http://x" + q).searchParams.get("hash") ?? "");
			blobGets.push(hash);
			return new TextEncoder().encode("restored:" + hash).buffer;
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};

		await p.sync(false, true, true, "watch");

		assert.ok(seenSince.length >= 1, "should fetch a manifest");
		assert.ok(!seenSince.includes(0), "watch must not fall back to since=0, got " + seenSince.join(","));
		assert.equal(seenSince[0], 9337);
		assert.ok(blobGets.includes("md9338"), "restored md blob must be fetched, got " + blobGets.join(","));
		assert.ok(blobGets.includes("note9339"), "校記 blob must be fetched");
		assert.ok(!blobGets.includes("img9337"), "already-synced images must not be re-fetched");
		assert.equal(p.settings.lastRev, 9339);
		assert.ok(byPath.has("左传/005-定公五年.md"));
		assert.equal((p as any).sched.fullRescan, true, "incremental success must not clear the pending full flag");
		assert.equal((p as any).run.stats.mode, "incremental");
	});

	it("timer with a small known gap also stays incremental and pulls the restore", async () => {
		const { p, byPath } = livePlugin();
		p.settings.lastRev = 9337;
		(p as any).sched.fullRescan = true;
		(p as any).sched.pendingFullReconcile = true;
		(p as any).sched.lastKnownServerRev = 9339;
		const seenSince: number[] = [];
		(p as any).getJson = async (q: string) => {
			const since = Number(new URL("http://x" + q).searchParams.get("since") ?? "0");
			seenSince.push(since);
			return restoreManifest(since);
		};
		(p as any).getBin = async (q: string) => {
			const hash = String(new URL("http://x" + q).searchParams.get("hash") ?? "");
			return new TextEncoder().encode(hash).buffer;
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};

		await p.sync(false, true, true, "timer");
		assert.ok(!seenSince.includes(0), "small-gap timer must not use since=0, got " + seenSince.join(","));
		assert.equal(seenSince[0], 9337);
		assert.ok(byPath.has("左传/005-定公五年.md"));
		assert.equal(p.settings.lastRev, 9339);
	});

	it("quiet watch failure does not pop 同步中断", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = true;
		(p as any).sched.fullRescan = true;
		notices.length = 0;
		(p as any).getJson = async () => {
			throw new Error("网络超时（连接被挂起）");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, true, "watch");
		(p as any).clearRetry();
		assert.ok(
			!notices.some((n) => n.includes("同步中断") || n.includes("同步失败")),
			"quiet retryable failure must not Notice, got " + JSON.stringify(notices)
		);
	});

	it("loud retryable failure writes status, no 同步中断 Notice", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = true;
		notices.length = 0;
		const texts: string[] = [];
		(p as any).status.statusEl = { setText(t: string) { texts.push(t); } };
		(p as any).getJson = async () => {
			throw new Error("网络超时（连接被挂起）");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, false, "load");
		(p as any).clearRetry();
		assert.ok(
			!notices.some((n) => n.includes("同步中断") || n.includes("同步失败")),
			"0.11.5 no interrupt/fail Notice, got " + JSON.stringify(notices)
		);
		assert.ok(
			texts.some((t) => t.includes("中断") || t.includes("重试") || t.includes("失败")),
			"status bar must show interrupt/retry, got " + JSON.stringify(texts)
		);
	});

	it("quiet edit/retry with wait==0 does not pop 同步失败", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = false;
		notices.length = 0;
		(p as any).getJson = async () => {
			throw new Error("Destination file already exists!");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, true, "edit");
		assert.ok(
			!notices.some((n) => n.includes("同步失败") || n.includes("同步中断")),
			"quiet wait==0 must not Notice, got " + JSON.stringify(notices)
		);
	});

	it("quiet retry after 8 failures does not pop 同步失败", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = true;
		(p as any).sched.failCount = 8;
		notices.length = 0;
		(p as any).getJson = async () => {
			throw new Error("Destination file already exists!");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, true, "retry");
		(p as any).clearRetry();
		assert.ok(
			!notices.some((n) => n.includes("同步失败") || n.includes("同步中断")),
			"exhausted quiet retry must not Notice, got " + JSON.stringify(notices)
		);
	});

	it("manual wait==0 writes 失败 to status, no Notice", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = false;
		notices.length = 0;
		const texts: string[] = [];
		(p as any).status.statusEl = { setText(t: string) { texts.push(t); } };
		(p as any).getJson = async () => {
			throw new Error("Destination file already exists!");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(true, true, false, "manual");
		assert.ok(
			!notices.some((n) => n.includes("同步失败") || n.includes("同步中断")),
			"manual failure must not Notice, got " + JSON.stringify(notices)
		);
		assert.ok(
			texts.some((t) => t.includes("失败")),
			"status must show 失败, got " + JSON.stringify(texts)
		);
	});
});

describe("persist fullRescan / backoff across restart", () => {
	it("loadQueue restores fullRescan and backoff so a kill does not drop the upgrade full", async () => {
		const { p } = livePlugin();
		(p as any).sched.fullRescan = true;
		(p as any).sched.pendingFullReconcile = true;
		(p as any).sched.lastFullFailAt = 42;
		(p as any).sched.fullFailStreak = 3;
		(p as any).sched.fullBackoffMs = 120000;
		await (p as any).persistQueue();

		const { p: p2 } = livePlugin();
		p2.app.vault.adapter = p.app.vault.adapter;
		await (p2 as any).loadQueue();
		assert.equal((p2 as any).sched.fullRescan, true);
		assert.equal((p2 as any).sched.pendingFullReconcile, true);
		assert.equal((p2 as any).sched.lastFullFailAt, 42);
		assert.equal((p2 as any).sched.fullFailStreak, 3);
		assert.equal((p2 as any).sched.fullBackoffMs, 120000);
	});
});

describe("persistQueue dest-exists + tmp recovery", () => {
	it("persistQueue succeeds when dest already exists (Obsidian rename)", async () => {
		const { p, disk } = livePlugin();
		(p as any).queue.dirty.add("first.md");
		await (p as any).persistQueue();
		const qpath = (p as any).queuePath();
		assert.ok(disk.has(qpath), "first persist must create dest");
		assert.equal(disk.has(qpath + ".tmp"), false);
		(p as any).queue.dirty.add("second.md");
		await (p as any).persistQueue();
		const q = JSON.parse(disk.get(qpath) ?? "{}");
		assert.ok(q.dirty.includes("first.md"));
		assert.ok(q.dirty.includes("second.md"));
		assert.equal(disk.has(qpath + ".tmp"), false);
		assert.equal(disk.has(qpath + ".bak"), false);
	});

	it("loadQueue restores a newer valid tmp instead of stale dest", async () => {
		const { p, disk } = livePlugin();
		(p as any).sched.pendingFullReconcile = true;
		await (p as any).persistQueue();
		const qpath = (p as any).queuePath();
		const dest = JSON.parse(disk.get(qpath) ?? "{}");
		assert.deepEqual(dest.dirty ?? [], []);
		const tmpBody = JSON.stringify({
			...dest,
			dirty: ["06.省考/03-法律常识.md", "a.md"],
			pendingFullReconcile: true,
			fullRescan: true,
		});
		await p.app.vault.adapter.write(qpath + ".tmp", tmpBody);
		const destStat = await p.app.vault.adapter.stat(qpath);
		const tmpStat = await p.app.vault.adapter.stat(qpath + ".tmp");
		assert.ok(tmpStat.mtime > destStat.mtime, "tmp must be newer");

		const { p: p2 } = livePlugin();
		p2.app.vault.adapter = p.app.vault.adapter;
		await (p2 as any).loadQueue();
		assert.ok((p2 as any).queue.dirty.has("06.省考/03-法律常识.md"));
		assert.ok((p2 as any).queue.dirty.has("a.md"));
		assert.equal((p2 as any).sched.pendingFullReconcile, true);
		assert.equal((p2 as any).sched.fullRescan, true);
		const rewritten = JSON.parse(disk.get(qpath) ?? "{}");
		assert.ok(rewritten.dirty.includes("06.省考/03-法律常识.md"));
		assert.equal(disk.has(qpath + ".tmp"), false);
	});

	it("loadQueue keeps dest when dest is newer than tmp", async () => {
		const { p, disk } = livePlugin();
		(p as any).queue.dirty.add("kept.md");
		await (p as any).persistQueue();
		const qpath = (p as any).queuePath();
		const destBody = disk.get(qpath) ?? "";
		await p.app.vault.adapter.write(qpath + ".tmp", JSON.stringify({ dirty: ["stale.md"] }));
		await p.app.vault.adapter.write(qpath, destBody);
		const destStat = await p.app.vault.adapter.stat(qpath);
		const tmpStat = await p.app.vault.adapter.stat(qpath + ".tmp");
		assert.ok(destStat.mtime > tmpStat.mtime, "dest must be newer");

		const { p: p2 } = livePlugin();
		p2.app.vault.adapter = p.app.vault.adapter;
		await (p2 as any).loadQueue();
		assert.ok((p2 as any).queue.dirty.has("kept.md"));
		assert.equal((p2 as any).queue.dirty.has("stale.md"), false);
	});
});

describe("0.11.4 data.json persist + already-exists hardening", () => {
	it("persist writes data.json atomically and does not call saveData directly", async () => {
		const { p, disk } = livePlugin();
		let saveDataCalls = 0;
		p.settings.lastRev = 9342;
		(p as any).index.files = { "a.md": { hash: "h", mtime: 1, size: 1 } };
		(p as any).saveData = async () => {
			saveDataCalls++;
			throw new Error("saveData must not be used for data.json");
		};
		await p.persist();
		assert.equal(saveDataCalls, 0);
		const dpath = (p as any).dataPath();
		assert.ok(disk.has(dpath), "atomic write must create data.json");
		const body = JSON.parse(disk.get(dpath) ?? "{}");
		assert.equal(body.settings.lastRev, 9342);
		assert.ok(body.files["a.md"]);
		assert.equal(disk.has(dpath + ".tmp"), false);
	});

	it("recoverDataJson prefers newer valid data.json.tmp", async () => {
		const { p, disk } = livePlugin();
		const dpath = (p as any).dataPath();
		const stale = {
			settings: { ...p.settings, lastRev: 9000 },
			files: {},
			conflicts: [],
			logs: [],
			folders: {},
		};
		await p.app.vault.adapter.write(dpath, JSON.stringify(stale));
		const fresh = {
			settings: { ...p.settings, lastRev: 10397 },
			files: { "restored.md": { hash: "x", mtime: 1, size: 1 } },
			conflicts: [],
			logs: [],
			folders: {},
		};
		await p.app.vault.adapter.write(dpath + ".tmp", JSON.stringify(fresh));
		const destStat = await p.app.vault.adapter.stat(dpath);
		const tmpStat = await p.app.vault.adapter.stat(dpath + ".tmp");
		assert.ok(tmpStat.mtime > destStat.mtime);

		const recovered = await (p as any).recoverDataJson({ settings: { lastRev: 9000 } });
		assert.equal(recovered.settings.lastRev, 10397);
		assert.ok(recovered.files["restored.md"]);
		const rewritten = JSON.parse(disk.get(dpath) ?? "{}");
		assert.equal(rewritten.settings.lastRev, 10397);
		assert.equal(disk.has(dpath + ".tmp"), false);
	});

	it("checkpoint persist failure does not stop lastRev advance", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9342;
		let persistCalls = 0;
		(p as any).persist = async () => {
			persistCalls++;
			throw new Error("Destination file already exists!");
		};
		(p as any).pullOne = async () => {};
		(p as any).cleanupDeletedDirs = async () => {};
		const entries = Array.from({ length: 50 }, (_, i) => ({
			path: `n${i}.md`,
			hash: `h${i}`,
			size: 1,
			mtime: 1,
			rev: 9343 + i,
			deleted: false,
		}));
		(p as any).getJson = async () => ({
			rev: 9400,
			entries,
			vault_epoch: "",
			full_required: false,
		});
		const ok = await pull.pullChanges(p);
		assert.equal(ok, true);
		assert.equal(p.settings.lastRev, 9400);
		assert.ok(persistCalls >= 1, "checkpoint should have attempted persist");
	});

	it("isLocalError / isFatal treat Destination file already exists as local", () => {
		const p = plugin();
		const err = new Error("Destination file already exists!");
		assert.equal(errors.isLocalError(p, err), true);
		assert.equal(errors.isFatal(p, err), false);
		assert.equal(errors.isLocalError(p, new Error("EEXIST")), true);
	});

	it("writeBinary falls back to adapter.writeBinary when createBinary hits already exists", async () => {
		const { p } = livePlugin();
		const wrote: { path: string; bytes: number }[] = [];
		(p.app.vault as any).createBinary = async () => {
			throw new Error("Destination file already exists!");
		};
		(p.app.vault.adapter as any).writeBinary = async (path: string, buf: ArrayBuffer) => {
			wrote.push({ path, bytes: buf.byteLength });
		};
		const buf = new TextEncoder().encode("hello-ios").buffer;
		await pull.writeBinary(p, "ghost/on-disk.md", buf);
		assert.equal(wrote.length, 1);
		assert.equal(wrote[0].path, "ghost/on-disk.md");
		assert.equal(wrote[0].bytes, buf.byteLength);
	});
});

describe("queryRemotePaths + repair / folder deletes", () => {
	function httpErr(status: number, msg = ""): any {
		const e: any = new Error(`HTTP ${status} ${msg}`);
		e.status = status;
		return e;
	}

	it("repairInferredMissing prefers path-status: absent clears index, never POSTs delete", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).index.files["gone.md"] = { hash: "abc", mtime: 1, size: 1 };
		const posts: string[] = [];
		const gets: string[] = [];
		(p as any).post = async (url: string, body: any) => {
			posts.push(url);
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				assert.deepEqual(body.paths, ["gone.md"]);
				return officialPathStatus(body.paths, { "gone.md": { status: "absent" } });
			}
			throw new Error("unexpected POST " + url);
		};
		(p as any).getJson = async (q: string) => {
			gets.push(q);
			throw new Error("should not GET manifest");
		};
		(p as any).pullOne = async () => {
			throw new Error("absent must not pull");
		};
		const repaired = await deleteOps.repairInferredMissing(p, ["gone.md"], []);
		assert.ok(repaired.has("gone.md"));
		assert.equal((p as any).index.files["gone.md"], undefined);
		assert.deepEqual(posts, [PATH_STATUS_ENDPOINT]);
		assert.equal(gets.length, 0);
	});

	it("repairInferredMissing pulls live and tombstones, never deletes the cloud copy", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		const pulled: any[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				return officialPathStatus(body.paths, {
					"live.md": { status: "live", hash: "hhh", mtime: 2, size: 3 },
					"tomb.md": { status: "deleted", deleted: true, dir: false },
				});
			}
			throw new Error("must not POST /v1/delete during repair, got " + url);
		};
		(p as any).getJson = async () => {
			throw new Error("no manifest");
		};
		(p as any).pullOne = async (e: any) => {
			pulled.push(e);
			return "applied";
		};
		await deleteOps.repairInferredMissing(p, ["live.md", "tomb.md"], []);
		assert.equal(pulled.length, 2);
		assert.equal(pulled[0].hash, "hhh");
		assert.equal(pulled[1].deleted, true);
	});

	it("404 on path-status falls back to since=0 and remembers to skip the new API", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		let posts = 0;
		const gets: string[] = [];
		(p as any).post = async (url: string) => {
			posts++;
			throw httpErr(404);
		};
		(p as any).getJson = async (q: string) => {
			gets.push(q);
			return { rev: 9, entries: [{ path: "gone.md", deleted: true, hash: "g" }] };
		};
		const pulled: any[] = [];
		(p as any).pullOne = async (e: any) => {
			pulled.push(e);
			return "applied";
		};
		await deleteOps.repairInferredMissing(p, ["gone.md"], []);
		await deleteOps.repairInferredMissing(p, ["gone.md"], []);
		assert.equal(posts, 1, "404 should cache missing and not retry path-status");
		assert.ok(gets.every((q) => q.includes("since=0")));
		assert.equal(gets.length, 2);
		assert.equal(pulled[0].deleted, true);
	});

	it("405 on path-status also falls back like 0.11.8 without the route", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		let posts = 0;
		(p as any).post = async () => {
			posts++;
			throw httpErr(405);
		};
		(p as any).getJson = async () => ({ rev: 1, entries: [{ path: "gone.md", deleted: true, hash: "g" }] });
		(p as any).pullOne = async () => "applied";
		await deleteOps.repairInferredMissing(p, ["gone.md"], []);
		await deleteOps.repairInferredMissing(p, ["gone.md"], []);
		assert.equal(posts, 1);
		assert.equal((p as any).sched.pathStatusMissing, true);
	});

	it("pushFolderDeletes skips when has_live_files (original full-manifest filter)", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).index.folders["proj"] = true;
		(p as any).queue.dirtyDeleted.add("proj");
		const deletes: string[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				return officialPathStatus(body.paths, {
					proj: {
						status: "live",
						dir: true,
						has_live_files: true,
						live_file_count: 2,
						has_live_children: true,
						live_child_count: 3,
					},
				});
			}
			if (url === "/v1/delete") deletes.push(body.path);
			return { status: "ok" };
		};
		await push.pushFolderDeletes(p, ["proj"]);
		assert.deepEqual(deletes, []);
		assert.equal((p as any).index.folders["proj"], true);
		assert.ok((p as any).queue.dirtyDeleted.has("proj"));
	});

	it("pushFolderDeletes skips nested live dirs (has_live_children, 409 need-children)", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).index.folders["empty"] = true;
		(p as any).queue.dirtyDeleted.add("empty");
		const deletes: string[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				return officialPathStatus(body.paths, {
					empty: {
						status: "live",
						dir: true,
						has_live_files: false,
						live_file_count: 0,
						has_live_children: true,
						live_child_count: 1,
					},
				});
			}
			if (url === "/v1/delete") deletes.push(body.path);
			return { status: "ok" };
		};
		await push.pushFolderDeletes(p, ["empty"]);
		assert.deepEqual(deletes, []);
		assert.ok((p as any).queue.dirtyDeleted.has("empty"));
	});

	it("pushFolderDeletes deletes when both live-file and live-child flags are false", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).index.folders["empty"] = true;
		(p as any).queue.dirtyDeleted.add("empty");
		const deletes: string[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				return officialPathStatus(body.paths, {
					empty: { status: "absent", has_live_files: false, has_live_children: false },
				});
			}
			if (url === "/v1/delete") {
				deletes.push(body.path);
				return { status: "ok" };
			}
			throw new Error("unexpected POST " + url);
		};
		await push.pushFolderDeletes(p, ["empty"]);
		assert.deepEqual(deletes, ["empty"]);
		assert.equal((p as any).index.folders["empty"], undefined);
	});

	it("batches path-status at 2048 so a 2049-path query never 400s", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		const sizes: number[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url !== PATH_STATUS_ENDPOINT) throw new Error("unexpected POST " + url);
			assertPathStatusBody(body);
			sizes.push(body.paths.length);
			return officialPathStatus(body.paths);
		};
		(p as any).getJson = async () => {
			throw new Error("should not fall back");
		};
		const paths = Array.from({ length: PATH_STATUS_BATCH + 1 }, (_, i) => `n${i}.md`);
		const infos = await deleteOps.queryRemotePaths(p, paths);
		assert.deepEqual(sizes, [PATH_STATUS_BATCH, 1]);
		assert.equal(infos.length, PATH_STATUS_BATCH + 1);
	});

	it("baseline orphans use path-status of local files, not since=0, when the API exists", async () => {
		const p = plugin([{ path: "keep.md" }]);
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).sched.baselineOrphansPending = true;
		const gets: string[] = [];
		(p as any).post = async (url: string, body: any) => {
			if (url === PATH_STATUS_ENDPOINT) {
				assertPathStatusBody(body);
				return officialPathStatus(body.paths, { "keep.md": { status: "live", hash: "k" } });
			}
			throw new Error("unexpected POST " + url);
		};
		(p as any).getJson = async (q: string) => {
			gets.push(q);
			throw new Error("should not GET since=0");
		};
		await push.ensureBaselineOrphanDecisions(p);
		assert.equal(gets.length, 0);
		assert.equal((p as any).sched.baselineOrphansPending, false);
		assert.equal((p as any).sched.lastFullManifestLive.size, 0, "must not pretend a partial query is the full live set");
	});
});


describe("0.11.5 mobile status bar + background flush", () => {
	it("progressText uses 已同步/待同步 and speed when available", () => {
		const p = plugin();
		p.run.progress = { phase: "pull", done: 3, total: 10, bytesDone: 0, bytesTotal: 1000 };
		assert.equal(status.progressText(p), "同步中 · 下载 已同步 3 / 待同步 7");
		(p as any).status.speedSamples = [
			{ t: Date.now() - 1000, bytes: 0 },
			{ t: Date.now(), bytes: 200 * 1024 },
		];
		p.run.progress.bytesDone = 200 * 1024;
		const text = status.progressText(p);
		assert.match(text, /已同步 3 \/ 待同步 7/);
		assert.match(text, /KB\/s|MB\/s|B\/s/);
	});

	it("sync does not create 云同步中 progress Notice", async () => {
		const { notices } = await import("obsidian");
		notices.length = 0;
		const { p } = livePlugin();
		const made: string[] = [];
		(p as any).makeProgressNotice = () => {
			made.push("notice");
			return { hide() {} };
		};
		p.settings.serverUrl = "http://127.0.0.1:9";
		p.settings.lastRev = 10;
		(p as any).sched.fullRescan = false;
		(p as any).sched.pendingFullReconcile = false;
		(p as any).ensureConnectionState = async () => {};
		(p as any).pullChanges = async () => true;
		(p as any).pushDirty = async () => {};
		(p as any).pushChanges = async () => {};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		(p as any).statSweep = () => {};
		(p as any).recordLog = () => {};
		await p.sync(false, true, false, "manual");
		assert.equal(made.length, 0, "must not open progress notice");
		assert.equal(
			notices.some((n) => String(n).includes("云同步中")),
			false
		);
	});

	it("flushQueue persists data.json cursor, not only the queue", async () => {
		const { p, disk } = livePlugin();
		p.settings.lastRev = 4242;
		(p as any).index.files = { "a.md": { hash: "h", mtime: 1, size: 1 } };
		(p as any).saveData = async (data: any) => {
			await p.app.vault.adapter.write((p as any).dataPath(), JSON.stringify(data));
		};
		let persistCalls = 0;
		const orig = p.persist.bind(p);
		p.persist = async () => {
			persistCalls++;
			return orig();
		};
		await (p as any).flushQueue();
		assert.ok(persistCalls >= 1);
		const body = JSON.parse(disk.get((p as any).dataPath()) ?? "{}");
		assert.equal(body.settings.lastRev, 4242);
	});

	it("resumeFromBackground does not reset lastRev", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9001;
		p.settings.syncOnFocus = false;
		p.run.syncing = true;
		p.sched.lastTick = Date.now() - 120000;
		(p as any).localReconcile = async () => {};
		p.resumeFromBackground();
		assert.equal(p.settings.lastRev, 9001);
		assert.equal(p.run.syncing, false);
	});

	it("hidden while syncing sets 后台已暂停 status text", () => {
		const p = plugin();
		p.run.syncing = true;
		const texts: string[] = [];
		(p as any).status.statusEl = { setText(t: string) { texts.push(t); } };
		(p as any).setStatus("云同步 · 后台已暂停");
		assert.ok(texts.some((t) => t.includes("后台已暂停")));
		assert.equal((p as any).status.lastStatusText.includes("后台已暂停"), true);
	});
});

describe("0.11.5 review fixes: result notice + transfer-only speed + file-only counts", () => {
	function manifest(entries: any[]) {
		return { rev: 20, entries, vault_epoch: "", full_required: false };
	}

	it("non-quiet load sync with transfers does not pop a result Notice; status bar gets summary", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 10;
		(p as any).sched.fullRescan = false;
		(p as any).sched.pendingFullReconcile = false;
		notices.length = 0;
		const texts: string[] = [];
		(p as any).status.statusEl = { setText(t: string) { texts.push(t); } };
		(p as any).statSweep = () => {};
		(p as any).pullChanges = async () => {
			(p as any).run.stats.pull = 3;
			return true;
		};
		(p as any).pushDirty = async () => {
			(p as any).run.stats.push = 2;
		};
		(p as any).pushChanges = async () => {
			(p as any).run.stats.push = 2;
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, false, "load");
		assert.deepEqual(
			notices.filter((n) => /上传|下载|云同步中/.test(String(n))),
			[],
			"sync result must not pop, got " + JSON.stringify(notices)
		);
		const last = (p as any).status.lastStatusText as string;
		assert.match(last, /已同步 \d{1,2}:\d{2}/);
		assert.match(last, /上传 2/);
		assert.match(last, /下载 3/);
	});

	it("syncResultStatus: failures and issues go to status text", () => {
		const p = plugin();
		const base = { push: 0, pull: 1, del: 0, conflict: 0, failed: 2 };
		assert.match(status.syncResultStatus(p, base), /部分完成，2 个失败 · 下载 1/);
		assert.match(status.syncResultStatus(p, { ...base, failed: 0 }, "超限 1"), /已同步 .*下载 1 · 超限 1/);
		(p as any).run.deferred = new Map([["a.md", { path: "a.md" }], ["b.md", { path: "b.md" }]]);
		assert.match(status.syncResultStatus(p, { ...base, failed: 0 }), /部分同步 .*待重试 2 项.*下载 1/);
	});

	it("pull progress counts only files (no dirs, no tombstones); speed ignores noop", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 10;
		p.run.syncing = true;
		(p as any).cleanupDeletedDirs = async () => {};
		(p as any).persist = async () => {};
		(p as any).getJson = async () =>
			manifest([
				{ path: "new.md", hash: "a", size: 100, mtime: 1, rev: 11 },
				{ path: "same.md", hash: "b", size: 5000, mtime: 1, rev: 12 },
				{ path: "folder", dir: true, rev: 13 },
				{ path: "gone.md", deleted: true, size: 999, rev: 14 },
			]);
		const calls: string[] = [];
		(p as any).pullOne = async (e: any) => {
			calls.push(e.path);
			if (e.path === "new.md") {
				// 模拟真正下载了 blob
				status.noteTransferBytes(p, 100);
				return "applied";
			}
			if (e.path === "same.md") return "noop";
			return "applied";
		};
		const ok = await pull.pullChanges(p);
		assert.equal(ok, true);
		assert.equal(calls.length, 4, "all entries are still processed");
		assert.equal(p.run.progress.total, 2, "total = live files only");
		assert.equal(p.run.progress.done, 2, "done = processed live files");
		assert.equal((p as any).run.transferBytes, 100, "noop/dir/tombstone add no transfer bytes");
	});

	it("pullOne counts downloaded blob bytes once per GET", async () => {
		const { p } = livePlugin();
		p.run.syncing = true;
		(p as any).getBin = async () => new TextEncoder().encode("hello world").buffer;
		(p as any).writeBinary = async () => {};
		(p as any).ensureFolder = async () => {};
		const r = await pull.pullOne(p, { path: "x.md", hash: "h", size: 11, mtime: 1 });
		assert.equal(r, "applied");
		assert.equal((p as any).run.transferBytes, 11);
	});

	it("uploadFiles: skipped (oversize/missing) files add no speed bytes; successful upload counts", async () => {
		const { p } = livePlugin();
		p.run.syncing = true;
		const mk = (path: string, size: number) => {
			const f = new TFile();
			f.path = path;
			f.name = path;
			f.stat = { mtime: 1, ctime: 1, size };
			return f;
		};
		const ok = mk("ok.md", 50);
		const big = mk("big.bin", 5000);
		const gone = mk("gone.md", 70);
		(p.app.vault as any).getAbstractFileByPath = (path: string) =>
			path === "gone.md" ? null : path === "ok.md" ? ok : big;
		(p.app.vault as any).readBinary = async () => new ArrayBuffer(50);
		(p as any).post = async () => ({ status: "ok" });
		(p as any).applyPushResult = async () => true;
		(p as any).persist = async () => {};
		await push.uploadFiles(p, [gone, big, ok], 1000);
		assert.equal((p as any).run.transferBytes, 50);
		assert.equal(p.run.progress.done, 3, "all files processed for file count");
	});

	it("makeProgressNotice no longer exists", () => {
		const p = plugin();
		assert.equal(typeof (p as any).makeProgressNotice, "undefined");
	});
});

describe("0.11.6 compact mobile explorer progress", () => {
	function fakeDoc() {
		function fakeEl(tag: string, cls = ""): any {
			const el: any = {
				tag,
				className: cls,
				textContent: "",
				children: [] as any[],
				parentNode: null as any,
				empty() {
					this.children = [];
					this.textContent = "";
				},
				createEl(t: string, o?: any) {
					const c = fakeEl(t, o?.cls ?? "");
					c.textContent = o?.text ?? "";
					c.parentNode = this;
					this.children.push(c);
					return c;
				},
				createDiv(o?: any) {
					return this.createEl("div", o);
				},
				appendChild(c: any) {
					c.parentNode = this;
					this.children.push(c);
					return c;
				},
				setText(t: string) {
					this.children = [];
					this.textContent = t;
				},
				setAttribute() {},
				contains(n: any) {
					return this.children.includes(n);
				},
				querySelector(sel: string) {
					const want = sel.replace(":scope > .", "").replace(/^\./, "");
					return this.children.find((c: any) => String(c.className).split(" ").includes(want)) ?? null;
				},
			};
			const set = new Set<string>(cls ? cls.split(" ") : []);
			el.classList = {
				add: (...c: string[]) => c.forEach((x) => set.add(x)),
				remove: (...c: string[]) => c.forEach((x) => set.delete(x)),
				contains: (c: string) => set.has(c),
			};
			el._classes = set;
			return el;
		}
		const host = fakeEl("div", "workspace-drawer-header-info");
		const doc: any = { host, body: {} };
		doc.querySelector = (sel: string) => (sel === ".workspace-drawer-header-info" ? doc.host : null);
		return { doc, fakeEl };
	}
	const shown = (el: any) =>
		el.children.length ? el.children.map((c: any) => c.textContent).join(" ") : el.textContent;

	it("progress paints compact colored parts in explorer, desktop status bar keeps long text", () => {
		const { doc } = fakeDoc();
		const g = globalThis as any;
		const orig = g.document;
		g.document = doc;
		try {
			const p = plugin();
			const desktop: string[] = [];
			(p as any).status.statusEl = { setText: (t: string) => desktop.push(t) };
			p.run.progress = { phase: "pull", done: 35, total: 111, bytesDone: 0, bytesTotal: 0 };
			(p as any).status.speedSamples = [
				{ t: Date.now() - 1000, bytes: 0 },
				{ t: Date.now(), bytes: 120 * 1024 },
			];
			(p as any).run.transferBytes = 120 * 1024;
			status.paint(p, true);
			const el = doc.host.children[0];
			assert.ok(el, "explorer status node created");
			assert.match(desktop[desktop.length - 1], /^云同步 · 同步中 · 下载 已同步 35 \/ 待同步 76/);
			assert.match(shown(el), /^↓ ✓35 ○76( \d+(\.\d+)?(KB|MB|B)\/s)?$/);
			assert.deepEqual(
				el.children.map((c: any) => c.className),
				el.children.length === 4
					? ["cms-explorer-seg is-pull", "cms-explorer-seg is-done", "cms-explorer-seg is-pending", "cms-explorer-seg is-speed"]
					: ["cms-explorer-seg is-pull", "cms-explorer-seg is-done", "cms-explorer-seg is-pending"]
			);
			assert.ok(el._classes.has("is-busy"), "progress keeps busy (purple) color");

			// 抽屉重建：host 被换成新节点，补回的状态节点仍是紧凑分段
			const oldHost = doc.host;
			doc.host = Object.assign(Object.create(Object.getPrototypeOf(oldHost)), oldHost, { children: [] });
			(p as any).status.explorerStatusEl = null;
			(p as any).attachExplorerStatus();
			const el2 = doc.host.children[0];
			assert.ok(el2);
			assert.deepEqual(
				el2.children.map((c: any) => c.textContent),
				el.children.map((c: any) => c.textContent)
			);
			assert.ok(el2.children.length >= 3);

			// 同步结束等其他状态：回到纯文本，不再分段
			(p as any).setStatus("云同步 · 已同步 10:52 · 下载 5");
			assert.equal(el2.children.length, 0);
			assert.equal(el2.textContent, "已同步 10:52 · 下载 5");
		} finally {
			if (orig === undefined) delete g.document;
			else g.document = orig;
		}
	});
});

describe("remote dir deletion (A/B/F)", () => {
	function folder(path: string, children: any[] = []): TFolder {
		const f = new TFolder();
		f.path = path;
		f.children = children;
		return f;
	}

	it("cleanup keeps the record when a directory still has children", async () => {
		const p = plugin();
		const f = folder("proj", [new TFile()]);
		(p as any).app.vault.getAbstractFileByPath = (x: string) => (x === "proj" ? f : null);
		(p as any).app.vault.adapter.list = async () => ({ files: ["proj/a.md"], folders: [] });
		(p as any).queue.remoteDeletedDirs = new Set(["proj"]);

		await pull.cleanupDeletedDirs(p);
		assert.ok((p as any).queue.remoteDeletedDirs.has("proj"), "non-empty dir record must survive");
	});

	it("cleanup removes a truly empty dir and clears its record", async () => {
		const p = plugin();
		const f = folder("proj", []);
		(p as any).app.vault.getAbstractFileByPath = (x: string) => (x === "proj" ? f : null);
		(p as any).app.vault.adapter.list = async () => ({ files: [], folders: [] });
		let removed: string[] = [];
		(p as any).app.vault.adapter.rmdir = async (x: string) => {
			removed.push(x);
		};
		(p as any).queue.remoteDeletedDirs = new Set(["proj"]);

		await pull.cleanupDeletedDirs(p);
		assert.deepEqual(removed, ["proj"]);
		assert.equal((p as any).queue.remoteDeletedDirs.size, 0);
	});

	it("cleanup removes child before parent", async () => {
		const p = plugin();
		const child = folder("a/b", []);
		const parent = folder("a", [child]);
		(p as any).app.vault.getAbstractFileByPath = (x: string) =>
			x === "a" ? parent : x === "a/b" ? child : null;
		(p as any).app.vault.adapter.list = async () => ({ files: [], folders: [] });
		const removed: string[] = [];
		(p as any).app.vault.adapter.rmdir = async (x: string) => {
			removed.push(x);
		};
		(p as any).queue.remoteDeletedDirs = new Set(["a", "a/b"]);

		await pull.cleanupDeletedDirs(p);
		assert.deepEqual(removed, ["a/b", "a"]);
	});

	it("persists remoteDeletedDirs across queue reload", async () => {
		const { p } = livePlugin();
		(p as any).queue.remoteDeletedDirs = new Set(["旧目录", "旧目录/子目录"]);
		await (p as any).persistQueue();

		const p2 = new CloudMergeSync((p as any).app, { id: "obsidian-cloud-merge-sync", version: "0.11.8" });
		p2.settings = { ...p.settings };
		(p2 as any).scheduleQueuePersist = () => {};
		await (p2 as any).loadQueue();
		assert.deepEqual(Array.from((p2 as any).queue.remoteDeletedDirs).sort(), ["旧目录", "旧目录/子目录"].sort());
	});

	it("full push skips a server-deleted dir instead of recreating it", async () => {
		const p = plugin();
		(p as any).queryRemotePaths = async () => [{ path: "old", kind: "deleted", dir: true }];
		let posts: any[] = [];
		(p as any).post = async (u: string, b: any) => {
			posts.push({ u, b });
			return { status: "created" };
		};
		await push.pushFolders(p, false, new Set(["old"]));
		assert.equal(posts.length, 0, "must not POST /v1/folder for a tombstoned dir");
		assert.ok((p as any).queue.remoteDeletedDirs.has("old"));
	});

	it("full push restores a server-deleted dir only when explicitly created by user", async () => {
		const p = plugin();
		(p as any).queryRemotePaths = async () => [{ path: "old", kind: "deleted", dir: true }];
		(p as any).queue.folderDirty = new Set(["old"]);
		let body: any = null;
		(p as any).post = async (_u: string, b: any) => {
			body = b;
			return { status: "restored" };
		};
		await push.pushFolders(p, false, new Set(["old"]));
		assert.equal(body?.explicit, true);
		assert.equal((p as any).index.folders["old"], true);
		assert.ok(!(p as any).queue.remoteDeletedDirs.has("old"));
	});

	it("full push adopts a live server dir without POSTing", async () => {
		const p = plugin();
		(p as any).queryRemotePaths = async () => [{ path: "live", kind: "live", dir: true }];
		let posts = 0;
		(p as any).post = async () => {
			posts++;
			return { status: "kept" };
		};
		await push.pushFolders(p, false, new Set(["live"]));
		assert.equal(posts, 0);
		assert.equal((p as any).index.folders["live"], true);
	});

	it("startup delete intent deletes an empty folder but keeps the intent", async () => {
		const p = plugin();
		const f = folder("proj", []);
		(p as any).app.vault.getAbstractFileByPath = (x: string) => (x === "proj" ? f : null);
		(p as any).app.vault.adapter.list = async () => ({ files: [], folders: [] });
		let removed = 0;
		(p as any).app.vault.adapter.rmdir = async () => {
			removed++;
		};
		(p as any).index.folders["proj"] = true;
		(p as any).queue.dirtyDeleted = new Set(["proj"]);

		await deleteOps.settleDeleteIntent(p, "proj");
		assert.equal(removed, 1);
		assert.ok((p as any).queue.dirtyDeleted.has("proj"), "intent must survive so the server delete still goes out");
	});

	it("startup delete intent is cancelled when the folder has user content", async () => {
		const p = plugin();
		const f = folder("proj", [new TFile()]);
		(p as any).app.vault.getAbstractFileByPath = (x: string) => (x === "proj" ? f : null);
		(p as any).app.vault.adapter.list = async () => ({ files: ["proj/new.md"], folders: [] });
		let removed = 0;
		(p as any).app.vault.adapter.rmdir = async () => {
			removed++;
		};
		(p as any).index.folders["proj"] = true;
		(p as any).queue.dirtyDeleted = new Set(["proj"]);

		await deleteOps.settleDeleteIntent(p, "proj");
		assert.equal(removed, 0);
		assert.ok(!(p as any).queue.dirtyDeleted.has("proj"));
	});
});

describe("self delete suppression (I)", () => {
	it("does not swallow a user delete just because the plugin recently wrote the same path", () => {
		const p = plugin();
		events.beginRemoteWrite(p, "a.md");
		events.noteDeleted(p, "a.md");
		assert.ok((p as any).queue.dirtyDeleted.has("a.md"), "user delete must still be recorded");
	});

	it("suppresses delete events caused by the plugin's own trash/rmdir", () => {
		const p = plugin();
		events.beginRemoteDelete(p, "dir");
		events.noteDeleted(p, "dir/child.md");
		assert.equal((p as any).queue.dirtyDeleted.size, 0);
	});
});


describe("1.1.0 sync list snapshot + panel toggle", () => {
	it("merges queue items with the files index and excludes pending from synced", () => {
		const p = plugin([{ path: "synced.md" }, { path: "edited.md" }]);
		p.index.files = {
			"synced.md": { hash: "h1", mtime: 100, size: 10, syncedAt: 5000 },
			"edited.md": { hash: "h2", mtime: 200, size: 20 },
		};
		p.queue.dirty.add("edited.md");
		p.queue.dirtyDeleted.add("gone.md");
		const pending = p.getPendingSyncItems();
		assert.deepEqual(pending.map((i) => i.path), ["edited.md", "gone.md"]);
		assert.equal(pending[0].label, "待上传");
		const meta = p.getSyncListMeta();
		assert.equal(meta.pendingCount, 2);
		assert.equal(meta.syncedCount, 1);
		const synced = p.getSyncedSyncItems("", 0, 10);
		assert.deepEqual(synced.items.map((i) => i.path), ["synced.md"]);
		assert.equal(synced.items[0].syncedAt, 5000);
		assert.equal(p.getSyncedSyncItems("SYNC", 0, 10).total, 1);
	});

	it("labels panel progress with phase counters only, without repeating queue pending count", () => {
		const p = plugin([{ path: "waiting.md" }]);
		p.queue.dirty.add("waiting.md");
		p.run.progress = { phase: "pull", done: 98, total: 534, bytesDone: 0, bytesTotal: 0 };
		const meta = p.getSyncListMeta();
		assert.equal(meta.progressText, "下载阶段 98 / 534");
		assert.ok(!meta.progressText.includes("队列待同步"));
		assert.ok(!meta.progressText.includes("待同步 1"));
		assert.ok(!/已同步/.test(meta.progressText));
	});

	it("hides unverified local dirty seeds while pulling and lists only real pull entries", () => {
		const p = plugin([{ path: "indexed.md" }, { path: "local-only.md" }]);
		p.index.files = { "indexed.md": { hash: "h", mtime: 1, size: 1 } };
		p.queue.dirty = new Set(["indexed.md", "local-only.md"]);
		p.run.syncing = true;
		p.run.progress = { phase: "pull", done: 1, total: 3, bytesDone: 0, bytesTotal: 0 };
		p.list.pullEntries = [{ path: "remote-a.md", size: 10 }, { path: "remote-b.md", size: 20 }];
		const pending = p.getPendingSyncItems();
		const paths = pending.map((i) => i.path);
		assert.ok(!paths.includes("indexed.md"));
		assert.ok(!paths.includes("local-only.md"));
		assert.ok(paths.includes("remote-a.md"));
		assert.ok(paths.includes("remote-b.md"));
		assert.equal(p.getSyncListMeta().pendingCount, 2);

		// 进入上传阶段后，dirty 才会作为真实待上传显示
		p.run.progress = { phase: "push", done: 0, total: 2, bytesDone: 0, bytesTotal: 0 };
		p.list.pullEntries = [];
		const pushing = p.getPendingSyncItems().map((i) => i.path);
		assert.deepEqual(pushing.sort(), ["indexed.md", "local-only.md"]);
	});

	it("toggles the left-side panel and restores a collapsed sidebar", async () => {
		const p = plugin([]);
		const leaves: any[] = [];
		let collapsed = true;
		let expanded = 0;
		let collapsedCalls = 0;
		const leftLeaf: any = {
			view: { getViewType: () => "file-explorer" },
			parent: null,
			async setViewState(state: any) {
				this.view = { getViewType: () => state.type, containerEl: { _v: true } };
			},
			detach() {
				const i = leaves.indexOf(leftLeaf);
				if (i >= 0) leaves.splice(i, 1);
			},
		};
		(p.app as any).workspace = {
			...p.app.workspace,
			leftSplit: {
				get collapsed() {
					return collapsed;
				},
				expand() {
					expanded++;
					collapsed = false;
				},
				collapse() {
					collapsedCalls++;
					collapsed = true;
				},
			},
			getLeavesOfType(type: string) {
				return leaves.filter((l) => l.view?.getViewType?.() === type);
			},
			getLeftLeaf() {
				return leftLeaf;
			},
			revealLeaf() {
				if (!leaves.includes(leftLeaf)) leaves.push(leftLeaf);
				collapsed = false;
			},
		};
		await p.openSyncListPanel();
		assert.equal(leaves.length, 1);
		assert.equal(leftLeaf.view.getViewType(), "cms-sync-list");
		assert.ok(expanded >= 1);
		assert.equal(p.syncListPanelVisible(), true);
		await p.toggleSyncListPanel();
		assert.equal(leaves.length, 0);
		assert.equal(collapsedCalls, 1);
		assert.equal(collapsed, true);
	});
});

describe("1.1.9 单文件进度与卸载作废", () => {
	it("拉取失败后展示 pendingSnapshot，不再回退到 5000+ 未核对 dirty", () => {
		const p = plugin();
		const dirty = new Set<string>();
		for (let i = 0; i < 5000; i++) dirty.add(`note-${i}.md`);
		(p as any).queue.dirty = dirty;
		p.list.pendingSnapshot = [{ path: "big.pptx", size: 31258388 }];
		p.list.hideUnverifiedDirty = true;
		p.run.syncing = false;
		const items = p.getPendingSyncItems();
		assert.equal(items.length, 1);
		assert.equal(items[0].path, "big.pptx");
		assert.equal(p.getSyncListMeta().pendingCount, 1);
	});

	it("待同步行与当前文件 meta 带单文件百分比进度", () => {
		const p = plugin();
		p.list.pendingSnapshot = [{ path: "big.pptx", size: 1000 }, { path: "b.md", size: 10 }];
		p.list.hideUnverifiedDirty = true;
		p.run.syncing = false;
		p.run.fileProgress.set("big.pptx", {
			path: "big.pptx", action: "download", done: 250, total: 1000, startedAt: 1, updatedAt: 2,
		});
		const items = p.getPendingSyncItems();
		assert.equal(items.length, 2);
		assert.deepEqual((items.find((x) => x.path === "big.pptx") as any).progress, {
			action: "download", done: 250, total: 1000, percent: 25,
		});
		assert.equal((items.find((x) => x.path === "b.md") as any).progress, undefined);
		const meta = p.getSyncListMeta();
		assert.equal(meta.currentFile?.path, "big.pptx");
		assert.equal(meta.currentFile?.percent, 25);
	});

	it("onunload 立即作废 token、清掉同步态与单文件进度", async () => {
		const p = plugin();
		(p as any).unloaded = false;
		p.run.syncing = true;
		p.run.token = 7;
		p.run.fileProgress.set("big.pptx", {
			path: "big.pptx", action: "download", done: 1, total: 10, startedAt: 1, updatedAt: 2,
		});
		await p.onunload();
		assert.equal((p as any).unloaded, true);
		assert.equal(p.run.syncing, false);
		assert.ok(p.run.token > 7);
		assert.equal(p.run.fileProgress.size, 0);
	});

	it("大文件按 1MiB Range 分块下载并回报累计进度", async () => {
		const p = plugin();
		(p as any).unloaded = false;
		p.settings.serverUrl = "https://sync.example";
		const total = 2 * 1024 * 1024 + 123;
		const src = Buffer.alloc(total);
		for (let i = 0; i < total; i++) src[i] = (i * 7 + 3) & 0xff;
		const ranges: string[] = [];
		(p as any).req = async (opt: any) => {
			assert.equal(opt.url, "https://sync.example/v1/blob/hash-a");
			const m = /^bytes=(\d+)-(\d+)$/.exec(String(opt.headers?.Range ?? ""));
			assert.ok(m, "必须带 Range 头");
			ranges.push(m![0]);
			const start = Number(m![1]);
			const end = Math.min(Number(m![2]), total - 1);
			const slice = src.subarray(start, end + 1);
			const ab = slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength);
			return { status: 206, arrayBuffer: ab };
		};
		const progress: Array<[number, number]> = [];
		const buf = await network.getBin(p, "/v1/blob/hash-a", 0, {
			size: total,
			onProgress: (done, all) => progress.push([done, all]),
		});
		assert.deepEqual(ranges, [
			`bytes=0-${1024 * 1024 - 1}`,
			`bytes=${1024 * 1024}-${2 * 1024 * 1024 - 1}`,
			`bytes=${2 * 1024 * 1024}-${total - 1}`,
		]);
		assert.deepEqual(progress, [
			[0, total],
			[1024 * 1024, total],
			[2 * 1024 * 1024, total],
			[total, total],
		]);
		assert.equal(Buffer.compare(Buffer.from(buf), src), 0);
	});

	it("卸载后分块下载直接抛 SUPERSEDED 且不再发请求", async () => {
		const p = plugin();
		(p as any).unloaded = true;
		let calls = 0;
		(p as any).req = async () => {
			calls++;
			return { status: 206, arrayBuffer: new ArrayBuffer(1) };
		};
		await assert.rejects(
			() => network.getBin(p, "/v1/blob/x", 0, { size: 3 * 1024 * 1024 }),
			(err: any) => String(err?.message) === SUPERSEDED
		);
		assert.equal(calls, 0);
	});

	it("分块超时/网络错误可重试，卸载后不再重试", async () => {
		const p = plugin();
		(p as any).unloaded = false;
		p.settings.serverUrl = "https://sync.example";
		const total = 1024 * 1024 + 1;
		const src = Buffer.alloc(total, 5);
		let first = true;
		let calls = 0;
		(p as any).req = async (opt: any) => {
			calls++;
			if (first) {
				first = false;
				throw new Error("网络超时（连接被挂起）");
			}
			const m = /^bytes=(\d+)-(\d+)$/.exec(String(opt.headers?.Range ?? ""));
			const start = Number(m![1]);
			const end = Math.min(Number(m![2]), total - 1);
			const slice = src.subarray(start, end + 1);
			return {
				status: 206,
				arrayBuffer: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength),
			};
		};
		const buf = await network.getBin(p, "/v1/blob/y", 0, { size: total });
		assert.equal(Buffer.from(buf).byteLength, total);
		assert.ok(calls >= 3);
		first = true;
		(p as any).req = async () => { throw new Error("网络超时（连接被挂起）"); };
		await assert.rejects(
			() => network.getBin(p, "/v1/blob/z", 0, { size: total }),
			/超时/
		);
		// 第二次在第三次重试前卸载，应立刻停下
		(p as any).unloaded = false;
		let n = 0;
		(p as any).req = async () => {
			n++;
			(p as any).unloaded = true;
			throw new Error("网络超时（连接被挂起）");
		};
		await assert.rejects(
			() => network.getBin(p, "/v1/blob/w", 0, { size: total }),
			(err: any) => String(err?.message) === SUPERSEDED
		);
		assert.equal(n, 1);
	});
});

describe("1.1.9 补充：拉取失败快照边界", () => {
	it("拉取抛错时保留剩余待下载快照并藏住未核对 dirty", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 10;
		p.sched.fullRescan = false;
		p.sched.pendingFullReconcile = false;
		(p as any).ensureConnectionState = async () => {};
		(p as any).statSweep = () => {};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		(p as any).recordLog = () => {};
		(p as any).pullChanges = async () => {
			p.list.pullEntries = [{ path: "big.pptx", size: 31258388 }, { path: "b.md", size: 10 }];
			p.run.progress = { phase: "pull", done: 0, total: 2, bytesDone: 0, bytesTotal: 31258398 };
			throw new Error("网络超时（连接被挂起）");
		};
		await p.sync(false, true, false, "manual");
		assert.equal(p.list.pendingSnapshot.length, 2);
		assert.equal(p.list.pendingSnapshot[0].path, "big.pptx");
		assert.equal(p.list.hideUnverifiedDirty, true);
		assert.equal(p.list.pullEntries.length, 0);
	});

	it("拉取成功后推送失败：清掉旧快照，恢复展示本地待上传 dirty", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 10;
		p.sched.fullRescan = false;
		p.sched.pendingFullReconcile = false;
		(p as any).ensureConnectionState = async () => {};
		(p as any).statSweep = () => {};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		(p as any).recordLog = () => {};
		p.list.pendingSnapshot = [{ path: "old.pptx", size: 1 }];
		p.list.hideUnverifiedDirty = true;
		p.queue.dirty.add("local-note.md");
		p.run.skippedEntries = [{ path: "stale-failed.md", size: 1 }];
		p.run.pullFailed.add("stale-failed.md");
		(p as any).pullChanges = async () => {
			p.list.pendingSnapshot = [];
			return true;
		};
		(p as any).pushDirty = async () => {
			throw new Error("网络超时（连接被挂起）");
		};
		await p.sync(false, true, false, "manual");
		assert.equal(p.list.pendingSnapshot.length, 0);
		assert.equal(p.list.hideUnverifiedDirty, false);
		const items = p.getPendingSyncItems();
		assert.ok(items.some((x) => x.path === "local-note.md"), "本地待上传应重新出现");
		assert.ok(!items.some((x) => x.path === "stale-failed.md"), "旧拉取失败项不应变成快照");
	});

	it("pullChanges 拿到新清单时清掉上一轮 pendingSnapshot", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 10;
		(p as any).cleanupDeletedDirs = async () => {};
		(p as any).pullBatch = async () => {};
		(p as any).getJson = async () => ({ rev: 12, vault_epoch: "", full_required: false, entries: [] });
		p.list.pendingSnapshot = [{ path: "old.pptx", size: 1 }];
		const ok = await pull.pullChanges(p);
		assert.equal(ok, true);
		assert.equal(p.list.pendingSnapshot.length, 0);
	});
});

describe("1.1.11 待删除目录死锁与幽灵待下载项", () => {
	it("待删除目录下的远端条目本地不存在时直接消化，不进 deferred/待下载", async () => {
		const { p } = livePlugin();
		const oldFolder = "02.网络安全/01.安全基础/03.Web攻防/AI-教程";
		const tomb = `${oldFolder}/53.SQL注入-数据库类型与利用过程.md`;
		const live = `${oldFolder}/attachments/54-图.png`;
		p.queue.dirtyDeleted.add(oldFolder);
		p.index.folders[oldFolder] = true;
		p.index.files[tomb] = { hash: "old", size: 10 };
		p.index.files[live] = { hash: "img", size: 20 };
		p.run.deferred.set(tomb, { path: tomb, deleted: true, hash: "old" });
		p.run.deferred.set(live, { path: live, hash: "img", size: 20 });
		(p as any).pullOne = pull.pullOne;
		const r1 = await pull.pullOne(p, { path: tomb, deleted: true, hash: "old" });
		const r2 = await pull.pullOne(p, { path: live, hash: "img", size: 20 });
		assert.equal(r1, "noop");
		assert.equal(r2, "noop");
		assert.equal(p.run.deferred.size, 0);
		assert.equal(p.run.skippedEntries.length, 0);
		assert.equal(p.index.files[tomb], undefined);
		assert.equal(p.index.files[live], undefined);
		const items = p.getPendingSyncItems();
		assert.equal(items.length, 1);
		assert.equal(items[0].path, oldFolder);
		assert.equal(items[0].kind, "folder-delete");
	});

	it("目录删除被服务端存活文件阻塞：清理陈旧索引/deferred、记为失败并给出原因，保留待删意图", async () => {
		const { p } = livePlugin();
		const oldFolder = "02.网络安全/01.安全基础/03.Web攻防/AI-教程";
		const f = `${oldFolder}/54.SQL注入-参数类型与参数格式.md`;
		p.index.folders[oldFolder] = true;
		p.index.files[f] = { hash: "x", size: 10 };
		p.queue.dirtyDeleted.add(oldFolder);
		p.run.deferred.set(f, { path: f, hash: "x", size: 10 });
		(p as any).queryRemotePaths = async (paths: string[]) => paths.map((path) => ({
			path, kind: "live", dir: true, hasLiveFiles: true, hasLiveChildren: true,
			liveFileCount: 2, liveChildCount: 3,
		}));
		let posted = 0;
		(p as any).post = async () => { posted++; return {}; };
		await push.pushFolderDeletes(p, [oldFolder]);
		assert.equal(posted, 0);
		assert.equal(p.queue.dirtyDeleted.has(oldFolder), true);
		assert.equal(p.run.stats.failed, 1);
		assert.equal(p.failures.failedPaths.has(oldFolder), true);
		assert.match(p.list.failedReasons[oldFolder], /2 个/);
		assert.equal(p.index.files[f], undefined);
		assert.equal(p.run.deferred.size, 0);
		const items = p.getPendingSyncItems();
		assert.equal(items[0].path, oldFolder);
		assert.equal(items[0].label, "删除失败");
		assert.match(items[0].detail ?? "", /暂时无法删除/);
	});

	it("只有被阻塞的待删除目录时，同步结束不再 1.5 秒自动重跑", async () => {
		const { p } = livePlugin();
		const oldFolder = "02.网络安全/01.安全基础/03.Web攻防/AI-教程";
		p.settings.lastRev = 10;
		p.sched.fullRescan = false;
		p.sched.pendingFullReconcile = false;
		p.queue.dirtyDeleted.add(oldFolder);
		(p as any).ensureConnectionState = async () => {};
		(p as any).statSweep = () => {};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		(p as any).recordLog = () => {};
		(p as any).pullChanges = async () => true;
		(p as any).pushDirty = async () => {};
		await p.sync(false, true, false, "manual");
		assert.equal(p.run.pendingTimer, null);
	});
});


describe("1.1.13 手机端同步列表：自动加载更多与入口恢复", () => {
	it("滚动到接近底部时自动加载下一页，内容不够长时不自动展开", () => {
		const v: any = Object.create(SyncListView.prototype);
		v.activeTab = "pending";
		v.pendingHasMore = true;
		v.syncedHasMore = false;
		v.pendingLimit = 200;
		v.syncedLimit = 100;
		let renders = 0;
		v.render = () => {
			renders++;
		};
		// 内容不够长（还没出现滚动条）：不自动加载
		v.listEl = { scrollHeight: 300, scrollTop: 0, clientHeight: 400 };
		v.maybeLoadMore();
		assert.equal(v.pendingLimit, 200);
		assert.equal(renders, 0);
		// 可滚动且距底部 140px：自动加载下一页
		v.listEl = { scrollHeight: 1000, scrollTop: 660, clientHeight: 200 };
		v.maybeLoadMore();
		assert.equal(v.pendingLimit, 400);
		assert.equal(renders, 1);
		// 已没有更多：不再增加
		v.pendingHasMore = false;
		v.listEl = { scrollHeight: 1000, scrollTop: 800, clientHeight: 200 };
		v.maybeLoadMore();
		assert.equal(v.pendingLimit, 400);
		assert.equal(renders, 1);
	});

	it("同步列表页签被系统视图切换替换掉后会自动补建非激活页签", async () => {
		const p = plugin();
		let ensured = 0;
		(p.app as any).workspace = {
			...p.app.workspace,
			getLeavesOfType() {
				return [];
			},
			ensureSideLeaf(type: string, side: string, opts: any) {
				ensured++;
				assert.equal(type, "cms-sync-list");
				assert.equal(side, "left");
				assert.equal(opts.active, false);
				return Promise.resolve({});
			},
		};
		(p as any).unloaded = false;
		listMod.scheduleEnsureSyncListLeaf(p);
		await new Promise((r) => setTimeout(r, 140));
		assert.equal(ensured, 1);
	});
});
