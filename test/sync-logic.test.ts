import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	EMPTY_QUEUED_SYNC,
	FULL_BACKOFF_INITIAL_MS,
	FULL_BACKOFF_MAX_MS,
	SMALL_REV_GAP,
	applyBaselineDecisionState,
	candidateInferredDeletes,
	collectBaselineOrphans,
	folderDirtyAfterDelete,
	isLightSyncTrigger,
	isSoftWatchError,
	isSoftWatchHttpStatus,
	mergeInferredDeletes,
	nextFullBackoffMs,
	queueSyncRequest,
	queuedRerunArgs,
	shouldIgnoreNoteEvent,
	shouldRunFull,
	parsePathStatusResponse,
	parseQueueSnapshot,
	pathStatusFromManifest,
	pathStatusesReadyForPull,
	remoteLiveFromPathStatus,
	isPathStatusUnsupported,
	isDestExistsError,
	chunkPaths,
	folderShouldSkipDelete,
	PATH_STATUS_BATCH,
	atomicWriteText,
	chooseQueueFile,
	QUEUE_TMP_SUFFIX,
	QUEUE_BAK_SUFFIX,
	formatSpeed,
	computeSpeedBps,
	pushSpeedSample,
	formatProgressStatus,
	compactProgressParts,
	compactProgressText,
	renderExplorerStatusContent,
	shortFailReason,
	findExplorerCountHost,
	ensureExplorerSyncStatusEl,
	EXPLORER_COUNT_HOST_SELECTOR,
	EXPLORER_SYNC_STATUS_CLASS,
	buildPendingSyncItems,
	buildSyncedSyncItems,
} from "../src/sync-logic";

describe("D3 collectBaselineOrphans", () => {
	it("keeps local paths that the complete remote live set does not have", () => {
		const remote = new Set(["keep.md", "shared.md"]);
		const local = ["keep.md", "ghost.md", "also.md", "skip.md"];
		const orphans = collectBaselineOrphans(local, remote, (p) => p === "skip.md");
		assert.deepEqual(orphans, ["also.md", "ghost.md"]);
	});

	it("returns empty when every local file is on the remote", () => {
		assert.deepEqual(collectBaselineOrphans(["a.md"], new Set(["a.md"]), () => false), []);
	});
});

describe("D3 applyBaselineDecisionState", () => {
	it("keep: heldLocal, not dirty, not excluded", () => {
		const state = { heldLocal: new Set<string>(), dirty: new Set(["a.md"]), exclude: [] as string[] };
		applyBaselineDecisionState("a.md", "keep", state);
		assert.ok(state.heldLocal.has("a.md"));
		assert.ok(!state.dirty.has("a.md"));
		assert.deepEqual(state.exclude, []);
	});

	it("exclude: drops held/dirty and appends exclude list", () => {
		const state = { heldLocal: new Set(["a.md"]), dirty: new Set(["a.md"]), exclude: [".git"] };
		applyBaselineDecisionState("a.md", "exclude", state);
		assert.ok(!state.heldLocal.has("a.md"));
		assert.ok(!state.dirty.has("a.md"));
		assert.deepEqual(state.exclude, [".git", "a.md"]);
	});

	it("upload: dirty, not heldLocal", () => {
		const state = { heldLocal: new Set(["a.md"]), dirty: new Set<string>(), exclude: [] as string[] };
		applyBaselineDecisionState("a.md", "upload", state);
		assert.ok(!state.heldLocal.has("a.md"));
		assert.ok(state.dirty.has("a.md"));
	});
});

describe("D9 queueSyncRequest", () => {
	it("watch while idle records quiet+watch", () => {
		const q = queueSyncRequest(EMPTY_QUEUED_SYNC, { manual: false, quiet: true, trigger: "watch" });
		assert.deepEqual(q, { pending: true, manual: false, quiet: true, trigger: "watch" });
		const args = queuedRerunArgs(q);
		assert.equal(args.quiet, true);
		assert.equal(args.trigger, "watch");
		assert.equal(args.incremental, true);
		assert.equal(args.manual, false);
	});

	it("watch queued during a run does not become edit/loud", () => {
		const q = queueSyncRequest(EMPTY_QUEUED_SYNC, { manual: false, quiet: true, trigger: "watch" });
		const args = queuedRerunArgs(q);
		assert.notEqual(args.trigger, "edit");
		assert.equal(args.quiet, true);
	});

	it("manual after watch wins trigger and is not quiet", () => {
		let q = queueSyncRequest(EMPTY_QUEUED_SYNC, { manual: false, quiet: true, trigger: "watch" });
		q = queueSyncRequest(q, { manual: true, quiet: false, trigger: "manual" });
		assert.equal(q.manual, true);
		assert.equal(q.quiet, false);
		assert.equal(q.trigger, "manual");
		const args = queuedRerunArgs(q);
		assert.equal(args.incremental, false);
	});

	it("two quiet watch/edit stays quiet and keeps first trigger", () => {
		let q = queueSyncRequest(EMPTY_QUEUED_SYNC, { manual: false, quiet: true, trigger: "watch" });
		q = queueSyncRequest(q, { manual: false, quiet: true, trigger: "edit" });
		assert.equal(q.quiet, true);
		assert.equal(q.trigger, "watch");
	});
});

describe("A3 pendingInferredDeletes merge", () => {
	it("unions pending into inferred and skips excluded", () => {
		const merged = mergeInferredDeletes(["a.md", "skip.md"], ["b.md", "skip.md", "c.md"], (p) => p === "skip.md");
		assert.deepEqual(merged.sort(), ["a.md", "b.md", "c.md"]);
	});

	it("candidateInferredDeletes caps so incomplete index does not record thousands", () => {
		const tracked = Array.from({ length: 25 }, (_, i) => `${i}.md`);
		const r = candidateInferredDeletes(tracked, new Set(), () => false, new Set(), 20);
		assert.equal(r.overCap, true);
		assert.deepEqual(r.candidates, []);
	});

	it("candidateInferredDeletes records small missing sets", () => {
		const r = candidateInferredDeletes(
			["a.md", "b.md", "c.md"],
			new Set(["a.md"]),
			(p) => p === "c.md",
			new Set(),
			20
		);
		assert.equal(r.overCap, false);
		assert.deepEqual(r.candidates, ["b.md"]);
	});
});

describe("noteDeleted helpers", () => {
	it("folderDirtyAfterDelete removes the path and descendants", () => {
		const next = folderDirtyAfterDelete(["proj", "proj/sub", "other", "proj-x"], "proj");
		assert.deepEqual(next.sort(), ["other", "proj-x"]);
	});

	it("shouldIgnoreNoteEvent matches noteChange filters", () => {
		assert.equal(
			shouldIgnoreNoteEvent({ selfEvent: false, excluded: false, conflictCopy: true, localBackup: false }),
			true
		);
		assert.equal(
			shouldIgnoreNoteEvent({ selfEvent: false, excluded: false, conflictCopy: false, localBackup: true }),
			true
		);
		assert.equal(
			shouldIgnoreNoteEvent({ selfEvent: false, excluded: false, conflictCopy: false, localBackup: false }),
			false
		);
	});
});

describe("shouldRunFull (iPad since=0 / cursor 9337)", () => {
	const base = {
		manual: false,
		trigger: "watch",
		lastRev: 9337,
		fullRescan: true,
		pendingFullReconcile: true,
		legacy: false,
		incremental: true,
	};

	it("watch does not run full even when fullRescan is set (the incident)", () => {
		const d = shouldRunFull(base);
		assert.equal(d.runFull, false);
		assert.equal(d.reason, "light-trigger");
	});

	it("edit is also light", () => {
		assert.equal(shouldRunFull({ ...base, trigger: "edit" }).runFull, false);
		assert.equal(isLightSyncTrigger("edit"), true);
	});

	it("retry after a failed full is incremental so the cursor can catch up", () => {
		const d = shouldRunFull({ ...base, trigger: "retry" });
		assert.equal(d.runFull, false);
		assert.equal(d.reason, "light-trigger");
	});

	it("restore-version trigger stays incremental (D9)", () => {
		assert.equal(shouldRunFull({ ...base, trigger: "restore" }).runFull, false);
	});

	it("立即同步（trigger=manual, manual=false）stays incremental", () => {
		const d = shouldRunFull({ ...base, trigger: "manual", manual: false });
		assert.equal(d.runFull, false);
		assert.equal(d.reason, "manual-incremental");
	});

	it("lastRev=0 is always full, even from watch", () => {
		const d = shouldRunFull({ ...base, lastRev: 0 });
		assert.equal(d.runFull, true);
		assert.equal(d.reason, "first-sync");
	});

	it("manual-full and manual boolean always full", () => {
		assert.equal(shouldRunFull({ ...base, trigger: "manual-full" }).reason, "manual-full");
		assert.equal(shouldRunFull({ ...base, manual: true, trigger: "timer" }).reason, "manual-full");
	});

	it("timer/load with fullRescan runs full when the gap is unknown", () => {
		const d = shouldRunFull({ ...base, trigger: "timer", knownServerRev: 0 });
		assert.equal(d.runFull, true);
		assert.equal(d.reason, "heavy-full");
	});

	it("small positive rev gap prefers incremental (restored file + 校記)", () => {
		const d = shouldRunFull({
			...base,
			trigger: "timer",
			knownServerRev: 9339,
		});
		assert.equal(d.runFull, false);
		assert.equal(d.reason, "small-gap");
		assert.ok(9339 - 9337 <= SMALL_REV_GAP);
	});

	it("gap of 0 does not skip a pending full (tombstone catch still needed)", () => {
		const d = shouldRunFull({ ...base, trigger: "timer", knownServerRev: 9337 });
		assert.equal(d.runFull, true);
		assert.equal(d.reason, "heavy-full");
	});

	it("after a recent full failure, heavy triggers back off to incremental", () => {
		const now = 1_000_000;
		const d = shouldRunFull({
			...base,
			trigger: "timer",
			lastFullFailAt: now - 5_000,
			fullBackoffMs: 30_000,
			now,
		});
		assert.equal(d.runFull, false);
		assert.equal(d.reason, "full-backoff");
	});

	it("backoff expires and full can run again", () => {
		const now = 1_000_000;
		const d = shouldRunFull({
			...base,
			trigger: "load",
			lastFullFailAt: now - 31_000,
			fullBackoffMs: 30_000,
			now,
		});
		assert.equal(d.runFull, true);
	});
});

describe("full backoff and watch 499", () => {
	it("nextFullBackoffMs doubles and caps", () => {
		assert.equal(nextFullBackoffMs(0), 0);
		assert.equal(nextFullBackoffMs(1), FULL_BACKOFF_INITIAL_MS);
		assert.equal(nextFullBackoffMs(2), FULL_BACKOFF_INITIAL_MS * 2);
		assert.equal(nextFullBackoffMs(20), FULL_BACKOFF_MAX_MS);
	});

	it("treats 408/499 as soft watch disconnects", () => {
		assert.equal(isSoftWatchHttpStatus(499), true);
		assert.equal(isSoftWatchHttpStatus(408), true);
		assert.equal(isSoftWatchHttpStatus(502), false);
		assert.equal(isSoftWatchHttpStatus(200), false);
	});

	it("treats iOS timeout / abort as soft watch errors", () => {
		assert.equal(isSoftWatchError("网络超时（连接被挂起）"), true);
		assert.equal(isSoftWatchError("request aborted"), true);
		assert.equal(isSoftWatchError("HTTP 500 boom"), false);
	});
});

describe("path-status query (since=0 replacement)", () => {
	it("parses the finalized { rev, vault_epoch, entries } shape in request order", () => {
		const requested = ["notes/a.md", "notes/gone.md", "notes/missing.md", "archive"];
		const parsed = parsePathStatusResponse(
			{
				rev: 42,
				vault_epoch: "epoch",
				entries: [
					{
						path: "notes/a.md",
						status: "live",
						hash: "aaa",
						size: 5,
						mtime: 1000,
						rev: 10,
						has_live_files: false,
						live_file_count: 0,
						has_live_children: false,
						live_child_count: 0,
					},
					{
						path: "notes/gone.md",
						status: "deleted",
						deleted: true,
						hash: "bbb",
						has_live_files: false,
						live_file_count: 0,
						has_live_children: false,
						live_child_count: 0,
					},
					{
						path: "notes/missing.md",
						status: "absent",
						has_live_files: false,
						live_file_count: 0,
						has_live_children: false,
						live_child_count: 0,
					},
					{
						path: "archive",
						status: "live",
						dir: true,
						has_live_files: true,
						live_file_count: 2,
						has_live_children: true,
						live_child_count: 3,
					},
				],
			},
			requested
		);
		assert.ok(parsed);
		assert.equal(parsed[0].kind, "live");
		assert.equal(parsed[0].entry?.hash, "aaa");
		assert.equal(parsed[0].hasLiveFiles, false);
		assert.equal(parsed[1].kind, "deleted");
		assert.equal(parsed[1].entry?.deleted, true);
		assert.equal(parsed[2].kind, "absent");
		assert.equal(parsed[2].entry, undefined);
		assert.equal(parsed[3].dir, true);
		assert.equal(parsed[3].hasLiveFiles, true);
		assert.equal(parsed[3].hasLiveChildren, true);
	});

	it("keeps the client path when the server normalizes, including duplicates", () => {
		const parsed = parsePathStatusResponse(
			{
				rev: 1,
				entries: [
					{ path: "folder/child.md", status: "live", hash: "h" },
					{ path: "folder/child.md", status: "live", hash: "h" },
				],
			},
			["//folder/child.md", "folder\\child.md"]
		);
		assert.equal(parsed?.[0].path, "//folder/child.md");
		assert.equal(parsed?.[0].kind, "live");
		assert.equal(parsed?.[1].path, "folder\\child.md");
	});

	it("rejects the old paths-dict shape and length mismatches so callers fall back", () => {
		assert.equal(
			parsePathStatusResponse({ paths: { "a.md": { status: "live", hash: "aaa" } } }, ["a.md"]),
			null
		);
		assert.equal(parsePathStatusResponse({ ok: true }, ["a.md"]), null);
		assert.equal(
			parsePathStatusResponse({ entries: [{ path: "a.md", status: "live" }] }, ["a.md", "b.md"]),
			null
		);
		assert.equal(
			parsePathStatusResponse({ entries: [{ path: "a.md", status: "tombstone" }] }, ["a.md"])?.[0].kind,
			"deleted"
		);
	});

	it("maps a since=0 manifest to the same statuses, including live files vs nested dirs", () => {
		const entries = [
			{ path: "keep.md", hash: "k", deleted: false },
			{ path: "gone.md", hash: "g", deleted: true },
			{ path: "proj/a.md", hash: "p", deleted: false },
			{ path: "proj", dir: true, deleted: false },
			{ path: "empty", dir: true, deleted: false },
			{ path: "empty/nested", dir: true, deleted: false },
			{ path: "loose/a.md", hash: "l", deleted: false },
		];
		const infos = pathStatusFromManifest(entries, [
			"keep.md",
			"gone.md",
			"missing.md",
			"proj",
			"empty",
			"loose",
		]);
		assert.equal(infos[0].kind, "live");
		assert.equal(infos[1].kind, "deleted");
		assert.equal(infos[2].kind, "absent");
		assert.equal(infos[3].hasLiveFiles, true);
		assert.equal(infos[3].hasLiveChildren, true);
		assert.equal(infos[4].hasLiveFiles, false);
		assert.equal(infos[4].hasLiveChildren, true);
		assert.equal(infos[5].kind, "absent");
		assert.equal(infos[5].hasLiveFiles, true);
		assert.equal(infos[5].hasLiveChildren, true);
	});

	it("skips folder delete when has_live_files or has_live_children (need-children)", () => {
		assert.equal(
			folderShouldSkipDelete({
				path: "proj",
				kind: "live",
				dir: true,
				hasLiveFiles: true,
				hasLiveChildren: true,
			}),
			true
		);
		assert.equal(
			folderShouldSkipDelete({
				path: "empty",
				kind: "live",
				dir: true,
				hasLiveFiles: false,
				hasLiveChildren: true,
			}),
			true,
			"nested empty dirs would 409 need-children"
		);
		assert.equal(
			folderShouldSkipDelete({
				path: "loose",
				kind: "absent",
				dir: false,
				hasLiveFiles: true,
				hasLiveChildren: true,
			}),
			true,
			"absent parent with live files still skips"
		);
		assert.equal(
			folderShouldSkipDelete({
				path: "gone",
				kind: "absent",
				dir: false,
				hasLiveFiles: false,
				hasLiveChildren: false,
			}),
			false
		);
		assert.equal(folderShouldSkipDelete({ path: "proj", kind: "live", dir: true }), "unknown");
		assert.equal(folderShouldSkipDelete(undefined), "unknown");
	});

	it("D3 live set from path-status matches file-only, not dirs or tombstones", () => {
		const live = remoteLiveFromPathStatus([
			{ path: "a.md", kind: "live", dir: false },
			{ path: "dir", kind: "live", dir: true },
			{ path: "old.md", kind: "deleted", dir: false },
			{ path: "ghost.md", kind: "absent", dir: false },
		]);
		assert.deepEqual(Array.from(live), ["a.md"]);
		const orphans = collectBaselineOrphans(["a.md", "ghost.md", "dir/x.md"], live, () => false);
		assert.deepEqual(orphans, ["dir/x.md", "ghost.md"]);
	});

	it("live files without hash are not ready to pull; 2048 batch; old-server statuses", () => {
		assert.equal(
			pathStatusesReadyForPull([{ path: "a.md", kind: "live", dir: false, entry: { path: "a.md" } }]),
			false
		);
		assert.equal(
			pathStatusesReadyForPull([
				{ path: "a.md", kind: "live", dir: false, entry: { path: "a.md", hash: "h" } },
			]),
			true
		);
		assert.equal(isPathStatusUnsupported(404), true);
		assert.equal(isPathStatusUnsupported(405), true);
		assert.equal(isPathStatusUnsupported(501), true);
		assert.equal(isPathStatusUnsupported(400), false);
		assert.equal(PATH_STATUS_BATCH, 2048);
		assert.equal(chunkPaths(Array.from({ length: 2049 }, (_, i) => `p${i}`)).length, 2);
		assert.equal(chunkPaths(Array.from({ length: 2048 }, (_, i) => `p${i}`)).length, 1);
		assert.equal(chunkPaths(["a", "b", "c"], 2).length, 2);
	});
});

describe("queue snapshot choose + parse", () => {
	it("prefers newer valid tmp over dest", () => {
		assert.equal(chooseQueueFile({ ok: true, mtime: 10 }, { ok: true, mtime: 20 }), "tmp");
		assert.equal(chooseQueueFile({ ok: true, mtime: 20 }, { ok: true, mtime: 20 }), "tmp");
		assert.equal(chooseQueueFile({ ok: true, mtime: 30 }, { ok: true, mtime: 20 }), "dest");
	});

	it("uses tmp when dest is missing or invalid", () => {
		assert.equal(chooseQueueFile({ ok: false, mtime: 0 }, { ok: true, mtime: 5 }), "tmp");
	});

	it("falls back to bak when dest and tmp are unusable", () => {
		assert.equal(
			chooseQueueFile({ ok: false, mtime: 0 }, { ok: false, mtime: 0 }, { ok: true, mtime: 1 }),
			"bak"
		);
		assert.equal(chooseQueueFile({ ok: false, mtime: 0 }, { ok: false, mtime: 0 }), "none");
	});

	it("rejects truncated JSON and arrays", () => {
		assert.equal(parseQueueSnapshot("{"), null);
		assert.equal(parseQueueSnapshot("[]"), null);
		assert.equal(parseQueueSnapshot("null"), null);
		assert.deepEqual(parseQueueSnapshot('{"dirty":["a.md"]}'), { dirty: ["a.md"] });
	});

	it("isDestExistsError matches Obsidian desktop wording", () => {
		assert.equal(isDestExistsError(new Error("Destination file already exists!")), true);
		assert.equal(isDestExistsError("EEXIST: file already exists"), true);
		assert.equal(isDestExistsError(new Error("ENOENT")), false);
	});
});

describe("atomicWriteText", () => {
	function memAdapter() {
		const files = new Map<string, string>();
		const ops: string[] = [];
		return {
			files,
			ops,
			async exists(path: string) {
				return files.has(path);
			},
			async read(path: string) {
				if (!files.has(path)) throw new Error("ENOENT " + path);
				return files.get(path)!;
			},
			async write(path: string, data: string) {
				ops.push("write:" + path);
				files.set(path, data);
			},
			async rename(from: string, to: string) {
				ops.push("rename:" + from + "->" + to);
				if (files.has(to)) throw new Error("Destination file already exists!");
				if (!files.has(from)) throw new Error("ENOENT " + from);
				files.set(to, files.get(from)!);
				files.delete(from);
			},
			async remove(path: string) {
				ops.push("remove:" + path);
				files.delete(path);
			},
		};
	}

	it("replaces dest when it already exists without leaving a truncated dest", async () => {
		const a = memAdapter();
		await a.write("q.json", '{"dirty":[]}');
		await atomicWriteText(a, "q.json", '{"dirty":["a.md"]}');
		assert.equal(await a.read("q.json"), '{"dirty":["a.md"]}');
		assert.equal(await a.exists("q.json" + QUEUE_TMP_SUFFIX), false);
		assert.equal(await a.exists("q.json" + QUEUE_BAK_SUFFIX), false);
		assert.ok(JSON.parse(await a.read("q.json")).dirty.includes("a.md"));
	});

	it("creates dest on first write", async () => {
		const a = memAdapter();
		await atomicWriteText(a, "q.json", '{"v":1}');
		assert.equal(await a.read("q.json"), '{"v":1}');
		assert.equal(await a.exists("q.json" + QUEUE_TMP_SUFFIX), false);
	});

	it("when write also throws already exists, clobbers dest and keeps tmp until success", async () => {
		const files = new Map<string, string>();
		const ops: string[] = [];
		const a = {
			async exists(path: string) {
				return files.has(path);
			},
			async read(path: string) {
				if (!files.has(path)) throw new Error("ENOENT " + path);
				return files.get(path)!;
			},
			async write(path: string, data: string) {
				ops.push("write:" + path);
				if (files.has(path)) throw new Error("Destination file already exists!");
				files.set(path, data);
			},
			async rename(from: string, to: string) {
				ops.push("rename:" + from + "->" + to);
				if (files.has(to)) throw new Error("Destination file already exists!");
				if (!files.has(from)) throw new Error("ENOENT " + from);
				files.set(to, files.get(from)!);
				files.delete(from);
			},
			async remove(path: string) {
				ops.push("remove:" + path);
				files.delete(path);
			},
		};
		files.set("q.json", '{"old":true}');
		files.set("q.json" + QUEUE_TMP_SUFFIX, '{"stale":true}');
		await atomicWriteText(a, "q.json", '{"dirty":["new.md"]}');
		assert.equal(await a.read("q.json"), '{"dirty":["new.md"]}');
		assert.equal(await a.exists("q.json" + QUEUE_TMP_SUFFIX), false);
		assert.equal(await a.exists("q.json" + QUEUE_BAK_SUFFIX), false);
		assert.ok(ops.some((o) => o.startsWith("remove:q.json")), "must remove dest before rewrite");
		assert.ok(JSON.parse(await a.read("q.json")).dirty.includes("new.md"));
	});
});


describe("0.11.5 status text + explorer host", () => {
	it("formatProgressStatus includes synced/pending and optional speed", () => {
		assert.equal(
			formatProgressStatus({ phase: "pull", done: 10, total: 40, speedBps: null }),
			"同步中 · 下载 已同步 10 / 待同步 30"
		);
		assert.equal(
			formatProgressStatus({ phase: "push", done: 2, total: 5, speedBps: 120 * 1024 }),
			"同步中 · 上传 已同步 2 / 待同步 3 · 120KB/s"
		);
		assert.equal(formatProgressStatus({ phase: "", done: 0, total: 0 }), "");
	});

	it("formatSpeed hides non-positive values", () => {
		assert.equal(formatSpeed(0), "");
		assert.equal(formatSpeed(-1), "");
		assert.equal(formatSpeed(512), "512B/s");
		assert.equal(formatSpeed(2048), "2KB/s");
		assert.equal(formatSpeed(2.5 * 1048576), "2.5MB/s");
	});

	it("computeSpeedBps needs real progress over time", () => {
		assert.equal(computeSpeedBps([]), null);
		assert.equal(computeSpeedBps([{ t: 1000, bytes: 100 }], 1500), null);
		const bps = computeSpeedBps(
			[
				{ t: 1000, bytes: 0 },
				{ t: 2000, bytes: 100000 },
			],
			2000
		);
		assert.ok(bps && Math.abs(bps - 100000) < 1);
	});

	it("pushSpeedSample drops stale points", () => {
		let s = pushSpeedSample([], 0, 1000);
		s = pushSpeedSample(s, 10, 2000);
		s = pushSpeedSample(s, 20, 8000); // 0.11.7 keepMs=15000 → 1000/2000 仍保留
		assert.equal(s[0].t, 1000);
		s = pushSpeedSample(s, 30, 20000); // 超过 15 秒，旧样本丢掉
		assert.equal(s[0].t, 8000);
		assert.equal(s[s.length - 1].bytes, 30);
		s = pushSpeedSample([{ t: 5000, bytes: 1 }], 2, 7000);
		assert.equal(s[0].t, 5000);
		assert.equal(s[1].bytes, 2);
	});

	it("shortFailReason trims and truncates", () => {
		assert.equal(shortFailReason("  hello  "), "hello");
		const long = "x".repeat(80);
		assert.ok(shortFailReason(long, 40).endsWith("…"));
		assert.equal(shortFailReason(long, 40).length, 40);
	});

	it("findExplorerCountHost uses workspace-drawer-header-info", () => {
		assert.equal(EXPLORER_COUNT_HOST_SELECTOR, ".workspace-drawer-header-info");
		const kids: any[] = [];
		const host = {
			className: "workspace-drawer-header-info",
			children: kids,
			querySelector(sel: string) {
				if (String(sel).includes(EXPLORER_SYNC_STATUS_CLASS)) {
					return kids.find((c) => String(c.className).includes(EXPLORER_SYNC_STATUS_CLASS)) ?? null;
				}
				return null;
			},
			createDiv(opt?: any) {
				const el = { className: opt?.cls ?? "", textContent: "", parentNode: null as any };
				kids.push(el);
				el.parentNode = host;
				return el;
			},
			appendChild(el: any) {
				kids.push(el);
				return el;
			},
		};
		const root = {
			querySelector(sel: string) {
				return sel === EXPLORER_COUNT_HOST_SELECTOR ? host : null;
			},
		};
		assert.equal(findExplorerCountHost(root), host);
		assert.equal(findExplorerCountHost({}), null);
		const el = ensureExplorerSyncStatusEl(host);
		assert.ok(el);
		assert.ok(String(el.className).includes(EXPLORER_SYNC_STATUS_CLASS));
		assert.equal(ensureExplorerSyncStatusEl(host), el);
	});
});


describe("0.11.6 compact explorer progress", () => {
	it("compactProgressParts: ↓/↑ icon, ✓done ○pending, optional speed, no 同步中", () => {
		const pull = compactProgressParts({ phase: "pull", done: 35, total: 111, speedBps: 120 * 1024 });
		assert.deepEqual(pull, [
			{ kind: "pull", text: "↓" },
			{ kind: "done", text: "✓35" },
			{ kind: "pending", text: "○76" },
			{ kind: "speed", text: "120KB/s" },
		]);
		assert.equal(compactProgressText(pull), "↓ ✓35 ○76 120KB/s");

		const push = compactProgressParts({ phase: "push", done: 2, total: 5, speedBps: null });
		assert.equal(compactProgressText(push), "↑ ✓2 ○3");

		const scan = compactProgressParts({ phase: "scan", done: 100, total: 2000, speedBps: 5000 });
		assert.equal(compactProgressText(scan), "扫描 ✓100 ○1900");

		assert.equal(compactProgressText(compactProgressParts({ phase: "pull", done: 1, total: 1, speedBps: 0 })), "↓ ✓1 ○0");
		assert.deepEqual(compactProgressParts({ phase: "", done: 0, total: 0 }), []);
		assert.ok(!compactProgressText(pull).includes("同步中"));
	});

	it("renderExplorerStatusContent builds spans for compact parts, no innerHTML, falls back to plain text", () => {
		function fakeEl() {
			const el: any = {
				children: [] as any[],
				textContent: "",
				classes: new Set<string>(),
				attrs: {} as Record<string, string>,
				empty() {
					this.children = [];
					this.textContent = "";
				},
				createEl(tag: string, o?: any) {
					const c = fakeEl();
					c.tag = tag;
					c.className = o?.cls ?? "";
					c.textContent = o?.text ?? "";
					this.children.push(c);
					return c;
				},
				setText(t: string) {
					this.textContent = t;
				},
				classList: null as any,
				setAttribute(k: string, v: string) {
					this.attrs[k] = v;
				},
			};
			el.classList = {
				add: (c: string) => el.classes.add(c),
				remove: (c: string) => el.classes.delete(c),
			};
			Object.defineProperty(el, "innerHTML", {
				set() {
					throw new Error("must not inject HTML");
				},
				get() {
					return "";
				},
			});
			return el;
		}
		const el = fakeEl();
		const parts = compactProgressParts({ phase: "pull", done: 35, total: 111, speedBps: 120 * 1024 });
		renderExplorerStatusContent(el, { text: "同步中 · 下载 已同步 35 / 待同步 76 · 120KB/s", parts, ariaLabel: "同步中 · 下载 已同步 35 / 待同步 76 · 120KB/s" });
		assert.deepEqual(
			el.children.map((c: any) => [c.tag, c.className, c.textContent]),
			[
				["span", "cms-explorer-seg is-pull", "↓"],
				["span", "cms-explorer-seg is-done", "✓35"],
				["span", "cms-explorer-seg is-pending", "○76"],
				["span", "cms-explorer-seg is-speed", "120KB/s"],
			]
		);
		assert.ok(el.classes.has("is-compact"));
		assert.match(el.attrs["aria-label"], /已同步 35/);

		// 之后换成普通状态：清掉分段，回到纯文本
		renderExplorerStatusContent(el, { text: "已同步 10:52 · 下载 5", parts: null });
		assert.equal(el.children.length, 0);
		assert.equal(el.textContent, "已同步 10:52 · 下载 5");
		assert.ok(!el.classes.has("is-compact"));
	});
});


describe("1.1.0 同步列表：待同步合并", () => {
	it("maps upload/delete/rename/folder items with labels and sorts by priority", () => {
		const items = buildPendingSyncItems({
			dirty: new Set(["b.md", "renamed-new.md"]),
			dirtyDeleted: new Set(["gone.md", "old-dir"]),
			renames: [{ from: "renamed-old.md", to: "renamed-new.md" }],
			folderDirty: new Set(["new-dir"]),
			folders: { "old-dir": true },
		});
		const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
		assert.equal(byPath["renamed-new.md"].kind, "rename");
		assert.match(byPath["renamed-new.md"].detail || "", /renamed-old\.md/);
		assert.equal(byPath["b.md"].kind, "upload");
		assert.equal(byPath["b.md"].label, "待上传");
		assert.equal(byPath["gone.md"].kind, "delete");
		assert.equal(byPath["renamed-old.md"], undefined);
		assert.equal(byPath["old-dir"].kind, "folder-delete");
		assert.equal(byPath["new-dir"].kind, "folder-create");
		assert.equal(items[0].kind, "rename");
	});

	it("skips excluded and unpushable paths", () => {
		const items = buildPendingSyncItems({
			dirty: new Set(["a (conflict x).md", "excluded.md", "ok.md"]),
			failedPaths: new Set(["a (conflict x).md"]),
			isUnpushable: (p) => p.includes("(conflict"),
			isExcluded: (p) => p === "excluded.md",
		});
		assert.deepEqual(items.map((i) => i.path), ["ok.md"]);
	});

	it("merges deferred + remote manifest entries as 待下载 and marks deletions", () => {
		const items = buildPendingSyncItems({
			deferred: [{ path: "local-dirty.md", size: 10 }],
			remoteEntries: [
				{ path: "remote-new.md", size: 2048 },
				{ path: "remote-del.md", deleted: true },
				{ path: "remote-dir", dir: true },
			],
		});
		const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
		assert.equal(byPath["remote-new.md"].kind, "download");
		assert.equal(byPath["remote-new.md"].size, 2048);
		assert.equal(byPath["remote-del.md"].detail, "远端已删除");
		assert.equal(byPath["remote-dir"], undefined);
		assert.equal(byPath["local-dirty.md"].kind, "download");
	});

	it("upgrades a queued path to failed with reason, distinguishing download failure", () => {
		const items = buildPendingSyncItems({
			dirty: new Set(["up.md"]),
			deferred: [{ path: "down.md" }],
			failedPaths: new Set(["up.md", "down.md", "solo.md"]),
			failedReasons: { "up.md": "HTTP 500", "down.md": "超时", "solo.md": "磁盘满" },
		});
		const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
		assert.equal(byPath["up.md"].kind, "failed");
		assert.equal(byPath["up.md"].label, "上传失败");
		assert.equal(byPath["up.md"].detail, "HTTP 500");
		assert.equal(byPath["down.md"].label, "下载失败");
		assert.equal(byPath["down.md"].detail, "超时");
		assert.equal(byPath["solo.md"].label, "上传失败");
	});
});

describe("1.1.0 同步列表：已同步过滤、搜索与分页", () => {
	const files = {
		"a.md": { hash: "1", size: 10, mtime: 1000, syncedAt: 5000 },
		"b.md": { hash: "2", size: 20, mtime: 2000, syncedAt: 9000 },
		"c/note.md": { hash: "3", size: 30, mtime: 3000 },
		"pending.md": { hash: "4", size: 40, mtime: 4000, syncedAt: 9999 },
	};

	it("excludes pending paths and sorts by syncedAt desc then mtime desc", () => {
		const res = buildSyncedSyncItems(files, new Set(["pending.md"]), "", 0, 100);
		assert.deepEqual(res.items.map((i) => i.path), ["b.md", "a.md", "c/note.md"]);
		assert.equal(res.total, 3);
	});

	it("filters by path query case-insensitively and paginates", () => {
		const res = buildSyncedSyncItems(files, ["pending.md"], "C/", 0, 1);
		assert.deepEqual(res.items.map((i) => i.path), ["c/note.md"]);
		assert.equal(res.total, 1);
		const page = buildSyncedSyncItems(files, ["pending.md"], "", 1, 2);
		assert.deepEqual(page.items.map((i) => i.path), ["a.md", "c/note.md"]);
		assert.equal(page.total, 3);
	});

	it("returns empty page for limit 0 but keeps total", () => {
		const res = buildSyncedSyncItems(files, [], "", 0, 0);
		assert.deepEqual(res.items, []);
		assert.equal(res.total, 4);
	});
});
