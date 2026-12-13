import { Notice, TFile, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { ConflictHunk } from "../types";

export class ConflictResolveModal extends Modal {
	plugin: CloudMergeSync;
	file: TFile;
	text: string;
	hunks: ConflictHunk[];
	choices: ("ours" | "theirs" | "both")[];
	conflictPath: string;

	constructor(plugin: CloudMergeSync, file: TFile, text: string, hunks: ConflictHunk[], conflictPath = "") {
		super(plugin.app);
		this.plugin = plugin;
		this.file = file;
		this.text = text;
		this.hunks = hunks;
		this.choices = hunks.map(() => "both");
		this.conflictPath = conflictPath;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-conflict-resolve");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: `解决冲突：${this.file.path}` });
		el.createEl("p", {
			text: `共 ${this.hunks.length} 处冲突。逐段选择要保留的内容，点“应用”后直接改正文。`,
		});

		const list = el.createDiv({ cls: "cms-conflict-list" });
		this.hunks.forEach((h, i) => {
			const box = list.createDiv({ cls: "cms-conflict-hunk" });
			const head = box.createDiv({ cls: "cms-conflict-hunk-head" });
			head.createSpan({ cls: "cms-conflict-hunk-no", text: `第 ${i + 1} 处` });
			const btns = head.createDiv({ cls: "cms-conflict-hunk-btns" });
			const mk = (key: "ours" | "theirs" | "both", text: string) => {
				const b = btns.createEl("button", { text });
				const paint = () => {
					btns.querySelectorAll?.("button").forEach((x: any) => x.removeClass?.("is-on"));
					b.addClass?.("is-on");
				};
				b.onclick = () => {
					this.choices[i] = key;
					paint();
				};
				return b;
			};
			const bOurs = mk("ours", "用服务器那版");
			const bTheirs = mk("theirs", "用本地");
			const bBoth = mk("both", "两边都要");
			// 默认两边都要，至少不会丢内容
			(bBoth as any).addClass?.("is-on");

			const cols = box.createDiv({ cls: "cms-conflict-cols" });
			const side = (title: string, lines: string[]) => {
				const col = cols.createDiv({ cls: "cms-conflict-col" });
				col.createDiv({ cls: "cms-conflict-col-title", text: title });
				const pre = col.createEl("pre", { cls: "cms-conflict-pre" });
				const body = lines.join("\n");
				pre.setText(body.length > 600 ? body.slice(0, 600) + "\n…" : body || "（空）");
			};
			side("服务器那版", h.ours);
			side("本地推上去的", h.theirs);
		});

		const bar = el.createDiv({ cls: "cms-conflict-actions" });
		const apply = bar.createEl("button", { cls: "mod-cta", text: "应用" });
		apply.onclick = async () => {
			apply.setText("应用中…");
			try {
				// 打开弹窗时读的是快照；期间被同步/别的编辑器改过就不能按旧行号整份覆盖
				const nowText = await this.plugin.app.vault.read(this.file);
				if (nowText !== this.text) {
					new Notice("文件在解决过程中已被修改，已中止；请重新打开冲突解决", 10000);
					apply.setText("应用");
					return;
				}
				const lines = this.text.split("\n");
				// 从后往前替换，前面的行号不会被后面的改动顶偏
				for (let i = this.hunks.length - 1; i >= 0; i--) {
					const h = this.hunks[i];
					const pick = this.choices[i];
					const repl =
						pick === "ours" ? h.ours : pick === "theirs" ? h.theirs : [...h.ours, ...h.theirs];
					lines.splice(h.start, h.end - h.start + 1, ...repl);
				}
				await this.plugin.app.vault.modify(this.file, lines.join("\n"));
				const rec = this.plugin.conflict.records.find((c) =>
					this.conflictPath ? c.conflictPath === this.conflictPath : c.path === this.file.path
				);
				let copyDeleted = true;
				if (rec?.conflictPath) {
					copyDeleted = await this.plugin.deleteConflictCopy(rec, false);
				}
				if (copyDeleted) {
					const usedCopy = this.conflictPath || rec?.conflictPath || "";
					this.plugin.conflict.records = this.plugin.conflict.records.filter((c) => {
						if (usedCopy) return c.conflictPath !== usedCopy;
						return c.path !== this.file.path;
					});
				}
				await this.plugin.persist();
				new Notice(
					copyDeleted
						? "冲突已解决，记得等下一次同步把结果推上去"
						: "正文已保存，但副本删除失败，可在冲突列表里重试",
					copyDeleted ? 4000 : 10000
				);
				this.close();
			} catch (e: any) {
				new Notice("应用失败：" + (e?.message ?? e), 8000);
				apply.setText("应用");
			}
		};
		const cancel = bar.createEl("button", { text: "取消" });
		cancel.onclick = () => this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 最近删除 --------------------------- */
