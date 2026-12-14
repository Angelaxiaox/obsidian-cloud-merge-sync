import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class FailedPathsModal extends Modal {
	plugin: CloudMergeSync;

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "同步失败的文件" });
		const paths = Array.from(this.plugin.failures.failedPaths).sort();
		if (!paths.length) {
			el.createEl("p", { text: "当前没有失败记录。失败的文件会在下次同步自动重试。" });
			return;
		}
		el.createEl("p", {
			text: `共 ${paths.length} 个。失败的文件下一轮会自动重试；如果一直失败，先确认文件是否被别的程序占用、是否超过单文件上限。`,
		});
		const pre = el.createEl("pre");
		pre.style.whiteSpace = "pre-wrap";
		pre.style.fontSize = "12px";
		pre.style.maxHeight = "360px";
		pre.style.overflow = "auto";
		pre.setText(paths.join("\n"));
		const btn = el.createEl("button", { text: "复制全部路径" });
		btn.onclick = async () => {
			const text = paths.join("\n");
			try {
				await navigator.clipboard.writeText(text);
				new Notice(`已复制 ${paths.length} 个路径`);
			} catch {
				try {
					const ta = document.createElement("textarea");
					ta.value = text;
					document.body.appendChild(ta);
					ta.select();
					document.execCommand("copy");
					ta.remove();
					new Notice(`已复制 ${paths.length} 个路径`);
				} catch {
					new Notice("复制失败，请手动选中上面的路径", 6000);
				}
			}
		};
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 同步日志弹窗 --------------------------- */
