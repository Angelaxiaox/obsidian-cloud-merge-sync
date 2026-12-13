import { Notice, Modal } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";

export class DeviceTokenModal extends Modal {
	plugin: CloudMergeSync;
	freshToken = "";

	constructor(plugin: CloudMergeSync) {
		super(plugin.app);
		this.plugin = plugin;
	}

	async onOpen() {
		this.modalEl?.addClass?.("cms-modal");
		this.modalEl?.addClass?.("cms-tokens");
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: "设备令牌" });
		el.createEl("p", {
			cls: "cms-token-intro",
			text: "每台设备一个令牌，丢了就解除那一台。IP 是服务器看到的地址；MAC 在 iOS 和浏览器里拿不到，用插件生成的设备标识代替。",
		});
		el.createEl("p", {
			cls: "cms-token-intro",
			text: "用主令牌的设备也会列出来（标「主令牌」，不能单独吊销）。想让某台设备能被单独吊销，就给它建一个独立令牌并在那台设备上替换。",
		});

		const box = el.createDiv();
		box.setText("读取中…");

		const fmt = (ts: any) => {
			const n = Number(ts ?? 0);
			return n > 0 ? new Date(n * 1000).toLocaleString() : "—";
		};

		const refresh = async () => {
			box.setText("读取中…");
			try {
				const data = await this.plugin.listDevices();
				box.empty();

				const addRevoke = (row: any, id: string, name: string) => {
					const btn = row.createEl("button", { text: "解除授权" });
					let armed = false;
					btn.onclick = async () => {
						if (!armed) {
							armed = true;
							btn.setText("再点一次确认");
							globalThis.setTimeout(() => {
								if (!armed) return;
								armed = false;
								try {
									btn.setText("解除授权");
								} catch {
									/* 按钮可能已经被重绘掉 */
								}
							}, 5000);
							return;
						}
						armed = false;
						btn.setText("处理中…");
						try {
							await this.plugin.revokeToken(id, name);
							new Notice(`已解除「${name}」的授权`);
							await refresh();
						} catch (e: any) {
							new Notice("解除授权失败：" + (e?.message ?? e), 8000);
							btn.setText("解除授权");
						}
					};
				};

				const active = data.tokens.filter((x: any) => !x.revoked);
				const history = data.tokens.filter((x: any) => x.revoked);

				if (data.supportedDevices) {
					const devices = data.devices;
					const used = new Set(devices.map((d: any) => d.token_id).filter(Boolean));
					const idle = active.filter((x: any) => !used.has(x.id));

					box.createEl("h4", { text: `设备（${devices.length}）` });
					if (!devices.length) {
						box.createEl("p", {
							cls: "cms-token-empty",
							text: "还没有设备记录。设备连过一次服务器后就会出现。",
						});
					}
					devices.forEach((d: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(d.name || d.token_name || "未命名设备"));
						if (d.main) name.createSpan({ cls: "cms-token-tag is-main", text: "主令牌" });
						if (d.device_id && d.device_id === this.plugin.settings.deviceId) {
							name.createSpan({ cls: "cms-token-tag", text: "本机" });
						}
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = d.device_id ? String(d.device_id).slice(0, 12) : "—";
						const plat = d.platform ? `　${d.platform}` : "";
						meta.setText(`IP ${d.ip || "—"}　设备 ${dev}${plat}　最近 ${fmt(d.last_seen)}`);
						if (d.main) {
							row.createEl("span", { cls: "cms-token-note", text: "主令牌不可单独吊销" });
						} else if (d.token_id) {
							addRevoke(row, String(d.token_id), String(d.token_name || d.name || ""));
						}
					});

					box.createEl("h4", { text: `未使用的令牌（${idle.length}）` });
					if (!idle.length) {
						box.createEl("p", { cls: "cms-token-empty", text: "没有多余令牌。" });
					}
					idle.forEach((x: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(x.name ?? ""));
						const meta = info.createDiv({ cls: "cms-token-meta" });
						meta.setText(`${x.masked ?? ""}　创建 ${fmt(x.created)}　可能是同一设备的重复或旧令牌`);
						addRevoke(row, String(x.id ?? ""), String(x.name ?? ""));
					});
				} else {
					box.createEl("p", {
						cls: "cms-token-warn",
						text: `服务端 ${data.serverVersion || "版本未知"} 太旧，显示不了主令牌设备。升级到 0.11.4 后，Windows 和手机才会出现在这里。`,
					});
					box.createEl("h4", { text: `已授权设备令牌（${active.length}）` });
					if (!active.length) {
						box.createEl("p", { cls: "cms-token-empty", text: "还没有设备令牌。" });
					}
					active.forEach((x: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(x.name ?? ""));
						if (x.device_id && x.device_id === this.plugin.settings.deviceId) {
							name.createSpan({ cls: "cms-token-tag", text: "本机" });
						}
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = x.device_id ? String(x.device_id).slice(0, 12) : String(x.id ?? x.masked ?? "—");
						meta.setText(`IP ${x.last_ip || "—"}　设备 ${dev}　最近 ${fmt(x.last_seen)}`);
						addRevoke(row, String(x.id ?? ""), String(x.name ?? ""));
					});
					data.mainDevices.forEach((d: any) => {
						const row = box.createDiv({ cls: "cms-token-row" });
						const info = row.createDiv({ cls: "cms-token-info" });
						const name = info.createDiv({ cls: "cms-token-name" });
						name.setText(String(d.name || "未命名设备"));
						name.createSpan({ cls: "cms-token-tag is-main", text: "主令牌" });
						const meta = info.createDiv({ cls: "cms-token-meta" });
						const dev = d.device_id ? String(d.device_id).slice(0, 12) : "—";
						meta.setText(`IP ${d.ip || "—"}　设备 ${dev}　最近 ${fmt(d.last_seen)}`);
						row.createEl("span", { cls: "cms-token-note", text: "不可单独吊销" });
					});
				}

				const detail = box.createEl("details", { cls: "cms-token-history" });
				detail.createEl("summary", { text: `授权历史（${history.length}）` });
				if (!history.length) {
					detail.createEl("p", { cls: "cms-token-empty", text: "没有已吊销的记录。" });
				}
				history.forEach((x: any) => {
					const row = detail.createDiv({ cls: "cms-token-histrow" });
					row.setText(`${x.name}　${x.masked ?? ""}　创建 ${fmt(x.created)}　已吊销`);
				});
			} catch (e: any) {
				box.setText("读不到令牌列表：" + (e?.message ?? e) + "（当前设备用的是设备令牌？管理要用主令牌）");
			}
		};
		await refresh();

		const bar = el.createDiv({ cls: "cms-token-create" });
		const input = bar.createEl("input", { type: "text" });
		input.placeholder = "设备名，例如 iphone / ipad";
		const create = bar.createEl("button", { text: "新增" });
		create.onclick = async () => {
			const name = input.value.trim();
			if (!name) return;
			create.setText("创建中…");
			try {
				this.freshToken = await this.plugin.createToken(name);
				input.value = "";
				await refresh();
				showFresh();
			} catch (e: any) {
				new Notice("创建失败：" + (e?.message ?? e), 8000);
			}
			create.setText("新增");
		};

		const freshBox = el.createDiv();
		const showFresh = () => {
			freshBox.empty();
			if (!this.freshToken) return;
			const wrap = freshBox.createDiv();
			wrap.style.marginTop = "12px";
			wrap.style.padding = "8px";
			wrap.style.background = "var(--background-secondary)";
			wrap.createEl("div", { text: "新令牌（只显示这一次，复制到那台设备的设置里）：" });
			const code = wrap.createEl("code", { text: this.freshToken });
			code.style.display = "block";
			code.style.margin = "6px 0";
			code.style.userSelect = "all";
			const copy = wrap.createEl("button", { text: "复制" });
			copy.onclick = async () => {
				try {
					await navigator.clipboard.writeText(this.freshToken);
					copy.setText("已复制");
				} catch {
					new Notice("复制失败，手动选中吧");
				}
			};
		};
		showFresh();
	}

	onClose() {
		this.contentEl.empty();
	}
}

/* --------------------------- 设置页 --------------------------- */
