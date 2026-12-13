import { Modal } from "obsidian";
import type { BaselineDecision } from "../sync-logic";

export class BaselineOrphanModal extends Modal {
	private resolve: (v: Record<string, BaselineDecision>) => void = () => {};
	private paths: string[];
	private decisions: Record<string, BaselineDecision> = {};
	private settled = false;

	constructor(app: any, paths: string[]) {
		super(app);
		this.paths = paths;
	}

	openAndWait(): Promise<Record<string, BaselineDecision>> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}

	private finish(all?: BaselineDecision): void {
		if (this.settled) return;
		this.settled = true;
		const out: Record<string, BaselineDecision> = {};
		for (const p of this.paths) {
			out[p] = all ?? this.decisions[p] ?? "keep";
		}
		this.resolve(out);
		this.close();
	}

	onOpen(): void {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "这些文件云端没有" });
		el.createEl("p", {
			text: `重建基线后，发现 ${this.paths.length} 个文件在本地有、但当前云端完整清单里没有（删除记录可能已过期）。请选择怎么处理，不会自动上传。`,
		});
		el.createEl("p", {
			text: "留本地：只留在这台设备。排除：加入不同步列表。上传：作为新文件传到云端。关掉窗口等于全部留本地。",
			cls: "setting-item-description",
		});

		const bulk = el.createDiv({ cls: "modal-button-container" });
		const keepAll = bulk.createEl("button", { text: "全部留本地" });
		keepAll.onclick = () => this.finish("keep");
		const exclAll = bulk.createEl("button", { text: "全部排除" });
		exclAll.onclick = () => this.finish("exclude");
		const upAll = bulk.createEl("button", { text: "全部上传", cls: "mod-cta" });
		upAll.onclick = () => this.finish("upload");

		const box = el.createDiv();
		box.style.maxHeight = "min(50vh, 420px)";
		box.style.overflowY = "auto";
		box.style.margin = "8px 0 12px";

		const paintRow = (row: any, path: string) => {
			const cur = this.decisions[path] || "";
			row.empty();
			row.style.display = "flex";
			row.style.alignItems = "center";
			row.style.flexWrap = "wrap";
			row.style.gap = "8px";
			row.style.padding = "6px 0";
			row.style.borderBottom = "1px solid var(--background-modifier-border)";
			const name = row.createEl("span", { text: path });
			name.style.flex = "1 1 180px";
			name.style.fontSize = "13px";
			name.style.wordBreak = "break-all";
			if (cur) {
				name.style.color = "var(--text-muted)";
				const mark = row.createEl("span", {
					text: cur === "keep" ? "留本地" : cur === "exclude" ? "排除" : "上传",
				});
				mark.style.fontSize = "11px";
				mark.style.color = "var(--text-muted)";
			}
			const mk = (label: string, d: BaselineDecision, cls?: string) => {
				const b = row.createEl("button", { text: label });
				if (cls) b.addClass?.(cls);
				if (cur === d) b.setAttribute?.("disabled", "true");
				b.onclick = () => {
					this.decisions[path] = d;
					paintRow(row, path);
				};
			};
			mk("留本地", "keep");
			mk("排除", "exclude");
			mk("上传", "upload");
		};

		for (const p of this.paths) {
			const row = box.createDiv();
			paintRow(row, p);
		}

		const row = el.createDiv({ cls: "modal-button-container" });
		const cancel = row.createEl("button", { text: "全部留本地并关闭" });
		cancel.onclick = () => this.finish("keep");
		const done = row.createEl("button", { text: "完成", cls: "mod-cta" });
		done.onclick = () => this.finish();
	}

	onClose(): void {
		this.contentEl.empty();
		if (this.settled) return;
		this.settled = true;
		const out: Record<string, BaselineDecision> = {};
		for (const p of this.paths) out[p] = this.decisions[p] ?? "keep";
		this.resolve(out);
	}
}
