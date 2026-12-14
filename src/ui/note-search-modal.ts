import { Notice, TFile, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { SearchHit, clipSearchLine, appendSearchHighlight } from "./search-text";

export class NoteSearchModal extends Modal {
	plugin: CloudMergeSync;
	scope: "current" | "vault" = "current";
	hits: SearchHit[] = [];
	/** 已经铺到列表里的条数，渐进搜索时只往后追加 */
	rendered = 0;
	/** 列表里还是上一次的结果，等新结果第一批到达时再整体替换 */
	staleList = false;
	selected = 0;
	truncated = false;
	searching = false;
	composing = false;
	seq = 0;
	query = "";
	timer: number | null = null;
	paintTimer: number | null = null;
	rememberTimer: number | null = null;
	inputEl: any = null;
	listEl: any = null;
	statusEl: any = null;
	scopeBtns: Record<string, any> = {};

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
		const f = plugin.app.workspace.getActiveFile();
		this.scope = f && f.extension === "md" ? "current" : "vault";
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-search-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "搜索笔记" });

		// 输入框：input 事件直接触发搜索，边打边出结果
		const box = el.createDiv({ cls: "cms-search-box" });
		this.inputEl = box.createEl("input", {
			type: "text",
			placeholder: "输入关键词，边打边搜…",
		});
		// 中文输入法组合期间不搜拼音串，选完字立刻搜
		this.inputEl.addEventListener("compositionstart", () => {
			this.composing = true;
		});
		this.inputEl.addEventListener("compositionend", () => {
			this.composing = false;
			this.schedule(0);
		});
		this.inputEl.addEventListener("input", () => {
			if (!this.composing) this.schedule(120);
		});
		this.inputEl.addEventListener("keydown", (e: KeyboardEvent) => this.onKey(e));

		// 范围切换
		const scopeBar = el.createDiv({ cls: "cms-search-scope" });
		const mk = (key: "current" | "vault", label: string) => {
			const b = scopeBar.createEl("button", { text: label });
			// 点按钮不抢输入框焦点：键盘不收起，面板高度就不会跳
			b.tabIndex = -1;
			b.addEventListener("pointerdown", (e: Event) => e.preventDefault());
			b.addEventListener("mousedown", (e: Event) => e.preventDefault());
			b.onclick = () => {
				if (this.scope === key) return;
				this.scope = key;
				this.schedule(0);
			};
			this.scopeBtns[key] = b;
		};
		mk("current", "当前笔记");
		mk("vault", "全部笔记");

		this.statusEl = el.createDiv({ cls: "cms-search-status" });
		this.listEl = el.createDiv({ cls: "cms-search-list" });

		this.renderAll();
		// 移动端弹窗动画结束后再聚焦，键盘才不会把布局顶乱
		window.setTimeout(() => this.inputEl?.focus?.(), 80);
	}

	onClose() {
		if (this.timer) window.clearTimeout(this.timer);
		if (this.paintTimer) window.clearTimeout(this.paintTimer);
		if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
		this.timer = null;
		this.paintTimer = null;
		this.rememberTimer = null;
		this.contentEl.empty();
	}

	private onKey(e: KeyboardEvent) {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			this.move(1);
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			this.move(-1);
		} else if (e.key === "Enter") {
			e.preventDefault();
			const hit = this.hits[this.selected];
			if (hit) void this.openHit(hit);
		}
	}

	private move(delta: number) {
		if (!this.hits.length) return;
		this.selected = (this.selected + delta + this.hits.length) % this.hits.length;
		this.paintSelection();
	}

	/** 每次按键重置计时器：连续输入只搜最后一次，延迟很短，手感仍是实时 */
	private schedule(delay: number) {
		if (this.timer) window.clearTimeout(this.timer);
		if (this.rememberTimer) {
			window.clearTimeout(this.rememberTimer);
			this.rememberTimer = null;
		}
		this.query = (this.inputEl?.value ?? "").trim();
		this.timer = window.setTimeout(() => void this.search(), delay);
	}

	private hasCurrentNote(): boolean {
		const f = this.app.workspace.getActiveFile();
		return !!f && f.extension === "md";
	}

	private async search() {
		const q = this.query.toLowerCase();
		this.seq++;
		const seq = this.seq;
		this.hits = [];
		this.rendered = 0;
		this.selected = 0;
		this.truncated = false;
		this.paintScope();
		if (!q) {
			this.searching = false;
			this.renderAll();
			return;
		}
		this.searching = true;
		// 先不清空：等第一批新结果到了再整体替换，切换范围时不闪空白
		this.staleList = !!(this.listEl && this.listEl.children.length);
		this.updateStatus();

		const active = this.app.workspace.getActiveFile();
		const files: TFile[] =
			this.scope === "current"
				? active && active.extension === "md"
					? [active]
					: []
				: [].concat(this.app.vault.getMarkdownFiles?.() ?? []);
		if (!files.length) {
			this.searching = false;
			this.updateStatus();
			return;
		}
		files.sort((a, b) => String(a.path).localeCompare(String(b.path)));

		const maxTotal = 300;
		const maxPerFile = 20;
		const batch = 8;
		for (let i = 0; i < files.length; i += batch) {
			const slice = files.slice(i, i + batch);
			const texts = await Promise.all(
				slice.map(async (f) => {
					try {
						// 当前打开的编辑稿优先，未保存的改动也能搜到
						if (this.scope === "current") {
							const view = this.app.workspace.activeLeaf?.view;
							if (view?.file?.path === f.path && view.editor?.getValue) {
								return String(view.editor.getValue());
							}
						}
						return await this.app.vault.cachedRead(f);
					} catch {
						return "";
					}
				})
			);
			if (seq !== this.seq) return; // 又敲了新的关键词，这批作废
			for (let k = 0; k < slice.length && this.hits.length < maxTotal; k++) {
				const lines = String(texts[k] ?? "").split(/\r?\n/);
				let per = 0;
				for (let n = 0; n < lines.length && per < maxPerFile && this.hits.length < maxTotal; n++) {
					if (lines[n] && lines[n].toLowerCase().indexOf(q) >= 0) {
						this.hits.push({ file: slice[k], line: n, text: lines[n] });
						per++;
					}
				}
			}
			if (this.hits.length >= maxTotal) {
				this.truncated = true;
				break;
			}
			this.schedulePaint();
		}
		if (seq !== this.seq) return;
		this.searching = false;
		if (!this.hits.length && this.staleList) {
			this.listEl?.empty?.();
			this.staleList = false;
		}
		this.paintProgress();
		this.scheduleRemember();
	}

	private updateStatus() {
		if (!this.statusEl) return;
		if (!this.query) {
			this.statusEl.setText("输入关键词，边打边搜");
			return;
		}
		if (this.scope === "current" && !this.hasCurrentNote()) {
			this.statusEl.setText("当前没有打开的笔记，点「全部笔记」搜全库");
			return;
		}
		if (this.searching) {
			this.statusEl.setText(`搜索中…　已找到 ${this.hits.length} 条`);
			return;
		}
		if (!this.hits.length) {
			this.statusEl.setText(`没有找到「${this.query}」`);
			return;
		}
		this.statusEl.setText(
			`共 ${this.hits.length} 条${this.truncated ? "（已达上限，只显示前 300 条）" : ""}　↑↓ 选择，Enter 跳转`
		);
	}

	private paintScope() {
		for (const key of ["current", "vault"]) {
			const b = this.scopeBtns[key];
			if (b) b.classList.toggle("is-active", this.scope === key);
		}
	}

	/** 关键词/范围变化时整表重建；空输入时显示最近搜索 */
	private renderAll() {
		this.paintScope();
		this.staleList = false;
		if (!this.query) {
			this.updateStatus();
			this.renderHistory();
			return;
		}
		if (!this.listEl) return;
		this.listEl.empty();
		this.rendered = 0;
		this.listEl.scrollTop = 0;
		this.appendRows();
		this.updateStatus();
	}

	/** 渐进结果最多 60ms 刷一次，避免每批都重排 */
	private schedulePaint() {
		if (this.paintTimer) return;
		this.paintTimer = window.setTimeout(() => {
			this.paintTimer = null;
			this.paintProgress();
		}, 60);
	}

	/** 搜索过程中只往后追加，不从头上重建，列表不会跳 */
	private paintProgress() {
		if (!this.listEl) return;
		this.appendRows();
		this.updateStatus();
	}

	private appendRows() {
		if (!this.listEl || !this.hits.length || this.rendered >= this.hits.length) return;
		if (this.staleList) {
			this.listEl.empty();
			this.listEl.scrollTop = 0;
			this.staleList = false;
		}
		const frag = document.createDocumentFragment();
		for (let idx = this.rendered; idx < this.hits.length; idx++) {
			const hit = this.hits[idx];
			const row = document.createElement("div");
			row.className = "cms-search-hit" + (idx === this.selected ? " is-selected" : "");
			const meta = document.createElement("div");
			meta.className = "cms-search-meta";
			meta.textContent =
				(this.scope === "current"
					? String((hit.file as any).basename ?? hit.file.name ?? "") + " · "
					: String(hit.file.path) + " · ") + `第 ${hit.line + 1} 行`;
			const line = document.createElement("div");
			line.className = "cms-search-line";
			appendSearchHighlight(line, clipSearchLine(hit.text, this.query), this.query);
			row.appendChild(meta);
			row.appendChild(line);
			row.addEventListener("click", () => void this.openHit(hit));
			row.addEventListener("mouseenter", () => {
				this.selected = idx;
				this.paintSelection();
			});
			frag.appendChild(row);
		}
		this.rendered = this.hits.length;
		this.listEl.appendChild(frag);
	}

	private paintSelection() {
		if (!this.listEl) return;
		const rows = this.listEl.children;
		for (let i = 0; i < rows.length; i++) {
			const row = rows[i] as HTMLElement;
			row.classList.toggle("is-selected", i === this.selected);
		}
		const cur = rows[this.selected] as HTMLElement | undefined;
		cur?.scrollIntoView?.({ block: "nearest" });
	}

	/* ---------- 最近搜索 ---------- */

	private renderHistory() {
		if (!this.listEl) return;
		this.listEl.empty();
		this.rendered = 0;
		const list = this.plugin.settings.searchHistory ?? [];
		if (!list.length) {
			const empty = document.createElement("div");
			empty.className = "cms-search-empty";
			empty.textContent = "还没有搜索记录";
			this.listEl.appendChild(empty);
			return;
		}
		const head = document.createElement("div");
		head.className = "cms-search-history-head";
		head.textContent = "最近搜索";
		this.listEl.appendChild(head);
		list.forEach((word) => {
			const row = document.createElement("div");
			row.className = "cms-search-history-item";
			const label = document.createElement("span");
			label.textContent = word;
			const del = document.createElement("button");
			del.className = "cms-search-history-del";
			del.textContent = "×";
			del.addEventListener("click", (e) => {
				e.stopPropagation();
				this.removeHistory(word);
			});
			row.appendChild(label);
			row.appendChild(del);
			row.addEventListener("click", () => {
				if (this.inputEl) this.inputEl.value = word;
				this.query = word;
				this.schedule(0);
				this.inputEl?.focus?.();
			});
			this.listEl.appendChild(row);
		});
		const clear = document.createElement("button");
		clear.className = "cms-search-history-clear";
		clear.textContent = "清空搜索记录";
		clear.addEventListener("click", () => this.clearHistory());
		this.listEl.appendChild(clear);
	}

	private rememberQuery(word: string) {
		const w = String(word ?? "").trim();
		if (!w) return;
		const list = this.plugin.settings.searchHistory ?? [];
		if (list[0] === w) return;
		this.plugin.settings.searchHistory = [w, ...list.filter((x) => x !== w)].slice(0, 12);
		void this.plugin.persist();
	}

	private removeHistory(word: string) {
		this.plugin.settings.searchHistory = (this.plugin.settings.searchHistory ?? []).filter((x) => x !== word);
		void this.plugin.persist();
		this.renderHistory();
	}

	private clearHistory() {
		this.plugin.settings.searchHistory = [];
		void this.plugin.persist();
		this.renderHistory();
	}

	/** 停下来 0.9 秒还没改词，说明这次搜索是认真的，记进历史 */
	private scheduleRemember() {
		if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
		const word = this.query;
		if (!word || !this.hits.length) return;
		this.rememberTimer = window.setTimeout(() => {
			this.rememberTimer = null;
			if (this.query === word) this.rememberQuery(word);
		}, 900);
	}

	private async openHit(hit: SearchHit) {
		const line = hit.line;
		this.rememberQuery(this.query);
		this.close();
		try {
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(hit.file, { eState: { line } });
			const view: any = this.app.workspace.activeLeaf?.view;
			if (view?.getMode?.() === "source" && view.editor?.setCursor) {
				try {
					view.editor.setCursor({ line, ch: 0 });
					view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
				} catch {
					/* 只读视图忽略 */
				}
			}
		} catch (e: any) {
			new Notice("打开失败：" + (e?.message ?? e));
		}
	}
}

/* --------------------------- 版本历史弹窗 --------------------------- */
