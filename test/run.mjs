#!/usr/bin/env node
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "test", ".tmp");
rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

await build({
	absWorkingDir: root,
	entryPoints: [path.join(root, "test", "sync-logic.test.ts"), path.join(root, "test", "plugin.test.ts")],
	outdir,
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node22",
	alias: {
		obsidian: path.join(root, "test", "obsidian-stub.ts"),
	},
});

const r = spawnSync(
	process.execPath,
	["--test", path.join(outdir, "sync-logic.test.js"), path.join(outdir, "plugin.test.js")],
	{ stdio: "inherit", cwd: root }
);
process.exit(r.status ?? 1);
