// 最小 obsidian 类型声明，避免为此安装 obsidian 官方包
declare module "obsidian" {
	export class Plugin {
		constructor(app: any, manifest: any);
		app: any;
		manifest: any;
		addCommand(cmd: any): void;
		addRibbonIcon(icon: string, title: string, cb: (evt: any) => any): any;
		addSettingTab(tab: any): void;
		addStatusBarItem(): any;
		registerView(type: string, cb: (leaf: any) => any): void;
		registerInterval(id: any): any;
		registerEvent(e: any): any;
		registerDomEvent(el: any, event: string, cb: (evt: any) => any): any;
		loadData(): Promise<any>;
		saveData(data: any): Promise<any>;
		onload(): Promise<void> | void;
		onunload(): Promise<void> | void;
	}
	export class PluginSettingTab {
		constructor(app: any, plugin: any);
		app: any;
		plugin: any;
		containerEl: any;
		display(): void;
		hide(): void;
	}
	export class Setting {
		constructor(containerEl: any);
		setName(n: string): this;
		setDesc(d: string): this;
		addText(cb: (t: any) => any): this;
		addTextArea(cb: (t: any) => any): this;
		addToggle(cb: (t: any) => any): this;
		addButton(cb: (t: any) => any): this;
		addDropdown(cb: (t: any) => any): this;
	}
	export class WorkspaceLeaf {
		view: any;
		containerEl: any;
		parent: any;
		setViewState(state: any): Promise<void>;
		detach(): void;
	}
	export class ItemView {
		constructor(leaf: any);
		app: any;
		leaf: any;
		containerEl: any;
		contentEl: any;
		getViewType(): string;
		getDisplayText(): string;
		getIcon(): string;
		onOpen(): Promise<void> | void;
		onClose(): Promise<void> | void;
		registerEvent(e: any): any;
		registerDomEvent(el: any, event: string, cb: any): any;
		registerInterval(id: any): any;
	}
	export function setIcon(el: any, icon: string): void;
	export class Notice {
		constructor(message: string, timeout?: number);
		setMessage(m: string): this;
		hide(): void;
	}
	export class Modal {
		constructor(app: any);
		app: any;
		modalEl: any;
		contentEl: any;
		open(): void;
		close(): void;
		onOpen(): void;
		onClose(): void;
	}
	export class TFile {
		path: string;
		name: string;
		extension: string;
		stat: { mtime: number; ctime: number; size: number };
	}
	export class TFolder {
		path: string;
	}
	export function requestUrl(req: any): Promise<any>;
	export function normalizePath(p: string): string;
	export function debounce<T extends (...a: any[]) => any>(fn: T, wait: number, reset?: boolean): T;
}

declare global {
	interface HTMLElement {
		empty(): void;
		addClass(cls: string): void;
		removeClass(cls: string): void;
		createEl(tag: string, opt?: any): any;
		createDiv(opt?: any): any;
		setText(text: string): void;
	}
}
