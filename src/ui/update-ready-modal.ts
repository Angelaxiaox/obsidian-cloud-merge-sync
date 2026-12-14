import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class UpdateReadyModal extends Modal {
	plugin: CloudMergeSync;
	version: string;

	constructor(plugin: CloudMergeSync, version: string) {
		super(plugin.app);
		this.plugin = plugin;
		this.version = version;
	}

	onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-update");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "更新已下载" });
		el.createEl("p", { text: `Cloud Merge Sync ${this.version} 已经写好了，重启 Obsidian 后生效。` });
		el.createEl("p", {
			cls: "cms-update-hint",
			text: "重启方法：完全退出 Obsidian（iPad / iPhone 从后台划掉），再重新打开。",
		});
		const foot = el.createDiv({ cls: "cms-update-foot" });
		const reload = foot.createEl("button", { text: "立即重启", cls: "mod-cta" });
		reload.onclick = () => {
			try {
				const done = (this.app as any).commands?.executeCommandById?.("app:reload");
				if (done !== true) throw new Error("reload command unavailable");
			} catch {
				new Notice("自动重启不可用：请完全退出 Obsidian（iPad/iPhone 从后台划掉）再重新打开", 10000);
			}
		};
		const ok = foot.createEl("button", { text: "稍后再说" });
		ok.onclick = () => this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}
