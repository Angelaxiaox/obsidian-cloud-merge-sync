import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync from "../src/main";
import { TFile } from "obsidian";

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
		(p as any).files = Object.fromEntries(Array.from({ length: 100 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		(p as any).assertDeleteSafety(0, 0, Array.from({ length: 50 }, (_, i) => "f" + i + ".md"));
	});

	it("blocks when inferred deletes exceed hard cap 20", () => {
		const p = plugin();
		(p as any).files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		assert.throws(
			() => (p as any).assertDeleteSafety(40, 40, Array.from({ length: 21 }, (_, i) => "f" + i + ".md")),
			/超过单轮上限 20/
		);
	});

	it("blocks when lastRev>0 tracked>0 but localEntries=0", () => {
		const p = plugin();
		p.settings.lastRev = 10;
		(p as any).files = { "a.md": { hash: "h", mtime: 1, size: 1 } };
		assert.throws(() => (p as any).assertDeleteSafety(0, 0, []), /本地扫描到 0 个文件\/目录/);
	});

	it("blocks tracked>=100 and deletes >5%", () => {
		const p = plugin();
		(p as any).files = Object.fromEntries(Array.from({ length: 100 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		assert.throws(
			() => (p as any).assertDeleteSafety(100, 100, Array.from({ length: 6 }, (_, i) => "f" + i + ".md")),
			/超过 5%/
		);
	});

	it("allows small deletes under thresholds", () => {
		const p = plugin();
		(p as any).files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		(p as any).assertDeleteSafety(40, 40, ["f0.md", "f1.md"]);
	});
});

describe("characterization: conflict / backup path helpers", () => {
	it("conflictMainPath parses device stamp copies", () => {
		const p = plugin();
		assert.equal((p as any).conflictMainPath("Note (conflict phone 20261209-120000).md"), "Note.md");
		assert.equal((p as any).conflictMainPath("dir/Note (conflict iphone 20261206-221256).md"), "dir/Note.md");
		assert.equal((p as any).conflictMainPath("dir/Note (conflict ipad 20261206-221256-2).txt"), "dir/Note.txt");
		assert.equal((p as any).conflictMainPath("plain.md"), "");
	});

	it("isConflictCopyPath and isLocalBackupPath", () => {
		const p = plugin();
		assert.equal((p as any).isConflictCopyPath("a (conflict x 20260101-010101).md"), true);
		assert.equal((p as any).isLocalBackupPath("a (local ipad 20261209-090000).md"), true);
		assert.equal((p as any).isLocalBackupPath("a.md"), false);
	});

	it("notePulledConflict records and upgrades legacy", () => {
		const p = plugin();
		(p as any).files["Note.md"] = { hash: "main", mtime: 1, size: 1 };
		(p as any).notePulledConflict("Note (conflict phone 20261209-120000).md", "theirs");
		assert.equal((p as any).conflicts.length, 1);
		assert.equal((p as any).conflicts[0].path, "Note.md");
		assert.equal((p as any).conflicts[0].conflictPath, "Note (conflict phone 20261209-120000).md");
		assert.equal((p as any).conflicts[0].oursHash, "main");
		assert.equal((p as any).conflicts[0].theirsHash, "theirs");

		(p as any).conflicts = [{ path: "Old.md", oursHash: "o", theirsHash: "t", ts: 1 }];
		(p as any).notePulledConflict("Old (conflict d 20261209-120000).md", "t2");
		assert.equal((p as any).conflicts.length, 1);
		assert.equal((p as any).conflicts[0].conflictPath, "Old (conflict d 20261209-120000).md");
	});

	it("refreshConflictOursHash updates all matching", () => {
		const p = plugin();
		(p as any).conflicts = [
			{ path: "a.md", oursHash: "", theirsHash: "t", ts: 1, conflictPath: "a (conflict x 20260101-010101).md" },
			{ path: "b.md", oursHash: "keep", theirsHash: "t", ts: 1 },
		];
		(p as any).refreshConflictOursHash("a.md", "new");
		assert.equal((p as any).conflicts[0].oursHash, "new");
		assert.equal((p as any).conflicts[1].oursHash, "keep");
	});

	it("backupPathFor uses device name", () => {
		const p = plugin();
		p.settings.deviceName = "my phone";
		const target = (p as any).backupPathFor("Note.md");
		assert.match(target, /^Note \(local my_phone \d{8}-\d{6}\)\.md$/);
	});
});

describe("characterization: error classification", () => {
	it("isFatal for 401/403/5xx and network, not for 409", () => {
		const p = plugin();
		assert.equal((p as any).isFatal({ message: "HTTP 401" }), true);
		assert.equal((p as any).isFatal({ message: "HTTP 403" }), true);
		assert.equal((p as any).isFatal({ message: "HTTP 500" }), true);
		assert.equal((p as any).isFatal({ message: "HTTP 507" }), true);
		assert.equal((p as any).isFatal({ message: "HTTP 409 conflict" }), false);
		assert.equal((p as any).isFatal({ message: "HTTP 400 bad" }), false);
		assert.equal((p as any).isFatal({ message: "ETIMEDOUT" }), true);
	});

	it("isLocalError excludes network timeouts", () => {
		const p = plugin();
		assert.equal((p as any).isLocalError({ message: "ENOSPC" }), true);
		assert.equal((p as any).isLocalError({ message: "destination file already exists" }), true);
		assert.equal((p as any).isLocalError({ message: "network timeout ETIMEDOUT" }), false);
	});

	it("isBulkDeleteBlocked recognizes code and Chinese text", () => {
		const p = plugin();
		assert.equal((p as any).isBulkDeleteBlocked({ status: 409, json: { code: "batch-delete-protect" } }), true);
		assert.equal((p as any).isBulkDeleteBlocked({ status: 409, json: { error: "批量删除保护触发" } }), true);
		assert.equal((p as any).isBulkDeleteBlocked({ status: 409, json: { code: "other" } }), false);
		assert.equal((p as any).isBulkDeleteBlocked({ status: 400, json: { code: "batch-delete-protect" } }), false);
	});
});

describe("characterization: hasPendingDeleteAncestor + unpushable", () => {
	it("detects pending delete ancestors", () => {
		const p = plugin();
		(p as any).dirtyDeleted.add("proj");
		assert.equal((p as any).hasPendingDeleteAncestor("proj/a.md"), true);
		assert.equal((p as any).hasPendingDeleteAncestor("other/a.md"), false);
	});

	it("isUnpushablePath for heldLocal / conflict / backup", () => {
		const p = plugin();
		(p as any).heldLocal.add("ghost.md");
		assert.equal((p as any).isUnpushablePath("ghost.md"), true);
		assert.equal((p as any).isUnpushablePath("x (conflict d 20260101-010101).md"), true);
		assert.equal((p as any).isUnpushablePath("x (local d 20260101-010101).md"), true);
		assert.equal((p as any).isUnpushablePath("ok.md"), false);
	});
});

describe("characterization: noteRename order is (to, from)", () => {
	it("records rename intent and dirty flags", () => {
		const p = plugin();
		(p as any).noteRename("new.md", "old.md");
		assert.deepEqual((p as any).renames, [{ from: "old.md", to: "new.md" }]);
		assert.ok((p as any).dirty.has("new.md"));
		assert.ok((p as any).dirtyDeleted.has("old.md"));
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
		assert.deepEqual((p as any).bulkDeleteHeaders(), {});
		p.settings.allowBulkDelete = true;
		assert.deepEqual((p as any).bulkDeleteHeaders(), { "X-Bulk-Delete-Confirm": "1" });
	});
});
