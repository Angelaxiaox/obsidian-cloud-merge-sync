import { Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class LogModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "最近同步记录" });

		if (!this.plugin.index.logs.length) {
			el.createEl("p", { text: "还没有记录。" });
			return;
		}

		const lines = this.plugin.index.logs.map((l) => {
			const t = new Date(l.ts).toLocaleString();
			const mark = l.ok ? "✓" : "✗";
			return `${t}  ${mark}  rev=${l.rev}  上传${l.push} 下载${l.pull} 删除${l.del} 冲突${l.conflict}\n    ${l.msg ?? ""}`;
		});
		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.fontSize = "12px";
		pre.style.maxHeight = "420px";
		pre.style.overflow = "auto";
		pre.setText(lines.join("\n\n"));
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 设备令牌弹窗 --------------------------- */
