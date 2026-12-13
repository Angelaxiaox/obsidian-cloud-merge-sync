import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { ConflictRec } from "../types";
import { alignLines, decodeText } from "./conflict-text";

export class ConflictCompareModal extends Modal {
	plugin: CloudMergeSync;
	rec: ConflictRec;

	constructor(plugin: CloudMergeSync, rec: ConflictRec) {
		super(plugin.app);
		this.plugin = plugin;
		this.rec = rec;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "冲突对比：" + this.rec.path });
		this.modalEl?.addClass?.("mod-conflict-compare");
		const body = el.createDiv();
		body.setText("加载两份原文…");

		try {
			const [oursBuf, theirsBuf] = await Promise.all([
				this.plugin.fetchBlob(this.rec.oursHash),
				this.rec.theirsHash ? this.plugin.fetchBlob(this.rec.theirsHash) : Promise.resolve(new ArrayBuffer(0)),
			]);
			body.empty();

			const ours = decodeText(oursBuf);
			const theirs = decodeText(theirsBuf);
			if (!ours.ok || !theirs.ok) {
				body.createEl("p", {
					text: `二进制文件，没法逐行对比。服务器那版 ${oursBuf.byteLength} 字节，本地推上去的 ${theirsBuf.byteLength} 字节。`,
				});
			} else {
				this.renderSideBySide(body, ours.text, theirs.text);
			}
		} catch (e: any) {
			body.setText("取原文失败：" + (e?.message ?? e));
		}

		const bar = el.createDiv();
		bar.style.display = "flex";
		bar.style.gap = "8px";
		bar.style.marginTop = "12px";
		bar.style.flexWrap = "wrap";

		const useServer = bar.createEl("button", { text: "整份用服务器那版" });
		useServer.onclick = () => this.take("server");

		const useMine = bar.createEl("button", { text: "整份用本地版" });
		useMine.onclick = () => this.take("mine");

		const edit = bar.createEl("button", { text: "保留当前主文件，手动修改" });
		edit.onclick = async () => {
			const f = this.plugin.app.vault.getAbstractFileByPath(this.rec.path);
			const ws: any = this.plugin.app.workspace;
			if (f) await ws.getLeaf(false).openFile(f);
			this.close();
		};
	}

	private async take(side: "server" | "mine") {
		const hash = side === "server" ? this.rec.oursHash : this.rec.theirsHash;
		if (!hash) {
			new Notice("没有这一版的内容");
			return;
		}
		try {
			await this.plugin.restoreVersion(this.rec.path, hash, this.rec.conflictPath ?? "");
			this.close();
		} catch (e: any) {
			new Notice("操作失败：" + (e?.message ?? e), 8000);
		}
	}

	private renderSideBySide(el: any, serverText: string, myText: string) {
		const a = serverText.split("\n");
		const b = myText.split("\n");

		const head = el.createDiv({ cls: "cms-conflict-head" });
		head.style.display = "grid";
		head.style.gap = "8px";
		head.style.fontSize = "12px";
		head.style.fontWeight = "600";
		head.createEl("div", { text: `服务器那版（${a.length} 行）` });
		head.createEl("div", { text: `本地推上去的（${b.length} 行）` });

		if (a.length > 800 || b.length > 800) {
			el.createEl("p", { text: "文件太长（超过 800 行），改用差异摘要显示。" });
			const pre = el.createEl("pre");
			pre.style.whiteSpace = "pre-wrap";
			pre.style.fontSize = "12px";
			pre.style.maxHeight = "480px";
			pre.style.overflow = "auto";
			pre.style.background = "var(--background-secondary)";
			pre.style.padding = "8px";
			pre.setText("加载中…");
			this.plugin
				.loadDiff(this.rec.oursHash, this.rec.theirsHash)
				.then((d) => pre.setText(d || "（没有可见差异）"))
				.catch((e) => pre.setText("取差异失败：" + (e?.message ?? e)));
			return;
		}

		const rows = alignLines(a, b);
		const diffCount = rows.filter((r) => r.kind !== "eq").length;

		const info = el.createEl("p", {
			text: diffCount ? `有 ${diffCount} 行不一样（左边红＝只有服务器有，右边绿＝只有本地有）` : "两边内容一样",
		});
		info.style.fontSize = "12px";
		info.style.color = "var(--text-muted)";

		const grid = el.createDiv({ cls: "cms-conflict-cols" });
		grid.style.display = "grid";
		grid.style.gap = "0 8px";
		grid.style.fontFamily = "var(--font-monospace)";
		grid.style.fontSize = "12px";
		grid.style.maxHeight = "480px";
		grid.style.overflow = "auto";
		grid.style.border = "1px solid var(--background-modifier-border)";
		grid.style.padding = "6px";

		rows.forEach((r) => {
			const left = grid.createDiv({ text: r.l === null ? "" : r.l });
			const right = grid.createDiv({ text: r.r === null ? "" : r.r });
			left.style.whiteSpace = "pre-wrap";
			right.style.whiteSpace = "pre-wrap";
			if (r.kind === "del") left.style.background = "rgba(255,80,80,0.18)";
			if (r.kind === "add") right.style.background = "rgba(80,200,120,0.18)";
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 冲突就地解决 --------------------------- */
