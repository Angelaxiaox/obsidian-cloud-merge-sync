#!/usr/bin/env bash
# 构建插件成品到 dist/。GitHub Actions 和本地都可以直接跑：bash scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

npm ci --no-audit --no-fund
npx tsc --noEmit
npm run build

rm -rf dist
mkdir -p dist
cp main.js manifest.json styles.css dist/

# 同时打一个可直接分发的 zip；GitHub Release 和服务器插件目录都用它
VERSION=$(node -p "require('./manifest.json').version")
(cd dist && zip -q "obsidian-cloud-merge-sync-${VERSION}.zip" main.js manifest.json styles.css)

# 成品校验：版本、完整大小、tag 与 manifest 一致
node - <<'JS'
const fs = require("fs");
const man = JSON.parse(fs.readFileSync("dist/manifest.json", "utf8"));
const vers = JSON.parse(fs.readFileSync("versions.json", "utf8"));
if (!vers[man.version]) throw new Error(`versions.json 里没有 ${man.version}`);
const size = fs.statSync("dist/main.js").size;
if (size < 10000) throw new Error(`main.js 只有 ${size} 字节，像是没构建`);
const ref = process.env.GITHUB_REF || "";
const tag = ref.startsWith("refs/tags/v") ? ref.slice("refs/tags/v".length) : "";
if (tag && man.version !== tag) throw new Error(`manifest ${man.version} 与 tag ${tag} 不一致`);
console.log(`build OK: v${man.version}, ${size} bytes`);
JS
