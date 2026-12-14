#!/usr/bin/env node
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "test", ".tmp");
rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

const entryPoints = readdirSync(path.join(root, "test"))
	.filter((f) => f.endsWith(".test.ts"))
	.map((f) => path.join(root, "test", f));

await build({
	absWorkingDir: root,
	entryPoints,
	outdir,
	bundle: true,
	platform: "node",
	format: "cjs",
	target: "node22",
	alias: {
		obsidian: path.join(root, "test", "obsidian-stub.ts"),
	},
});

const tests = readdirSync(outdir)
	.filter((f) => f.endsWith(".js"))
	.map((f) => path.join(outdir, f));

const r = spawnSync(process.execPath, ["--test", ...tests], { stdio: "inherit", cwd: root });
process.exit(r.status ?? 1);
