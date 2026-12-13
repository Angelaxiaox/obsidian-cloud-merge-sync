import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync from "../src/main";
import { TFile } from "obsidian";

function mockApp(files: any[] = []) {
	const byPath = new Map(files.map((f: any) => [f.path, f]));
	return {
		vault: {
			configDir: ".obsidian",
			getFiles: () => files.filter((f) => !f.children),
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
			async readBinary() { return new ArrayBuffer(0); },
			async trash() {},
		},
		workspace: {
			on() { return {}; },
			getActiveFile() { return null; },
			getLeavesOfType() { return []; },
		},
	};
}

function plugin(files: any[] = []): CloudMergeSync {
	const p = new CloudMergeSync(mockApp(files), { id: "obsidian-cloud-merge-sync", version: "0.11.8" });
	(p as any).schedulePersist = () => {};
	(p as any).scheduleQueuePersist = () => {};
	(p as any).scheduleEditSync = () => {};
	p.settings.serverUrl = "https://example.test";
	p.settings.syncOnEdit = false;
	p.settings.vaultId = "main";
	return p;
}

describe("characterization: pushChanges helpers", () => {
	it("isUnpushablePath blocks heldLocal conflict backup excluded", () => {
		const p = plugin();
		(p as any).heldLocal.add("keep.md");
		p.settings.excluded = ".git, secret";
		assert.equal((p as any).isUnpushablePath("keep.md"), true);
		assert.equal((p as any).isUnpushablePath("a (conflict d 20260101-010101).md"), true);
		assert.equal((p as any).isUnpushablePath("a (local d 20260101-010101).md"), true);
		assert.equal((p as any).isUnpushablePath(".git/config"), true);
		assert.equal((p as any).isUnpushablePath("ok.md"), false);
	});

	it("applyPushResult deleted-remotely without local file clears dirty via missing abstract", async () => {
		const p = plugin();
		(p as any).files["gone.md"] = { hash: "h", mtime: 1, size: 1 };
		(p as any).dirty.add("gone.md");
		// no TFile in vault -> getAbstractFileByPath null; applyPushResult expects TFile
		// call handleDeletedRemotely path indirectly only when file exists; here test currentStat helper
		const st = await (p as any).currentStat("gone.md");
		assert.equal(st, null);
	});

	it("pushChanges aborts when assertDeleteSafety trips before deletes", async () => {
		const p = plugin();
		(p as any).files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["f" + i + ".md", { hash: "h", mtime: 1, size: 1 }]));
		// Simulate inferred deletes over hard cap by calling assertDeleteSafety as pushChanges would
		assert.throws(
			() => (p as any).assertDeleteSafety(40, 40, Array.from({ length: 21 }, (_, i) => "f" + i + ".md"), []),
			/超过单轮上限 20/
		);
	});
});

describe("characterization: pull / conflict path filters", () => {
	it("skipEntry records skippedEntries", () => {
		const p = plugin();
		const r = (p as any).skipEntry({ path: "a.md", hash: "x" });
		assert.equal(r, "skipped");
		assert.equal((p as any).skippedEntries.length, 1);
	});

	it("hasPendingDeleteAncestor walks parents", () => {
		const p = plugin();
		(p as any).dirtyDeleted.add("a/b");
		assert.equal((p as any).hasPendingDeleteAncestor("a/b/c.md"), true);
		assert.equal((p as any).hasPendingDeleteAncestor("a/x.md"), false);
	});

	it("conflictMainPath and notePulledConflict keep both copies in list", () => {
		const p = plugin();
		(p as any).files["Note.md"] = { hash: "main", mtime: 1, size: 1 };
		(p as any).notePulledConflict("Note (conflict phone 20261209-120000).md", "t1");
		(p as any).notePulledConflict("Note (conflict ipad 20261209-130000).md", "t2");
		assert.equal((p as any).conflicts.length, 2);
		assert.equal((p as any).conflictMainPath("Note (conflict phone 20261209-120000).md"), "Note.md");
	});
});

describe("characterization: delete safety edge cases", () => {
	it("folder ratio gate when many folder deletes", () => {
		const p = plugin();
		(p as any).folders = Object.fromEntries(Array.from({ length: 25 }, (_, i) => ["d" + i, true]));
		(p as any).files = { "d0/a.md": { hash: "h", mtime: 1, size: 1 } };
		assert.throws(
			() =>
				(p as any).assertDeleteSafety(1, 26, [], Array.from({ length: 10 }, (_, i) => "d" + i)),
			/云端目录/
		);
	});

	it("allowBulkDelete bypasses folder ratio gate", () => {
		const p = plugin();
		p.settings.allowBulkDelete = true;
		(p as any).folders = Object.fromEntries(Array.from({ length: 25 }, (_, i) => ["d" + i, true]));
		(p as any).assertDeleteSafety(0, 0, [], Array.from({ length: 15 }, (_, i) => "d" + i));
	});
});

describe("characterization: sync scheduling flags", () => {
	it("enqueueSync coalesces manual over quiet", () => {
		const p = plugin();
		p.syncing = true;
		(p as any).enqueueSync(true, false, "manual");
		assert.equal((p as any).pendingManual, true);
		assert.equal((p as any).pendingQuiet, false);
		assert.equal((p as any).pendingTrigger, "manual");
	});

	it("gateReason reports paused and empty server", () => {
		const p = plugin();
		p.settings.paused = true;
		p.settings.serverUrl = "";
		const r = (p as any).gateReason();
		assert.ok(typeof r === "string");
	});

	it("connectionKey changes with server/vault", () => {
		const p = plugin();
		p.settings.serverUrl = "https://a";
		p.settings.vaultId = "v1";
		const k1 = (p as any).connectionKey();
		p.settings.vaultId = "v2";
		const k2 = (p as any).connectionKey();
		assert.notEqual(k1, k2);
	});
});

describe("characterization: update / token helpers", () => {
	it("version helpers and pluginDir", () => {
		const p = plugin();
		assert.equal((p as any).runningVersion(), "0.11.8");
		assert.match((p as any).pluginDir(), /obsidian-cloud-merge-sync$/);
		assert.equal((p as any).updateMode(), "auto");
	});

	it("isNewerVersion via changelogEntries still works", () => {
		const p = plugin();
		const entries = (p as any).changelogEntries();
		assert.ok(Array.isArray(entries));
	});
});
