import { Modal } from "obsidian";

/** 显式删除 >100 条时的一次性确认（D6）：确认后本轮带确认头续删到清空 */
export class BulkDeleteConfirmModal extends Modal {
	private resolve: (v: boolean) => void = () => {};
	private count: number;

	constructor(app: any, count: number) {
		super(app);
		this.count = count;
	}

	openAndWait(): Promise<boolean> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}

	onOpen(): void {
		this.modalEl?.addClass?.("cms-modal");
		this.contentEl.createEl("h3", { text: "确认批量删除" });
		this.contentEl.createEl("p", {
			text: `即将删除 ${this.count} 个云端文件（都是你本地显式删除的意图）。服务端有批量删除保护，确认后本轮会带确认标记继续删除，直到清空。`,
		});
		this.contentEl.createEl("p", {
			text: "中途失败会保留剩余队列，不会重复弹窗。取消则保留全部待删意图，下次同步再处理。",
			cls: "setting-item-description",
		});
		const row = this.contentEl.createDiv({ cls: "modal-button-container" });
		const cancel = row.createEl("button", { text: "取消" });
		cancel.onclick = () => {
			this.resolve(false);
			this.close();
		};
		const ok = row.createEl("button", { text: "确认删除", cls: "mod-warning" });
		ok.onclick = () => {
			this.resolve(true);
			this.close();
		};
	}

	onClose(): void {
		this.contentEl.empty();
		this.resolve(false);
	}
}

/**
 * D3：重建基线后「本地有、远端完整清单没有」的待决策列表。
 * 关窗未选的路径按「留本地」处理，禁止静默上传。
 */
