import assert from "node:assert/strict";
import { describe, it } from "node:test";
import CloudMergeSync, { BaselineOrphanModal } from "../src/main";
import { TFile } from "obsidian";
import { mergeInferredDeletes } from "../src/sync-logic";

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
	const p = new CloudMergeSync(mockApp(files), { id: "obsidian-cloud-merge-sync", version: "0.11.1" });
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
