import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { openedModals } from "obsidian";
import CloudMergeSync from "../src/main";
import * as conflict from "../src/plugin/conflict";
import * as errors from "../src/plugin/errors";
import * as tokens from "../src/plugin/tokens";

function mockApp() {
	return {
		vault: {
			configDir: ".obsidian",
			getFiles: () => [],
			getAllLoadedFiles: () => [],
			getAbstractFileByPath: () => null,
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

function plugin(): CloudMergeSync {
	const p = new CloudMergeSync(mockApp(), { id: "obsidian-cloud-merge-sync", version: "0.11.8" });
	(p as any).schedulePersist = () => {};
	(p as any).scheduleQueuePersist = () => {};
	(p as any).scheduleEditSync = () => {};
	p.settings.serverUrl = "";
	return p;
}

function collectText(node: any): string {
	if (!node) return "";
	const parts = [String(node.textContent ?? "")];
	for (const c of node.children ?? []) parts.push(collectText(c));
	return parts.filter(Boolean).join(" ");
}

function lastModal(): any {
	assert.ok(openedModals.length, "modal must open");
	return openedModals[openedModals.length - 1];
}

const MODAL_THIS_RE = /new\s+[A-Za-z]+Modal\s*\(\s*this\b/;

describe("standalone module modals receive the plugin instance", () => {
	it("showConflicts opens the conflict list", () => {
		openedModals.length = 0;
		const p = plugin();
		p.conflict.records = [
			{
				path: "note.md",
				conflictPath: "note (conflict phone 20261209-120000).md",
				oursHash: "aa",
				theirsHash: "bb",
				ts: Date.now(),
			},
		];
		conflict.showConflicts(p);
		const modal = lastModal();
		assert.equal(modal.plugin, p);
		assert.equal(modal.app, p.app);
		const text = collectText(modal.contentEl);
		assert.match(text, /未处理的冲突/);
		assert.match(text, /note\.md/);
	});

	it("showLog opens the log modal", () => {
		openedModals.length = 0;
		const p = plugin();
		p.index.logs = [{ ts: Date.now(), ok: true, rev: 3, push: 1, pull: 0, del: 0, conflict: 0, msg: "ok" }];
		errors.showLog(p);
		const modal = lastModal();
		assert.equal(modal.plugin, p);
		assert.match(collectText(modal.contentEl), /最近同步记录/);
	});

	it("showFailedFiles opens the failed-paths modal", () => {
		openedModals.length = 0;
		const p = plugin();
		p.failures.failedPaths.add("broken.md");
		errors.showFailedFiles(p);
		const modal = lastModal();
		assert.equal(modal.plugin, p);
		const text = collectText(modal.contentEl);
		assert.match(text, /同步失败的文件/);
		assert.match(text, /broken\.md/);
	});

	it("showTokens opens the device-token modal", async () => {
		openedModals.length = 0;
		const p = plugin();
		(p as any).listDevices = async () => ({
			tokens: [],
			devices: [],
			mainDevices: [],
			supportedDevices: false,
			serverVersion: "0.11.8",
		});
		tokens.showTokens(p);
		const modal = lastModal();
		assert.equal(modal.plugin, p);
		assert.equal(modal.app, p.app);
		await Promise.resolve();
		await Promise.resolve();
		assert.match(collectText(modal.contentEl), /设备令牌/);
	});
});

describe("src/plugin modal constructor guard", () => {
	it("fails if src/plugin contains new <Name>Modal(this", () => {
		const dir = join(process.cwd(), "src", "plugin");
		const hits: string[] = [];
		for (const name of readdirSync(dir)) {
			if (!name.endsWith(".ts")) continue;
			const file = join(dir, name);
			const src = readFileSync(file, "utf8");
			const lines = src.split(/\n/);
			lines.forEach((line, i) => {
				if (MODAL_THIS_RE.test(line)) hits.push(`${name}:${i + 1}:${line.trim()}`);
			});
		}
		assert.deepEqual(hits, [], "standalone plugin modules must not pass this into Modal constructors");
	});
});
