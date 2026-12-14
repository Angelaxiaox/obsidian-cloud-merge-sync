# Cloud Merge Sync

一个 Obsidian 同步插件。笔记改动先上传到自建的 obsync 服务端，服务端合并后再发回各台设备；冲突的两份都会保留。

服务端和插件都不对外，这个仓库放插件源码和 Release 成品。当前版本 **1.0.0**。

## 功能

- 笔记、附件、任意嵌套目录、中文路径都能同步
- 服务端三方合并（`git merge-file --diff3`）：两边改不同行 → 自动合，两处都在
- 两边改同一行 → 主文件保留服务端干净版，本地稿另存一份 `xxx (conflict 设备名 时间).md`
- 删除保护：别处改过的文件不会被误删
- 只拉增量（`rev > since`），不 list 整个远端
- 空仓库首次同步自动全量下载，目录结构原样还原
- 大文件自动分块（>4MB 走 1MB 分片），断在半路下次同步从断点接着传
- 桌面端大文件按偏移直接读磁盘；服务端 blob 按文件流发送，支持 Range
- 目录改名递归迁移历史，整目录删除可一键恢复；外部工具改名也能识别并继承历史
- 近实时同步：25 秒长轮询 `/v1/watch`，有变更立即拉；可暂停自动同步
- 冲突默认策略：手动 / 保留本地 / 用服务器 / 谁新用谁
- 冲突并排对比：命令面板「查看未处理的冲突」，左右两栏看两边原文，一键「整份用本地版 / 用服务器那版」
- 选择性同步：设置页里维护排除列表，或在文件列表里右键「云同步：不同步这个」
- 设备令牌：每台设备一个独立令牌，丢设备只吊销那一台
- 笔记搜索：编辑、阅读页面右上角的放大镜，输入即搜「当前笔记 / 全部笔记」，结果带行号，↑↓ 选择、Enter 跳转；最近搜索自动记 12 条

## 源码结构

1.0 按职责拆开源码，同步行为、协议、存储格式和持久化文件名与 0.11.8 一致。

- `src/main.ts`：Obsidian 插件入口，导出主类
- `src/cloud-merge-sync.ts`：插件主类
- `src/plugin/`：同步、网络、冲突、删除、持久化等模块
- `src/ui/`：设置页和弹窗
- `src/types.ts`、`src/sync-logic.ts`、`src/changelog.ts`：类型、纯逻辑和版本说明

构建产物仍是仓库根目录的 `main.js`、`manifest.json`、`styles.css`。

## 安装

这个插件要连一台自建的 obsync 服务端；没有服务端的话，装上也没有地方同步。

### BRAT

1. 社区插件市场装 **Obsidian42 - BRAT**
2. 命令面板 → `BRAT: Add a beta plugin for testing`
3. 填 `Angelaxiaox/obsidian-cloud-merge-sync`（用户名/仓库名，不用带 `https://github.com/`）
4. 回来启用 **Cloud Merge Sync**

### 手动

把 `main.js`、`manifest.json`、`styles.css` 放进 `<仓库>/.obsidian/plugins/obsidian-cloud-merge-sync/`。
桌面端可行；iOS 上 `.obsidian` 不可见，做不到。

GitHub Release 里有同名 zip，解压后也是这三份文件。

## 配置

设置页填「一键配对」串，格式 `地址#令牌`：

```
https://你的同步服务/obsync#你的令牌
```

然后：仓库 ID 三端填一样，设备名各填各的，点「测试连接」确认能连上，再点同步。

第一次同步建议先让桌面端同步一次，把基线建起来，再让手机端同步（手机端会全量拉取）。

## 服务端

服务端是 Go 写的，源码在 [obsync-server](https://github.com/Angelaxiaox/obsync-server)。

## 更新

设置页最下面的「检查更新」会同时看服务器和 GitHub Release；也可以直接用 BRAT 更新。

手动安装的，用新版 `main.js`、`manifest.json`、`styles.css` 覆盖插件目录后，重启 Obsidian。

## 构建

```bash
bash scripts/deploy.sh   # 装依赖、类型检查、构建，成品输出到 dist/
npm run typecheck
npm run build            # 生成仓库根目录的 main.js
npm test
```

发版流程见 [MAINTAINING.md](MAINTAINING.md)。

## 为什么不在官方市场

官方市场的插件默认装完就能用；这个插件得先有一台自建的 obsync 服务端，所以没有提交。要装就用 BRAT，或者手动把文件放进插件目录。

## 许可

MIT
