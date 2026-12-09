import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	EMPTY_QUEUED_SYNC,
	applyBaselineDecisionState,
	candidateInferredDeletes,
	collectBaselineOrphans,
	folderDirtyAfterDelete,
	mergeInferredDeletes,
	queueSyncRequest,
	queuedRerunArgs,
	shouldIgnoreNoteEvent,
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
