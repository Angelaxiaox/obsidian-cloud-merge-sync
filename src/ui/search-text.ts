import type { TFile } from "obsidian";

/* --------------------------- 笔记搜索 --------------------------- */

export interface SearchHit {
	file: TFile;
	line: number;
	text: string;
}

/** 长行只留命中处前后一段，避免整行塞进结果列表 */
export function clipSearchLine(text: string, q: string): string {
	const clean = text.replace(/\t/g, " ").trim();
	if (clean.length <= 110) return clean;
	const idx = clean.toLowerCase().indexOf(q.toLowerCase());
	if (idx < 0) return clean.slice(0, 110) + "…";
	const start = Math.max(0, idx - 34);
	const end = Math.min(clean.length, idx + q.length + 48);
	return (start > 0 ? "…" : "") + clean.slice(start, end) + (end < clean.length ? "…" : "");
}

/** 把一行里的命中词标成 <mark>，其余按纯文本插入 */
export function appendSearchHighlight(parent: HTMLElement, text: string, q: string): void {
	const ql = q.toLowerCase();
	if (!ql) {
		parent.appendChild(document.createTextNode(text));
		return;
	}
	const lower = text.toLowerCase();
	let i = 0;
	let guard = 0;
	while (i < text.length && guard++ < 300) {
		const j = lower.indexOf(ql, i);
		if (j < 0) break;
		if (j > i) parent.appendChild(document.createTextNode(text.slice(i, j)));
		const mark = document.createElement("mark");
		mark.textContent = text.slice(j, j + q.length);
		parent.appendChild(mark);
		i = j + q.length;
	}
	if (i < text.length) parent.appendChild(document.createTextNode(text.slice(i)));
}

/**
 * 输入即搜的面板：不用回车、不用点搜索按钮。
 * 当前笔记 / 全部笔记两种范围；全库按批读入，结果只追加不重建，列表不闪跳。
 */
/** 显式删除 >100 条时的一次性确认（D6）：确认后本轮带确认头续删到清空 */
