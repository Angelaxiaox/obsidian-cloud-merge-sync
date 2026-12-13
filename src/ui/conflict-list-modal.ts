import { Notice, TFile, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { ConflictCompareModal } from "./conflict-compare-modal";

export class ConflictListModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "未处理的冲突" });

		const list = this.plugin.conflict.records;
		if (list.length) {
			el.createEl("p", {
				text: "这些文件两边都改过同一处。主文件保留服务端干净版，本地改动在 (conflict …) 副本里；点「并排对比」看两份原文，再决定用哪份。",
			});

			const box = el.createDiv();
			list.forEach((rec) => {
				const row = box.createDiv();
				row.style.display = "flex";
				row.style.alignItems = "center";
				row.style.flexWrap = "wrap";
				row.style.gap = "8px";
				row.style.padding = "6px 0";
				row.style.borderBottom = "1px solid var(--background-modifier-border)";

				const name = row.createEl("span", { text: rec.path });
				name.style.flex = "1 1 220px";
				name.style.fontSize = "13px";
				name.style.wordBreak = "break-all";

				const when = row.createEl("span", {
					text: new Date(rec.ts).toLocaleString(),
				});
				when.style.fontSize = "11px";
				when.style.color = "var(--text-muted)";

				const btn = row.createEl("button", { text: "并排对比" });
				btn.onclick = () => {
					this.close();
					new ConflictCompareModal(this.plugin, rec).open();
				};
				const af = this.plugin.app.vault.getAbstractFileByPath(rec.path);
				if (af instanceof TFile || typeof (af as any)?.extension === "string") {
					const fix = row.createEl("button", { text: "处理" });
					fix.onclick = () => {
						this.close();
						void this.plugin.openConflictResolver(af, rec.conflictPath ?? "");
					};
				}
				if (rec.conflictPath) {
					const del = row.createEl("button", { text: "删除副本" });
					let delArmed = false;
					del.onclick = async () => {
						if (!delArmed) {
							delArmed = true;
							del.setText("再点一次删除");
							globalThis.setTimeout(() => {
								if (!delArmed) return;
								delArmed = false;
								del.setText("删除副本");
							}, 5000);
							return;
						}
						delArmed = false;
						del.setText("删除中…");
						const ok = await this.plugin.deleteConflictCopy(rec);
						if (ok) {
							this.close();
							if (this.plugin.conflict.records.length) this.plugin.showConflicts();
						} else {
							del.setText("删除副本");
						}
					};
				}
			});
		} else {
			el.createEl("p", { text: "没有未处理的冲突记录。下面仍可清理遗留的 (conflict …) 副本。" });
		}

		const clear = el.createEl("button", { text: "清理可清记录与重复副本" });
		clear.style.marginTop = "12px";
		let clearArmed = false;
		clear.onclick = async () => {
			if (!clearArmed) {
				clearArmed = true;
				clear.setText("再点一次确认清理");
				globalThis.setTimeout(() => {
					if (!clearArmed) return;
					clearArmed = false;
					clear.setText("清理可清记录与重复副本");
				}, 5000);
				return;
			}
			clearArmed = false;
			clear.setText("清理中…");
			clear.disabled = true;
			const r = await this.plugin.clearConflictRecords();
			new Notice(
				`已清理 ${r.removed} 条记录/副本；${r.kept} 个内容不同的副本仍保留，可逐条删除`,
				8000
			);
			this.close();
			if (this.plugin.conflict.records.length) this.plugin.showConflicts();
		};


		const archive = el.createEl("button", { text: "清理完全重复的冲突副本" });
		archive.style.marginTop = "12px";
		archive.style.marginLeft = "8px";
		let armed = false;
		archive.onclick = async () => {
			if (!armed) {
				armed = true;
				archive.setText("再点一次确认归档");
				return;
			}
			archive.setText("清理中…");
			archive.disabled = true;
			const r = await this.plugin.archiveConflictCopies();
			new Notice(
				r.removed || r.kept
					? `已清理 ${r.removed} 个完全重复的冲突副本；${r.kept} 个内容不同或主文件缺失，已保留`
					: "没有找到冲突副本",
				8000
			);
			this.close();
		};
	}

	onClose() {
		this.contentEl.empty();
	}
}
