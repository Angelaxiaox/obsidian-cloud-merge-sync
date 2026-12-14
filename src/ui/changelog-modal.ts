import { Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { isNewerVersion } from "../types";
import { CHANGELOG, type ChangelogEntry } from "../changelog";

export class ChangelogModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-modal-log");
		const el = this.contentEl;
		el.empty();
		el.addClass("cms-log");

		const cur = this.plugin.runningVersion();
		const rem = this.plugin.updates.latestRemote;

		const head = el.createDiv({ cls: "cms-log-head" });
		const headText = head.createDiv({ cls: "cms-log-headtext" });
		const headRow = headText.createDiv({ cls: "cms-log-headrow" });
		headRow.createDiv({ cls: "cms-log-title", text: "更新日志" });
		headRow.createDiv({ cls: "cms-log-ver", text: "v" + cur });

		// 状态行放进头部，跟着标题一起固定，滚正文也不会消失
		const meta = headText.createDiv({ cls: "cms-log-meta" });
		if (rem.version) {
			const newer = isNewerVersion(rem.version, cur);
			meta.createSpan({ cls: "cms-log-chip" + (newer ? " is-new" : ""), text: newer ? `可更新至 v${rem.version}` : "已是最新" });
			if (rem.checkedAt) meta.createSpan({ cls: "cms-log-hint", text: new Date(rem.checkedAt).toLocaleString() + " 检查" });
		} else {
			meta.createSpan({ cls: "cms-log-chip", text: "未检查更新" });
			meta.createSpan({ cls: "cms-log-hint", text: "可在设置页点“检查更新”" });
		}

		// 关闭按钮交给 Obsidian 自己那个：自绘一个只会和它并排出现两个 ✕
		const list = el.createDiv({ cls: "cms-log-list" });
		const draw = (e: ChangelogEntry) => {
			const box = list.createEl("section", { cls: "cms-log-entry" });
			if (e.version === cur) box.addClass("is-current");
			const h = box.createDiv({ cls: "cms-log-entry-head" });
			h.createSpan({ cls: "cms-log-tag", text: "v" + e.version });
			if (e.date) h.createSpan({ cls: "cms-log-date", text: e.date });
			if (e.version === cur) h.createSpan({ cls: "cms-log-badge", text: "当前" });
			else if (isNewerVersion(e.version, cur)) h.createSpan({ cls: "cms-log-badge is-new", text: "新版" });
			const ul = box.createEl("ul", { cls: "cms-log-items" });
			for (const it of e.items) ul.createEl("li", { text: it });
			if (e.fixes?.length) {
				box.createDiv({ cls: "cms-log-sub", text: "修复" });
				const fu = box.createEl("ul", { cls: "cms-log-items is-fix" });
				for (const it of e.fixes) fu.createEl("li", { text: it });
			}
		};

		const all = this.plugin.changelogEntries();
		for (const e of all) draw(e);

		list.scrollTop = 0;
	}

	onClose() {
		this.contentEl.empty();
	}
}
