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
	pathStatusFromManifest,
	pathStatusesReadyForPull,
	remoteLiveFromPathStatus,
	isPathStatusUnsupported,
	chunkPaths,
	folderHasLiveChildren,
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
	it("parses map and entries shapes, treats omitted requested paths as absent", () => {
		const map = parsePathStatusResponse(
			{
				paths: {
					"a.md": { status: "live", hash: "aaa", mtime: 1, size: 2 },
					"b.md": { status: "deleted" },
					"dir": { status: "live", dir: true, has_live_children: true },
				},
			},
			["a.md", "b.md", "dir", "ghost.md"]
		);
		assert.ok(map);
		assert.equal(map[0].kind, "live");
		assert.equal(map[0].entry?.hash, "aaa");
		assert.equal(map[1].kind, "deleted");
		assert.equal(map[1].entry?.deleted, true);
		assert.equal(map[2].dir, true);
		assert.equal(map[2].hasLiveChildren, true);
		assert.equal(map[3].kind, "absent");

		const arr = parsePathStatusResponse(
			{ entries: [{ path: "a.md", status: "tombstone" }] },
			["a.md"]
		);
		assert.equal(arr?.[0].kind, "deleted");
		assert.equal(parsePathStatusResponse({ ok: true }, ["a.md"]), null);
	});

	it("maps a since=0 manifest to the same statuses, including live children", () => {
		const entries = [
			{ path: "keep.md", hash: "k", deleted: false },
			{ path: "gone.md", hash: "g", deleted: true },
			{ path: "proj/a.md", hash: "p", deleted: false },
			{ path: "proj", dir: true, deleted: false },
			{ path: "empty", dir: true, deleted: false },
		];
		const infos = pathStatusFromManifest(entries, ["keep.md", "gone.md", "missing.md", "proj", "empty"], {
			children: true,
		});
		assert.equal(infos[0].kind, "live");
		assert.equal(infos[1].kind, "deleted");
		assert.equal(infos[2].kind, "absent");
		assert.equal(infos[3].hasLiveChildren, true);
		assert.equal(infos[4].hasLiveChildren, false);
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

	it("live files without hash are not ready to pull", () => {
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
		assert.equal(isPathStatusUnsupported(400), false);
		assert.equal(chunkPaths(["a", "b", "c"], 2).length, 2);
		assert.equal(folderHasLiveChildren("proj", { path: "proj", kind: "live", dir: true, hasLiveChildren: true }), true);
		assert.equal(folderHasLiveChildren("proj", { path: "proj", kind: "absent", dir: true }), "unknown");
	});
});
