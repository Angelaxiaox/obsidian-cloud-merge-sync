// 用真实文件系统模拟 Obsidian 的 vault / adapter，行为尽量贴近官方 API
const fs = require("fs");
const path = require("path");
const { TFile } = require("./obsidian-stub");

function walk(root, rel = "") {
	const out = [];
	const dir = path.join(root, rel);
	if (!fs.existsSync(dir)) return out;
	for (const name of fs.readdirSync(dir)) {
		const r = rel ? rel + "/" + name : name;
		const full = path.join(root, r);
		const st = fs.statSync(full);
		if (st.isDirectory()) out.push(...walk(root, r));
		else out.push(r);
	}
	return out;
}

function makeVault(root) {
	fs.mkdirSync(root, { recursive: true });
	const abs = (p) => path.join(root, p);

	return {
		root,
		getFiles() {
			return walk(root).map((p) => {
				const st = fs.statSync(abs(p));
				const f = new TFile(p);
				f.stat = { mtime: st.mtimeMs, ctime: st.birthtimeMs, size: st.size };
				return f;
			});
		},
		async readBinary(f) {
			const b = fs.readFileSync(abs(f.path));
			return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
		},
		async modifyBinary(f, buf) {
			fs.writeFileSync(abs(f.path), Buffer.from(buf));
		},
		async createBinary(p, buf) {
			fs.mkdirSync(path.dirname(abs(p)), { recursive: true });
			fs.writeFileSync(abs(p), Buffer.from(buf));
		},
		async createFolder(p) {
			fs.mkdirSync(abs(p), { recursive: true });
		},
		getAbstractFileByPath(p) {
			const full = abs(p);
			if (!fs.existsSync(full)) return null;
			const st = fs.statSync(full);
			if (st.isDirectory()) return { path: p };
			const f = new TFile(p);
			f.stat = { mtime: st.mtimeMs, ctime: st.birthtimeMs, size: st.size };
			return f;
		},
		async trash(af) {
			const target = typeof af === "string" ? af : af.path;
			fs.rmSync(abs(target), { recursive: true, force: true });
		},
		adapter: {
			async stat(p) {
				const full = abs(p);
				if (!fs.existsSync(full)) return null;
				const st = fs.statSync(full);
				return { mtime: st.mtimeMs, ctime: st.birthtimeMs, size: st.size };
			},
		},
	};
}

module.exports = { makeVault, walk };
