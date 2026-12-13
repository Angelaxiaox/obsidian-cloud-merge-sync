import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { impl } from "../src/plugin/ops";
import "../src/plugin/bind-ops";

const OPS_CALL = /\bops\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

describe("ops hub implementations", () => {
	it("every ops.NAME call in src has a bound implementation", () => {
		const srcRoot = join(process.cwd(), "src");
		const names = new Set<string>();
		const walk = (dir: string) => {
			for (const name of readdirSync(dir, { withFileTypes: true })) {
				const p = join(dir, name.name);
				if (name.isDirectory()) walk(p);
				else if (name.name.endsWith(".ts")) {
					const text = readFileSync(p, "utf8");
					for (const m of text.matchAll(OPS_CALL)) names.add(m[1]);
				}
			}
		};
		walk(srcRoot);
		assert.ok(names.size > 0, "expected to find ops.NAME call sites");
		const missing = [...names].filter((n) => typeof impl[n] !== "function").sort();
		assert.deepEqual(missing, [], `unbound ops names: ${missing.join(", ")}`);
	});
});
