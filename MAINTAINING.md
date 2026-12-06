# 维护说明

## 发版

1. 在私有仓改 `src/main.ts` / `src/changelog.ts`，跑 `npm test`
2. 回到私有仓根目录执行 `.\deploy\sync-plugin-repo.ps1 -Version x.y.z`
   （测试 + 构建 + 把源码和成品复制到本仓，不含测试）
3. 本仓提交并打 tag：

   ```bash
   git add -A
   git commit -m "release: vx.y.z"
   git tag vx.y.z
   git push origin main --tags
   ```

4. Actions 的 `deploy` 流程会自动构建并发布 Release：`main.js`、`manifest.json`、`styles.css`、`versions.json`

## 手动构建

```bash
bash scripts/deploy.sh
```

## 回滚

插件内的“检查更新”只升不降。发坏版本时优先发一个 patch 版本修回来；用户侧也可以在 BRAT 里重装旧版本。

## 令牌与秘密

- 仓库里不放任何令牌
- 同步令牌在服务器的 `/etc/obsync/token`
- GitHub 令牌用 fine-grained，只给本仓 `contents: write`；用完即吊销

## 日常

- 测试在私有仓，不在本仓；本仓不要提交 `test/`、`node_modules/`、`dist/`
- 版本号以 `manifest.json` 为准，打 tag 前确认和 `versions.json` 一致
