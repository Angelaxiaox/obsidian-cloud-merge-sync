// 最小 obsidian 类型声明，避免为此安装 obsidian 官方包
declare module "obsidian" {
	export class Plugin {
		constructor(app: any, manifest: any);
		app: any;
		manifest: any;
		addCommand(cmd: any): void;
		addRibbonIcon(icon: string, title: string, cb: (evt: any) => any): any;
		addSettingTab(tab: any): void;
		registerInterval(id: any): any;
		registerEvent(e: any): any;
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
	export class Notice {
		constructor(message: string, timeout?: number);
		setMessage(m: string): this;
		hide(): void;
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
