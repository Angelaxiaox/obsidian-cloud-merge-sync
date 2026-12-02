// 最小 obsidian 运行时桩，用来在 Node 里直接跑插件逻辑
const path = require("path");

class TFile {
	constructor(p) {
		this.path = p;
		this.name = path.basename(p);
		this.extension = path.extname(p).slice(1);
		this.stat = { mtime: 0, ctime: 0, size: 0 };
	}
}

class TFolder {
	constructor(p) {
		this.path = p;
	}
}

class Notice {
	constructor(msg) {
		if (process.env.E2E_VERBOSE) console.log("    [Notice]", msg);
	}
	setMessage() {
		return this;
	}
	hide() {}
}

function fakeEl(tag) {
	const el = {
		tag,
		style: {},
		children: [],
		disabled: false,
		textContent: "",
		empty() {
			this.children.length = 0;
			this.textContent = "";
		},
		setText(t) {
			this.textContent = t;
		},
		addClass() {},
		createEl(t, o) {
			const c = fakeEl(t);
			if (o && o.text) c.textContent = o.text;
			this.children.push(c);
			return c;
		},
		createDiv(o) {
			const c = fakeEl("div");
			if (o && o.text) c.textContent = o.text;
			this.children.push(c);
			return c;
		},
		createSpan(o) {
			const c = fakeEl("span");
			if (o && o.text) c.textContent = o.text;
			this.children.push(c);
			return c;
		},
	};
	return el;
}

class Modal {
	constructor(app) {
		this.app = app;
		this.contentEl = fakeEl();
	}
	open() {
		this.onOpen?.();
	}
	close() {
		this.onClose?.();
	}
	onOpen() {}
	onClose() {}
}

class Plugin {
	constructor(app, manifest) {
		this.app = app;
		this.manifest = manifest;
	}
	addCommand() {}
	addRibbonIcon() {}
	addSettingTab() {}
	registerInterval() {}
	registerEvent() {}
	registerDomEvent() {}
	addStatusBarItem() {
		return fakeEl();
	}
	async loadData() {
		return null;
	}
	async saveData() {}
}

class PluginSettingTab {
	constructor(app, plugin) {
		this.app = app;
		this.plugin = plugin;
		this.containerEl = { empty() {} };
	}
}

class Setting {
	constructor() {}
	setName() {
		return this;
	}
	setDesc() {
		return this;
	}
	setPlaceholder() {
		return this;
	}
	addText() {
		return this;
	}
	addTextArea() {
		return this;
	}
	addToggle() {
		return this;
	}
	addButton() {
		return this;
	}
	addDropdown() {
		return this;
	}
}

function normalizePath(p) {
	return p.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

async function requestUrl(req) {
	const headers = Object.assign({}, req.headers || {});
	if (req.contentType) headers["Content-Type"] = req.contentType;

	const init = { method: req.method || "GET", headers };
	if (req.body !== undefined) init.body = req.body;

	const res = await fetch(req.url, init);
	const buf = Buffer.from(await res.arrayBuffer());
	let json;
	try {
		json = JSON.parse(buf.toString("utf8"));
	} catch {
		json = undefined;
	}
	const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
	return {
		status: res.status,
		headers: res.headers,
		arrayBuffer: ab,
		text: buf.toString("utf8"),
		json,
	};
}

module.exports = {
	TFile,
	TFolder,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	Modal,
	normalizePath,
	requestUrl,
};
