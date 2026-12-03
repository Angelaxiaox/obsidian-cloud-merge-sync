# Cloud Merge Sync

Obsidian 插件：**服务端权威同步**。客户端只上传改动，合并与冲突裁决全部在你自己服务器上完成。

和 Remotely Save 的根本差别：那个让每台设备各自比 mtime、谁新谁赢、输的消失；这个只有服务端有权决定一个文件当前是什么，冲突两份都留。

## 能力

- 整个仓库同步（笔记、附件、任意嵌套目录、中文路径）
- 服务端三方合并（`git merge-file --diff3`）：两边改不同行 → 自动合，两处都在
- 两边改同一行 → 文件里留冲突标记 + 另存一份 `xxx (conflict 设备名 时间).md`
- 删除保护：别处改过的文件不会被误删
- 只拉增量（`rev > since`），不 list 整个远端
- 空仓库首次同步自动全量下载，目录结构原样还原
- 大文件自动分块（>4MB 走 1MB 分片），断在半路下次同步从断点接着传，不用从头上传
- 桌面端大文件按偏移直接读磁盘，不再先整份读进内存；服务端 blob 按文件流发送，支持 Range
- 目录改名递归迁移历史，整目录删除可一键恢复；外部工具改名也能自动识别并继承历史
- 近实时同步：25 秒长轮询 `/v1/watch`，有变更立即拉；可暂停自动同步
- 冲突默认策略：手动 / 保留本地 / 用服务器 / 谁新用谁
- 冲突并排对比：命令面板「查看未处理的冲突」，左右两栏看两边原文，一键「整份用我这版 / 用服务器那版」
- 选择性同步：设置页里维护排除列表，或在文件列表里右键「云同步：不同步这个」
- 设备令牌：每台设备一个独立令牌，丢设备只吊销那一台

## 安装

### 方式一：BRAT（推荐，iOS 也能用）

1. 社区插件市场装 **Obsidian42 - BRAT**
2. 命令面板 → `BRAT: Add a beta plugin for testing`
3. 填本仓库地址 `你的GitHub用户名/obsidian-cloud-merge-sync`
4. 回来启用 **Cloud Merge Sync**

### 方式二：手动

把 `main.js`、`manifest.json`、`styles.css` 放进 `<仓库>/.obsidian/plugins/obsidian-cloud-merge-sync/`。
桌面端可行；iOS 上 `.obsidian` 不可见，做不到。

### 方式三：官方市场

需要提 PR 到 `obsidianmd/obsidian-releases`，过审后全球可搜。不必要，但最省事。

## 配置

设置页粘「一键配对」串即可，格式 `地址#令牌`：

```
https://你的同步服务/obsync#你的令牌
```

然后：仓库 ID 三端填一样，设备名各填各的，点「测试连接」显示正常再同步。

首次同步顺序：**先桌面端同步一次建立基线，再让手机端同步**（手机端会全量拉取）。

## 服务端

Go 单文件，零第三方依赖，常驻内存约 4MB。见 [设计文档](https://github.com/) 同目录仓库说明。

## 开发

```bash
npm install
npm run typecheck        # tsc --noEmit
npm run build            # 产出 main.js
node test/server-api.js  # 服务端接口（需本地服务端）
node test/features.js    # 目录改名 / 外部改名 / 冲突策略 / 整目录恢复
node test/e2e.js         # 端到端测试，需要可访问的服务端
```

`test/` 下是 Obsidian 运行时的最小桩，用真实文件系统模拟两个 vault，验证合并、冲突、删除、全量下载。

## 许可

MIT
