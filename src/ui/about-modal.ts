import { Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class AboutModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-about");
		const el = this.contentEl;
		el.empty();
		el.createEl("h2", { text: "Cloud Merge Sync" });
		el.createEl("div", { cls: "cms-about-ver", text: `v${this.plugin.runningVersion()}` });
		el.createEl("p", {
			text: "这个插件把笔记同步到自建的 obsync 服务端。改动先上传，合并由服务端完成，冲突的两份都会留着。",
		});
		const ul = el.createEl("ul", { cls: "cms-about-list" });
		for (const item of [
			"Windows / iPad / iPhone 共用一套笔记",
			"服务端三方合并：两边改不同行会自动合",
			"冲突时主文件保留服务端干净版，本地改动留独立副本",
			"删除保护：别处改过的文件不会被误删",
			"版本历史和最近删除可以恢复",
			"大文件分块上传，断了能续传",
		]) {
			ul.createEl("li", { text: item });
		}
		el.createEl("div", { cls: "cms-about-meta", text: "作者 Angelaxiaox　MIT License" });
		const foot = el.createDiv({ cls: "cms-about-foot" });
		const gh = foot.createEl("button", { text: "GitHub", cls: "mod-cta" });
		gh.onclick = () => window.open("https://github.com/Angelaxiaox/obsidian-cloud-merge-sync", "_blank");
	}

	onClose() {
		this.contentEl.empty();
	}
}
