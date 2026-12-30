/** 测试用的 Obsidian 桩：让 src/main.ts 能在 Node 里 bundle。 */

export class Plugin {
	app: any;
	manifest: any;
	constructor(app: any, manifest: any) {
		this.app = app;
		this.manifest = manifest;
	}
	addCommand(_cmd: any): void {}
	addRibbonIcon(_icon: string, _title: string, _cb: any): any {
		return {};
	}
	addSettingTab(_tab: any): void {}
	addStatusBarItem(): any {
		return { setText() {} };
	}
	registerView(_type: string, _cb: (leaf: any) => any): void {}
	registerInterval(id: any): any {
		return id;
	}
	registerEvent(_e: any): any {
		return {};
	}
	registerDomEvent(_el: any, _event: string, _cb: any): any {
		return {};
	}
	loadData(): Promise<any> {
		return Promise.resolve(null);
	}
	saveData(_data: any): Promise<void> {
		return Promise.resolve();
	}
	onload(): void {}
	onunload(): void {}
}

export class PluginSettingTab {
	app: any;
	plugin: any;
	containerEl: any;
	constructor(app: any, plugin: any) {
		this.app = app;
		this.plugin = plugin;
		this.containerEl = el("div");
	}
	display(): void {}
	hide(): void {}
}

export class Setting {
	constructor(_containerEl: any) {}
	setName(_n: string): this {
		return this;
	}
	setDesc(_d: string): this {
		return this;
	}
	addText(_cb: any): this {
		return this;
	}
	addTextArea(_cb: any): this {
		return this;
	}
	addToggle(_cb: any): this {
		return this;
	}
	addButton(_cb: any): this {
		return this;
	}
	addDropdown(_cb: any): this {
		return this;
	}
}

export const notices: string[] = [];

export class Notice {
	constructor(message: string, _timeout?: number) {
		notices.push(String(message));
	}
	setMessage(_m: string): this {
		return this;
	}
	hide(): void {}
}

function el(tag: string, opt?: any): any {
	const node: any = {
		tag,
		textContent: opt?.text ?? "",
		className: opt?.cls ?? "",
		style: {},
		children: [] as any[],
		onclick: null as any,
		empty() {
			this.children = [];
			this.textContent = "";
		},
		addClass(cls: string) {
			this.className = (this.className ? this.className + " " : "") + cls;
		},
		removeClass(_cls: string) {},
		createEl(t: string, o?: any) {
			const c = el(t, o);
			this.children.push(c);
			return c;
		},
		createDiv(o?: any) {
			return this.createEl("div", o);
		},
		setText(text: string) {
			this.textContent = text;
		},
		setAttribute() {},
		addEventListener() {},
	};
	return node;
}

export const openedModals: Modal[] = [];

export class Modal {
	app: any;
	modalEl: any;
	contentEl: any;
	constructor(app: any) {
		this.app = app;
		this.modalEl = el("div");
		this.contentEl = el("div");
	}
	open(): void {
		openedModals.push(this);
		this.onOpen();
	}
	close(): void {
		this.onClose();
	}
	onOpen(): void {}
	onClose(): void {}
}

export class WorkspaceLeaf {
	view: any = null;
	containerEl: any = el("div");
	parent: any = null;
	async setViewState(_state: any): Promise<void> {}
	detach(): void {}
}

export class ItemView {
	app: any = null;
	leaf: any;
	containerEl: any;
	contentEl: any;
	constructor(leaf: any) {
		this.leaf = leaf;
		this.containerEl = el("div");
		this.contentEl = el("div");
	}
	getViewType(): string { return ""; }
	getDisplayText(): string { return ""; }
	getIcon(): string { return ""; }
	onOpen(): void {}
	onClose(): void {}
	registerEvent(_e: any): any { return {}; }
	registerDomEvent(_el: any, _event: string, _cb: any): any { return {}; }
	registerInterval(id: any): any { return id; }
}

export function setIcon(_el: any, _icon: string): void {}

export class TFile {
	path = "";
	name = "";
	extension = "";
	stat = { mtime: 0, ctime: 0, size: 0 };
}

export class TFolder {
	path = "";
	children: any[] = [];
}

export async function requestUrl(_req: any): Promise<any> {
	throw new Error("requestUrl stub");
}

export function normalizePath(p: string): string {
	return p.replace(/\\/g, "/");
}

export function debounce<T extends (...a: any[]) => any>(fn: T, _wait: number, _reset?: boolean): T {
	return fn;
}
