import { PluginSettingTab, Setting, Notice } from "obsidian";
import type CloudMergeSync from "../cloud-merge-sync";
import { isNewerVersion, UpdateMode, ConflictPolicy } from "../types";
import { UpdateReadyModal } from "./update-ready-modal";
import { AboutModal } from "./about-modal";
import { ChangelogModal } from "./changelog-modal";

export class SyncSettingTab extends PluginSettingTab {
	plugin: CloudMergeSync;

	constructor(app: any, plugin: CloudMergeSync) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("cms-settings");

		// 只读闸门（D2）：回滚/换库/墓碑过期时给一个明确的恢复入口
		if (this.plugin.gateReason()) {
			const why =
				this.plugin.gateReason() === "epoch"
					? "服务器仓库被重建（换库）"
					: this.plugin.gateReason() === "rollback"
					? "服务器版本回退"
					: "离线过久，部分删除记录已过期";
			new Setting(containerEl)
				.setName("⚠️ 同步保护中")
				.setDesc(
					`${why}。确认前不会推送或删除。确认后按服务端清单重建基线（同内容不重下）；本地有而云端没有的文件会让你选择留本地 / 排除 / 上传，不会静默推回云端。`
				)
				.addButton((b) =>
					b
						.setButtonText("确认并重建同步基线")
						.setWarning()
						.onClick(async () => {
							await this.plugin.confirmRebuildBaseline();
							this.display();
						})
				);
		}

		// 设置页和别的插件共用同一个设置弹窗，样式只在这个 tab 显示期间生效
		document.body.classList.add("cms-settings-open");

		// 一个字段搞定配对：粘贴 http://host/obsync#token 即可，省得在手机上输 32 位令牌
		let serverInput: any = null;
		let tokenInput: any = null;
		new Setting(containerEl)
			.setName("一键配对")
			.setDesc("粘贴服务器给的配对串，格式 地址#令牌。粘完自动填好下面两项")
			.addText((t) =>
				t.setPlaceholder("https://sync.example.com/obsync#令牌").onChange(async (v) => {
					const s = v.trim();
					const i = s.indexOf("#");
					if (i <= 0) return;
					this.plugin.settings.serverUrl = s.slice(0, i).replace(/\/+$/, "");
					this.plugin.settings.token = s.slice(i + 1).trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
					// 直接回填两个输入框；不重建整页，避免又把设置页滚回顶部
					serverInput?.setValue(this.plugin.settings.serverUrl);
					tokenInput?.setValue(this.plugin.settings.token);
					new Notice("配对信息已填入，点「立即同步」开始同步");
				})
			);

		new Setting(containerEl)
			.setName("服务器地址")
			.setDesc("例如 https://sync.example.com ，不带结尾斜杠")
			.addText((t) => {
				serverInput = t;
				t.setValue(this.plugin.settings.serverUrl).onChange(async (v) => {
					this.plugin.settings.serverUrl = v.trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
				});
			})
			.addButton((b) =>
				b.setButtonText("测试连接").onClick(async () => {
					b.setButtonText("测试中…");
					const msg = await this.plugin.testConnection();
					new Notice(msg, 6000);
					b.setButtonText("测试连接");
				})
			);

		new Setting(containerEl)
			.setName("访问令牌")
			.setDesc("与服务端 -token 参数一致；留空表示服务端未开启校验")
			.addText((t) => {
				tokenInput = t;
				t.setValue(this.plugin.settings.token).onChange(async (v) => {
					this.plugin.settings.token = v.trim();
					await this.plugin.persist();
					this.plugin.refreshConnectionSettings();
				});
			});

		new Setting(containerEl)
			.setName("仓库 ID")
			.setDesc("同一个 vault 的所有设备必须填一样的值")
			.addText((t) =>
				t.setValue(this.plugin.settings.vaultId).onChange(async (v) => {
					this.plugin.settings.vaultId = v.trim() || "main";
					await this.plugin.persist();
					// 立即重启长轮询；游标/索引的重置在下一轮 sync 开头做，避免逐字符清空
					this.plugin.refreshConnectionSettings();
				})
			);

		new Setting(containerEl)
			.setName("设备名")
			.setDesc("冲突副本会带上这个名字，方便认领")
			.addText((t) =>
				t.setValue(this.plugin.settings.deviceName).onChange(async (v) => {
					this.plugin.settings.deviceName = v.trim() || "device";
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("自动检查间隔（仅增量）")
			.setDesc("分钟。心跳只拉服务端增量＋推本地改动队列，不扫全库；整库核对由下面的「每日全量对账」负责。0 表示只在启动和手动触发")
			.addDropdown((d) => {
				const cur = this.plugin.settings.autoSyncMinutes;
				// 只留常用档位：iPad 上原生下拉的每一项都占一行，档位越多弹层越高
				const opts = Array.from(new Set([0, 5, 15, 30, 60, 120, 360, cur])).sort((a, b) => a - b);
				const label = (n: number) => (n === 0 ? "只在启动和手动" : n < 60 ? `${n} 分钟` : `${n / 60} 小时`);
				for (const n of opts) d.addOption(String(n), label(n));
				d.setValue(String(cur)).onChange(async (v) => {
					const n = Number(v);
					if (!Number.isFinite(n) || n < 0) return;
					this.plugin.settings.autoSyncMinutes = n;
					await this.plugin.persist();
					this.plugin.restartTimer();
				});
			});

		new Setting(containerEl)
			.setName("每日全量对账")
			.setDesc("隔多久做一次整库核对（扫描本地＋服务端清单对比）。到期后在活跃时自动执行，也可随时手动「全量对账」")
			.addDropdown((d) =>
				d
					.addOption("12", "每 12 小时")
					.addOption("24", "每 24 小时")
					.addOption("48", "每 48 小时")
					.addOption("168", "每 7 天")
					.setValue(String(this.plugin.settings.fullReconcileHours ?? 24))
					.onChange(async (v) => {
						const n = Number(v);
						if (!Number.isFinite(n) || n <= 0) return;
						this.plugin.settings.fullReconcileHours = n;
						await this.plugin.persist();
					})
			);

		new Setting(containerEl)
			.setName("调度模式")
			.setDesc("半主动＝心跳只跑增量（推荐，省电省流量）；旧版兼容＝回到每次定时都全库扫描的旧行为，仅用于排查问题")
			.addDropdown((d) =>
				d
					.addOption("semi-active", "半主动（推荐）")
					.addOption("legacy", "旧版兼容（定时全量）")
					.setValue(this.plugin.settings.schedulerMode ?? "semi-active")
					.onChange(async (v) => {
						this.plugin.settings.schedulerMode = v === "legacy" ? "legacy" : "semi-active";
						await this.plugin.persist();
						this.plugin.restartTimer();
					})
			);

		new Setting(containerEl)
			.setName("切回窗口就同步")
			.setDesc("打开 Obsidian 或切回前台时立刻同步一次，观感接近实时")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.syncOnFocus).onChange(async (v) => {
					this.plugin.settings.syncOnFocus = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("编辑后自动同步")
			.setDesc("停笔 4 秒后只把改过的文件推上去；不扫全库，手机上也轻")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.syncOnEdit).onChange(async (v) => {
					this.plugin.settings.syncOnEdit = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("近实时监听")
			.setDesc("用 25 秒长轮询盯着服务端 rev，别的设备一改就尽快拉；关掉就只靠定时同步")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.realtime).onChange(async (v) => {
					this.plugin.settings.realtime = v;
					await this.plugin.persist();
					this.plugin.startWatch();
				})
			);

		new Setting(containerEl)
			.setName("冲突默认处理")
			.setDesc(
				"manual=弹窗逐段选；local=保留本机版本；remote=保留服务端版本（合并前的干净版本，不带冲突标记）；newer=按最后修改时间"
			)
			.addDropdown((d) =>
				d
					.addOption("manual", "每次询问")
					.addOption("local", "保留本机版本")
					.addOption("remote", "保留服务端版本（干净版）")
					.addOption("newer", "保留较新的版本")
					.setValue(this.plugin.settings.conflictPolicy ?? "manual")
					.onChange(async (v) => {
						this.plugin.settings.conflictPolicy = v as ConflictPolicy;
						await this.plugin.persist();
					})
			);

		new Setting(containerEl)
			.setName("暂停自动同步")
			.setDesc("暂停后定时同步和实时监听都停，手动「立即同步」仍然可用")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.paused).onChange(async (v) => {
					this.plugin.settings.paused = v;
					await this.plugin.persist();
					this.plugin.startWatch();
					this.plugin.restartTimer();
				})
			);

		new Setting(containerEl)
			.setName("单文件上限（MB）")
			.setDesc("超过就跳过并提示；手机端 ≥4MB 的文件会整份读入内存，建议不超过 30MB；0 表示不限制")
			.addText((t) =>
				t.setValue(String(this.plugin.settings.maxFileMB ?? 50)).onChange(async (v) => {
					const n = Number(v);
					this.plugin.settings.maxFileMB = Number.isFinite(n) && n >= 0 ? n : 50;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("断线自动续传")
			.setDesc("网络中断后自动重试并接着传，已完成的文件不会重传（最多重试 8 次）")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.autoRetry).onChange(async (v) => {
					this.plugin.settings.autoRetry = v;
					await this.plugin.persist();
				})
			);

		new Setting(containerEl)
			.setName("允许批量删除（危险）")
			.setDesc(
				"默认关闭。关闭时，如果本地扫描到的文件数骤降、一次要删大量云端文件或目录，插件会中止并提示；" +
					"只有确认要在云端批量删除时才临时打开。"
			)
			.addToggle((t) =>
				t.setValue(Boolean(this.plugin.settings.allowBulkDelete)).onChange(async (v) => {
					this.plugin.settings.allowBulkDelete = v;
					await this.plugin.persist();
				})
			);

		let modeDrop: any = null;
		new Setting(containerEl)
			.setName("自动检查更新")
			.setDesc("启动后查一次，之后每 6 小时查一次；关掉就完全不联网问版本")
			.addToggle((t) =>
				t.setValue(this.plugin.updateMode() !== "off").onChange(async (v) => {
					const cur = this.plugin.updateMode();
					this.plugin.settings.updateMode = v ? (cur === "notify" ? "notify" : "auto") : "off";
					this.plugin.settings.autoUpdate = v;
					await this.plugin.persist();
					modeDrop?.setDisabled?.(!v);
					if (v) void this.plugin.checkUpdate(true);
				})
			);

		new Setting(containerEl)
			.setName("发现新版本后")
			.setDesc("自动下载只写文件，不会重载插件；下完重启 Obsidian 生效")
			.addDropdown((d) => {
				modeDrop = d;
				d.addOption("auto", "自动下载")
					.addOption("notify", "只提示，不下载")
					.setValue(this.plugin.updateMode() === "notify" ? "notify" : "auto")
					.setDisabled(this.plugin.updateMode() === "off")
					.onChange(async (v) => {
						this.plugin.settings.updateMode = v as UpdateMode;
						this.plugin.settings.autoUpdate = true;
						await this.plugin.persist();
					});
			});

		new Setting(containerEl)
			.setName("不同步的目录 / 文件")
			.setDesc("这些内容不会上传也不会下载。填目录会跳过整棵子树，也可以右键文件选「云同步：不同步这个」");

		const excludeTip = containerEl.createEl("p", { cls: "cms-exclude-tip" });
		excludeTip.setText(
			"默认不同步 .obsidian（Obsidian 的配置和已装插件）、.trash（回收站）、node_modules（代码依赖）。" +
				"路径按仓库根目录写，填目录会连同子目录一起跳过。"
		);

		const listBox = containerEl.createDiv();
		listBox.style.marginBottom = "18px";

		const renderExcludes = () => {
			listBox.empty();
			const list = this.plugin.getExcludeList();

			if (!list.length) {
				const empty = listBox.createEl("p", { text: "（还没有排除项）" });
				empty.style.color = "var(--text-muted)";
				empty.style.fontSize = "12px";
				empty.style.margin = "4px 0";
			}

			list.forEach((x) => {
				const row = listBox.createDiv();
				row.style.display = "flex";
				row.style.alignItems = "center";
				row.style.gap = "8px";
				row.style.padding = "3px 0";
				const name = row.createEl("span", { text: x });
				name.style.flex = "1";
				const del = row.createEl("button", { text: "移除" });
				del.onclick = async () => {
					await this.plugin.setExcludeList(list.filter((y) => y !== x));
					renderExcludes();
				};
			});

			const addRow = listBox.createDiv();
			addRow.style.display = "flex";
			addRow.style.gap = "8px";
			addRow.style.marginTop = "8px";
			const input = addRow.createEl("input", { type: "text" });
			input.placeholder = "目录或文件路径，例如 附件/待整理";
			input.style.flex = "1";
			const add = addRow.createEl("button", { text: "添加" });
			const doAdd = async () => {
				const v = input.value.trim();
				if (!v) return;
				await this.plugin.setExcludeList([...this.plugin.getExcludeList(), v]);
				renderExcludes();
			};
			add.onclick = doAdd;
			input.onkeydown = (ev: any) => {
				if (ev.key === "Enter") void doAdd();
			};
		};
		renderExcludes();

		new Setting(containerEl)
			.setName("设备令牌")
			.setDesc("每台设备单独一个令牌：丢了哪台就吊销哪个，不用全家换令牌（管理需要主令牌）")
			.addButton((b) => b.setButtonText("管理").onClick(() => this.plugin.showTokens()));

		new Setting(containerEl)
			.setName("同步列表")
			.setDesc("在左侧栏（与文件列表同区）展开待同步 / 已同步列表；也可以点丝带同步按钮或底栏同步状态展开 / 收起")
			.addButton((b) => b.setButtonText("展开 / 收起").onClick(() => void this.plugin.toggleSyncListPanel()));

		new Setting(containerEl)
			.setName("手动同步")
			.setDesc("立即同步＝增量（推改动队列＋拉服务端增量，秒级）；全量对账＝扫描整个仓库核对，耗时长，按需使用")
			.addButton((b) => b.setButtonText("立即同步").setCta().onClick(() => this.plugin.sync(false, true, false, "manual")))
			.addButton((b) => b.setButtonText("全量对账").onClick(() => this.plugin.sync(true, false, false, "manual-full")));

		// 版本信息放最下面，和其他插件的习惯一致
		const run = this.plugin.runningVersion();
		const pendingRestart = this.plugin.installedVersion() !== run;
		const versionSetting = new Setting(containerEl)
			.setName(`运行版本 v${run}`)
			.setDesc(this.versionDescription(run))
			.addButton((b) =>
				b.setButtonText(pendingRestart ? "重启后生效" : "检查更新").onClick(async () => {
					const pending = this.plugin.installedVersion();
					if (pending !== this.plugin.runningVersion()) {
						new UpdateReadyModal(this.plugin, pending).open();
						return;
					}
					b.setButtonText("检查中…");
					const loading = new Notice("正在检查更新…", 0);
					try {
						await this.plugin.checkUpdate(false, true);
					} finally {
						loading.hide();
						const stillPending = this.plugin.installedVersion() !== this.plugin.runningVersion();
						b.setButtonText(stillPending ? "重启后生效" : "检查更新");
						// 只刷新版本文案，不调用 display()，否则设置页会滚回顶部
						versionSetting.setDesc(this.versionDescription(run));
					}
				})
			)
			.addButton((b) => b.setButtonText("更新日志").onClick(() => new ChangelogModal(this.plugin).open()));

		new Setting(containerEl)
			.setName("关于")
			.setDesc("项目介绍、版本和 GitHub")
			.addButton((b) => b.setButtonText("查看").onClick(() => new AboutModal(this.plugin).open()));

	}

	hide(): void {
		document.body.classList.remove("cms-settings-open");
		super.hide();
	}

	/** 设置页里的版本文案；检查更新后只刷新这一行，不重建整页 */
	private versionDescription(run: string): string {
		const inst = this.plugin.installedVersion();
		const rem = this.plugin.updates.latestRemote;
		return (
			(inst !== run ? `已安装 v${inst}，重启 Obsidian 后生效；` : "") +
			(rem.version
				? isNewerVersion(rem.version, inst)
					? `发现新版本 v${rem.version}，可以更新` +
					  (rem.checkedAt ? `（${new Date(rem.checkedAt).toLocaleTimeString()} 检查）` : "")
					: "已是最新"
				: "还没检查过更新")
		);
	}
}
