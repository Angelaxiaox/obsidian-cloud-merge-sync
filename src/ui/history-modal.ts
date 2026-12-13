import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class HistoryModal extends Modal {
	plugin: CloudMergeSync;
	path: string;
	data: any;

	constructor(plugin: CloudMergeSync, path: string, data: any) {
		super(plugin.app);
		this.plugin = plugin;
		this.path = path;
		this.data = data;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "版本历史：" + this.path });

		const head = this.data?.head;
		const versions: any[] = this.data?.versions ?? [];

		if (!versions.length) {
			el.createEl("p", { text: "这个文件在服务端还没有历史版本。" });
			return;
		}

		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.maxHeight = "300px";
		pre.style.overflow = "auto";
		pre.style.fontSize = "12px";
		pre.style.background = "var(--background-secondary)";
		pre.style.padding = "8px";
		pre.setText("点某一版本的「看差异」，这里显示和当前版本的对比");

		const list = el.createDiv();
		versions.forEach((v) => {
			const row = list.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "4px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const when = new Date((v.ts || 0) * 1000).toLocaleString();
			const label = row.createEl("span", {
				text: `${when}　${v.op}　${v.device}　${v.size}B${v.missing ? "　正文已清理" : ""}`,
			});
			label.style.flex = "1";
			label.style.fontSize = "12px";
			if (v.missing) label.style.color = "var(--text-muted)";

			const diffBtn = row.createEl("button", { text: "看差异" });
			if (v.missing) diffBtn.disabled = true;
			diffBtn.onclick = async () => {
				pre.setText("加载中…");
				try {
					pre.setText(await this.plugin.loadDiff(v.hash, head ? head.hash : v.hash));
				} catch (e: any) {
					pre.setText("取差异失败：" + (e?.message ?? e));
				}
			};

			const restoreBtn = row.createEl("button", { text: "恢复" });
			if (!v.hash) {
				restoreBtn.setText("无正文");
				restoreBtn.disabled = true;
			} else if (v.missing) {
				restoreBtn.setText("已过期");
				restoreBtn.disabled = true;
			} else if (head && v.hash === head.hash) {
				restoreBtn.setText("当前版本");
				restoreBtn.disabled = true;
			}
			restoreBtn.onclick = async () => {
				restoreBtn.setText("恢复中…");
				try {
					await this.plugin.restoreVersion(this.path, v.hash);
					this.close();
				} catch (e: any) {
					new Notice("恢复失败：" + (e?.message ?? e), 8000);
					restoreBtn.setText("恢复");
				}
			};
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 冲突并排对比 --------------------------- */
