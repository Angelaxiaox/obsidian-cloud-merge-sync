import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync from "../src/main";
import { TFile } from "obsidian";
import * as conflict from "../src/plugin/conflict";
import * as deleteOps from "../src/plugin/delete-ops";
import * as errors from "../src/plugin/errors";
import * as events from "../src/plugin/events";
import * as push from "../src/plugin/push";

function mockApp(files: { path: string; stat?: { size?: number; mtime?: number } }[] = []) {
	const byPath = new Map(files.map((f) => [f.path, f]));
	return {
		vault: {
			configDir: ".obsidian",
			getFiles: () => files,
			getAllLoadedFiles: () => files,
			getAbstractFileByPath: (p: string) => byPath.get(p) ?? null,
			adapter: {
				async exists() { return false; },
				async read() { return ""; },
				async write() {},
				async rename() {},
				async remove() {},
				async stat() { return null; },
				async list() { return null; },
			},
		},
		workspace: {
			on() { return {}; },
			getActiveFile() { return null; },
			getLeavesOfType() { return []; },
		},
	};
}

function plugin(files: { path: string }[] = []): CloudMergeSync {
	const p = new CloudMergeSync(mockApp(files), { id: "obsidian-cloud-merge-sync", version: "0.11.8" });
	(p as any).schedulePersist = () => {};
	(p as any).scheduleQueuePersist = () => {};
	(p as any).scheduleEditSync = () => {};
	p.settings.serverUrl = "";
	p.settings.syncOnEdit = false;
	return p;
}

describe("characterization: assertDeleteSafety", () => {
	it("allows when allowBulkDelete is on even with many deletes", () => {
		const p = plugin();
		p.settings.allowBulkDelete = true;
		(p as any).index.files = Object.fromEntries(Array.from({ length: 100 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		deleteOps.assertDeleteSafety(p, 0, 0, Array.from({ length: 50 }, (_, i) => "f" + i + ".md"));
	});

	it("blocks when inferred deletes exceed hard cap 20", () => {
		const p = plugin();
		(p as any).index.files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		assert.throws(
			() => deleteOps.assertDeleteSafety(p, 40, 40, Array.from({ length: 21 }, (_, i) => "f" + i + ".md")),
			/超过单轮上限 20/
		);
	});

	it("blocks when lastRev>0 tracked>0 but localEntries=0", () => {
		const p = plugin();
		p.settings.lastRev = 10;
		(p as any).index.files = { "a.md": { hash: "h", mtime: 1, size: 1 } };
		assert.throws(() => deleteOps.assertDeleteSafety(p, 0, 0, []), /本地扫描到 0 个文件\/目录/);
	});

	it("blocks tracked>=100 and deletes >5%", () => {
		const p = plugin();
		(p as any).index.files = Object.fromEntries(Array.from({ length: 100 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		assert.throws(
			() => deleteOps.assertDeleteSafety(p, 100, 100, Array.from({ length: 6 }, (_, i) => "f" + i + ".md")),
			/超过 5%/
		);
	});

	it("allows small deletes under thresholds", () => {
		const p = plugin();
		(p as any).index.files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		deleteOps.assertDeleteSafety(p, 40, 40, ["f0.md", "f1.md"]);
	});
});

describe("characterization: conflict / backup path helpers", () => {
	it("conflictMainPath parses device stamp copies", () => {
		const p = plugin();
		assert.equal(conflict.conflictMainPath(p, "Note (conflict phone 20261209-120000).md"), "Note.md");
		assert.equal(conflict.conflictMainPath(p, "dir/Note (conflict iphone 20261206-221256).md"), "dir/Note.md");
		assert.equal(conflict.conflictMainPath(p, "dir/Note (conflict ipad 20261206-221256-2).txt"), "dir/Note.txt");
		assert.equal(conflict.conflictMainPath(p, "plain.md"), "");
	});

	it("isConflictCopyPath and isLocalBackupPath", () => {
		const p = plugin();
		assert.equal(conflict.isConflictCopyPath(p, "a (conflict x 20260101-010101).md"), true);
		assert.equal(conflict.isLocalBackupPath(p, "a (local ipad 20261209-090000).md"), true);
		assert.equal(conflict.isLocalBackupPath(p, "a.md"), false);
	});

	it("notePulledConflict records and upgrades legacy", () => {
		const p = plugin();
		(p as any).index.files["Note.md"] = { hash: "main", mtime: 1, size: 1 };
		conflict.notePulledConflict(p, "Note (conflict phone 20261209-120000).md", "theirs");
		assert.equal((p as any).conflict.records.length, 1);
		assert.equal((p as any).conflict.records[0].path, "Note.md");
		assert.equal((p as any).conflict.records[0].conflictPath, "Note (conflict phone 20261209-120000).md");
		assert.equal((p as any).conflict.records[0].oursHash, "main");
		assert.equal((p as any).conflict.records[0].theirsHash, "theirs");

		(p as any).conflict.records = [{ path: "Old.md", oursHash: "o", theirsHash: "t", ts: 1 }];
		conflict.notePulledConflict(p, "Old (conflict d 20261209-120000).md", "t2");
		assert.equal((p as any).conflict.records.length, 1);
		assert.equal((p as any).conflict.records[0].conflictPath, "Old (conflict d 20261209-120000).md");
	});

	it("refreshConflictOursHash updates all matching", () => {
		const p = plugin();
		(p as any).conflict.records = [
			{ path: "a.md", oursHash: "", theirsHash: "t", ts: 1, conflictPath: "a (conflict x 20260101-010101).md" },
			{ path: "b.md", oursHash: "keep", theirsHash: "t", ts: 1 },
		];
		conflict.refreshConflictOursHash(p, "a.md", "new");
		assert.equal((p as any).conflict.records[0].oursHash, "new");
		assert.equal((p as any).conflict.records[1].oursHash, "keep");
	});

	it("backupPathFor uses device name", () => {
		const p = plugin();
		p.settings.deviceName = "my phone";
		const target = conflict.backupPathFor(p, "Note.md");
		assert.match(target, /^Note \(local my_phone \d{8}-\d{6}\)\.md$/);
	});
});

describe("characterization: error classification", () => {
	it("isFatal for 401/403/5xx and network, not for 409", () => {
		const p = plugin();
		assert.equal(errors.isFatal(p, { message: "HTTP 401" }), true);
		assert.equal(errors.isFatal(p, { message: "HTTP 403" }), true);
		assert.equal(errors.isFatal(p, { message: "HTTP 500" }), true);
		assert.equal(errors.isFatal(p, { message: "HTTP 507" }), true);
		assert.equal(errors.isFatal(p, { message: "HTTP 409 conflict" }), false);
		assert.equal(errors.isFatal(p, { message: "HTTP 400 bad" }), false);
		assert.equal(errors.isFatal(p, { message: "ETIMEDOUT" }), true);
	});

	it("isLocalError excludes network timeouts", () => {
		const p = plugin();
		assert.equal(errors.isLocalError(p, { message: "ENOSPC" }), true);
		assert.equal(errors.isLocalError(p, { message: "destination file already exists" }), true);
		assert.equal(errors.isLocalError(p, { message: "network timeout ETIMEDOUT" }), false);
	});

	it("isBulkDeleteBlocked recognizes code and Chinese text", () => {
		const p = plugin();
		assert.equal(deleteOps.isBulkDeleteBlocked(p, { status: 409, json: { code: "batch-delete-protect" } }), true);
		assert.equal(deleteOps.isBulkDeleteBlocked(p, { status: 409, json: { error: "批量删除保护触发" } }), true);
		assert.equal(deleteOps.isBulkDeleteBlocked(p, { status: 409, json: { code: "other" } }), false);
		assert.equal(deleteOps.isBulkDeleteBlocked(p, { status: 400, json: { code: "batch-delete-protect" } }), false);
	});
});

describe("characterization: hasPendingDeleteAncestor + unpushable", () => {
	it("detects pending delete ancestors", () => {
		const p = plugin();
		(p as any).queue.dirtyDeleted.add("proj");
		assert.equal(deleteOps.hasPendingDeleteAncestor(p, "proj/a.md"), true);
		assert.equal(deleteOps.hasPendingDeleteAncestor(p, "other/a.md"), false);
	});

	it("isUnpushablePath for heldLocal / conflict / backup", () => {
		const p = plugin();
		(p as any).queue.heldLocal.add("ghost.md");
		assert.equal(push.isUnpushablePath(p, "ghost.md"), true);
		assert.equal(push.isUnpushablePath(p, "x (conflict d 20260101-010101).md"), true);
		assert.equal(push.isUnpushablePath(p, "x (local d 20260101-010101).md"), true);
		assert.equal(push.isUnpushablePath(p, "ok.md"), false);
	});
});

describe("characterization: noteRename order is (to, from)", () => {
	it("records rename intent and dirty flags", () => {
		const p = plugin();
		events.noteRename(p, "new.md", "old.md");
		assert.deepEqual((p as any).queue.renames, [{ from: "old.md", to: "new.md" }]);
		assert.ok((p as any).queue.dirty.has("new.md"));
		assert.ok((p as any).queue.dirtyDeleted.has("old.md"));
	});
});

describe("characterization: persist path helpers", () => {
	it("dataPath and queuePath sit under configDir/plugin id", () => {
		const p = plugin();
		assert.equal((p as any).dataPath(), ".obsidian/plugins/obsidian-cloud-merge-sync/data.json");
		assert.match((p as any).queuePath(), /sync-queue\.json$/);
	});
});

describe("characterization: bulkDeleteHeaders", () => {
	it("sends confirm header only when allowed", () => {
		const p = plugin();
		assert.deepEqual(deleteOps.bulkDeleteHeaders(p), {});
		p.settings.allowBulkDelete = true;
		assert.deepEqual(deleteOps.bulkDeleteHeaders(p), { "X-Bulk-Delete-Confirm": "1" });
	});
});
