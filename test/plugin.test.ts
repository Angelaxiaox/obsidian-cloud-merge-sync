import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync, { BaselineOrphanModal } from "../src/main";
import { TFile, notices } from "obsidian";
import { mergeInferredDeletes, PATH_STATUS_BATCH, PATH_STATUS_ENDPOINT } from "../src/sync-logic";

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
	const p = new CloudMergeSync(mockApp(files), { id: "obsidian-cloud-merge-sync", version: "0.11.3" });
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
		(p as any).noteDeleted("Note (conflict phone 20261209-120000).md");
		(p as any).noteDeleted("Note (local ipad 20261209-090000).md");
		assert.equal((p as any).dirtyDeleted.size, 0);
	});

	it("records a normal file delete", () => {
		const p = plugin();
		(p as any).dirty.add("a.md");
		(p as any).noteDeleted("a.md");
		assert.ok((p as any).dirtyDeleted.has("a.md"));
		assert.ok(!(p as any).dirty.has("a.md"));
	});

	it("clears folderDirty for the path and descendants", () => {
		const p = plugin();
		(p as any).folderDirty = new Set(["proj", "proj/sub", "other"]);
		(p as any).noteDeleted("proj");
		assert.deepEqual(Array.from((p as any).folderDirty).sort(), ["other"]);
	});
});

describe("queued watch rerun (issue 2)", () => {
	it("watch while syncing keeps quiet and trigger=watch", () => {
		const p = plugin();
		p.syncing = true;
		(p as any).enqueueSync(false, true, "watch");
		assert.equal((p as any).pendingSync, true);
		assert.equal((p as any).pendingQuiet, true);
		assert.equal((p as any).pendingTrigger, "watch");
		assert.equal((p as any).pendingManual, false);
	});

	it("does not let a later edit overwrite an already-queued watch trigger", () => {
		const p = plugin();
		p.syncing = true;
		(p as any).enqueueSync(false, true, "watch");
		(p as any).enqueueSync(false, true, "edit");
		assert.equal((p as any).pendingTrigger, "watch");
		assert.equal((p as any).pendingQuiet, true);
	});
});

describe("D3 baseline decisions (issue 1)", () => {
	it("keep stores heldLocal so later push would skip the file", () => {
		const p = plugin();
		(p as any).dirty.add("ghost.md");
		(p as any).files["ghost.md"] = { hash: "abc", mtime: 1, size: 3 };
		return (p as any).applyBaselineDecisions(["ghost.md"], { "ghost.md": "keep" }).then(() => {
			assert.ok((p as any).heldLocal.has("ghost.md"));
			assert.ok((p as any).isUnpushablePath("ghost.md"));
			assert.ok(!(p as any).dirty.has("ghost.md"));
			assert.equal((p as any).files["ghost.md"].hash, "abc");
		});
	});

	it("upload clears the old files index so hash-noop cannot skip PutFile", () => {
		const p = plugin();
		(p as any).files["ghost.md"] = { hash: "abc", mtime: 1, size: 3 };
		return (p as any).applyBaselineDecisions(["ghost.md"], { "ghost.md": "upload" }).then(() => {
			assert.ok((p as any).dirty.has("ghost.md"));
			assert.equal((p as any).files["ghost.md"], undefined);
			assert.ok(!(p as any).heldLocal.has("ghost.md"));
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
		(p as any).files["still.md"] = { hash: "x", mtime: 1, size: 1 };
		(p as any).pendingInferredDeletes = new Set(["still.md"]);
		(p as any).post = async () => {
			throw new Error("must not POST /v1/delete for a path that still exists");
		};
		await (p as any).processInferredFileDeletes(["still.md"], 1, 1);
		assert.equal((p as any).pendingInferredDeletes.size, 0);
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
	const p = new CloudMergeSync(app, { id: "obsidian-cloud-merge-sync", version: "0.11.3" });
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
		(p as any).fullRescan = true;
		(p as any).pendingFullReconcile = true;
		(p as any).lastKnownServerRev = 9339;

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
		assert.equal((p as any).fullRescan, true, "incremental success must not clear the pending full flag");
		assert.equal((p as any).stats.mode, "incremental");
	});

	it("timer with a small known gap also stays incremental and pulls the restore", async () => {
		const { p, byPath } = livePlugin();
		p.settings.lastRev = 9337;
		(p as any).fullRescan = true;
		(p as any).pendingFullReconcile = true;
		(p as any).lastKnownServerRev = 9339;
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
		(p as any).fullRescan = true;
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

	it("loud retryable failure still Notices", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = true;
		notices.length = 0;
		(p as any).getJson = async () => {
			throw new Error("网络超时（连接被挂起）");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(false, true, false, "load");
		(p as any).clearRetry();
		assert.ok(notices.some((n) => n.includes("同步中断")), "non-quiet load should still Notice");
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
		(p as any).failCount = 8;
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

	it("manual wait==0 still Notices 同步失败", async () => {
		const { p } = livePlugin();
		p.settings.lastRev = 9337;
		p.settings.autoRetry = false;
		notices.length = 0;
		(p as any).getJson = async () => {
			throw new Error("Destination file already exists!");
		};
		(p as any).persist = async () => {};
		(p as any).persistQueue = async () => {};
		await p.sync(true, true, false, "manual");
		assert.ok(
			notices.some((n) => n.includes("同步失败")),
			"manual failure must Notice, got " + JSON.stringify(notices)
		);
	});
});

describe("persist fullRescan / backoff across restart", () => {
	it("loadQueue restores fullRescan and backoff so a kill does not drop the upgrade full", async () => {
		const { p } = livePlugin();
		(p as any).fullRescan = true;
		(p as any).pendingFullReconcile = true;
		(p as any).lastFullFailAt = 42;
		(p as any).fullFailStreak = 3;
		(p as any).fullBackoffMs = 120000;
		await (p as any).persistQueue();

		const { p: p2 } = livePlugin();
		p2.app.vault.adapter = p.app.vault.adapter;
		await (p2 as any).loadQueue();
		assert.equal((p2 as any).fullRescan, true);
		assert.equal((p2 as any).pendingFullReconcile, true);
		assert.equal((p2 as any).lastFullFailAt, 42);
		assert.equal((p2 as any).fullFailStreak, 3);
		assert.equal((p2 as any).fullBackoffMs, 120000);
	});
});

describe("persistQueue dest-exists + tmp recovery", () => {
	it("persistQueue succeeds when dest already exists (Obsidian rename)", async () => {
		const { p, disk } = livePlugin();
		(p as any).dirty.add("first.md");
		await (p as any).persistQueue();
		const qpath = (p as any).queuePath();
		assert.ok(disk.has(qpath), "first persist must create dest");
		assert.equal(disk.has(qpath + ".tmp"), false);
		(p as any).dirty.add("second.md");
		await (p as any).persistQueue();
		const q = JSON.parse(disk.get(qpath) ?? "{}");
		assert.ok(q.dirty.includes("first.md"));
		assert.ok(q.dirty.includes("second.md"));
		assert.equal(disk.has(qpath + ".tmp"), false);
		assert.equal(disk.has(qpath + ".bak"), false);
	});

	it("loadQueue restores a newer valid tmp instead of stale dest", async () => {
		const { p, disk } = livePlugin();
		(p as any).pendingFullReconcile = true;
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
		assert.ok((p2 as any).dirty.has("06.省考/03-法律常识.md"));
		assert.ok((p2 as any).dirty.has("a.md"));
		assert.equal((p2 as any).pendingFullReconcile, true);
		assert.equal((p2 as any).fullRescan, true);
		const rewritten = JSON.parse(disk.get(qpath) ?? "{}");
		assert.ok(rewritten.dirty.includes("06.省考/03-法律常识.md"));
		assert.equal(disk.has(qpath + ".tmp"), false);
	});

	it("loadQueue keeps dest when dest is newer than tmp", async () => {
		const { p, disk } = livePlugin();
		(p as any).dirty.add("kept.md");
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
		assert.ok((p2 as any).dirty.has("kept.md"));
		assert.equal((p2 as any).dirty.has("stale.md"), false);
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
		(p as any).files["gone.md"] = { hash: "abc", mtime: 1, size: 1 };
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
		const repaired = await (p as any).repairInferredMissing(["gone.md"], []);
		assert.ok(repaired.has("gone.md"));
		assert.equal((p as any).files["gone.md"], undefined);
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
		await (p as any).repairInferredMissing(["live.md", "tomb.md"], []);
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
		await (p as any).repairInferredMissing(["gone.md"], []);
		await (p as any).repairInferredMissing(["gone.md"], []);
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
		await (p as any).repairInferredMissing(["gone.md"], []);
		await (p as any).repairInferredMissing(["gone.md"], []);
		assert.equal(posts, 1);
		assert.equal((p as any).pathStatusMissing, true);
	});

	it("pushFolderDeletes skips when has_live_files (original full-manifest filter)", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).folders["proj"] = true;
		(p as any).dirtyDeleted.add("proj");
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
		await (p as any).pushFolderDeletes(["proj"]);
		assert.deepEqual(deletes, []);
		assert.equal((p as any).folders["proj"], true);
		assert.ok((p as any).dirtyDeleted.has("proj"));
	});

	it("pushFolderDeletes skips nested live dirs (has_live_children, 409 need-children)", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).folders["empty"] = true;
		(p as any).dirtyDeleted.add("empty");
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
		await (p as any).pushFolderDeletes(["empty"]);
		assert.deepEqual(deletes, []);
		assert.ok((p as any).dirtyDeleted.has("empty"));
	});

	it("pushFolderDeletes deletes when both live-file and live-child flags are false", async () => {
		const p = plugin();
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).folders["empty"] = true;
		(p as any).dirtyDeleted.add("empty");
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
		await (p as any).pushFolderDeletes(["empty"]);
		assert.deepEqual(deletes, ["empty"]);
		assert.equal((p as any).folders["empty"], undefined);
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
		const infos = await (p as any).queryRemotePaths(paths);
		assert.deepEqual(sizes, [PATH_STATUS_BATCH, 1]);
		assert.equal(infos.length, PATH_STATUS_BATCH + 1);
	});

	it("baseline orphans use path-status of local files, not since=0, when the API exists", async () => {
		const p = plugin([{ path: "keep.md" }]);
		p.settings.serverUrl = "http://127.0.0.1:9";
		(p as any).baselineOrphansPending = true;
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
		await (p as any).ensureBaselineOrphanDecisions();
		assert.equal(gets.length, 0);
		assert.equal((p as any).baselineOrphansPending, false);
		assert.equal((p as any).lastFullManifestLive.size, 0, "must not pretend a partial query is the full live set");
	});
});
