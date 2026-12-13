import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class DeletedModal extends Modal {
	plugin: CloudMergeSync;
	list: any[];

	constructor(plugin: CloudMergeSync, list: any[]) {
		super(plugin.app);
		this.plugin = plugin;
		this.list = list;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "最近删除的文件 / 目录" });
		const files = this.list;
		if (!files.length) {
			el.createEl("p", { text: "服务端没有还在保留期内的删除记录。" });
			return;
		}
		el.createEl("p", { text: "恢复会把服务端上的旧版本重新设为当前版本，然后同步到各设备；目录会连同里面的文件一起恢复，包括更早单独删除、但仍在保留期内的子项。" });

		const box = el.createDiv();
		files.forEach((e) => {
			const row = box.createDiv();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";

			const restoreCount = Number(e.restore_count ?? 0);
			const label = e.dir
				? `${e.path}（目录${restoreCount > 0 ? `，将恢复 ${restoreCount} 个子项` : ""}）`
				: e.path;
			const name = row.createEl("span", { text: label });
			name.style.flex = "1";
			name.style.fontSize = "13px";
			const meta = row.createEl("span", {
				text: `${new Date((e.updated || 0) * 1000).toLocaleString()}　${e.device || ""}`,
			});
			meta.style.fontSize = "11px";
			meta.style.color = "var(--text-muted)";
			const btn = row.createEl("button", { text: e.dir ? "恢复目录" : "恢复" });
			btn.onclick = async () => {
				btn.setText("恢复中…");
				try {
					if (e.dir) await this.plugin.restoreFolder(e.path);
					else await this.plugin.restoreVersion(e.path, e.hash);
					this.close();
				} catch (err: any) {
					new Notice("恢复失败：" + (err?.message ?? err), 8000);
					btn.setText(e.dir ? "恢复目录" : "恢复");
				}
			};
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 同步失败文件弹窗 --------------------------- */
