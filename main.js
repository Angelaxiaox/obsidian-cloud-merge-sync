var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  BaselineOrphanModal: () => BaselineOrphanModal,
  ChangelogModal: () => ChangelogModal,
  ConflictCompareModal: () => ConflictCompareModal,
  ConflictListModal: () => ConflictListModal,
  ConflictResolveModal: () => ConflictResolveModal,
  DeletedModal: () => DeletedModal,
  DeviceTokenModal: () => DeviceTokenModal,
  EMPTY_QUEUED_SYNC: () => EMPTY_QUEUED_SYNC,
  PATH_STATUS_BATCH: () => PATH_STATUS_BATCH,
  PATH_STATUS_ENDPOINT: () => PATH_STATUS_ENDPOINT,
  applyBaselineDecisionState: () => applyBaselineDecisionState,
  candidateInferredDeletes: () => candidateInferredDeletes,
  collectBaselineOrphans: () => collectBaselineOrphans,
  default: () => main_default,
  folderDirtyAfterDelete: () => folderDirtyAfterDelete,
  folderShouldSkipDelete: () => folderShouldSkipDelete,
  isLightSyncTrigger: () => isLightSyncTrigger,
  isSoftWatchError: () => isSoftWatchError,
  isSoftWatchHttpStatus: () => isSoftWatchHttpStatus,
  mergeInferredDeletes: () => mergeInferredDeletes,
  nextFullBackoffMs: () => nextFullBackoffMs,
  parseConflictHunks: () => parseConflictHunks,
  parsePathStatusResponse: () => parsePathStatusResponse,
  pathStatusFromManifest: () => pathStatusFromManifest,
  queueSyncRequest: () => queueSyncRequest,
  queuedRerunArgs: () => queuedRerunArgs,
  shouldIgnoreNoteEvent: () => shouldIgnoreNoteEvent,
  shouldRunFull: () => shouldRunFull
});
module.exports = __toCommonJS(main_exports);

// src/cloud-merge-sync.ts
var import_obsidian27 = require("obsidian");

// src/types.ts
var DEFAULTS = {
  serverUrl: "",
  token: "",
  vaultId: "main",
  deviceName: "device",
  deviceId: "",
  autoSyncMinutes: 30,
  syncOnFocus: true,
  syncOnEdit: true,
  realtime: true,
  paused: false,
  conflictPolicy: "manual",
  autoRetry: true,
  autoUpdate: true,
  maxFileMB: 50,
  allowBulkDelete: false,
  updateMode: "auto",
  installedVersion: "",
  lastRunVersion: "",
  excluded: ".git, .obsidian, .trash, node_modules",
  searchHistory: [],
  lastRev: 0,
  lastSync: 0,
  lastFullRescan: 0,
  connKey: "",
  fullReconcileHours: 24,
  schedulerMode: "semi-active"
};
function abToB64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin);
}
function b64ToAb(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
async function sha256Hex(buf) {
  var _a;
  try {
    const subtle = (_a = globalThis.crypto) == null ? void 0 : _a.subtle;
    if (!subtle) return "";
    const data = buf instanceof Uint8Array ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf;
    const d = await subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    return "";
  }
}
function isLikelyText(bytes) {
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
  return true;
}
async function hashForCompare(path, buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (!isLikelyText(bytes)) return sha256Hex(buf);
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    return sha256Hex(new TextEncoder().encode(normalized));
  } catch (e) {
    return sha256Hex(buf);
  }
}
var CONFLICT_START = /^<{7}( |$)/;
var CONFLICT_BASE = /^\|{7}( |$)/;
var CONFLICT_SEP = /^={7}( |$)/;
var CONFLICT_END = /^>{7}( |$)/;
function parseConflictHunks(text) {
  const lines = text.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!CONFLICT_START.test(lines[i])) continue;
    let baseAt = -1;
    let sepAt = -1;
    let endAt = -1;
    for (let j = i + 1; j < lines.length; j++) {
      if (baseAt < 0 && sepAt < 0 && CONFLICT_BASE.test(lines[j])) {
        baseAt = j;
        continue;
      }
      if (sepAt < 0 && CONFLICT_SEP.test(lines[j])) {
        sepAt = j;
        continue;
      }
      if (sepAt >= 0 && CONFLICT_END.test(lines[j])) {
        endAt = j;
        break;
      }
    }
    if (endAt < 0 || sepAt < 0) continue;
    out.push({
      start: i,
      end: endAt,
      ours: lines.slice(i + 1, baseAt >= 0 ? baseAt : sepAt),
      base: baseAt >= 0 ? lines.slice(baseAt + 1, sepAt) : [],
      theirs: lines.slice(sepAt + 1, endAt)
    });
    i = endAt;
  }
  return out;
}
var BIG_THRESHOLD = 4 * 1024 * 1024;
var CHUNK_SIZE = 1024 * 1024;
var SMALL_FILE = 256 * 1024;
var SUPERSEDED = "__superseded__";
var GITHUB_REPO = "Angelaxiaox/obsidian-cloud-merge-sync";
var GITHUB_DL_LATEST = `https://github.com/${GITHUB_REPO}/releases/latest/download`;
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function makeDeviceId() {
  var _a;
  const g = globalThis;
  try {
    if ((_a = g.crypto) == null ? void 0 : _a.randomUUID) return String(g.crypto.randomUUID());
  } catch (e) {
  }
  return "dev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
function pathDepth(p) {
  return p.split("/").filter(Boolean).length;
}
function isNewerVersion(a, b) {
  var _a, _b;
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = (_a = pa[i]) != null ? _a : 0;
    const y = (_b = pb[i]) != null ? _b : 0;
    if (x !== y) return x > y;
  }
  return false;
}

// src/ui/search-text.ts
function clipSearchLine(text, q) {
  const clean = text.replace(/\t/g, " ").trim();
  if (clean.length <= 110) return clean;
  const idx = clean.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return clean.slice(0, 110) + "\u2026";
  const start = Math.max(0, idx - 34);
  const end = Math.min(clean.length, idx + q.length + 48);
  return (start > 0 ? "\u2026" : "") + clean.slice(start, end) + (end < clean.length ? "\u2026" : "");
}
function appendSearchHighlight(parent, text, q) {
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

// src/ui/conflict-text.ts
function alignLines(a, b) {
  const n = a.length;
  const m = b.length;
  const W = m + 1;
  const dp = new Int32Array((n + 1) * W);
  for (let i2 = n - 1; i2 >= 0; i2--) {
    for (let j2 = m - 1; j2 >= 0; j2--) {
      dp[i2 * W + j2] = a[i2] === b[j2] ? dp[(i2 + 1) * W + j2 + 1] + 1 : Math.max(dp[(i2 + 1) * W + j2], dp[i2 * W + j2 + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ l: a[i], r: b[j], kind: "eq" });
      i++;
      j++;
    } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) {
      out.push({ l: a[i], r: null, kind: "del" });
      i++;
    } else {
      out.push({ l: null, r: b[j], kind: "add" });
      j++;
    }
  }
  while (i < n) out.push({ l: a[i++], r: null, kind: "del" });
  while (j < m) out.push({ l: null, r: b[j++], kind: "add" });
  return out;
}
function decodeText(buf) {
  const bytes = new Uint8Array(buf);
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) {
    if (bytes[i] === 0) return { ok: false, text: "" };
  }
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch (e) {
    return { ok: false, text: "" };
  }
}

// src/ui/bulk-delete-confirm-modal.ts
var import_obsidian = require("obsidian");
var BulkDeleteConfirmModal = class extends import_obsidian.Modal {
  constructor(app, count) {
    super(app);
    this.resolve = () => {
    };
    this.count = count;
  }
  openAndWait() {
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.open();
    });
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    this.contentEl.createEl("h3", { text: "\u786E\u8BA4\u6279\u91CF\u5220\u9664" });
    this.contentEl.createEl("p", {
      text: `\u5373\u5C06\u5220\u9664 ${this.count} \u4E2A\u4E91\u7AEF\u6587\u4EF6\uFF08\u90FD\u662F\u4F60\u672C\u5730\u663E\u5F0F\u5220\u9664\u7684\u610F\u56FE\uFF09\u3002\u670D\u52A1\u7AEF\u6709\u6279\u91CF\u5220\u9664\u4FDD\u62A4\uFF0C\u786E\u8BA4\u540E\u672C\u8F6E\u4F1A\u5E26\u786E\u8BA4\u6807\u8BB0\u7EE7\u7EED\u5220\u9664\uFF0C\u76F4\u5230\u6E05\u7A7A\u3002`
    });
    this.contentEl.createEl("p", {
      text: "\u4E2D\u9014\u5931\u8D25\u4F1A\u4FDD\u7559\u5269\u4F59\u961F\u5217\uFF0C\u4E0D\u4F1A\u91CD\u590D\u5F39\u7A97\u3002\u53D6\u6D88\u5219\u4FDD\u7559\u5168\u90E8\u5F85\u5220\u610F\u56FE\uFF0C\u4E0B\u6B21\u540C\u6B65\u518D\u5904\u7406\u3002",
      cls: "setting-item-description"
    });
    const row = this.contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = row.createEl("button", { text: "\u53D6\u6D88" });
    cancel.onclick = () => {
      this.resolve(false);
      this.close();
    };
    const ok = row.createEl("button", { text: "\u786E\u8BA4\u5220\u9664", cls: "mod-warning" });
    ok.onclick = () => {
      this.resolve(true);
      this.close();
    };
  }
  onClose() {
    this.contentEl.empty();
    this.resolve(false);
  }
};

// src/ui/baseline-orphan-modal.ts
var import_obsidian2 = require("obsidian");
var BaselineOrphanModal = class extends import_obsidian2.Modal {
  constructor(app, paths) {
    super(app);
    this.resolve = () => {
    };
    this.decisions = {};
    this.settled = false;
    this.paths = paths;
  }
  openAndWait() {
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.open();
    });
  }
  finish(all) {
    var _a;
    if (this.settled) return;
    this.settled = true;
    const out = {};
    for (const p of this.paths) {
      out[p] = (_a = all != null ? all : this.decisions[p]) != null ? _a : "keep";
    }
    this.resolve(out);
    this.close();
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u8FD9\u4E9B\u6587\u4EF6\u4E91\u7AEF\u6CA1\u6709" });
    el.createEl("p", {
      text: `\u91CD\u5EFA\u57FA\u7EBF\u540E\uFF0C\u53D1\u73B0 ${this.paths.length} \u4E2A\u6587\u4EF6\u5728\u672C\u5730\u6709\u3001\u4F46\u5F53\u524D\u4E91\u7AEF\u5B8C\u6574\u6E05\u5355\u91CC\u6CA1\u6709\uFF08\u5220\u9664\u8BB0\u5F55\u53EF\u80FD\u5DF2\u8FC7\u671F\uFF09\u3002\u8BF7\u9009\u62E9\u600E\u4E48\u5904\u7406\uFF0C\u4E0D\u4F1A\u81EA\u52A8\u4E0A\u4F20\u3002`
    });
    el.createEl("p", {
      text: "\u7559\u672C\u5730\uFF1A\u53EA\u7559\u5728\u8FD9\u53F0\u8BBE\u5907\u3002\u6392\u9664\uFF1A\u52A0\u5165\u4E0D\u540C\u6B65\u5217\u8868\u3002\u4E0A\u4F20\uFF1A\u4F5C\u4E3A\u65B0\u6587\u4EF6\u4F20\u5230\u4E91\u7AEF\u3002\u5173\u6389\u7A97\u53E3\u7B49\u4E8E\u5168\u90E8\u7559\u672C\u5730\u3002",
      cls: "setting-item-description"
    });
    const bulk = el.createDiv({ cls: "modal-button-container" });
    const keepAll = bulk.createEl("button", { text: "\u5168\u90E8\u7559\u672C\u5730" });
    keepAll.onclick = () => this.finish("keep");
    const exclAll = bulk.createEl("button", { text: "\u5168\u90E8\u6392\u9664" });
    exclAll.onclick = () => this.finish("exclude");
    const upAll = bulk.createEl("button", { text: "\u5168\u90E8\u4E0A\u4F20", cls: "mod-cta" });
    upAll.onclick = () => this.finish("upload");
    const box = el.createDiv();
    box.style.maxHeight = "min(50vh, 420px)";
    box.style.overflowY = "auto";
    box.style.margin = "8px 0 12px";
    const paintRow = (row2, path) => {
      const cur = this.decisions[path] || "";
      row2.empty();
      row2.style.display = "flex";
      row2.style.alignItems = "center";
      row2.style.flexWrap = "wrap";
      row2.style.gap = "8px";
      row2.style.padding = "6px 0";
      row2.style.borderBottom = "1px solid var(--background-modifier-border)";
      const name = row2.createEl("span", { text: path });
      name.style.flex = "1 1 180px";
      name.style.fontSize = "13px";
      name.style.wordBreak = "break-all";
      if (cur) {
        name.style.color = "var(--text-muted)";
        const mark = row2.createEl("span", {
          text: cur === "keep" ? "\u7559\u672C\u5730" : cur === "exclude" ? "\u6392\u9664" : "\u4E0A\u4F20"
        });
        mark.style.fontSize = "11px";
        mark.style.color = "var(--text-muted)";
      }
      const mk = (label, d, cls) => {
        var _a2, _b2;
        const b = row2.createEl("button", { text: label });
        if (cls) (_a2 = b.addClass) == null ? void 0 : _a2.call(b, cls);
        if (cur === d) (_b2 = b.setAttribute) == null ? void 0 : _b2.call(b, "disabled", "true");
        b.onclick = () => {
          this.decisions[path] = d;
          paintRow(row2, path);
        };
      };
      mk("\u7559\u672C\u5730", "keep");
      mk("\u6392\u9664", "exclude");
      mk("\u4E0A\u4F20", "upload");
    };
    for (const p of this.paths) {
      const row2 = box.createDiv();
      paintRow(row2, p);
    }
    const row = el.createDiv({ cls: "modal-button-container" });
    const cancel = row.createEl("button", { text: "\u5168\u90E8\u7559\u672C\u5730\u5E76\u5173\u95ED" });
    cancel.onclick = () => this.finish("keep");
    const done = row.createEl("button", { text: "\u5B8C\u6210", cls: "mod-cta" });
    done.onclick = () => this.finish();
  }
  onClose() {
    var _a;
    this.contentEl.empty();
    if (this.settled) return;
    this.settled = true;
    const out = {};
    for (const p of this.paths) out[p] = (_a = this.decisions[p]) != null ? _a : "keep";
    this.resolve(out);
  }
};

// src/ui/note-search-modal.ts
var import_obsidian3 = require("obsidian");
var NoteSearchModal = class extends import_obsidian3.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.scope = "current";
    this.hits = [];
    /** 已经铺到列表里的条数，渐进搜索时只往后追加 */
    this.rendered = 0;
    /** 列表里还是上一次的结果，等新结果第一批到达时再整体替换 */
    this.staleList = false;
    this.selected = 0;
    this.truncated = false;
    this.searching = false;
    this.composing = false;
    this.seq = 0;
    this.query = "";
    this.timer = null;
    this.paintTimer = null;
    this.rememberTimer = null;
    this.inputEl = null;
    this.listEl = null;
    this.statusEl = null;
    this.scopeBtns = {};
    this.plugin = plugin;
    const f = plugin.app.workspace.getActiveFile();
    this.scope = f && f.extension === "md" ? "current" : "vault";
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-search-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u641C\u7D22\u7B14\u8BB0" });
    const box = el.createDiv({ cls: "cms-search-box" });
    this.inputEl = box.createEl("input", {
      type: "text",
      placeholder: "\u8F93\u5165\u5173\u952E\u8BCD\uFF0C\u8FB9\u6253\u8FB9\u641C\u2026"
    });
    this.inputEl.addEventListener("compositionstart", () => {
      this.composing = true;
    });
    this.inputEl.addEventListener("compositionend", () => {
      this.composing = false;
      this.schedule(0);
    });
    this.inputEl.addEventListener("input", () => {
      if (!this.composing) this.schedule(120);
    });
    this.inputEl.addEventListener("keydown", (e) => this.onKey(e));
    const scopeBar = el.createDiv({ cls: "cms-search-scope" });
    const mk = (key, label) => {
      const b = scopeBar.createEl("button", { text: label });
      b.tabIndex = -1;
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.onclick = () => {
        if (this.scope === key) return;
        this.scope = key;
        this.schedule(0);
      };
      this.scopeBtns[key] = b;
    };
    mk("current", "\u5F53\u524D\u7B14\u8BB0");
    mk("vault", "\u5168\u90E8\u7B14\u8BB0");
    this.statusEl = el.createDiv({ cls: "cms-search-status" });
    this.listEl = el.createDiv({ cls: "cms-search-list" });
    this.renderAll();
    window.setTimeout(() => {
      var _a2, _b2;
      return (_b2 = (_a2 = this.inputEl) == null ? void 0 : _a2.focus) == null ? void 0 : _b2.call(_a2);
    }, 80);
  }
  onClose() {
    if (this.timer) window.clearTimeout(this.timer);
    if (this.paintTimer) window.clearTimeout(this.paintTimer);
    if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
    this.timer = null;
    this.paintTimer = null;
    this.rememberTimer = null;
    this.contentEl.empty();
  }
  onKey(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      this.move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      this.move(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = this.hits[this.selected];
      if (hit) void this.openHit(hit);
    }
  }
  move(delta) {
    if (!this.hits.length) return;
    this.selected = (this.selected + delta + this.hits.length) % this.hits.length;
    this.paintSelection();
  }
  /** 每次按键重置计时器：连续输入只搜最后一次，延迟很短，手感仍是实时 */
  schedule(delay) {
    var _a, _b;
    if (this.timer) window.clearTimeout(this.timer);
    if (this.rememberTimer) {
      window.clearTimeout(this.rememberTimer);
      this.rememberTimer = null;
    }
    this.query = ((_b = (_a = this.inputEl) == null ? void 0 : _a.value) != null ? _b : "").trim();
    this.timer = window.setTimeout(() => void this.search(), delay);
  }
  hasCurrentNote() {
    const f = this.app.workspace.getActiveFile();
    return !!f && f.extension === "md";
  }
  async search() {
    var _a, _b, _c, _d, _e, _f;
    const q = this.query.toLowerCase();
    this.seq++;
    const seq = this.seq;
    this.hits = [];
    this.rendered = 0;
    this.selected = 0;
    this.truncated = false;
    this.paintScope();
    if (!q) {
      this.searching = false;
      this.renderAll();
      return;
    }
    this.searching = true;
    this.staleList = !!(this.listEl && this.listEl.children.length);
    this.updateStatus();
    const active = this.app.workspace.getActiveFile();
    const files = this.scope === "current" ? active && active.extension === "md" ? [active] : [] : [].concat((_c = (_b = (_a = this.app.vault).getMarkdownFiles) == null ? void 0 : _b.call(_a)) != null ? _c : []);
    if (!files.length) {
      this.searching = false;
      this.updateStatus();
      return;
    }
    files.sort((a, b) => String(a.path).localeCompare(String(b.path)));
    const maxTotal = 300;
    const maxPerFile = 20;
    const batch = 8;
    for (let i = 0; i < files.length; i += batch) {
      const slice = files.slice(i, i + batch);
      const texts = await Promise.all(
        slice.map(async (f) => {
          var _a2, _b2, _c2;
          try {
            if (this.scope === "current") {
              const view = (_a2 = this.app.workspace.activeLeaf) == null ? void 0 : _a2.view;
              if (((_b2 = view == null ? void 0 : view.file) == null ? void 0 : _b2.path) === f.path && ((_c2 = view.editor) == null ? void 0 : _c2.getValue)) {
                return String(view.editor.getValue());
              }
            }
            return await this.app.vault.cachedRead(f);
          } catch (e) {
            return "";
          }
        })
      );
      if (seq !== this.seq) return;
      for (let k = 0; k < slice.length && this.hits.length < maxTotal; k++) {
        const lines = String((_d = texts[k]) != null ? _d : "").split(/\r?\n/);
        let per = 0;
        for (let n = 0; n < lines.length && per < maxPerFile && this.hits.length < maxTotal; n++) {
          if (lines[n] && lines[n].toLowerCase().indexOf(q) >= 0) {
            this.hits.push({ file: slice[k], line: n, text: lines[n] });
            per++;
          }
        }
      }
      if (this.hits.length >= maxTotal) {
        this.truncated = true;
        break;
      }
      this.schedulePaint();
    }
    if (seq !== this.seq) return;
    this.searching = false;
    if (!this.hits.length && this.staleList) {
      (_f = (_e = this.listEl) == null ? void 0 : _e.empty) == null ? void 0 : _f.call(_e);
      this.staleList = false;
    }
    this.paintProgress();
    this.scheduleRemember();
  }
  updateStatus() {
    if (!this.statusEl) return;
    if (!this.query) {
      this.statusEl.setText("\u8F93\u5165\u5173\u952E\u8BCD\uFF0C\u8FB9\u6253\u8FB9\u641C");
      return;
    }
    if (this.scope === "current" && !this.hasCurrentNote()) {
      this.statusEl.setText("\u5F53\u524D\u6CA1\u6709\u6253\u5F00\u7684\u7B14\u8BB0\uFF0C\u70B9\u300C\u5168\u90E8\u7B14\u8BB0\u300D\u641C\u5168\u5E93");
      return;
    }
    if (this.searching) {
      this.statusEl.setText(`\u641C\u7D22\u4E2D\u2026\u3000\u5DF2\u627E\u5230 ${this.hits.length} \u6761`);
      return;
    }
    if (!this.hits.length) {
      this.statusEl.setText(`\u6CA1\u6709\u627E\u5230\u300C${this.query}\u300D`);
      return;
    }
    this.statusEl.setText(
      `\u5171 ${this.hits.length} \u6761${this.truncated ? "\uFF08\u5DF2\u8FBE\u4E0A\u9650\uFF0C\u53EA\u663E\u793A\u524D 300 \u6761\uFF09" : ""}\u3000\u2191\u2193 \u9009\u62E9\uFF0CEnter \u8DF3\u8F6C`
    );
  }
  paintScope() {
    for (const key of ["current", "vault"]) {
      const b = this.scopeBtns[key];
      if (b) b.classList.toggle("is-active", this.scope === key);
    }
  }
  /** 关键词/范围变化时整表重建；空输入时显示最近搜索 */
  renderAll() {
    this.paintScope();
    this.staleList = false;
    if (!this.query) {
      this.updateStatus();
      this.renderHistory();
      return;
    }
    if (!this.listEl) return;
    this.listEl.empty();
    this.rendered = 0;
    this.listEl.scrollTop = 0;
    this.appendRows();
    this.updateStatus();
  }
  /** 渐进结果最多 60ms 刷一次，避免每批都重排 */
  schedulePaint() {
    if (this.paintTimer) return;
    this.paintTimer = window.setTimeout(() => {
      this.paintTimer = null;
      this.paintProgress();
    }, 60);
  }
  /** 搜索过程中只往后追加，不从头上重建，列表不会跳 */
  paintProgress() {
    if (!this.listEl) return;
    this.appendRows();
    this.updateStatus();
  }
  appendRows() {
    var _a, _b;
    if (!this.listEl || !this.hits.length || this.rendered >= this.hits.length) return;
    if (this.staleList) {
      this.listEl.empty();
      this.listEl.scrollTop = 0;
      this.staleList = false;
    }
    const frag = document.createDocumentFragment();
    for (let idx = this.rendered; idx < this.hits.length; idx++) {
      const hit = this.hits[idx];
      const row = document.createElement("div");
      row.className = "cms-search-hit" + (idx === this.selected ? " is-selected" : "");
      const meta = document.createElement("div");
      meta.className = "cms-search-meta";
      meta.textContent = (this.scope === "current" ? String((_b = (_a = hit.file.basename) != null ? _a : hit.file.name) != null ? _b : "") + " \xB7 " : String(hit.file.path) + " \xB7 ") + `\u7B2C ${hit.line + 1} \u884C`;
      const line = document.createElement("div");
      line.className = "cms-search-line";
      appendSearchHighlight(line, clipSearchLine(hit.text, this.query), this.query);
      row.appendChild(meta);
      row.appendChild(line);
      row.addEventListener("click", () => void this.openHit(hit));
      row.addEventListener("mouseenter", () => {
        this.selected = idx;
        this.paintSelection();
      });
      frag.appendChild(row);
    }
    this.rendered = this.hits.length;
    this.listEl.appendChild(frag);
  }
  paintSelection() {
    var _a;
    if (!this.listEl) return;
    const rows = this.listEl.children;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      row.classList.toggle("is-selected", i === this.selected);
    }
    const cur = rows[this.selected];
    (_a = cur == null ? void 0 : cur.scrollIntoView) == null ? void 0 : _a.call(cur, { block: "nearest" });
  }
  /* ---------- 最近搜索 ---------- */
  renderHistory() {
    var _a;
    if (!this.listEl) return;
    this.listEl.empty();
    this.rendered = 0;
    const list = (_a = this.plugin.settings.searchHistory) != null ? _a : [];
    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "cms-search-empty";
      empty.textContent = "\u8FD8\u6CA1\u6709\u641C\u7D22\u8BB0\u5F55";
      this.listEl.appendChild(empty);
      return;
    }
    const head = document.createElement("div");
    head.className = "cms-search-history-head";
    head.textContent = "\u6700\u8FD1\u641C\u7D22";
    this.listEl.appendChild(head);
    list.forEach((word) => {
      const row = document.createElement("div");
      row.className = "cms-search-history-item";
      const label = document.createElement("span");
      label.textContent = word;
      const del = document.createElement("button");
      del.className = "cms-search-history-del";
      del.textContent = "\xD7";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        this.removeHistory(word);
      });
      row.appendChild(label);
      row.appendChild(del);
      row.addEventListener("click", () => {
        var _a2, _b;
        if (this.inputEl) this.inputEl.value = word;
        this.query = word;
        this.schedule(0);
        (_b = (_a2 = this.inputEl) == null ? void 0 : _a2.focus) == null ? void 0 : _b.call(_a2);
      });
      this.listEl.appendChild(row);
    });
    const clear = document.createElement("button");
    clear.className = "cms-search-history-clear";
    clear.textContent = "\u6E05\u7A7A\u641C\u7D22\u8BB0\u5F55";
    clear.addEventListener("click", () => this.clearHistory());
    this.listEl.appendChild(clear);
  }
  rememberQuery(word) {
    var _a;
    const w = String(word != null ? word : "").trim();
    if (!w) return;
    const list = (_a = this.plugin.settings.searchHistory) != null ? _a : [];
    if (list[0] === w) return;
    this.plugin.settings.searchHistory = [w, ...list.filter((x) => x !== w)].slice(0, 12);
    void this.plugin.persist();
  }
  removeHistory(word) {
    var _a;
    this.plugin.settings.searchHistory = ((_a = this.plugin.settings.searchHistory) != null ? _a : []).filter((x) => x !== word);
    void this.plugin.persist();
    this.renderHistory();
  }
  clearHistory() {
    this.plugin.settings.searchHistory = [];
    void this.plugin.persist();
    this.renderHistory();
  }
  /** 停下来 0.9 秒还没改词，说明这次搜索是认真的，记进历史 */
  scheduleRemember() {
    if (this.rememberTimer) window.clearTimeout(this.rememberTimer);
    const word = this.query;
    if (!word || !this.hits.length) return;
    this.rememberTimer = window.setTimeout(() => {
      this.rememberTimer = null;
      if (this.query === word) this.rememberQuery(word);
    }, 900);
  }
  async openHit(hit) {
    var _a, _b, _c, _d;
    const line = hit.line;
    this.rememberQuery(this.query);
    this.close();
    try {
      const leaf = this.app.workspace.getLeaf(false);
      await leaf.openFile(hit.file, { eState: { line } });
      const view = (_a = this.app.workspace.activeLeaf) == null ? void 0 : _a.view;
      if (((_b = view == null ? void 0 : view.getMode) == null ? void 0 : _b.call(view)) === "source" && ((_c = view.editor) == null ? void 0 : _c.setCursor)) {
        try {
          view.editor.setCursor({ line, ch: 0 });
          view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
        } catch (e) {
        }
      }
    } catch (e) {
      new import_obsidian3.Notice("\u6253\u5F00\u5931\u8D25\uFF1A" + ((_d = e == null ? void 0 : e.message) != null ? _d : e));
    }
  }
};

// src/ui/history-modal.ts
var import_obsidian4 = require("obsidian");
var HistoryModal = class extends import_obsidian4.Modal {
  constructor(plugin, path, data) {
    super(plugin.app);
    this.plugin = plugin;
    this.path = path;
    this.data = data;
  }
  onOpen() {
    var _a, _b, _c, _d, _e;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u7248\u672C\u5386\u53F2\uFF1A" + this.path });
    const head = (_c = this.data) == null ? void 0 : _c.head;
    const versions = (_e = (_d = this.data) == null ? void 0 : _d.versions) != null ? _e : [];
    if (!versions.length) {
      el.createEl("p", { text: "\u8FD9\u4E2A\u6587\u4EF6\u5728\u670D\u52A1\u7AEF\u8FD8\u6CA1\u6709\u5386\u53F2\u7248\u672C\u3002" });
      return;
    }
    const pre = el.createEl("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.style.maxHeight = "300px";
    pre.style.overflow = "auto";
    pre.style.fontSize = "12px";
    pre.style.background = "var(--background-secondary)";
    pre.style.padding = "8px";
    pre.setText("\u70B9\u67D0\u4E00\u7248\u672C\u7684\u300C\u770B\u5DEE\u5F02\u300D\uFF0C\u8FD9\u91CC\u663E\u793A\u548C\u5F53\u524D\u7248\u672C\u7684\u5BF9\u6BD4");
    const list = el.createDiv();
    versions.forEach((v) => {
      const row = list.createDiv();
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      row.style.padding = "4px 0";
      row.style.borderBottom = "1px solid var(--background-modifier-border)";
      const when = new Date((v.ts || 0) * 1e3).toLocaleString();
      const label = row.createEl("span", {
        text: `${when}\u3000${v.op}\u3000${v.device}\u3000${v.size}B${v.missing ? "\u3000\u6B63\u6587\u5DF2\u6E05\u7406" : ""}`
      });
      label.style.flex = "1";
      label.style.fontSize = "12px";
      if (v.missing) label.style.color = "var(--text-muted)";
      const diffBtn = row.createEl("button", { text: "\u770B\u5DEE\u5F02" });
      if (v.missing) diffBtn.disabled = true;
      diffBtn.onclick = async () => {
        var _a2;
        pre.setText("\u52A0\u8F7D\u4E2D\u2026");
        try {
          pre.setText(await this.plugin.loadDiff(v.hash, head ? head.hash : v.hash));
        } catch (e) {
          pre.setText("\u53D6\u5DEE\u5F02\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e));
        }
      };
      const restoreBtn = row.createEl("button", { text: "\u6062\u590D" });
      if (!v.hash) {
        restoreBtn.setText("\u65E0\u6B63\u6587");
        restoreBtn.disabled = true;
      } else if (v.missing) {
        restoreBtn.setText("\u5DF2\u8FC7\u671F");
        restoreBtn.disabled = true;
      } else if (head && v.hash === head.hash) {
        restoreBtn.setText("\u5F53\u524D\u7248\u672C");
        restoreBtn.disabled = true;
      }
      restoreBtn.onclick = async () => {
        var _a2;
        restoreBtn.setText("\u6062\u590D\u4E2D\u2026");
        try {
          await this.plugin.restoreVersion(this.path, v.hash);
          this.close();
        } catch (e) {
          new import_obsidian4.Notice("\u6062\u590D\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
          restoreBtn.setText("\u6062\u590D");
        }
      };
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/conflict-list-modal.ts
var import_obsidian6 = require("obsidian");

// src/ui/conflict-compare-modal.ts
var import_obsidian5 = require("obsidian");
var ConflictCompareModal = class extends import_obsidian5.Modal {
  constructor(plugin, rec) {
    super(plugin.app);
    this.plugin = plugin;
    this.rec = rec;
  }
  async onOpen() {
    var _a, _b, _c, _d, _e;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u51B2\u7A81\u5BF9\u6BD4\uFF1A" + this.rec.path });
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "mod-conflict-compare");
    const body = el.createDiv();
    body.setText("\u52A0\u8F7D\u4E24\u4EFD\u539F\u6587\u2026");
    try {
      const [oursBuf, theirsBuf] = await Promise.all([
        this.plugin.fetchBlob(this.rec.oursHash),
        this.rec.theirsHash ? this.plugin.fetchBlob(this.rec.theirsHash) : Promise.resolve(new ArrayBuffer(0))
      ]);
      body.empty();
      const ours = decodeText(oursBuf);
      const theirs = decodeText(theirsBuf);
      if (!ours.ok || !theirs.ok) {
        body.createEl("p", {
          text: `\u4E8C\u8FDB\u5236\u6587\u4EF6\uFF0C\u6CA1\u6CD5\u9010\u884C\u5BF9\u6BD4\u3002\u670D\u52A1\u5668\u90A3\u7248 ${oursBuf.byteLength} \u5B57\u8282\uFF0C\u672C\u5730\u63A8\u4E0A\u53BB\u7684 ${theirsBuf.byteLength} \u5B57\u8282\u3002`
        });
      } else {
        this.renderSideBySide(body, ours.text, theirs.text);
      }
    } catch (e) {
      body.setText("\u53D6\u539F\u6587\u5931\u8D25\uFF1A" + ((_e = e == null ? void 0 : e.message) != null ? _e : e));
    }
    const bar = el.createDiv();
    bar.style.display = "flex";
    bar.style.gap = "8px";
    bar.style.marginTop = "12px";
    bar.style.flexWrap = "wrap";
    const useServer = bar.createEl("button", { text: "\u6574\u4EFD\u7528\u670D\u52A1\u5668\u90A3\u7248" });
    useServer.onclick = () => this.take("server");
    const useMine = bar.createEl("button", { text: "\u6574\u4EFD\u7528\u672C\u5730\u7248" });
    useMine.onclick = () => this.take("mine");
    const edit = bar.createEl("button", { text: "\u4FDD\u7559\u5F53\u524D\u4E3B\u6587\u4EF6\uFF0C\u624B\u52A8\u4FEE\u6539" });
    edit.onclick = async () => {
      const f = this.plugin.app.vault.getAbstractFileByPath(this.rec.path);
      const ws = this.plugin.app.workspace;
      if (f) await ws.getLeaf(false).openFile(f);
      this.close();
    };
  }
  async take(side) {
    var _a, _b;
    const hash = side === "server" ? this.rec.oursHash : this.rec.theirsHash;
    if (!hash) {
      new import_obsidian5.Notice("\u6CA1\u6709\u8FD9\u4E00\u7248\u7684\u5185\u5BB9");
      return;
    }
    try {
      await this.plugin.restoreVersion(this.rec.path, hash, (_a = this.rec.conflictPath) != null ? _a : "");
      this.close();
    } catch (e) {
      new import_obsidian5.Notice("\u64CD\u4F5C\u5931\u8D25\uFF1A" + ((_b = e == null ? void 0 : e.message) != null ? _b : e), 8e3);
    }
  }
  renderSideBySide(el, serverText, myText) {
    const a = serverText.split("\n");
    const b = myText.split("\n");
    const head = el.createDiv({ cls: "cms-conflict-head" });
    head.style.display = "grid";
    head.style.gap = "8px";
    head.style.fontSize = "12px";
    head.style.fontWeight = "600";
    head.createEl("div", { text: `\u670D\u52A1\u5668\u90A3\u7248\uFF08${a.length} \u884C\uFF09` });
    head.createEl("div", { text: `\u672C\u5730\u63A8\u4E0A\u53BB\u7684\uFF08${b.length} \u884C\uFF09` });
    if (a.length > 800 || b.length > 800) {
      el.createEl("p", { text: "\u6587\u4EF6\u592A\u957F\uFF08\u8D85\u8FC7 800 \u884C\uFF09\uFF0C\u6539\u7528\u5DEE\u5F02\u6458\u8981\u663E\u793A\u3002" });
      const pre = el.createEl("pre");
      pre.style.whiteSpace = "pre-wrap";
      pre.style.fontSize = "12px";
      pre.style.maxHeight = "480px";
      pre.style.overflow = "auto";
      pre.style.background = "var(--background-secondary)";
      pre.style.padding = "8px";
      pre.setText("\u52A0\u8F7D\u4E2D\u2026");
      this.plugin.loadDiff(this.rec.oursHash, this.rec.theirsHash).then((d) => pre.setText(d || "\uFF08\u6CA1\u6709\u53EF\u89C1\u5DEE\u5F02\uFF09")).catch((e) => {
        var _a;
        return pre.setText("\u53D6\u5DEE\u5F02\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e));
      });
      return;
    }
    const rows = alignLines(a, b);
    const diffCount = rows.filter((r) => r.kind !== "eq").length;
    const info = el.createEl("p", {
      text: diffCount ? `\u6709 ${diffCount} \u884C\u4E0D\u4E00\u6837\uFF08\u5DE6\u8FB9\u7EA2\uFF1D\u53EA\u6709\u670D\u52A1\u5668\u6709\uFF0C\u53F3\u8FB9\u7EFF\uFF1D\u53EA\u6709\u672C\u5730\u6709\uFF09` : "\u4E24\u8FB9\u5185\u5BB9\u4E00\u6837"
    });
    info.style.fontSize = "12px";
    info.style.color = "var(--text-muted)";
    const grid = el.createDiv({ cls: "cms-conflict-cols" });
    grid.style.display = "grid";
    grid.style.gap = "0 8px";
    grid.style.fontFamily = "var(--font-monospace)";
    grid.style.fontSize = "12px";
    grid.style.maxHeight = "480px";
    grid.style.overflow = "auto";
    grid.style.border = "1px solid var(--background-modifier-border)";
    grid.style.padding = "6px";
    rows.forEach((r) => {
      const left = grid.createDiv({ text: r.l === null ? "" : r.l });
      const right = grid.createDiv({ text: r.r === null ? "" : r.r });
      left.style.whiteSpace = "pre-wrap";
      right.style.whiteSpace = "pre-wrap";
      if (r.kind === "del") left.style.background = "rgba(255,80,80,0.18)";
      if (r.kind === "add") right.style.background = "rgba(80,200,120,0.18)";
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/conflict-list-modal.ts
var ConflictListModal = class extends import_obsidian6.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u672A\u5904\u7406\u7684\u51B2\u7A81" });
    const list = this.plugin.conflict.records;
    if (list.length) {
      el.createEl("p", {
        text: "\u8FD9\u4E9B\u6587\u4EF6\u4E24\u8FB9\u90FD\u6539\u8FC7\u540C\u4E00\u5904\u3002\u4E3B\u6587\u4EF6\u4FDD\u7559\u670D\u52A1\u7AEF\u5E72\u51C0\u7248\uFF0C\u672C\u5730\u6539\u52A8\u5728 (conflict \u2026) \u526F\u672C\u91CC\uFF1B\u70B9\u300C\u5E76\u6392\u5BF9\u6BD4\u300D\u770B\u4E24\u4EFD\u539F\u6587\uFF0C\u518D\u51B3\u5B9A\u7528\u54EA\u4EFD\u3002"
      });
      const box = el.createDiv();
      list.forEach((rec) => {
        const row = box.createDiv();
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.flexWrap = "wrap";
        row.style.gap = "8px";
        row.style.padding = "6px 0";
        row.style.borderBottom = "1px solid var(--background-modifier-border)";
        const name = row.createEl("span", { text: rec.path });
        name.style.flex = "1 1 220px";
        name.style.fontSize = "13px";
        name.style.wordBreak = "break-all";
        const when = row.createEl("span", {
          text: new Date(rec.ts).toLocaleString()
        });
        when.style.fontSize = "11px";
        when.style.color = "var(--text-muted)";
        const btn = row.createEl("button", { text: "\u5E76\u6392\u5BF9\u6BD4" });
        btn.onclick = () => {
          this.close();
          new ConflictCompareModal(this.plugin, rec).open();
        };
        const af = this.plugin.app.vault.getAbstractFileByPath(rec.path);
        if (af instanceof import_obsidian6.TFile || typeof (af == null ? void 0 : af.extension) === "string") {
          const fix = row.createEl("button", { text: "\u5904\u7406" });
          fix.onclick = () => {
            var _a2;
            this.close();
            void this.plugin.openConflictResolver(af, (_a2 = rec.conflictPath) != null ? _a2 : "");
          };
        }
        if (rec.conflictPath) {
          const del = row.createEl("button", { text: "\u5220\u9664\u526F\u672C" });
          let delArmed = false;
          del.onclick = async () => {
            if (!delArmed) {
              delArmed = true;
              del.setText("\u518D\u70B9\u4E00\u6B21\u5220\u9664");
              globalThis.setTimeout(() => {
                if (!delArmed) return;
                delArmed = false;
                del.setText("\u5220\u9664\u526F\u672C");
              }, 5e3);
              return;
            }
            delArmed = false;
            del.setText("\u5220\u9664\u4E2D\u2026");
            const ok = await this.plugin.deleteConflictCopy(rec);
            if (ok) {
              this.close();
              if (this.plugin.conflict.records.length) this.plugin.showConflicts();
            } else {
              del.setText("\u5220\u9664\u526F\u672C");
            }
          };
        }
      });
    } else {
      el.createEl("p", { text: "\u6CA1\u6709\u672A\u5904\u7406\u7684\u51B2\u7A81\u8BB0\u5F55\u3002\u4E0B\u9762\u4ECD\u53EF\u6E05\u7406\u9057\u7559\u7684 (conflict \u2026) \u526F\u672C\u3002" });
    }
    const clear = el.createEl("button", { text: "\u6E05\u7406\u53EF\u6E05\u8BB0\u5F55\u4E0E\u91CD\u590D\u526F\u672C" });
    clear.style.marginTop = "12px";
    let clearArmed = false;
    clear.onclick = async () => {
      if (!clearArmed) {
        clearArmed = true;
        clear.setText("\u518D\u70B9\u4E00\u6B21\u786E\u8BA4\u6E05\u7406");
        globalThis.setTimeout(() => {
          if (!clearArmed) return;
          clearArmed = false;
          clear.setText("\u6E05\u7406\u53EF\u6E05\u8BB0\u5F55\u4E0E\u91CD\u590D\u526F\u672C");
        }, 5e3);
        return;
      }
      clearArmed = false;
      clear.setText("\u6E05\u7406\u4E2D\u2026");
      clear.disabled = true;
      const r = await this.plugin.clearConflictRecords();
      new import_obsidian6.Notice(
        `\u5DF2\u6E05\u7406 ${r.removed} \u6761\u8BB0\u5F55/\u526F\u672C\uFF1B${r.kept} \u4E2A\u5185\u5BB9\u4E0D\u540C\u7684\u526F\u672C\u4ECD\u4FDD\u7559\uFF0C\u53EF\u9010\u6761\u5220\u9664`,
        8e3
      );
      this.close();
      if (this.plugin.conflict.records.length) this.plugin.showConflicts();
    };
    const archive = el.createEl("button", { text: "\u6E05\u7406\u5B8C\u5168\u91CD\u590D\u7684\u51B2\u7A81\u526F\u672C" });
    archive.style.marginTop = "12px";
    archive.style.marginLeft = "8px";
    let armed = false;
    archive.onclick = async () => {
      if (!armed) {
        armed = true;
        archive.setText("\u518D\u70B9\u4E00\u6B21\u786E\u8BA4\u5F52\u6863");
        return;
      }
      archive.setText("\u6E05\u7406\u4E2D\u2026");
      archive.disabled = true;
      const r = await this.plugin.archiveConflictCopies();
      new import_obsidian6.Notice(
        r.removed || r.kept ? `\u5DF2\u6E05\u7406 ${r.removed} \u4E2A\u5B8C\u5168\u91CD\u590D\u7684\u51B2\u7A81\u526F\u672C\uFF1B${r.kept} \u4E2A\u5185\u5BB9\u4E0D\u540C\u6216\u4E3B\u6587\u4EF6\u7F3A\u5931\uFF0C\u5DF2\u4FDD\u7559` : "\u6CA1\u6709\u627E\u5230\u51B2\u7A81\u526F\u672C",
        8e3
      );
      this.close();
    };
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/conflict-resolve-modal.ts
var import_obsidian7 = require("obsidian");
var ConflictResolveModal = class extends import_obsidian7.Modal {
  constructor(plugin, file, text, hunks, conflictPath = "") {
    super(plugin.app);
    this.plugin = plugin;
    this.file = file;
    this.text = text;
    this.hunks = hunks;
    this.choices = hunks.map(() => "both");
    this.conflictPath = conflictPath;
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-conflict-resolve");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: `\u89E3\u51B3\u51B2\u7A81\uFF1A${this.file.path}` });
    el.createEl("p", {
      text: `\u5171 ${this.hunks.length} \u5904\u51B2\u7A81\u3002\u9010\u6BB5\u9009\u62E9\u8981\u4FDD\u7559\u7684\u5185\u5BB9\uFF0C\u70B9\u201C\u5E94\u7528\u201D\u540E\u76F4\u63A5\u6539\u6B63\u6587\u3002`
    });
    const list = el.createDiv({ cls: "cms-conflict-list" });
    this.hunks.forEach((h, i) => {
      var _a2;
      const box = list.createDiv({ cls: "cms-conflict-hunk" });
      const head = box.createDiv({ cls: "cms-conflict-hunk-head" });
      head.createSpan({ cls: "cms-conflict-hunk-no", text: `\u7B2C ${i + 1} \u5904` });
      const btns = head.createDiv({ cls: "cms-conflict-hunk-btns" });
      const mk = (key, text) => {
        const b = btns.createEl("button", { text });
        const paint2 = () => {
          var _a3, _b2;
          (_a3 = btns.querySelectorAll) == null ? void 0 : _a3.call(btns, "button").forEach((x) => {
            var _a4;
            return (_a4 = x.removeClass) == null ? void 0 : _a4.call(x, "is-on");
          });
          (_b2 = b.addClass) == null ? void 0 : _b2.call(b, "is-on");
        };
        b.onclick = () => {
          this.choices[i] = key;
          paint2();
        };
        return b;
      };
      const bOurs = mk("ours", "\u7528\u670D\u52A1\u5668\u90A3\u7248");
      const bTheirs = mk("theirs", "\u7528\u672C\u5730");
      const bBoth = mk("both", "\u4E24\u8FB9\u90FD\u8981");
      (_a2 = bBoth.addClass) == null ? void 0 : _a2.call(bBoth, "is-on");
      const cols = box.createDiv({ cls: "cms-conflict-cols" });
      const side = (title, lines) => {
        const col = cols.createDiv({ cls: "cms-conflict-col" });
        col.createDiv({ cls: "cms-conflict-col-title", text: title });
        const pre = col.createEl("pre", { cls: "cms-conflict-pre" });
        const body = lines.join("\n");
        pre.setText(body.length > 600 ? body.slice(0, 600) + "\n\u2026" : body || "\uFF08\u7A7A\uFF09");
      };
      side("\u670D\u52A1\u5668\u90A3\u7248", h.ours);
      side("\u672C\u5730\u63A8\u4E0A\u53BB\u7684", h.theirs);
    });
    const bar = el.createDiv({ cls: "cms-conflict-actions" });
    const apply = bar.createEl("button", { cls: "mod-cta", text: "\u5E94\u7528" });
    apply.onclick = async () => {
      var _a2;
      apply.setText("\u5E94\u7528\u4E2D\u2026");
      try {
        const nowText = await this.plugin.app.vault.read(this.file);
        if (nowText !== this.text) {
          new import_obsidian7.Notice("\u6587\u4EF6\u5728\u89E3\u51B3\u8FC7\u7A0B\u4E2D\u5DF2\u88AB\u4FEE\u6539\uFF0C\u5DF2\u4E2D\u6B62\uFF1B\u8BF7\u91CD\u65B0\u6253\u5F00\u51B2\u7A81\u89E3\u51B3", 1e4);
          apply.setText("\u5E94\u7528");
          return;
        }
        const lines = this.text.split("\n");
        for (let i = this.hunks.length - 1; i >= 0; i--) {
          const h = this.hunks[i];
          const pick = this.choices[i];
          const repl = pick === "ours" ? h.ours : pick === "theirs" ? h.theirs : [...h.ours, ...h.theirs];
          lines.splice(h.start, h.end - h.start + 1, ...repl);
        }
        await this.plugin.app.vault.modify(this.file, lines.join("\n"));
        const rec = this.plugin.conflict.records.find(
          (c) => this.conflictPath ? c.conflictPath === this.conflictPath : c.path === this.file.path
        );
        let copyDeleted = true;
        if (rec == null ? void 0 : rec.conflictPath) {
          copyDeleted = await this.plugin.deleteConflictCopy(rec, false);
        }
        if (copyDeleted) {
          const usedCopy = this.conflictPath || (rec == null ? void 0 : rec.conflictPath) || "";
          this.plugin.conflict.records = this.plugin.conflict.records.filter((c) => {
            if (usedCopy) return c.conflictPath !== usedCopy;
            return c.path !== this.file.path;
          });
        }
        await this.plugin.persist();
        new import_obsidian7.Notice(
          copyDeleted ? "\u51B2\u7A81\u5DF2\u89E3\u51B3\uFF0C\u8BB0\u5F97\u7B49\u4E0B\u4E00\u6B21\u540C\u6B65\u628A\u7ED3\u679C\u63A8\u4E0A\u53BB" : "\u6B63\u6587\u5DF2\u4FDD\u5B58\uFF0C\u4F46\u526F\u672C\u5220\u9664\u5931\u8D25\uFF0C\u53EF\u5728\u51B2\u7A81\u5217\u8868\u91CC\u91CD\u8BD5",
          copyDeleted ? 4e3 : 1e4
        );
        this.close();
      } catch (e) {
        new import_obsidian7.Notice("\u5E94\u7528\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
        apply.setText("\u5E94\u7528");
      }
    };
    const cancel = bar.createEl("button", { text: "\u53D6\u6D88" });
    cancel.onclick = () => this.close();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/deleted-modal.ts
var import_obsidian8 = require("obsidian");
var DeletedModal = class extends import_obsidian8.Modal {
  constructor(plugin, list) {
    super(plugin.app);
    this.plugin = plugin;
    this.list = list;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u6700\u8FD1\u5220\u9664\u7684\u6587\u4EF6 / \u76EE\u5F55" });
    const files = this.list;
    if (!files.length) {
      el.createEl("p", { text: "\u670D\u52A1\u7AEF\u6CA1\u6709\u8FD8\u5728\u4FDD\u7559\u671F\u5185\u7684\u5220\u9664\u8BB0\u5F55\u3002" });
      return;
    }
    el.createEl("p", { text: "\u6062\u590D\u4F1A\u628A\u670D\u52A1\u7AEF\u4E0A\u7684\u65E7\u7248\u672C\u91CD\u65B0\u8BBE\u4E3A\u5F53\u524D\u7248\u672C\uFF0C\u7136\u540E\u540C\u6B65\u5230\u5404\u8BBE\u5907\uFF1B\u76EE\u5F55\u4F1A\u8FDE\u540C\u91CC\u9762\u7684\u6587\u4EF6\u4E00\u8D77\u6062\u590D\uFF0C\u5305\u62EC\u66F4\u65E9\u5355\u72EC\u5220\u9664\u3001\u4F46\u4ECD\u5728\u4FDD\u7559\u671F\u5185\u7684\u5B50\u9879\u3002" });
    const box = el.createDiv();
    files.forEach((e) => {
      var _a2;
      const row = box.createDiv();
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      row.style.padding = "6px 0";
      row.style.borderBottom = "1px solid var(--background-modifier-border)";
      const restoreCount = Number((_a2 = e.restore_count) != null ? _a2 : 0);
      const label = e.dir ? `${e.path}\uFF08\u76EE\u5F55${restoreCount > 0 ? `\uFF0C\u5C06\u6062\u590D ${restoreCount} \u4E2A\u5B50\u9879` : ""}\uFF09` : e.path;
      const name = row.createEl("span", { text: label });
      name.style.flex = "1";
      name.style.fontSize = "13px";
      const meta = row.createEl("span", {
        text: `${new Date((e.updated || 0) * 1e3).toLocaleString()}\u3000${e.device || ""}`
      });
      meta.style.fontSize = "11px";
      meta.style.color = "var(--text-muted)";
      const btn = row.createEl("button", { text: e.dir ? "\u6062\u590D\u76EE\u5F55" : "\u6062\u590D" });
      btn.onclick = async () => {
        var _a3;
        btn.setText("\u6062\u590D\u4E2D\u2026");
        try {
          if (e.dir) await this.plugin.restoreFolder(e.path);
          else await this.plugin.restoreVersion(e.path, e.hash);
          this.close();
        } catch (err) {
          new import_obsidian8.Notice("\u6062\u590D\u5931\u8D25\uFF1A" + ((_a3 = err == null ? void 0 : err.message) != null ? _a3 : err), 8e3);
          btn.setText(e.dir ? "\u6062\u590D\u76EE\u5F55" : "\u6062\u590D");
        }
      };
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/failed-paths-modal.ts
var import_obsidian9 = require("obsidian");
var FailedPathsModal = class extends import_obsidian9.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u540C\u6B65\u5931\u8D25\u7684\u6587\u4EF6" });
    const paths = Array.from(this.plugin.failures.failedPaths).sort();
    if (!paths.length) {
      el.createEl("p", { text: "\u5F53\u524D\u6CA1\u6709\u5931\u8D25\u8BB0\u5F55\u3002\u5931\u8D25\u7684\u6587\u4EF6\u4F1A\u5728\u4E0B\u6B21\u540C\u6B65\u81EA\u52A8\u91CD\u8BD5\u3002" });
      return;
    }
    el.createEl("p", {
      text: `\u5171 ${paths.length} \u4E2A\u3002\u5931\u8D25\u7684\u6587\u4EF6\u4E0B\u4E00\u8F6E\u4F1A\u81EA\u52A8\u91CD\u8BD5\uFF1B\u5982\u679C\u4E00\u76F4\u5931\u8D25\uFF0C\u5148\u786E\u8BA4\u6587\u4EF6\u662F\u5426\u88AB\u522B\u7684\u7A0B\u5E8F\u5360\u7528\u3001\u662F\u5426\u8D85\u8FC7\u5355\u6587\u4EF6\u4E0A\u9650\u3002`
    });
    const pre = el.createEl("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.style.fontSize = "12px";
    pre.style.maxHeight = "360px";
    pre.style.overflow = "auto";
    pre.setText(paths.join("\n"));
    const btn = el.createEl("button", { text: "\u590D\u5236\u5168\u90E8\u8DEF\u5F84" });
    btn.onclick = async () => {
      const text = paths.join("\n");
      try {
        await navigator.clipboard.writeText(text);
        new import_obsidian9.Notice(`\u5DF2\u590D\u5236 ${paths.length} \u4E2A\u8DEF\u5F84`);
      } catch (e) {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
          new import_obsidian9.Notice(`\u5DF2\u590D\u5236 ${paths.length} \u4E2A\u8DEF\u5F84`);
        } catch (e2) {
          new import_obsidian9.Notice("\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u9009\u4E2D\u4E0A\u9762\u7684\u8DEF\u5F84", 6e3);
        }
      }
    };
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/log-modal.ts
var import_obsidian10 = require("obsidian");
var LogModal = class extends import_obsidian10.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u6700\u8FD1\u540C\u6B65\u8BB0\u5F55" });
    if (!this.plugin.index.logs.length) {
      el.createEl("p", { text: "\u8FD8\u6CA1\u6709\u8BB0\u5F55\u3002" });
      return;
    }
    const lines = this.plugin.index.logs.map((l) => {
      var _a2;
      const t = new Date(l.ts).toLocaleString();
      const mark = l.ok ? "\u2713" : "\u2717";
      return `${t}  ${mark}  rev=${l.rev}  \u4E0A\u4F20${l.push} \u4E0B\u8F7D${l.pull} \u5220\u9664${l.del} \u51B2\u7A81${l.conflict}
    ${(_a2 = l.msg) != null ? _a2 : ""}`;
    });
    const pre = el.createEl("pre");
    pre.style.whiteSpace = "pre-wrap";
    pre.style.fontSize = "12px";
    pre.style.maxHeight = "420px";
    pre.style.overflow = "auto";
    pre.setText(lines.join("\n\n"));
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/device-token-modal.ts
var import_obsidian11 = require("obsidian");
var DeviceTokenModal = class extends import_obsidian11.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.freshToken = "";
    this.plugin = plugin;
  }
  async onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-tokens");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u8BBE\u5907\u4EE4\u724C" });
    el.createEl("p", {
      cls: "cms-token-intro",
      text: "\u6BCF\u53F0\u8BBE\u5907\u4E00\u4E2A\u4EE4\u724C\uFF0C\u4E22\u4E86\u5C31\u89E3\u9664\u90A3\u4E00\u53F0\u3002IP \u662F\u670D\u52A1\u5668\u770B\u5230\u7684\u5730\u5740\uFF1BMAC \u5728 iOS \u548C\u6D4F\u89C8\u5668\u91CC\u62FF\u4E0D\u5230\uFF0C\u7528\u63D2\u4EF6\u751F\u6210\u7684\u8BBE\u5907\u6807\u8BC6\u4EE3\u66FF\u3002"
    });
    el.createEl("p", {
      cls: "cms-token-intro",
      text: "\u7528\u4E3B\u4EE4\u724C\u7684\u8BBE\u5907\u4E5F\u4F1A\u5217\u51FA\u6765\uFF08\u6807\u300C\u4E3B\u4EE4\u724C\u300D\uFF0C\u4E0D\u80FD\u5355\u72EC\u540A\u9500\uFF09\u3002\u60F3\u8BA9\u67D0\u53F0\u8BBE\u5907\u80FD\u88AB\u5355\u72EC\u540A\u9500\uFF0C\u5C31\u7ED9\u5B83\u5EFA\u4E00\u4E2A\u72EC\u7ACB\u4EE4\u724C\u5E76\u5728\u90A3\u53F0\u8BBE\u5907\u4E0A\u66FF\u6362\u3002"
    });
    const box = el.createDiv();
    box.setText("\u8BFB\u53D6\u4E2D\u2026");
    const fmt = (ts) => {
      const n = Number(ts != null ? ts : 0);
      return n > 0 ? new Date(n * 1e3).toLocaleString() : "\u2014";
    };
    const refresh = async () => {
      var _a2;
      box.setText("\u8BFB\u53D6\u4E2D\u2026");
      try {
        const data = await this.plugin.listDevices();
        box.empty();
        const addRevoke = (row, id, name) => {
          const btn = row.createEl("button", { text: "\u89E3\u9664\u6388\u6743" });
          let armed = false;
          btn.onclick = async () => {
            var _a3;
            if (!armed) {
              armed = true;
              btn.setText("\u518D\u70B9\u4E00\u6B21\u786E\u8BA4");
              globalThis.setTimeout(() => {
                if (!armed) return;
                armed = false;
                try {
                  btn.setText("\u89E3\u9664\u6388\u6743");
                } catch (e) {
                }
              }, 5e3);
              return;
            }
            armed = false;
            btn.setText("\u5904\u7406\u4E2D\u2026");
            try {
              await this.plugin.revokeToken(id, name);
              new import_obsidian11.Notice(`\u5DF2\u89E3\u9664\u300C${name}\u300D\u7684\u6388\u6743`);
              await refresh();
            } catch (e) {
              new import_obsidian11.Notice("\u89E3\u9664\u6388\u6743\u5931\u8D25\uFF1A" + ((_a3 = e == null ? void 0 : e.message) != null ? _a3 : e), 8e3);
              btn.setText("\u89E3\u9664\u6388\u6743");
            }
          };
        };
        const active = data.tokens.filter((x) => !x.revoked);
        const history = data.tokens.filter((x) => x.revoked);
        if (data.supportedDevices) {
          const devices = data.devices;
          const used = new Set(devices.map((d) => d.token_id).filter(Boolean));
          const idle = active.filter((x) => !used.has(x.id));
          box.createEl("h4", { text: `\u8BBE\u5907\uFF08${devices.length}\uFF09` });
          if (!devices.length) {
            box.createEl("p", {
              cls: "cms-token-empty",
              text: "\u8FD8\u6CA1\u6709\u8BBE\u5907\u8BB0\u5F55\u3002\u8BBE\u5907\u8FDE\u8FC7\u4E00\u6B21\u670D\u52A1\u5668\u540E\u5C31\u4F1A\u51FA\u73B0\u3002"
            });
          }
          devices.forEach((d) => {
            const row = box.createDiv({ cls: "cms-token-row" });
            const info = row.createDiv({ cls: "cms-token-info" });
            const name = info.createDiv({ cls: "cms-token-name" });
            name.setText(String(d.name || d.token_name || "\u672A\u547D\u540D\u8BBE\u5907"));
            if (d.main) name.createSpan({ cls: "cms-token-tag is-main", text: "\u4E3B\u4EE4\u724C" });
            if (d.device_id && d.device_id === this.plugin.settings.deviceId) {
              name.createSpan({ cls: "cms-token-tag", text: "\u672C\u673A" });
            }
            const meta = info.createDiv({ cls: "cms-token-meta" });
            const dev = d.device_id ? String(d.device_id).slice(0, 12) : "\u2014";
            const plat = d.platform ? `\u3000${d.platform}` : "";
            meta.setText(`IP ${d.ip || "\u2014"}\u3000\u8BBE\u5907 ${dev}${plat}\u3000\u6700\u8FD1 ${fmt(d.last_seen)}`);
            if (d.main) {
              row.createEl("span", { cls: "cms-token-note", text: "\u4E3B\u4EE4\u724C\u4E0D\u53EF\u5355\u72EC\u540A\u9500" });
            } else if (d.token_id) {
              addRevoke(row, String(d.token_id), String(d.token_name || d.name || ""));
            }
          });
          box.createEl("h4", { text: `\u672A\u4F7F\u7528\u7684\u4EE4\u724C\uFF08${idle.length}\uFF09` });
          if (!idle.length) {
            box.createEl("p", { cls: "cms-token-empty", text: "\u6CA1\u6709\u591A\u4F59\u4EE4\u724C\u3002" });
          }
          idle.forEach((x) => {
            var _a3, _b2, _c2, _d2;
            const row = box.createDiv({ cls: "cms-token-row" });
            const info = row.createDiv({ cls: "cms-token-info" });
            const name = info.createDiv({ cls: "cms-token-name" });
            name.setText(String((_a3 = x.name) != null ? _a3 : ""));
            const meta = info.createDiv({ cls: "cms-token-meta" });
            meta.setText(`${(_b2 = x.masked) != null ? _b2 : ""}\u3000\u521B\u5EFA ${fmt(x.created)}\u3000\u53EF\u80FD\u662F\u540C\u4E00\u8BBE\u5907\u7684\u91CD\u590D\u6216\u65E7\u4EE4\u724C`);
            addRevoke(row, String((_c2 = x.id) != null ? _c2 : ""), String((_d2 = x.name) != null ? _d2 : ""));
          });
        } else {
          box.createEl("p", {
            cls: "cms-token-warn",
            text: `\u670D\u52A1\u7AEF ${data.serverVersion || "\u7248\u672C\u672A\u77E5"} \u592A\u65E7\uFF0C\u663E\u793A\u4E0D\u4E86\u4E3B\u4EE4\u724C\u8BBE\u5907\u3002\u5347\u7EA7\u5230 0.11.4 \u540E\uFF0CWindows \u548C\u624B\u673A\u624D\u4F1A\u51FA\u73B0\u5728\u8FD9\u91CC\u3002`
          });
          box.createEl("h4", { text: `\u5DF2\u6388\u6743\u8BBE\u5907\u4EE4\u724C\uFF08${active.length}\uFF09` });
          if (!active.length) {
            box.createEl("p", { cls: "cms-token-empty", text: "\u8FD8\u6CA1\u6709\u8BBE\u5907\u4EE4\u724C\u3002" });
          }
          active.forEach((x) => {
            var _a3, _b2, _c2, _d2, _e;
            const row = box.createDiv({ cls: "cms-token-row" });
            const info = row.createDiv({ cls: "cms-token-info" });
            const name = info.createDiv({ cls: "cms-token-name" });
            name.setText(String((_a3 = x.name) != null ? _a3 : ""));
            if (x.device_id && x.device_id === this.plugin.settings.deviceId) {
              name.createSpan({ cls: "cms-token-tag", text: "\u672C\u673A" });
            }
            const meta = info.createDiv({ cls: "cms-token-meta" });
            const dev = x.device_id ? String(x.device_id).slice(0, 12) : String((_c2 = (_b2 = x.id) != null ? _b2 : x.masked) != null ? _c2 : "\u2014");
            meta.setText(`IP ${x.last_ip || "\u2014"}\u3000\u8BBE\u5907 ${dev}\u3000\u6700\u8FD1 ${fmt(x.last_seen)}`);
            addRevoke(row, String((_d2 = x.id) != null ? _d2 : ""), String((_e = x.name) != null ? _e : ""));
          });
          data.mainDevices.forEach((d) => {
            const row = box.createDiv({ cls: "cms-token-row" });
            const info = row.createDiv({ cls: "cms-token-info" });
            const name = info.createDiv({ cls: "cms-token-name" });
            name.setText(String(d.name || "\u672A\u547D\u540D\u8BBE\u5907"));
            name.createSpan({ cls: "cms-token-tag is-main", text: "\u4E3B\u4EE4\u724C" });
            const meta = info.createDiv({ cls: "cms-token-meta" });
            const dev = d.device_id ? String(d.device_id).slice(0, 12) : "\u2014";
            meta.setText(`IP ${d.ip || "\u2014"}\u3000\u8BBE\u5907 ${dev}\u3000\u6700\u8FD1 ${fmt(d.last_seen)}`);
            row.createEl("span", { cls: "cms-token-note", text: "\u4E0D\u53EF\u5355\u72EC\u540A\u9500" });
          });
        }
        const detail = box.createEl("details", { cls: "cms-token-history" });
        detail.createEl("summary", { text: `\u6388\u6743\u5386\u53F2\uFF08${history.length}\uFF09` });
        if (!history.length) {
          detail.createEl("p", { cls: "cms-token-empty", text: "\u6CA1\u6709\u5DF2\u540A\u9500\u7684\u8BB0\u5F55\u3002" });
        }
        history.forEach((x) => {
          var _a3;
          const row = detail.createDiv({ cls: "cms-token-histrow" });
          row.setText(`${x.name}\u3000${(_a3 = x.masked) != null ? _a3 : ""}\u3000\u521B\u5EFA ${fmt(x.created)}\u3000\u5DF2\u540A\u9500`);
        });
      } catch (e) {
        box.setText("\u8BFB\u4E0D\u5230\u4EE4\u724C\u5217\u8868\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e) + "\uFF08\u5F53\u524D\u8BBE\u5907\u7528\u7684\u662F\u8BBE\u5907\u4EE4\u724C\uFF1F\u7BA1\u7406\u8981\u7528\u4E3B\u4EE4\u724C\uFF09");
      }
    };
    await refresh();
    const bar = el.createDiv({ cls: "cms-token-create" });
    const input = bar.createEl("input", { type: "text" });
    input.placeholder = "\u8BBE\u5907\u540D\uFF0C\u4F8B\u5982 iphone / ipad";
    const create = bar.createEl("button", { text: "\u65B0\u589E" });
    create.onclick = async () => {
      var _a2;
      const name = input.value.trim();
      if (!name) return;
      create.setText("\u521B\u5EFA\u4E2D\u2026");
      try {
        this.freshToken = await this.plugin.createToken(name);
        input.value = "";
        await refresh();
        showFresh();
      } catch (e) {
        new import_obsidian11.Notice("\u521B\u5EFA\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
      }
      create.setText("\u65B0\u589E");
    };
    const freshBox = el.createDiv();
    const showFresh = () => {
      freshBox.empty();
      if (!this.freshToken) return;
      const wrap = freshBox.createDiv();
      wrap.style.marginTop = "12px";
      wrap.style.padding = "8px";
      wrap.style.background = "var(--background-secondary)";
      wrap.createEl("div", { text: "\u65B0\u4EE4\u724C\uFF08\u53EA\u663E\u793A\u8FD9\u4E00\u6B21\uFF0C\u590D\u5236\u5230\u90A3\u53F0\u8BBE\u5907\u7684\u8BBE\u7F6E\u91CC\uFF09\uFF1A" });
      const code = wrap.createEl("code", { text: this.freshToken });
      code.style.display = "block";
      code.style.margin = "6px 0";
      code.style.userSelect = "all";
      const copy = wrap.createEl("button", { text: "\u590D\u5236" });
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(this.freshToken);
          copy.setText("\u5DF2\u590D\u5236");
        } catch (e) {
          new import_obsidian11.Notice("\u590D\u5236\u5931\u8D25\uFF0C\u624B\u52A8\u9009\u4E2D\u5427");
        }
      };
    };
    showFresh();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/settings-tab.ts
var import_obsidian15 = require("obsidian");

// src/ui/update-ready-modal.ts
var import_obsidian12 = require("obsidian");
var UpdateReadyModal = class extends import_obsidian12.Modal {
  constructor(plugin, version) {
    super(plugin.app);
    this.plugin = plugin;
    this.version = version;
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-update");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u66F4\u65B0\u5DF2\u5C31\u7EEA" });
    el.createEl("p", { text: `Cloud Merge Sync \u5DF2\u66F4\u65B0\u81F3 ${this.version}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548\u3002` });
    el.createEl("p", {
      cls: "cms-update-hint",
      text: "\u8BF7\u5B8C\u5168\u9000\u51FA Obsidian\uFF08iPad / iPhone \u53EF\u4ECE\u540E\u53F0\u5212\u6389\uFF09\uFF0C\u518D\u91CD\u65B0\u6253\u5F00\u3002"
    });
    const foot = el.createDiv({ cls: "cms-update-foot" });
    const reload = foot.createEl("button", { text: "\u7ACB\u5373\u91CD\u542F", cls: "mod-cta" });
    reload.onclick = () => {
      var _a2, _b2;
      try {
        const done = (_b2 = (_a2 = this.app.commands) == null ? void 0 : _a2.executeCommandById) == null ? void 0 : _b2.call(_a2, "app:reload");
        if (done !== true) throw new Error("reload command unavailable");
      } catch (e) {
        new import_obsidian12.Notice("\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u81EA\u52A8\u91CD\u542F\uFF0C\u8BF7\u624B\u52A8\u9000\u51FA Obsidian \u540E\u91CD\u65B0\u6253\u5F00", 1e4);
      }
    };
    const ok = foot.createEl("button", { text: "\u7A0D\u540E" });
    ok.onclick = () => this.close();
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/about-modal.ts
var import_obsidian13 = require("obsidian");
var AboutModal = class extends import_obsidian13.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-about");
    const el = this.contentEl;
    el.empty();
    el.createEl("h2", { text: "Cloud Merge Sync" });
    el.createEl("div", { cls: "cms-about-ver", text: `v${this.plugin.runningVersion()}` });
    el.createEl("p", {
      text: "\u8FD9\u4E2A\u63D2\u4EF6\u628A\u7B14\u8BB0\u540C\u6B65\u5230\u81EA\u5EFA\u7684 obsync \u670D\u52A1\u7AEF\u3002\u6539\u52A8\u5148\u4E0A\u4F20\uFF0C\u5408\u5E76\u7531\u670D\u52A1\u7AEF\u5B8C\u6210\uFF0C\u51B2\u7A81\u7684\u4E24\u4EFD\u90FD\u4F1A\u7559\u7740\u3002"
    });
    const ul = el.createEl("ul", { cls: "cms-about-list" });
    for (const item of [
      "Windows / iPad / iPhone \u5171\u7528\u4E00\u5957\u7B14\u8BB0",
      "\u670D\u52A1\u7AEF\u4E09\u65B9\u5408\u5E76\uFF1A\u4E24\u8FB9\u6539\u4E0D\u540C\u884C\u4F1A\u81EA\u52A8\u5408",
      "\u51B2\u7A81\u65F6\u4E3B\u6587\u4EF6\u4FDD\u7559\u670D\u52A1\u7AEF\u5E72\u51C0\u7248\uFF0C\u672C\u5730\u6539\u52A8\u7559\u72EC\u7ACB\u526F\u672C",
      "\u5220\u9664\u4FDD\u62A4\uFF1A\u522B\u5904\u6539\u8FC7\u7684\u6587\u4EF6\u4E0D\u4F1A\u88AB\u8BEF\u5220",
      "\u7248\u672C\u5386\u53F2\u548C\u6700\u8FD1\u5220\u9664\u53EF\u4EE5\u6062\u590D",
      "\u5927\u6587\u4EF6\u5206\u5757\u4E0A\u4F20\uFF0C\u65AD\u4E86\u80FD\u7EED\u4F20"
    ]) {
      ul.createEl("li", { text: item });
    }
    el.createEl("div", { cls: "cms-about-meta", text: "\u4F5C\u8005 Angelaxiaox\u3000MIT License" });
    const foot = el.createDiv({ cls: "cms-about-foot" });
    const gh = foot.createEl("button", { text: "GitHub", cls: "mod-cta" });
    gh.onclick = () => window.open("https://github.com/Angelaxiaox/obsidian-cloud-merge-sync", "_blank");
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/changelog-modal.ts
var import_obsidian14 = require("obsidian");
var ChangelogModal = class extends import_obsidian14.Modal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
  }
  async onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-modal-log");
    const el = this.contentEl;
    el.empty();
    el.addClass("cms-log");
    const cur = this.plugin.runningVersion();
    const rem = this.plugin.updates.latestRemote;
    const head = el.createDiv({ cls: "cms-log-head" });
    const headText = head.createDiv({ cls: "cms-log-headtext" });
    const headRow = headText.createDiv({ cls: "cms-log-headrow" });
    headRow.createDiv({ cls: "cms-log-title", text: "\u66F4\u65B0\u65E5\u5FD7" });
    headRow.createDiv({ cls: "cms-log-ver", text: "v" + cur });
    const meta = headText.createDiv({ cls: "cms-log-meta" });
    if (rem.version) {
      const newer = isNewerVersion(rem.version, cur);
      meta.createSpan({ cls: "cms-log-chip" + (newer ? " is-new" : ""), text: newer ? `\u53EF\u66F4\u65B0\u81F3 v${rem.version}` : "\u5DF2\u662F\u6700\u65B0" });
      if (rem.checkedAt) meta.createSpan({ cls: "cms-log-hint", text: new Date(rem.checkedAt).toLocaleString() + " \u68C0\u67E5" });
    } else {
      meta.createSpan({ cls: "cms-log-chip", text: "\u672A\u68C0\u67E5\u66F4\u65B0" });
      meta.createSpan({ cls: "cms-log-hint", text: "\u53EF\u5728\u8BBE\u7F6E\u9875\u70B9\u201C\u68C0\u67E5\u66F4\u65B0\u201D" });
    }
    const list = el.createDiv({ cls: "cms-log-list" });
    const draw = (e) => {
      var _a2;
      const box = list.createEl("section", { cls: "cms-log-entry" });
      if (e.version === cur) box.addClass("is-current");
      const h = box.createDiv({ cls: "cms-log-entry-head" });
      h.createSpan({ cls: "cms-log-tag", text: "v" + e.version });
      if (e.date) h.createSpan({ cls: "cms-log-date", text: e.date });
      if (e.version === cur) h.createSpan({ cls: "cms-log-badge", text: "\u5F53\u524D" });
      else if (isNewerVersion(e.version, cur)) h.createSpan({ cls: "cms-log-badge is-new", text: "\u65B0\u7248" });
      const ul = box.createEl("ul", { cls: "cms-log-items" });
      for (const it of e.items) ul.createEl("li", { text: it });
      if ((_a2 = e.fixes) == null ? void 0 : _a2.length) {
        box.createDiv({ cls: "cms-log-sub", text: "\u4FEE\u590D" });
        const fu = box.createEl("ul", { cls: "cms-log-items is-fix" });
        for (const it of e.fixes) fu.createEl("li", { text: it });
      }
    };
    const all = this.plugin.changelogEntries();
    for (const e of all) draw(e);
    list.scrollTop = 0;
  }
  onClose() {
    this.contentEl.empty();
  }
};

// src/ui/settings-tab.ts
var SyncSettingTab = class extends import_obsidian15.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("cms-settings");
    if (this.plugin.gateReason()) {
      const why = this.plugin.gateReason() === "epoch" ? "\u670D\u52A1\u5668\u4ED3\u5E93\u88AB\u91CD\u5EFA\uFF08\u6362\u5E93\uFF09" : this.plugin.gateReason() === "rollback" ? "\u670D\u52A1\u5668\u7248\u672C\u56DE\u9000" : "\u79BB\u7EBF\u8FC7\u4E45\uFF0C\u90E8\u5206\u5220\u9664\u8BB0\u5F55\u5DF2\u8FC7\u671F";
      new import_obsidian15.Setting(containerEl).setName("\u26A0\uFE0F \u540C\u6B65\u4FDD\u62A4\u4E2D").setDesc(
        `${why}\u3002\u786E\u8BA4\u524D\u4E0D\u4F1A\u63A8\u9001\u6216\u5220\u9664\u3002\u786E\u8BA4\u540E\u6309\u670D\u52A1\u7AEF\u6E05\u5355\u91CD\u5EFA\u57FA\u7EBF\uFF08\u540C\u5185\u5BB9\u4E0D\u91CD\u4E0B\uFF09\uFF1B\u672C\u5730\u6709\u800C\u4E91\u7AEF\u6CA1\u6709\u7684\u6587\u4EF6\u4F1A\u8BA9\u4F60\u9009\u62E9\u7559\u672C\u5730 / \u6392\u9664 / \u4E0A\u4F20\uFF0C\u4E0D\u4F1A\u9759\u9ED8\u63A8\u56DE\u4E91\u7AEF\u3002`
      ).addButton(
        (b) => b.setButtonText("\u786E\u8BA4\u5E76\u91CD\u5EFA\u540C\u6B65\u57FA\u7EBF").setWarning().onClick(async () => {
          await this.plugin.confirmRebuildBaseline();
          this.display();
        })
      );
    }
    document.body.classList.add("cms-settings-open");
    let serverInput = null;
    let tokenInput = null;
    new import_obsidian15.Setting(containerEl).setName("\u4E00\u952E\u914D\u5BF9").setDesc("\u7C98\u8D34\u670D\u52A1\u5668\u7ED9\u7684\u914D\u5BF9\u4E32\uFF0C\u683C\u5F0F \u5730\u5740#\u4EE4\u724C\u3002\u7C98\u5B8C\u81EA\u52A8\u586B\u597D\u4E0B\u9762\u4E24\u9879").addText(
      (t) => t.setPlaceholder("https://sync.example.com/obsync#\u4EE4\u724C").onChange(async (v) => {
        const s = v.trim();
        const i = s.indexOf("#");
        if (i <= 0) return;
        this.plugin.settings.serverUrl = s.slice(0, i).replace(/\/+$/, "");
        this.plugin.settings.token = s.slice(i + 1).trim();
        await this.plugin.persist();
        this.plugin.refreshConnectionSettings();
        serverInput == null ? void 0 : serverInput.setValue(this.plugin.settings.serverUrl);
        tokenInput == null ? void 0 : tokenInput.setValue(this.plugin.settings.token);
        new import_obsidian15.Notice("\u914D\u5BF9\u4FE1\u606F\u5DF2\u586B\u5165\uFF0C\u70B9\u300C\u7ACB\u5373\u540C\u6B65\u300D\u5F00\u59CB\u540C\u6B65");
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u670D\u52A1\u5668\u5730\u5740").setDesc("\u4F8B\u5982 https://sync.example.com \uFF0C\u4E0D\u5E26\u7ED3\u5C3E\u659C\u6760").addText((t) => {
      serverInput = t;
      t.setValue(this.plugin.settings.serverUrl).onChange(async (v) => {
        this.plugin.settings.serverUrl = v.trim();
        await this.plugin.persist();
        this.plugin.refreshConnectionSettings();
      });
    }).addButton(
      (b) => b.setButtonText("\u6D4B\u8BD5\u8FDE\u63A5").onClick(async () => {
        b.setButtonText("\u6D4B\u8BD5\u4E2D\u2026");
        const msg = await this.plugin.testConnection();
        new import_obsidian15.Notice(msg, 6e3);
        b.setButtonText("\u6D4B\u8BD5\u8FDE\u63A5");
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u8BBF\u95EE\u4EE4\u724C").setDesc("\u4E0E\u670D\u52A1\u7AEF -token \u53C2\u6570\u4E00\u81F4\uFF1B\u7559\u7A7A\u8868\u793A\u670D\u52A1\u7AEF\u672A\u5F00\u542F\u6821\u9A8C").addText((t) => {
      tokenInput = t;
      t.setValue(this.plugin.settings.token).onChange(async (v) => {
        this.plugin.settings.token = v.trim();
        await this.plugin.persist();
        this.plugin.refreshConnectionSettings();
      });
    });
    new import_obsidian15.Setting(containerEl).setName("\u4ED3\u5E93 ID").setDesc("\u540C\u4E00\u4E2A vault \u7684\u6240\u6709\u8BBE\u5907\u5FC5\u987B\u586B\u4E00\u6837\u7684\u503C").addText(
      (t) => t.setValue(this.plugin.settings.vaultId).onChange(async (v) => {
        this.plugin.settings.vaultId = v.trim() || "main";
        await this.plugin.persist();
        this.plugin.refreshConnectionSettings();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u8BBE\u5907\u540D").setDesc("\u51B2\u7A81\u526F\u672C\u4F1A\u5E26\u4E0A\u8FD9\u4E2A\u540D\u5B57\uFF0C\u65B9\u4FBF\u8BA4\u9886").addText(
      (t) => t.setValue(this.plugin.settings.deviceName).onChange(async (v) => {
        this.plugin.settings.deviceName = v.trim() || "device";
        await this.plugin.persist();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u81EA\u52A8\u68C0\u67E5\u95F4\u9694\uFF08\u4EC5\u589E\u91CF\uFF09").setDesc("\u5206\u949F\u3002\u5FC3\u8DF3\u53EA\u62C9\u670D\u52A1\u7AEF\u589E\u91CF\uFF0B\u63A8\u672C\u5730\u6539\u52A8\u961F\u5217\uFF0C\u4E0D\u626B\u5168\u5E93\uFF1B\u6574\u5E93\u6838\u5BF9\u7531\u4E0B\u9762\u7684\u300C\u6BCF\u65E5\u5168\u91CF\u5BF9\u8D26\u300D\u8D1F\u8D23\u30020 \u8868\u793A\u53EA\u5728\u542F\u52A8\u548C\u624B\u52A8\u89E6\u53D1").addDropdown((d) => {
      const cur = this.plugin.settings.autoSyncMinutes;
      const opts = Array.from(/* @__PURE__ */ new Set([0, 5, 15, 30, 60, 120, 360, cur])).sort((a, b) => a - b);
      const label = (n) => n === 0 ? "\u53EA\u5728\u542F\u52A8\u548C\u624B\u52A8" : n < 60 ? `${n} \u5206\u949F` : `${n / 60} \u5C0F\u65F6`;
      for (const n of opts) d.addOption(String(n), label(n));
      d.setValue(String(cur)).onChange(async (v) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) return;
        this.plugin.settings.autoSyncMinutes = n;
        await this.plugin.persist();
        this.plugin.restartTimer();
      });
    });
    new import_obsidian15.Setting(containerEl).setName("\u6BCF\u65E5\u5168\u91CF\u5BF9\u8D26").setDesc("\u9694\u591A\u4E45\u505A\u4E00\u6B21\u6574\u5E93\u6838\u5BF9\uFF08\u626B\u63CF\u672C\u5730\uFF0B\u670D\u52A1\u7AEF\u6E05\u5355\u5BF9\u6BD4\uFF09\u3002\u5230\u671F\u540E\u5728\u6D3B\u8DC3\u65F6\u81EA\u52A8\u6267\u884C\uFF0C\u4E5F\u53EF\u968F\u65F6\u624B\u52A8\u300C\u5168\u91CF\u5BF9\u8D26\u300D").addDropdown(
      (d) => {
        var _a;
        return d.addOption("12", "\u6BCF 12 \u5C0F\u65F6").addOption("24", "\u6BCF 24 \u5C0F\u65F6").addOption("48", "\u6BCF 48 \u5C0F\u65F6").addOption("168", "\u6BCF 7 \u5929").setValue(String((_a = this.plugin.settings.fullReconcileHours) != null ? _a : 24)).onChange(async (v) => {
          const n = Number(v);
          if (!Number.isFinite(n) || n <= 0) return;
          this.plugin.settings.fullReconcileHours = n;
          await this.plugin.persist();
        });
      }
    );
    new import_obsidian15.Setting(containerEl).setName("\u8C03\u5EA6\u6A21\u5F0F").setDesc("\u534A\u4E3B\u52A8\uFF1D\u5FC3\u8DF3\u53EA\u8DD1\u589E\u91CF\uFF08\u63A8\u8350\uFF0C\u7701\u7535\u7701\u6D41\u91CF\uFF09\uFF1B\u65E7\u7248\u517C\u5BB9\uFF1D\u56DE\u5230\u6BCF\u6B21\u5B9A\u65F6\u90FD\u5168\u5E93\u626B\u63CF\u7684\u65E7\u884C\u4E3A\uFF0C\u4EC5\u7528\u4E8E\u6392\u67E5\u95EE\u9898").addDropdown(
      (d) => {
        var _a;
        return d.addOption("semi-active", "\u534A\u4E3B\u52A8\uFF08\u63A8\u8350\uFF09").addOption("legacy", "\u65E7\u7248\u517C\u5BB9\uFF08\u5B9A\u65F6\u5168\u91CF\uFF09").setValue((_a = this.plugin.settings.schedulerMode) != null ? _a : "semi-active").onChange(async (v) => {
          this.plugin.settings.schedulerMode = v === "legacy" ? "legacy" : "semi-active";
          await this.plugin.persist();
          this.plugin.restartTimer();
        });
      }
    );
    new import_obsidian15.Setting(containerEl).setName("\u5207\u56DE\u7A97\u53E3\u5C31\u540C\u6B65").setDesc("\u6253\u5F00 Obsidian \u6216\u5207\u56DE\u524D\u53F0\u65F6\u7ACB\u523B\u540C\u6B65\u4E00\u6B21\uFF0C\u89C2\u611F\u63A5\u8FD1\u5B9E\u65F6").addToggle(
      (t) => t.setValue(this.plugin.settings.syncOnFocus).onChange(async (v) => {
        this.plugin.settings.syncOnFocus = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u7F16\u8F91\u540E\u81EA\u52A8\u540C\u6B65").setDesc("\u505C\u7B14 4 \u79D2\u540E\u53EA\u628A\u6539\u8FC7\u7684\u6587\u4EF6\u63A8\u4E0A\u53BB\uFF1B\u4E0D\u626B\u5168\u5E93\uFF0C\u624B\u673A\u4E0A\u4E5F\u8F7B").addToggle(
      (t) => t.setValue(this.plugin.settings.syncOnEdit).onChange(async (v) => {
        this.plugin.settings.syncOnEdit = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u8FD1\u5B9E\u65F6\u76D1\u542C").setDesc("\u7528 25 \u79D2\u957F\u8F6E\u8BE2\u76EF\u7740\u670D\u52A1\u7AEF rev\uFF0C\u522B\u7684\u8BBE\u5907\u4E00\u6539\u5C31\u5C3D\u5FEB\u62C9\uFF1B\u5173\u6389\u5C31\u53EA\u9760\u5B9A\u65F6\u540C\u6B65").addToggle(
      (t) => t.setValue(this.plugin.settings.realtime).onChange(async (v) => {
        this.plugin.settings.realtime = v;
        await this.plugin.persist();
        this.plugin.startWatch();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u51B2\u7A81\u9ED8\u8BA4\u5904\u7406").setDesc(
      "manual=\u5F39\u7A97\u9010\u6BB5\u9009\uFF1Blocal=\u4FDD\u7559\u672C\u673A\u7248\u672C\uFF1Bremote=\u4FDD\u7559\u670D\u52A1\u7AEF\u7248\u672C\uFF08\u5408\u5E76\u524D\u7684\u5E72\u51C0\u7248\u672C\uFF0C\u4E0D\u5E26\u51B2\u7A81\u6807\u8BB0\uFF09\uFF1Bnewer=\u6309\u6700\u540E\u4FEE\u6539\u65F6\u95F4"
    ).addDropdown(
      (d) => {
        var _a;
        return d.addOption("manual", "\u6BCF\u6B21\u8BE2\u95EE").addOption("local", "\u4FDD\u7559\u672C\u673A\u7248\u672C").addOption("remote", "\u4FDD\u7559\u670D\u52A1\u7AEF\u7248\u672C\uFF08\u5E72\u51C0\u7248\uFF09").addOption("newer", "\u4FDD\u7559\u8F83\u65B0\u7684\u7248\u672C").setValue((_a = this.plugin.settings.conflictPolicy) != null ? _a : "manual").onChange(async (v) => {
          this.plugin.settings.conflictPolicy = v;
          await this.plugin.persist();
        });
      }
    );
    new import_obsidian15.Setting(containerEl).setName("\u6682\u505C\u81EA\u52A8\u540C\u6B65").setDesc("\u6682\u505C\u540E\u5B9A\u65F6\u540C\u6B65\u548C\u5B9E\u65F6\u76D1\u542C\u90FD\u505C\uFF0C\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528").addToggle(
      (t) => t.setValue(this.plugin.settings.paused).onChange(async (v) => {
        this.plugin.settings.paused = v;
        await this.plugin.persist();
        this.plugin.startWatch();
        this.plugin.restartTimer();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u5355\u6587\u4EF6\u4E0A\u9650\uFF08MB\uFF09").setDesc("\u8D85\u8FC7\u5C31\u8DF3\u8FC7\u5E76\u63D0\u793A\uFF1B\u624B\u673A\u7AEF \u22654MB \u7684\u6587\u4EF6\u4F1A\u6574\u4EFD\u8BFB\u5165\u5185\u5B58\uFF0C\u5EFA\u8BAE\u4E0D\u8D85\u8FC7 30MB\uFF1B0 \u8868\u793A\u4E0D\u9650\u5236").addText(
      (t) => {
        var _a;
        return t.setValue(String((_a = this.plugin.settings.maxFileMB) != null ? _a : 50)).onChange(async (v) => {
          const n = Number(v);
          this.plugin.settings.maxFileMB = Number.isFinite(n) && n >= 0 ? n : 50;
          await this.plugin.persist();
        });
      }
    );
    new import_obsidian15.Setting(containerEl).setName("\u65AD\u7EBF\u81EA\u52A8\u7EED\u4F20").setDesc("\u7F51\u7EDC\u4E2D\u65AD\u540E\u81EA\u52A8\u91CD\u8BD5\u5E76\u63A5\u7740\u4F20\uFF0C\u5DF2\u5B8C\u6210\u7684\u6587\u4EF6\u4E0D\u4F1A\u91CD\u4F20\uFF08\u6700\u591A\u91CD\u8BD5 8 \u6B21\uFF09").addToggle(
      (t) => t.setValue(this.plugin.settings.autoRetry).onChange(async (v) => {
        this.plugin.settings.autoRetry = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u5141\u8BB8\u6279\u91CF\u5220\u9664\uFF08\u5371\u9669\uFF09").setDesc(
      "\u9ED8\u8BA4\u5173\u95ED\u3002\u5173\u95ED\u65F6\uFF0C\u5982\u679C\u672C\u5730\u626B\u63CF\u5230\u7684\u6587\u4EF6\u6570\u9AA4\u964D\u3001\u4E00\u6B21\u8981\u5220\u5927\u91CF\u4E91\u7AEF\u6587\u4EF6\u6216\u76EE\u5F55\uFF0C\u63D2\u4EF6\u4F1A\u4E2D\u6B62\u5E76\u63D0\u793A\uFF1B\u53EA\u6709\u786E\u8BA4\u8981\u5728\u4E91\u7AEF\u6279\u91CF\u5220\u9664\u65F6\u624D\u4E34\u65F6\u6253\u5F00\u3002"
    ).addToggle(
      (t) => t.setValue(Boolean(this.plugin.settings.allowBulkDelete)).onChange(async (v) => {
        this.plugin.settings.allowBulkDelete = v;
        await this.plugin.persist();
      })
    );
    let modeDrop = null;
    new import_obsidian15.Setting(containerEl).setName("\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0").setDesc("\u542F\u52A8\u540E\u67E5\u4E00\u6B21\uFF0C\u4E4B\u540E\u6BCF 6 \u5C0F\u65F6\u67E5\u4E00\u6B21\uFF1B\u5173\u6389\u5C31\u5B8C\u5168\u4E0D\u8054\u7F51\u95EE\u7248\u672C").addToggle(
      (t) => t.setValue(this.plugin.updateMode() !== "off").onChange(async (v) => {
        var _a;
        const cur = this.plugin.updateMode();
        this.plugin.settings.updateMode = v ? cur === "notify" ? "notify" : "auto" : "off";
        this.plugin.settings.autoUpdate = v;
        await this.plugin.persist();
        (_a = modeDrop == null ? void 0 : modeDrop.setDisabled) == null ? void 0 : _a.call(modeDrop, !v);
        if (v) void this.plugin.checkUpdate(true);
      })
    );
    new import_obsidian15.Setting(containerEl).setName("\u53D1\u73B0\u65B0\u7248\u672C\u540E").setDesc("\u81EA\u52A8\u4E0B\u8F7D\u53EA\u5199\u6587\u4EF6\uFF0C\u4E0D\u4F1A\u91CD\u8F7D\u63D2\u4EF6\uFF1B\u4E0B\u5B8C\u91CD\u542F Obsidian \u751F\u6548").addDropdown((d) => {
      modeDrop = d;
      d.addOption("auto", "\u81EA\u52A8\u4E0B\u8F7D").addOption("notify", "\u53EA\u63D0\u793A\uFF0C\u4E0D\u4E0B\u8F7D").setValue(this.plugin.updateMode() === "notify" ? "notify" : "auto").setDisabled(this.plugin.updateMode() === "off").onChange(async (v) => {
        this.plugin.settings.updateMode = v;
        this.plugin.settings.autoUpdate = true;
        await this.plugin.persist();
      });
    });
    new import_obsidian15.Setting(containerEl).setName("\u4E0D\u540C\u6B65\u7684\u76EE\u5F55 / \u6587\u4EF6").setDesc("\u8FD9\u4E9B\u5185\u5BB9\u4E0D\u4F1A\u4E0A\u4F20\u4E5F\u4E0D\u4F1A\u4E0B\u8F7D\u3002\u586B\u76EE\u5F55\u4F1A\u8DF3\u8FC7\u6574\u68F5\u5B50\u6811\uFF0C\u4E5F\u53EF\u4EE5\u53F3\u952E\u6587\u4EF6\u9009\u300C\u4E91\u540C\u6B65\uFF1A\u4E0D\u540C\u6B65\u8FD9\u4E2A\u300D");
    const excludeTip = containerEl.createEl("p", { cls: "cms-exclude-tip" });
    excludeTip.setText(
      "\u9ED8\u8BA4\u4E0D\u540C\u6B65 .obsidian\uFF08Obsidian \u7684\u914D\u7F6E\u548C\u5DF2\u88C5\u63D2\u4EF6\uFF09\u3001.trash\uFF08\u56DE\u6536\u7AD9\uFF09\u3001node_modules\uFF08\u4EE3\u7801\u4F9D\u8D56\uFF09\u3002\u8DEF\u5F84\u6309\u4ED3\u5E93\u6839\u76EE\u5F55\u5199\uFF0C\u586B\u76EE\u5F55\u4F1A\u8FDE\u540C\u5B50\u76EE\u5F55\u4E00\u8D77\u8DF3\u8FC7\u3002"
    );
    const listBox = containerEl.createDiv();
    listBox.style.marginBottom = "18px";
    const renderExcludes = () => {
      listBox.empty();
      const list = this.plugin.getExcludeList();
      if (!list.length) {
        const empty = listBox.createEl("p", { text: "\uFF08\u8FD8\u6CA1\u6709\u6392\u9664\u9879\uFF09" });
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
        const del = row.createEl("button", { text: "\u79FB\u9664" });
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
      input.placeholder = "\u76EE\u5F55\u6216\u6587\u4EF6\u8DEF\u5F84\uFF0C\u4F8B\u5982 \u9644\u4EF6/\u5F85\u6574\u7406";
      input.style.flex = "1";
      const add = addRow.createEl("button", { text: "\u6DFB\u52A0" });
      const doAdd = async () => {
        const v = input.value.trim();
        if (!v) return;
        await this.plugin.setExcludeList([...this.plugin.getExcludeList(), v]);
        renderExcludes();
      };
      add.onclick = doAdd;
      input.onkeydown = (ev) => {
        if (ev.key === "Enter") void doAdd();
      };
    };
    renderExcludes();
    new import_obsidian15.Setting(containerEl).setName("\u8BBE\u5907\u4EE4\u724C").setDesc("\u6BCF\u53F0\u8BBE\u5907\u5355\u72EC\u4E00\u4E2A\u4EE4\u724C\uFF1A\u4E22\u4E86\u54EA\u53F0\u5C31\u540A\u9500\u54EA\u4E2A\uFF0C\u4E0D\u7528\u5168\u5BB6\u6362\u4EE4\u724C\uFF08\u7BA1\u7406\u9700\u8981\u4E3B\u4EE4\u724C\uFF09").addButton((b) => b.setButtonText("\u7BA1\u7406").onClick(() => this.plugin.showTokens()));
    new import_obsidian15.Setting(containerEl).setName("\u540C\u6B65\u5217\u8868").setDesc("\u5728\u5DE6\u4FA7\u680F\uFF08\u4E0E\u6587\u4EF6\u5217\u8868\u540C\u533A\uFF09\u5C55\u5F00\u5F85\u540C\u6B65 / \u5DF2\u540C\u6B65\u5217\u8868\uFF1B\u4E5F\u53EF\u4EE5\u70B9\u4E1D\u5E26\u540C\u6B65\u6309\u94AE\u6216\u5E95\u680F\u540C\u6B65\u72B6\u6001\u5C55\u5F00 / \u6536\u8D77").addButton((b) => b.setButtonText("\u5C55\u5F00 / \u6536\u8D77").onClick(() => void this.plugin.toggleSyncListPanel()));
    new import_obsidian15.Setting(containerEl).setName("\u624B\u52A8\u540C\u6B65").setDesc("\u7ACB\u5373\u540C\u6B65\uFF1D\u589E\u91CF\uFF08\u63A8\u6539\u52A8\u961F\u5217\uFF0B\u62C9\u670D\u52A1\u7AEF\u589E\u91CF\uFF0C\u79D2\u7EA7\uFF09\uFF1B\u5168\u91CF\u5BF9\u8D26\uFF1D\u626B\u63CF\u6574\u4E2A\u4ED3\u5E93\u6838\u5BF9\uFF0C\u8017\u65F6\u957F\uFF0C\u6309\u9700\u4F7F\u7528").addButton((b) => b.setButtonText("\u7ACB\u5373\u540C\u6B65").setCta().onClick(() => this.plugin.sync(false, true, false, "manual"))).addButton((b) => b.setButtonText("\u5168\u91CF\u5BF9\u8D26").onClick(() => this.plugin.sync(true, false, false, "manual-full")));
    const run = this.plugin.runningVersion();
    const pendingRestart = this.plugin.installedVersion() !== run;
    const versionSetting = new import_obsidian15.Setting(containerEl).setName(`\u8FD0\u884C\u7248\u672C v${run}`).setDesc(this.versionDescription(run)).addButton(
      (b) => b.setButtonText(pendingRestart ? "\u91CD\u542F\u540E\u751F\u6548" : "\u68C0\u67E5\u66F4\u65B0").onClick(async () => {
        const pending = this.plugin.installedVersion();
        if (pending !== this.plugin.runningVersion()) {
          new UpdateReadyModal(this.plugin, pending).open();
          return;
        }
        b.setButtonText("\u68C0\u67E5\u4E2D\u2026");
        const loading = new import_obsidian15.Notice("\u6B63\u5728\u68C0\u67E5\u66F4\u65B0\u2026", 0);
        try {
          await this.plugin.checkUpdate(false, true);
        } finally {
          loading.hide();
          const stillPending = this.plugin.installedVersion() !== this.plugin.runningVersion();
          b.setButtonText(stillPending ? "\u91CD\u542F\u540E\u751F\u6548" : "\u68C0\u67E5\u66F4\u65B0");
          versionSetting.setDesc(this.versionDescription(run));
        }
      })
    ).addButton((b) => b.setButtonText("\u66F4\u65B0\u65E5\u5FD7").onClick(() => new ChangelogModal(this.plugin).open()));
    new import_obsidian15.Setting(containerEl).setName("\u5173\u4E8E").setDesc("\u9879\u76EE\u4ECB\u7ECD\u3001\u7248\u672C\u548C GitHub").addButton((b) => b.setButtonText("\u67E5\u770B").onClick(() => new AboutModal(this.plugin).open()));
  }
  hide() {
    document.body.classList.remove("cms-settings-open");
    super.hide();
  }
  /** 设置页里的版本文案；检查更新后只刷新这一行，不重建整页 */
  versionDescription(run) {
    const inst = this.plugin.installedVersion();
    const rem = this.plugin.updates.latestRemote;
    return (inst !== run ? `\u5DF2\u5B89\u88C5 v${inst}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548\uFF1B` : "") + (rem.version ? isNewerVersion(rem.version, inst) ? `\u53D1\u73B0\u65B0\u7248\u672C v${rem.version}\uFF0C\u53EF\u4EE5\u66F4\u65B0` + (rem.checkedAt ? `\uFF08${new Date(rem.checkedAt).toLocaleTimeString()} \u68C0\u67E5\uFF09` : "") : "\u5DF2\u662F\u6700\u65B0" : "\u8FD8\u6CA1\u68C0\u67E5\u8FC7\u66F4\u65B0");
  }
};

// src/ui/sync-list-view.ts
var import_obsidian16 = require("obsidian");
var SYNC_LIST_VIEW_TYPE = "cms-sync-list";
function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}
function formatSyncListTime(ts, now = Date.now()) {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return "\u2014";
  const d = new Date(ts);
  const n = new Date(now);
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (sameDay) return hm;
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}
function formatSyncListSize(n) {
  if (!n || n <= 0) return "";
  if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
  if (n >= 1024) return Math.round(n / 1024) + "KB";
  return Math.round(n) + "B";
}
function setRingPercent(ring, percent) {
  var _a, _b;
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  try {
    (_b = (_a = ring == null ? void 0 : ring.style) == null ? void 0 : _a.setProperty) == null ? void 0 : _b.call(_a, "--cms-file-progress", `${pct}%`);
  } catch (e) {
  }
}
function appendFileProgress(parent, progress) {
  var _a, _b, _c;
  const wrap = parent.createEl("span", { cls: "cms-sync-fileprog" + (progress.action === "upload" ? " is-upload" : " is-download") });
  if (!(progress.total > 0)) (_a = wrap.addClass) == null ? void 0 : _a.call(wrap, "is-indeterminate");
  const ring = wrap.createEl("span", { cls: "cms-sync-fileprog-ring" });
  setRingPercent(ring, progress.percent);
  const pct = wrap.createEl("span", { cls: "cms-sync-fileprog-pct", text: `${progress.percent}%` });
  (_b = wrap.setAttribute) == null ? void 0 : _b.call(wrap, "aria-label", `${progress.action === "upload" ? "\u4E0A\u4F20" : "\u4E0B\u8F7D"}\u8FDB\u5EA6 ${progress.percent}%`);
  (_c = wrap.setAttribute) == null ? void 0 : _c.call(wrap, "title", `${progress.action === "upload" ? "\u6B63\u5728\u4E0A\u4F20" : "\u6B63\u5728\u4E0B\u8F7D"} ${progress.percent}%`);
  return wrap;
}
var PAGE_SYNCED = 100;
var PAGE_PENDING = 200;
var SyncListView = class extends import_obsidian16.ItemView {
  constructor(leaf, host) {
    super(leaf);
    this.unsub = null;
    this.renderTimer = null;
    this.searchTimer = null;
    this.activeTab = "pending";
    this.query = "";
    this.syncedLimit = PAGE_SYNCED;
    this.pendingLimit = PAGE_PENDING;
    this.pendingHasMore = false;
    this.syncedHasMore = false;
    this.lastAutoRemoteAt = 0;
    this.root = null;
    this.pillEl = null;
    this.summaryEl = null;
    this.progressEl = null;
    this.actionsEl = null;
    this.syncBtn = null;
    this.conflictBtn = null;
    this.failedBtn = null;
    this.tabPending = null;
    this.tabSynced = null;
    this.searchInput = null;
    this.clearBtn = null;
    this.hintEl = null;
    this.listEl = null;
    this.footEl = null;
    this.footText = null;
    this.host = host;
  }
  getViewType() {
    return SYNC_LIST_VIEW_TYPE;
  }
  getDisplayText() {
    return "\u540C\u6B65\u5217\u8868";
  }
  getIcon() {
    return "refresh-cw";
  }
  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass("cms-sync-panel");
    this.buildSkeleton(el);
    this.unsub = this.host.onSyncListChanged(() => this.scheduleRender());
    this.render();
    this.maybeAutoRemote();
  }
  async onClose() {
    var _a, _b, _c;
    try {
      (_a = this.unsub) == null ? void 0 : _a.call(this);
    } catch (e) {
    }
    this.unsub = null;
    if (this.renderTimer !== null) {
      globalThis.clearTimeout(this.renderTimer);
      this.renderTimer = null;
    }
    if (this.searchTimer !== null) {
      globalThis.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    try {
      this.contentEl.empty();
    } catch (e) {
    }
    try {
      (_c = (_b = this.host).scheduleSyncListLeafRestore) == null ? void 0 : _c.call(_b);
    } catch (e) {
    }
  }
  buildSkeleton(root) {
    var _a;
    this.root = root;
    const head = root.createDiv({ cls: "cms-sync-head" });
    const headRow = head.createDiv({ cls: "cms-sync-headrow" });
    this.summaryEl = headRow.createDiv({ cls: "cms-sync-summary" });
    this.pillEl = headRow.createEl("span", { cls: "cms-sync-pill" });
    const actions = head.createDiv({ cls: "cms-sync-actions" });
    this.actionsEl = actions;
    this.progressEl = actions.createDiv({ cls: "cms-sync-progress" });
    this.syncBtn = actions.createEl("button", { cls: "cms-sync-now mod-cta", text: "\u7ACB\u5373\u540C\u6B65" });
    this.syncBtn.onclick = () => {
      if (this.host.getSyncListMeta().syncing) return;
      void this.host.sync(false, true, false, "manual");
    };
    this.conflictBtn = actions.createEl("button", { cls: "cms-sync-conflict", text: "\u51B2\u7A81" });
    this.conflictBtn.onclick = () => this.host.showConflicts();
    this.failedBtn = actions.createEl("button", { cls: "cms-sync-failed", text: "\u5931\u8D25" });
    this.failedBtn.onclick = () => this.host.showFailedFiles();
    const tabs = root.createDiv({ cls: "cms-sync-tabs" });
    this.tabPending = tabs.createEl("button", { cls: "cms-sync-tab", text: "\u5F85\u540C\u6B65" });
    this.tabSynced = tabs.createEl("button", { cls: "cms-sync-tab", text: "\u5DF2\u540C\u6B65" });
    this.tabPending.onclick = () => this.setTab("pending");
    this.tabSynced.onclick = () => this.setTab("synced");
    const searchRow = root.createDiv({ cls: "cms-sync-searchrow" });
    const input = searchRow.createEl("input", { cls: "cms-sync-search", type: "search" });
    input.placeholder = "\u641C\u7D22\u6587\u4EF6\u2026";
    (_a = input.setAttribute) == null ? void 0 : _a.call(input, "aria-label", "\u641C\u7D22\u540C\u6B65\u6587\u4EF6");
    input.oninput = () => {
      if (this.searchTimer !== null) globalThis.clearTimeout(this.searchTimer);
      this.searchTimer = globalThis.setTimeout(() => {
        var _a2;
        this.searchTimer = null;
        this.query = String((_a2 = input.value) != null ? _a2 : "");
        this.syncedLimit = PAGE_SYNCED;
        this.pendingLimit = PAGE_PENDING;
        this.render();
      }, 150);
    };
    this.searchInput = input;
    this.clearBtn = searchRow.createEl("button", { cls: "cms-sync-clear", text: "\u6E05\u9664" });
    this.clearBtn.onclick = () => {
      this.query = "";
      if (this.searchInput) this.searchInput.value = "";
      this.syncedLimit = PAGE_SYNCED;
      this.pendingLimit = PAGE_PENDING;
      this.render();
    };
    this.hintEl = root.createDiv({ cls: "cms-sync-hint" });
    this.listEl = root.createDiv({ cls: "cms-sync-list" });
    this.listEl.onscroll = () => this.maybeLoadMore();
    const foot = root.createDiv({ cls: "cms-sync-foot" });
    this.footEl = foot;
    this.footText = foot.createEl("span", { cls: "cms-sync-foottext" });
  }
  setTab(tab) {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    if (tab === "synced") this.syncedLimit = PAGE_SYNCED;
    else this.pendingLimit = PAGE_PENDING;
    this.render();
  }
  scheduleRender() {
    if (this.renderTimer !== null) return;
    this.renderTimer = globalThis.setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 200);
  }
  maybeAutoRemote() {
    let meta;
    try {
      meta = this.host.getSyncListMeta();
    } catch (e) {
      return;
    }
    if (!meta.configured || meta.syncing || meta.readonly || meta.remoteLoading) return;
    const now = Date.now();
    if (now - this.lastAutoRemoteAt < 15e3) return;
    if (now - meta.remoteCheckedAt < 15e3) return;
    this.lastAutoRemoteAt = now;
    void this.host.refreshRemotePending(false);
  }
  render() {
    if (!this.listEl) return;
    let meta;
    try {
      meta = this.host.getSyncListMeta();
    } catch (e) {
      return;
    }
    this.renderHead(meta);
    this.renderTabs(meta);
    this.renderHint(meta);
    this.renderList(meta);
    this.renderFoot(meta);
    this.maybeAutoRemote();
  }
  renderHead(meta) {
    if (this.pillEl) {
      let text = "\u5F85\u547D";
      let cls = "cms-sync-pill";
      if (meta.syncing) {
        text = "\u540C\u6B65\u4E2D";
        cls += " is-busy";
      } else if (meta.paused) {
        text = "\u5DF2\u6682\u505C";
        cls += " is-paused";
      } else if (!meta.configured) {
        text = "\u672A\u914D\u7F6E";
        cls += " is-off";
      } else if (/失败|中断/.test(meta.statusText || "")) {
        text = "\u5F02\u5E38";
        cls += " is-error";
      }
      this.pillEl.className = cls;
      this.pillEl.setText(text);
    }
    if (this.summaryEl) {
      const last = meta.lastSync ? `\u4E0A\u6B21\u540C\u6B65 ${formatSyncListTime(meta.lastSync)}` : "\u4ECE\u672A\u540C\u6B65";
      this.summaryEl.setText(last);
    }
    if (this.progressEl) {
      const prog = meta.syncing ? meta.progressText || "\u540C\u6B65\u4E2D\u2026" : "";
      this.progressEl.setText(prog);
      this.progressEl.style.display = prog ? "flex" : "none";
    }
    if (this.syncBtn) {
      this.syncBtn.setText("\u7ACB\u5373\u540C\u6B65");
      this.syncBtn.disabled = !!meta.syncing || !meta.configured;
      this.syncBtn.style.display = meta.syncing ? "none" : "";
      this.syncBtn.style.visibility = "";
    }
    if (this.conflictBtn) {
      this.conflictBtn.setText(`\u51B2\u7A81 ${meta.conflictCount}`);
      this.conflictBtn.style.display = meta.conflictCount ? "" : "none";
    }
    if (this.failedBtn) {
      this.failedBtn.setText(`\u5931\u8D25 ${meta.failedCount}`);
      this.failedBtn.style.display = meta.failedCount ? "" : "none";
    }
    if (this.actionsEl) this.actionsEl.style.display = "";
  }
  renderTabs(meta) {
    if (this.tabPending) {
      this.tabPending.setText(`\u5F85\u540C\u6B65 ${meta.pendingCount}`);
      this.tabPending.className = "cms-sync-tab" + (this.activeTab === "pending" ? " is-active" : "");
    }
    if (this.tabSynced) {
      this.tabSynced.setText(`\u5DF2\u540C\u6B65 ${meta.syncedCount}`);
      this.tabSynced.className = "cms-sync-tab" + (this.activeTab === "synced" ? " is-active" : "");
    }
    if (this.clearBtn) {
      this.clearBtn.style.display = this.query ? "" : "none";
    }
  }
  renderHint(meta) {
    var _a, _b, _c;
    if (!this.hintEl) return;
    let text = "";
    let cls = "cms-sync-hint";
    if (!meta.configured) {
      text = "\u8FD8\u6CA1\u6709\u914D\u7F6E\u540C\u6B65\u670D\u52A1\u5668\uFF08\u8BBE\u7F6E \u2192 Cloud Merge Sync\uFF09";
    } else if (meta.readonly) {
      text = "\u540C\u6B65\u4FDD\u62A4\u4E2D\uFF1A\u9700\u8981\u5148\u5728\u8BBE\u7F6E\u91CC\u786E\u8BA4\u91CD\u5EFA\u540C\u6B65\u57FA\u7EBF";
      cls += " is-error";
    } else if (meta.paused) {
      text = "\u81EA\u52A8\u540C\u6B65\u5DF2\u6682\u505C\uFF1B\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528";
    } else if (meta.syncing && meta.currentFile) {
      const fp = meta.currentFile;
      this.hintEl.className = "cms-sync-hint is-active-file";
      try {
        (_b = (_a = this.hintEl).empty) == null ? void 0 : _b.call(_a);
      } catch (e) {
      }
      const wrap = this.hintEl.createEl("span", { cls: "cms-sync-hintfile" });
      appendFileProgress(wrap, {
        action: fp.action,
        done: fp.done,
        total: fp.total,
        percent: fp.percent
      });
      const name = String(fp.path || "").split("/").pop() || String(fp.path || "");
      wrap.createEl("span", { cls: "cms-sync-hintname", text: name });
      (_c = wrap.setAttribute) == null ? void 0 : _c.call(wrap, "title", `${fp.path} \xB7 ${fp.percent}%`);
      return;
    } else if (meta.syncing) {
      text = "";
    } else if (meta.remoteLoading) {
      text = "\u6B63\u5728\u68C0\u67E5\u4E91\u7AEF\u66F4\u65B0\u2026";
    } else if (meta.remoteError) {
      text = `\u4E91\u7AEF\u68C0\u67E5\u5931\u8D25\uFF1A${meta.remoteError}`;
      cls += " is-error";
    } else if (meta.remoteCheckedAt) {
      text = `\u4E91\u7AEF\u5DF2\u68C0\u67E5 ${formatSyncListTime(meta.remoteCheckedAt)}`;
    } else {
      text = "";
    }
    this.hintEl.className = cls;
    this.hintEl.setText(text);
  }
  maybeLoadMore() {
    const list = this.listEl;
    if (!list) return;
    const hasMore = this.activeTab === "pending" ? this.pendingHasMore : this.syncedHasMore;
    if (!hasMore) return;
    const sh = Number(list.scrollHeight || 0);
    const st = Number(list.scrollTop || 0);
    const ch = Number(list.clientHeight || 0);
    if (ch <= 0 || sh <= ch + 24) return;
    if (sh - st - ch <= 180) this.loadMore();
  }
  loadMore() {
    if (this.activeTab === "pending" && this.pendingHasMore) {
      this.pendingLimit += PAGE_PENDING;
      this.render();
    } else if (this.activeTab === "synced" && this.syncedHasMore) {
      this.syncedLimit += PAGE_SYNCED;
      this.render();
    }
  }
  emptyRow(text) {
    this.listEl.createDiv({ cls: "cms-sync-empty", text });
  }
  pendingRow(it) {
    const row = this.listEl.createDiv({ cls: "cms-sync-row is-pending" + (it.progress ? " is-active" : "") });
    const top = row.createDiv({ cls: "cms-sync-rowtop" });
    top.createEl("span", { cls: `cms-sync-badge is-${it.kind}`, text: it.label });
    if (it.progress) appendFileProgress(top, it.progress);
    const size = formatSyncListSize(Number(it.size || 0));
    if (size) top.createEl("span", { cls: "cms-sync-meta", text: size });
    row.createDiv({ cls: "cms-sync-path", text: it.path });
    if (it.detail) row.createDiv({ cls: "cms-sync-meta cms-sync-detail", text: it.detail });
    row.onclick = () => {
      var _a, _b;
      return (_b = (_a = this.host).openSyncListFile) == null ? void 0 : _b.call(_a, it.path);
    };
    return row;
  }
  syncedRow(it) {
    const row = this.listEl.createDiv({ cls: "cms-sync-row is-synced" });
    const top = row.createDiv({ cls: "cms-sync-rowtop" });
    top.createEl("span", { cls: "cms-sync-badge is-synced", text: "\u5DF2\u540C\u6B65" });
    const when = it.syncedAt ? `\u540C\u6B65\u4E8E ${formatSyncListTime(it.syncedAt)}` : `\u4FEE\u6539\u4E8E ${formatSyncListTime(Number(it.mtime || 0))}`;
    const size = formatSyncListSize(Number(it.size || 0));
    top.createEl("span", { cls: "cms-sync-meta", text: size ? `${size} \xB7 ${when}` : when });
    row.createDiv({ cls: "cms-sync-path", text: it.path });
    row.onclick = () => {
      var _a, _b;
      return (_b = (_a = this.host).openSyncListFile) == null ? void 0 : _b.call(_a, it.path);
    };
    return row;
  }
  renderList(_meta) {
    const list = this.listEl;
    if (!list) return;
    const top = Number(list.scrollTop || 0);
    list.empty();
    if (this.activeTab === "pending") {
      const items = this.host.getPendingSyncItems(this.query);
      this.pendingHasMore = false;
      if (!items.length) {
        this.emptyRow(this.query ? "\u6CA1\u6709\u5339\u914D\u7684\u5F85\u540C\u6B65\u9879" : "\u6CA1\u6709\u5F85\u540C\u6B65\u7684\u5185\u5BB9\uFF0C\u5168\u90E8\u5DF2\u540C\u6B65");
      } else {
        const shown = items.slice(0, this.pendingLimit);
        for (const it of shown) this.pendingRow(it);
        this.pendingHasMore = items.length > shown.length;
        if (this.pendingHasMore) {
          const more = list.createEl("button", {
            cls: "cms-sync-more",
            text: `\u52A0\u8F7D\u66F4\u591A\uFF08\u8FD8\u6709 ${items.length - shown.length} \u4E2A\uFF09`
          });
          more.onclick = () => this.loadMore();
        }
      }
    } else {
      const res = this.host.getSyncedSyncItems(this.query, 0, this.syncedLimit);
      this.syncedHasMore = false;
      if (!res.total) {
        this.emptyRow(this.query ? "\u6CA1\u6709\u5339\u914D\u7684\u5DF2\u540C\u6B65\u6587\u4EF6" : "\u8FD8\u6CA1\u6709\u5DF2\u540C\u6B65\u7684\u6587\u4EF6");
      } else {
        for (const it of res.items) this.syncedRow(it);
        if (res.total > res.items.length) {
          this.syncedHasMore = true;
          const more = list.createEl("button", {
            cls: "cms-sync-more",
            text: `\u52A0\u8F7D\u66F4\u591A\uFF08\u8FD8\u6709 ${res.total - res.items.length} \u4E2A\uFF09`
          });
          more.onclick = () => this.loadMore();
        }
      }
    }
    try {
      list.scrollTop = top;
    } catch (e) {
    }
  }
  renderFoot(_meta) {
    if (!this.footText || !this.footEl) return;
    const q = String(this.query || "").trim();
    if (!q) {
      this.footText.setText("");
      this.footEl.style.display = "none";
      return;
    }
    this.footEl.style.display = "";
    if (this.activeTab === "pending") {
      const n = this.host.getPendingSyncItems(this.query).length;
      this.footText.setText(`\u641C\u7D22\uFF1A\u5F85\u540C\u6B65 ${n} \u4E2A`);
    } else {
      const res = this.host.getSyncedSyncItems(this.query, 0, 1);
      this.footText.setText(`\u641C\u7D22\uFF1A\u5DF2\u540C\u6B65 ${res.total} \u4E2A`);
    }
  }
};

// src/plugin/errors.ts
var errors_exports = {};
__export(errors_exports, {
  getExcludeList: () => getExcludeList,
  isExcluded: () => isExcluded,
  isFatal: () => isFatal,
  isLocalError: () => isLocalError,
  isMissingFileError: () => isMissingFileError,
  issueSummary: () => issueSummary,
  listDeleted: () => listDeleted,
  mtimeOf: () => mtimeOf,
  noteFailure: () => noteFailure,
  noteIssue: () => noteIssue,
  pathExists: () => pathExists,
  recordLog: () => recordLog,
  serverErrorText: () => serverErrorText,
  setExcludeList: () => setExcludeList,
  showDeleted: () => showDeleted,
  showFailedFiles: () => showFailedFiles,
  showLog: () => showLog
});
var import_obsidian17 = require("obsidian");

// src/plugin/ops.ts
var impl = {};
function ownFn(plugin, name) {
  if (!plugin || !Object.prototype.hasOwnProperty.call(plugin, name)) return void 0;
  const fn = plugin[name];
  return typeof fn === "function" ? fn : void 0;
}
function callOp(plugin, name, ...args) {
  const stub = ownFn(plugin, name);
  if (stub) return stub.apply(plugin, args);
  const fn = impl[name];
  if (!fn) throw new Error(`ops.${name} \u5C1A\u672A\u7ED1\u5B9A`);
  return fn(plugin, ...args);
}
var ops = new Proxy({}, {
  get(_t, prop) {
    return (plugin, ...args) => callOp(plugin, String(prop), ...args);
  }
});

// src/sync-logic.ts
var EMPTY_QUEUED_SYNC = {
  pending: false,
  manual: false,
  quiet: true,
  trigger: ""
};
function queueSyncRequest(cur, req2) {
  if (!cur.pending) {
    return {
      pending: true,
      manual: req2.manual,
      quiet: req2.quiet,
      trigger: req2.trigger || (req2.manual ? "manual" : "")
    };
  }
  const manual = cur.manual || req2.manual;
  const quiet = cur.quiet && req2.quiet;
  let trigger = cur.trigger;
  if (req2.manual || req2.trigger === "manual" || req2.trigger === "manual-full") {
    trigger = req2.trigger || "manual";
  } else if (!trigger) {
    trigger = req2.trigger;
  }
  return { pending: true, manual, quiet, trigger };
}
function queuedRerunArgs(q) {
  const trigger = q.trigger || (q.manual ? "manual" : "edit");
  return {
    manual: q.manual,
    incremental: !q.manual,
    quiet: q.quiet,
    trigger
  };
}
function collectBaselineOrphans(localPaths, remoteLive, skip) {
  const out = [];
  for (const p of localPaths) {
    if (!p || skip(p) || remoteLive.has(p)) continue;
    out.push(p);
  }
  out.sort();
  return out;
}
function applyBaselineDecisionState(path, decision, state) {
  if (decision === "exclude") {
    state.heldLocal.delete(path);
    state.dirty.delete(path);
    if (!state.exclude.includes(path)) state.exclude.push(path);
    return;
  }
  if (decision === "upload") {
    state.heldLocal.delete(path);
    state.dirty.add(path);
    return;
  }
  state.heldLocal.add(path);
  state.dirty.delete(path);
}
function folderDirtyAfterDelete(folderDirty, path) {
  if (!path) return Array.from(folderDirty);
  const prefix = path + "/";
  return Array.from(folderDirty).filter((p) => p !== path && !p.startsWith(prefix));
}
function shouldIgnoreNoteEvent(flags) {
  return flags.selfEvent || flags.excluded || flags.conflictCopy || flags.localBackup;
}
function mergeInferredDeletes(inferred, pending, skip) {
  const out = /* @__PURE__ */ new Set();
  for (const p of inferred) {
    if (p && !skip(p)) out.add(p);
  }
  for (const p of pending) {
    if (p && !skip(p)) out.add(p);
  }
  return Array.from(out);
}
function candidateInferredDeletes(trackedPaths, localPathSet, skip, alreadyPending, cap) {
  const missing = [];
  for (const p of trackedPaths) {
    if (!p || skip(p) || localPathSet.has(p) || alreadyPending.has(p)) continue;
    missing.push(p);
  }
  if (missing.length > cap) return { candidates: [], overCap: true };
  return { candidates: missing, overCap: false };
}
var SMALL_REV_GAP = 64;
var FULL_BACKOFF_INITIAL_MS = 3e4;
var FULL_BACKOFF_MAX_MS = 15 * 60 * 1e3;
function isLightSyncTrigger(trigger) {
  return trigger === "watch" || trigger === "edit" || trigger === "retry" || trigger === "restore";
}
function nextFullBackoffMs(streak) {
  if (streak <= 0) return 0;
  const ms = FULL_BACKOFF_INITIAL_MS * Math.pow(2, streak - 1);
  return Math.min(FULL_BACKOFF_MAX_MS, ms);
}
function shouldRunFull(i) {
  var _a, _b, _c, _d;
  const trigger = i.trigger || "";
  if (i.lastRev === 0) return { runFull: true, reason: "first-sync" };
  if (i.manual || trigger === "manual-full") return { runFull: true, reason: "manual-full" };
  if (trigger === "manual") return { runFull: false, reason: "manual-incremental" };
  const heavyOk = !isLightSyncTrigger(trigger);
  const wantFull = i.pendingFullReconcile && heavyOk || i.fullRescan && heavyOk || i.legacy && !i.incremental && heavyOk;
  if (!wantFull) return { runFull: false, reason: heavyOk ? "incremental" : "light-trigger" };
  const now = (_a = i.now) != null ? _a : Date.now();
  const failAt = (_b = i.lastFullFailAt) != null ? _b : 0;
  const backoff = (_c = i.fullBackoffMs) != null ? _c : 0;
  if (failAt > 0 && backoff > 0 && now - failAt < backoff) {
    return { runFull: false, reason: "full-backoff" };
  }
  const known = (_d = i.knownServerRev) != null ? _d : 0;
  if (known > i.lastRev && known - i.lastRev <= SMALL_REV_GAP) {
    return { runFull: false, reason: "small-gap" };
  }
  return { runFull: true, reason: "heavy-full" };
}
function isSoftWatchHttpStatus(status) {
  return status === 408 || status === 499;
}
function isSoftWatchError(msg) {
  return /超时|timeout|abort|挂起|Failed to fetch|network|ECONNRESET|EPIPE|socket hang up/i.test(
    String(msg != null ? msg : "")
  );
}
var PATH_STATUS_ENDPOINT = "/v1/path-status";
var PATH_STATUS_BATCH = 2048;
function isPathStatusUnsupported(status) {
  return status === 404 || status === 405 || status === 501;
}
function chunkPaths(paths, size = PATH_STATUS_BATCH) {
  const out = [];
  for (let i = 0; i < paths.length; i += size) out.push(paths.slice(i, i + size));
  return out;
}
function normalizePathKind(raw, item) {
  const s = String(raw != null ? raw : "").toLowerCase();
  if (s === "live" || s === "ok" || s === "present" || s === "file" || s === "dir") return "live";
  if (s === "deleted" || s === "tombstone" || s === "gone") return "deleted";
  if (s === "absent" || s === "missing" || s === "none" || s === "unknown") return "absent";
  if (item == null ? void 0 : item.deleted) return "deleted";
  if (item && (item.hash || item.dir || item.is_dir)) return "live";
  return null;
}
function boolField(item, ...keys) {
  if (!item || typeof item !== "object") return void 0;
  for (const k of keys) {
    if (typeof item[k] === "boolean") return item[k];
  }
  return void 0;
}
function remotePathInfoFromItem(path, item) {
  var _a, _b, _c, _d, _e, _f;
  if (item == null) return { path, kind: "absent", dir: false };
  if (typeof item === "string") {
    return { path, kind: (_a = normalizePathKind(item)) != null ? _a : "absent", dir: false };
  }
  const dir = !!(item.dir || item.is_dir);
  const kind = (_d = normalizePathKind((_c = (_b = item.status) != null ? _b : item.state) != null ? _c : item.kind, item)) != null ? _d : "absent";
  const info = { path, kind, dir };
  const files = (_e = boolField(item, "has_live_files", "hasLiveFiles")) != null ? _e : typeof item.live_file_count === "number" ? item.live_file_count > 0 : void 0;
  const kids = (_f = boolField(item, "has_live_children", "hasLiveChildren")) != null ? _f : typeof item.live_child_count === "number" ? item.live_child_count > 0 : void 0;
  if (typeof files === "boolean") info.hasLiveFiles = files;
  if (typeof kids === "boolean") info.hasLiveChildren = kids;
  if (typeof item.live_file_count === "number") info.liveFileCount = item.live_file_count;
  if (typeof item.live_child_count === "number") info.liveChildCount = item.live_child_count;
  if (kind !== "absent") {
    info.entry = {
      path,
      hash: item.hash ? String(item.hash) : void 0,
      size: item.size,
      mtime: item.mtime,
      rev: item.rev,
      dir,
      deleted: kind === "deleted"
    };
  }
  return info;
}
function parsePathStatusResponse(body, requested) {
  if (!body || typeof body !== "object") return null;
  const arr = body.entries;
  if (!Array.isArray(arr) || arr.length !== requested.length) return null;
  return requested.map((p, i) => {
    var _a;
    const it = arr[i];
    const info = remotePathInfoFromItem(String((_a = it == null ? void 0 : it.path) != null ? _a : p), it);
    info.path = p;
    if (info.entry) info.entry.path = p;
    return info;
  });
}
function pathStatusFromManifest(entries, requested) {
  var _a;
  const byPath = /* @__PURE__ */ new Map();
  const liveFiles = [];
  const liveHeads = [];
  for (const e of entries != null ? entries : []) {
    const p = String((_a = e == null ? void 0 : e.path) != null ? _a : "");
    if (!p) continue;
    byPath.set(p, e);
    if (e.deleted) continue;
    liveHeads.push(p);
    if (!e.dir) liveFiles.push(p);
  }
  return requested.map((p) => {
    const e = byPath.get(p);
    let info;
    if (!e) info = { path: p, kind: "absent", dir: false };
    else if (e.deleted) {
      info = {
        path: p,
        kind: "deleted",
        dir: !!e.dir,
        entry: {
          path: p,
          hash: e.hash,
          size: e.size,
          mtime: e.mtime,
          rev: e.rev,
          dir: !!e.dir,
          deleted: true
        }
      };
    } else {
      info = {
        path: p,
        kind: "live",
        dir: !!e.dir,
        entry: {
          path: p,
          hash: e.hash,
          size: e.size,
          mtime: e.mtime,
          rev: e.rev,
          dir: !!e.dir,
          deleted: false
        }
      };
    }
    info.hasLiveFiles = folderPrefixHasLiveFile(p, liveFiles);
    info.hasLiveChildren = folderPrefixHasLiveHead(p, liveHeads);
    return info;
  });
}
function folderPrefixHasLiveFile(folder, liveFiles) {
  const prefix = folder + "/";
  for (const f of liveFiles) {
    if (f.startsWith(prefix)) return true;
  }
  return false;
}
function folderPrefixHasLiveHead(folder, liveHeads) {
  const prefix = folder + "/";
  for (const f of liveHeads) {
    if (f.startsWith(prefix)) return true;
  }
  return false;
}
function folderShouldSkipDelete(info) {
  if (!info) return "unknown";
  if (info.hasLiveFiles === true || info.hasLiveChildren === true) return true;
  if (info.hasLiveFiles === false || info.hasLiveChildren === false) return false;
  return "unknown";
}
function remoteLiveFromPathStatus(infos) {
  const out = /* @__PURE__ */ new Set();
  for (const i of infos) {
    if (i.kind === "live" && !i.dir) out.add(i.path);
  }
  return out;
}
function pathStatusesReadyForPull(infos) {
  var _a;
  for (const i of infos) {
    if (i.kind === "live" && !i.dir && !((_a = i.entry) == null ? void 0 : _a.hash)) return false;
  }
  return true;
}
var QUEUE_TMP_SUFFIX = ".tmp";
var QUEUE_BAK_SUFFIX = ".bak";
function isDestExistsError(e) {
  var _a, _b;
  const msg = String((_b = (_a = e == null ? void 0 : e.message) != null ? _a : e) != null ? _b : "");
  return /already exists|EEXIST|file exists|destination.*exists/i.test(msg);
}
function parseQueueSnapshot(raw) {
  try {
    const q = JSON.parse(raw);
    if (!q || typeof q !== "object" || Array.isArray(q)) return null;
    return q;
  } catch (e) {
    return null;
  }
}
function chooseQueueFile(dest, tmp, bak) {
  if (tmp.ok && dest.ok) return tmp.mtime >= dest.mtime ? "tmp" : "dest";
  if (tmp.ok) return "tmp";
  if (dest.ok) return "dest";
  if (bak == null ? void 0 : bak.ok) return "bak";
  return "none";
}
async function ignoreFail(fn) {
  try {
    await fn();
  } catch (e) {
  }
}
async function writeClobber(adapter, path, data) {
  try {
    await adapter.write(path, data);
  } catch (e) {
    if (!isDestExistsError(e)) throw e;
    await ignoreFail(() => adapter.remove(path));
    await adapter.write(path, data);
  }
}
async function atomicWriteText(adapter, dest, data) {
  const tmp = dest + QUEUE_TMP_SUFFIX;
  const bak = dest + QUEUE_BAK_SUFFIX;
  await writeClobber(adapter, tmp, data);
  let destExists = false;
  try {
    destExists = await adapter.exists(dest);
  } catch (e) {
    destExists = false;
  }
  if (destExists) {
    await ignoreFail(() => adapter.remove(bak));
    try {
      await adapter.rename(dest, bak);
    } catch (e) {
      await ignoreFail(() => adapter.remove(dest));
    }
  }
  try {
    await adapter.rename(tmp, dest);
  } catch (e) {
    if (!destExists && !isDestExistsError(e)) {
      const still = await adapter.exists(dest).catch(() => false);
      if (!still) throw e;
    }
    try {
      await writeClobber(adapter, dest, data);
    } catch (writeErr) {
      throw writeErr;
    }
    await ignoreFail(() => adapter.remove(tmp));
  }
  await ignoreFail(() => adapter.remove(bak));
}
function formatSpeed(bytesPerSec) {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return "";
  if (bytesPerSec >= 1048576) return (bytesPerSec / 1048576).toFixed(1) + "MB/s";
  if (bytesPerSec >= 1024) return Math.round(bytesPerSec / 1024) + "KB/s";
  return Math.round(bytesPerSec) + "B/s";
}
var SPEED_WINDOW_MS = 1e4;
var SPEED_KEEP_MS = 15e3;
function computeSpeedBps(samples, now = Date.now(), windowMs = SPEED_WINDOW_MS) {
  if (!samples.length) return null;
  const cutoff = now - windowMs;
  let first = samples[0];
  for (const s of samples) {
    if (s.t >= cutoff) {
      first = s;
      break;
    }
    first = s;
  }
  const last = samples[samples.length - 1];
  const dt = last.t - first.t;
  const db = last.bytes - first.bytes;
  if (dt < 200 || db <= 0) return null;
  return db * 1e3 / dt;
}
function pushSpeedSample(samples, bytes, now = Date.now(), keepMs = SPEED_KEEP_MS) {
  const last = samples[samples.length - 1];
  if (last && last.bytes === bytes && now - last.t < 200) return samples;
  const next = samples.concat([{ t: now, bytes }]);
  const cutoff = now - keepMs;
  let i = 0;
  while (i < next.length - 1 && next[i].t < cutoff) i++;
  return i ? next.slice(i) : next;
}
function formatProgressStatus(opts) {
  if (!opts.phase) return "";
  const label = opts.phase === "push" ? "\u4E0A\u4F20" : opts.phase === "scan" ? "\u626B\u63CF" : "\u4E0B\u8F7D";
  const left = Math.max(0, opts.total - opts.done);
  let text = `\u540C\u6B65\u4E2D \xB7 ${label} \u5DF2\u540C\u6B65 ${opts.done} / \u5F85\u540C\u6B65 ${left}`;
  const sp = opts.speedBps != null ? formatSpeed(opts.speedBps) : "";
  if (sp) text += ` \xB7 ${sp}`;
  return text;
}
var COMPACT_PROGRESS_SEG_CLASS = "cms-explorer-seg";
function compactProgressParts(opts) {
  if (!opts.phase) return [];
  const parts = [];
  if (opts.phase === "push") parts.push({ kind: "push", text: "\u2191" });
  else if (opts.phase === "scan") parts.push({ kind: "scan", text: "\u626B\u63CF" });
  else parts.push({ kind: "pull", text: "\u2193" });
  const done = Math.max(0, opts.done || 0);
  const left = Math.max(0, (opts.total || 0) - done);
  parts.push({ kind: "done", text: "\u2713" + done });
  parts.push({ kind: "pending", text: "\u25CB" + left });
  if (opts.phase !== "scan" && opts.speedBps != null) {
    const sp = formatSpeed(opts.speedBps);
    if (sp) parts.push({ kind: "speed", text: sp });
  }
  return parts;
}
function compactProgressText(parts) {
  return parts.map((p) => p.text).join(" ");
}
function clearChildren(el) {
  if (!el) return;
  if (typeof el.empty === "function") {
    el.empty();
    return;
  }
  if (typeof el.replaceChildren === "function") {
    el.replaceChildren();
    return;
  }
  while (el.firstChild && typeof el.removeChild === "function") el.removeChild(el.firstChild);
  el.textContent = "";
}
function setPlainText(el, text) {
  if (typeof el.setText === "function") el.setText(text);
  else el.textContent = text;
}
function renderExplorerStatusContent(el, content) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  if (!el) return;
  const parts = content.parts && content.parts.length ? content.parts : null;
  clearChildren(el);
  if (parts) {
    const doc = el.ownerDocument || (typeof document !== "undefined" ? document : null);
    for (const p of parts) {
      const cls = COMPACT_PROGRESS_SEG_CLASS + " is-" + p.kind;
      let span = null;
      if (typeof el.createEl === "function") {
        span = el.createEl("span", { cls, text: p.text });
      }
      if (!span && (doc == null ? void 0 : doc.createElement)) {
        span = doc.createElement("span");
        span.className = cls;
        span.textContent = p.text;
        (_a = el.appendChild) == null ? void 0 : _a.call(el, span);
      }
      if (span) {
        if (p.text && !span.textContent) span.textContent = p.text;
        if (span.className != null && !String(span.className).includes(COMPACT_PROGRESS_SEG_CLASS)) {
          span.className = (span.className ? span.className + " " : "") + cls;
        }
      }
    }
    (_c = (_b = el.classList) == null ? void 0 : _b.add) == null ? void 0 : _c.call(_b, "is-compact");
  } else {
    setPlainText(el, content.text);
    (_e = (_d = el.classList) == null ? void 0 : _d.remove) == null ? void 0 : _e.call(_d, "is-compact");
  }
  try {
    const label = (_f = content.ariaLabel) != null ? _f : parts ? compactProgressText(parts) : content.text;
    if (label) (_g = el.setAttribute) == null ? void 0 : _g.call(el, "aria-label", label);
    else (_h = el.removeAttribute) == null ? void 0 : _h.call(el, "aria-label");
  } catch (e) {
  }
}
function shortFailReason(msg, max = 40) {
  const one = String(msg || "\u540C\u6B65\u5931\u8D25").replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  return one.slice(0, max - 1) + "\u2026";
}
var EXPLORER_COUNT_HOST_SELECTOR = ".workspace-drawer-header-info";
var EXPLORER_SYNC_STATUS_CLASS = "cms-explorer-sync-status";
function findExplorerCountHost(root) {
  var _a;
  if (!(root == null ? void 0 : root.querySelector)) return null;
  try {
    return (_a = root.querySelector(EXPLORER_COUNT_HOST_SELECTOR)) != null ? _a : null;
  } catch (e) {
    return null;
  }
}
function ensureExplorerSyncStatusEl(host, className = EXPLORER_SYNC_STATUS_CLASS) {
  var _a, _b, _c, _d, _e, _f;
  if (!host) return null;
  try {
    const existing = typeof host.querySelector === "function" ? host.querySelector(":scope > ." + className) || host.querySelector("." + className) : null;
    if (existing) return existing;
    const doc = host.ownerDocument || (typeof document !== "undefined" ? document : null);
    const el = ((_a = host.createDiv) == null ? void 0 : _a.call(host, { cls: className })) || (doc ? doc.createElement("div") : null);
    if (!el) return null;
    if (!((_c = (_b = el.classList) == null ? void 0 : _b.contains) == null ? void 0 : _c.call(_b, className))) {
      if (el.className != null) el.className = (el.className ? el.className + " " : "") + className;
      else (_e = (_d = el.classList) == null ? void 0 : _d.add) == null ? void 0 : _e.call(_d, className);
    }
    if (!el.parentNode) (_f = host.appendChild) == null ? void 0 : _f.call(host, el);
    return el;
  } catch (e) {
    return null;
  }
}
var PENDING_RANK = {
  failed: 0,
  rename: 1,
  upload: 2,
  delete: 3,
  "folder-delete": 4,
  "folder-create": 5,
  download: 6
};
function pendingLabel(kind, prevKind) {
  switch (kind) {
    case "failed":
      if (prevKind === "download") return "\u4E0B\u8F7D\u5931\u8D25";
      if (prevKind === "delete" || prevKind === "folder-delete") return "\u5220\u9664\u5931\u8D25";
      return "\u4E0A\u4F20\u5931\u8D25";
    case "rename":
      return "\u5F85\u91CD\u547D\u540D";
    case "upload":
      return "\u5F85\u4E0A\u4F20";
    case "delete":
      return "\u5F85\u5220\u9664";
    case "folder-delete":
      return "\u5F85\u5220\u9664\u76EE\u5F55";
    case "folder-create":
      return "\u5F85\u65B0\u5EFA\u76EE\u5F55";
    case "download":
      return "\u5F85\u4E0B\u8F7D";
  }
}
function buildPendingSyncItems(input) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
  const map = /* @__PURE__ */ new Map();
  const skip = (p) => {
    var _a2;
    return Boolean((_a2 = input.isExcluded) == null ? void 0 : _a2.call(input, p));
  };
  const folderHas = (p) => {
    const f = input.folders;
    if (!f) return false;
    if (typeof f.has === "function") return f.has(p);
    return Boolean(f[p]);
  };
  const put = (path, kind, detail, size) => {
    if (!path || skip(path)) return;
    const prev = map.get(path);
    if (prev && PENDING_RANK[prev.kind] < PENDING_RANK[kind]) return;
    const label = pendingLabel(kind, prev == null ? void 0 : prev.kind);
    const item = { path, kind, label };
    if (detail) item.detail = detail;
    else if (prev == null ? void 0 : prev.detail) item.detail = prev.detail;
    if (typeof size === "number" && Number.isFinite(size) && size > 0) item.size = size;
    else if (prev == null ? void 0 : prev.size) item.size = prev.size;
    map.set(path, item);
  };
  const renamedFrom = /* @__PURE__ */ new Set();
  const renamedTo = /* @__PURE__ */ new Set();
  for (const r of (_a = input.renames) != null ? _a : []) {
    if (!(r == null ? void 0 : r.from) || !(r == null ? void 0 : r.to)) continue;
    renamedFrom.add(r.from);
    renamedTo.add(r.to);
    put(r.to, "rename", `\u539F\u8DEF\u5F84\uFF1A${r.from}`);
  }
  for (const p of (_b = input.dirty) != null ? _b : []) {
    if ((_c = input.isUnpushable) == null ? void 0 : _c.call(input, p)) continue;
    if (renamedTo.has(p)) continue;
    put(String(p), "upload");
  }
  for (const p of (_d = input.dirtyDeleted) != null ? _d : []) {
    if (renamedFrom.has(p)) continue;
    if (folderHas(p)) put(String(p), "folder-delete");
    else put(String(p), "delete");
  }
  for (const p of (_e = input.folderDirty) != null ? _e : []) put(String(p), "folder-create");
  for (const e of (_f = input.deferred) != null ? _f : []) {
    const p = String((_g = e == null ? void 0 : e.path) != null ? _g : "");
    if (!p || (e == null ? void 0 : e.dir)) continue;
    const detail = (e == null ? void 0 : e.deleted) ? "\u8FDC\u7AEF\u5DF2\u5220\u9664" : "";
    put(p, "download", detail || void 0, Number(e == null ? void 0 : e.size) || void 0);
  }
  for (const e of (_h = input.remoteEntries) != null ? _h : []) {
    const p = String((_i = e == null ? void 0 : e.path) != null ? _i : "");
    if (!p || (e == null ? void 0 : e.dir)) continue;
    const detail = (e == null ? void 0 : e.deleted) ? "\u8FDC\u7AEF\u5DF2\u5220\u9664" : "";
    put(p, "download", detail || void 0, Number(e == null ? void 0 : e.size) || void 0);
  }
  for (const p of (_j = input.failedPaths) != null ? _j : []) {
    if (!p || skip(p)) continue;
    const prev = map.get(p);
    if (prev) {
      put(p, "failed", ((_k = input.failedReasons) == null ? void 0 : _k[p]) || prev.detail);
    } else if (!((_l = input.isUnpushable) == null ? void 0 : _l.call(input, p))) {
      put(p, "failed", (_m = input.failedReasons) == null ? void 0 : _m[p]);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const r = PENDING_RANK[a.kind] - PENDING_RANK[b.kind];
    if (r !== 0) return r;
    return a.path.localeCompare(b.path, "zh-Hans-CN");
  });
}
function buildSyncedSyncItems(files, pendingPaths, query = "", offset = 0, limit = 100) {
  const pending = pendingPaths instanceof Set ? pendingPaths : new Set(pendingPaths);
  const q = String(query || "").trim().toLowerCase();
  const all = [];
  for (const p of Object.keys(files)) {
    if (pending.has(p)) continue;
    if (q && !p.toLowerCase().includes(q)) continue;
    const rec = files[p] || {};
    const item = { path: p };
    if (typeof rec.size === "number") item.size = rec.size;
    if (typeof rec.mtime === "number") item.mtime = rec.mtime;
    if (typeof rec.syncedAt === "number") item.syncedAt = rec.syncedAt;
    all.push(item);
  }
  all.sort((a, b) => {
    const ta = Number(a.syncedAt || 0);
    const tb = Number(b.syncedAt || 0);
    if (tb !== ta) return tb - ta;
    const ma = Number(a.mtime || 0);
    const mb = Number(b.mtime || 0);
    if (mb !== ma) return mb - ma;
    return a.path.localeCompare(b.path, "zh-Hans-CN");
  });
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const cap = Math.max(0, Math.floor(Number(limit) || 0));
  return { items: cap > 0 ? all.slice(start, start + cap) : [], total: all.length };
}

// src/plugin/errors.ts
function isFatal(plugin, e) {
  var _a;
  const raw = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
  if (ops.isMissingFileError(plugin, e)) return false;
  if (ops.isLocalError(plugin, e)) return false;
  const m = /HTTP (\d{3})/.exec(raw);
  if (!m) return true;
  const code = Number(m[1]);
  if (code === 401 || code === 403) return true;
  if (code >= 500) return true;
  return false;
}
function isLocalError(plugin, e) {
  var _a;
  const raw = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
  if (/已超时|网络超时|net::|timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|EPIPE|socket hang up|fetch failed/i.test(raw)) {
    return false;
  }
  return /ENOSPC|EACCES|EPERM|EROFS|EBUSY|EINVAL|ENAMETOOLONG|EILSEQ|ENOTDIR|EISDIR|EEXIST|already exists|destination file already exists|invalid (?:file|path|name)|filename|文件名|非法|路径不合法|file provider|NSFileProvider|iCloud|文件提供者/i.test(
    raw
  );
}
function isMissingFileError(plugin, e) {
  var _a;
  return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
    String((_a = e == null ? void 0 : e.message) != null ? _a : e)
  );
}
function noteFailure(plugin, path, e) {
  var _a, _b;
  plugin.run.stats.failed++;
  plugin.failures.failedPaths.add(path);
  try {
    plugin.list.failedReasons[path] = shortFailReason(String((_b = (_a = e == null ? void 0 : e.message) != null ? _a : e) != null ? _b : "\u540C\u6B65\u5931\u8D25"), 60);
  } catch (e2) {
  }
  ops.notifySyncListChanged(plugin);
  console.warn("[cloud-merge-sync] \u5355\u6587\u4EF6\u5931\u8D25:", path, e);
}
function noteIssue(plugin, kind, path) {
  plugin.run.issues[kind]++;
  if (plugin.run.issues.sample.length < 3 && !plugin.run.issues.sample.includes(path)) {
    plugin.run.issues.sample.push(path);
  }
}
function issueSummary(plugin) {
  const r = plugin.run.issues;
  const parts = [];
  if (r.backup) parts.push(`\u5907\u4EFD ${r.backup}`);
  if (r.deleteRefused) parts.push(`\u62D2\u7EDD\u5220\u9664 ${r.deleteRefused}`);
  if (r.oversize) parts.push(`\u8D85\u9650 ${r.oversize}`);
  if (!parts.length) return "";
  const sample = r.sample.length ? `\uFF08${r.sample.slice(0, 2).join("\u3001")}${r.sample.length > 2 ? " \u7B49" : ""}\uFF09` : "";
  return parts.join("\uFF5C") + sample;
}
function serverErrorText(plugin, e) {
  var _a, _b, _c;
  const j = e == null ? void 0 : e.json;
  if (j && typeof j === "object") return String((_b = (_a = j.error) != null ? _a : j.message) != null ? _b : JSON.stringify(j));
  if (e == null ? void 0 : e.text) return String(e.text);
  return String((_c = e == null ? void 0 : e.message) != null ? _c : e);
}
function recordLog(plugin, ok, msg) {
  const s = plugin.run.stats;
  plugin.index.logs.unshift({
    ts: Date.now(),
    push: s.push,
    pull: s.pull,
    del: s.del,
    conflict: s.conflict,
    rev: plugin.settings.lastRev,
    ok,
    msg
  });
  if (plugin.index.logs.length > 50) plugin.index.logs.length = 50;
  void ops.persist(plugin);
}
function getExcludeList(plugin) {
  return plugin.settings.excluded.split(",").map((s) => s.trim()).filter(Boolean);
}
async function setExcludeList(plugin, list) {
  const uniq = Array.from(
    new Set(list.map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
  );
  plugin.settings.excluded = uniq.join(", ");
  plugin.sched.fullRescan = true;
  plugin.sched.pendingFullReconcile = true;
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
}
function isExcluded(plugin, p) {
  const segs = p.split("/");
  if (segs.includes(".git") || segs.includes(".obsidian") || segs.includes(".trash")) return true;
  return ops.getExcludeList(plugin).some((x) => p === x || p.startsWith(x + "/"));
}
async function mtimeOf(plugin, path) {
  var _a;
  try {
    const st = await plugin.app.vault.adapter.stat(path);
    return st ? Number((_a = st.mtime) != null ? _a : 0) : 0;
  } catch (e) {
    return 0;
  }
}
async function pathExists(plugin, p) {
  if (plugin.app.vault.getAbstractFileByPath(p)) return true;
  try {
    const st = await plugin.app.vault.adapter.stat(p);
    if (st) return true;
  } catch (e) {
  }
  try {
    const listed = await plugin.app.vault.adapter.list(p);
    return !!listed;
  } catch (e) {
    return false;
  }
}
function showLog(plugin) {
  new LogModal(plugin).open();
}
function showFailedFiles(plugin) {
  new FailedPathsModal(plugin).open();
}
async function listDeleted(plugin) {
  var _a;
  const d = await ops.getJson(plugin, `/v1/deleted?vault=${encodeURIComponent(plugin.settings.vaultId)}`);
  return (_a = d.entries) != null ? _a : [];
}
async function showDeleted(plugin) {
  var _a;
  try {
    const list = await ops.listDeleted(plugin);
    new DeletedModal(plugin, list).open();
  } catch (e) {
    new import_obsidian17.Notice("\u53D6\u6700\u8FD1\u5220\u9664\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e), 6e3);
  }
}

// src/plugin/events.ts
var events_exports = {};
__export(events_exports, {
  beginRemoteDelete: () => beginRemoteDelete,
  beginRemoteWrite: () => beginRemoteWrite,
  isSelfDelete: () => isSelfDelete,
  isSelfEvent: () => isSelfEvent,
  noteChange: () => noteChange,
  noteDeleted: () => noteDeleted,
  noteFolderCreate: () => noteFolderCreate,
  noteFolderRename: () => noteFolderRename,
  noteRename: () => noteRename,
  registerVaultEvents: () => registerVaultEvents,
  scheduleEditSync: () => scheduleEditSync
});
var import_obsidian18 = require("obsidian");
function registerVaultEvents(plugin) {
  const vault = plugin.app.vault;
  const watch = (evt, fn) => {
    try {
      plugin.registerEvent(vault.on(evt, fn));
    } catch (e) {
    }
  };
  watch("modify", (f) => {
    if (f instanceof import_obsidian18.TFile) ops.noteChange(plugin, f.path);
  });
  watch("create", (f) => {
    var _a;
    if (f instanceof import_obsidian18.TFile) ops.noteChange(plugin, f.path);
    else if (f instanceof import_obsidian18.TFolder || Array.isArray(f == null ? void 0 : f.children)) ops.noteFolderCreate(plugin, String((_a = f == null ? void 0 : f.path) != null ? _a : ""));
  });
  watch("delete", (f) => {
    if (f == null ? void 0 : f.path) ops.noteDeleted(plugin, f.path);
  });
  watch("rename", (f, oldPath) => {
    var _a, _b;
    if (f instanceof import_obsidian18.TFolder || Array.isArray(f == null ? void 0 : f.children)) ops.noteFolderRename(plugin, String((_a = f == null ? void 0 : f.path) != null ? _a : ""), oldPath);
    else if (f instanceof import_obsidian18.TFile || typeof (f == null ? void 0 : f.extension) === "string") ops.noteRename(plugin, String((_b = f == null ? void 0 : f.path) != null ? _b : ""), oldPath);
  });
}
function isSelfEvent(plugin, path) {
  if (!path) return Date.now() < plugin.guards.suppressUntil;
  const until = plugin.guards.remoteWriteUntil.get(path);
  if (!until) return false;
  if (Date.now() < until) return true;
  plugin.guards.remoteWriteUntil.delete(path);
  return false;
}
function beginRemoteWrite(plugin, path) {
  plugin.guards.suppressUntil = Date.now() + 1500;
  if (path) {
    const until = Date.now() + 5e3;
    plugin.guards.remoteWriteUntil.set(path, until);
    let i = path.indexOf("/");
    while (i > 0) {
      plugin.guards.remoteWriteUntil.set(path.slice(0, i), until);
      i = path.indexOf("/", i + 1);
    }
  }
  if (plugin.guards.remoteWriteUntil.size > 512) {
    const now = Date.now();
    for (const [p, t] of plugin.guards.remoteWriteUntil) {
      if (t <= now) plugin.guards.remoteWriteUntil.delete(p);
    }
  }
}
function isSelfDelete(plugin, path) {
  if (!path) return false;
  const now = Date.now();
  let p = path;
  for (; ; ) {
    const until = plugin.guards.remoteDeleteUntil.get(p);
    if (until) {
      if (now < until) return true;
      plugin.guards.remoteDeleteUntil.delete(p);
    }
    const i = p.lastIndexOf("/");
    if (i < 0) break;
    p = p.slice(0, i);
  }
  return false;
}
function beginRemoteDelete(plugin, path) {
  if (!path) return;
  const until = Date.now() + 5e3;
  plugin.guards.remoteDeleteUntil.set(path, until);
  let i = path.indexOf("/");
  while (i > 0) {
    plugin.guards.remoteDeleteUntil.set(path.slice(0, i), until);
    i = path.indexOf("/", i + 1);
  }
  if (plugin.guards.remoteDeleteUntil.size > 512) {
    const now = Date.now();
    for (const [p, t] of plugin.guards.remoteDeleteUntil) {
      if (t <= now) plugin.guards.remoteDeleteUntil.delete(p);
    }
  }
}
function noteChange(plugin, path) {
  if (shouldIgnoreNoteEvent({
    selfEvent: ops.isSelfEvent(plugin, path),
    excluded: ops.isExcluded(plugin, path),
    conflictCopy: ops.isConflictCopyPath(plugin, path),
    localBackup: ops.isLocalBackupPath(plugin, path)
  }))
    return;
  if (plugin.queue.heldLocal.has(path)) {
    plugin.queue.heldLocal.delete(path);
    ops.scheduleQueuePersist(plugin);
  }
  let cancelled = plugin.queue.dirtyDeleted.delete(path);
  let restoredDir = plugin.queue.remoteDeletedDirs.delete(path);
  let i = path.indexOf("/");
  while (i > 0) {
    if (plugin.queue.dirtyDeleted.delete(path.slice(0, i))) cancelled = true;
    if (plugin.queue.remoteDeletedDirs.delete(path.slice(0, i))) restoredDir = true;
    i = path.indexOf("/", i + 1);
  }
  plugin.queue.dirty.add(path);
  ops.scheduleEditSync(plugin);
  ops.scheduleQueuePersist(plugin);
  if (cancelled) ops.schedulePersist(plugin);
  if (restoredDir) ops.scheduleQueuePersist(plugin);
}
function noteDeleted(plugin, path) {
  if (shouldIgnoreNoteEvent({
    selfEvent: ops.isSelfDelete(plugin, path),
    excluded: ops.isExcluded(plugin, path),
    conflictCopy: ops.isConflictCopyPath(plugin, path),
    localBackup: ops.isLocalBackupPath(plugin, path)
  }))
    return;
  const kept = folderDirtyAfterDelete(plugin.queue.folderDirty, path);
  if (kept.length !== plugin.queue.folderDirty.size) plugin.queue.folderDirty = new Set(kept);
  plugin.queue.heldLocal.delete(path);
  plugin.queue.dirtyDeleted.add(path);
  plugin.queue.dirty.delete(path);
  ops.scheduleEditSync(plugin);
  ops.schedulePersist(plugin);
  ops.scheduleQueuePersist(plugin);
}
function noteRename(plugin, to, from) {
  if (ops.isSelfEvent(plugin, to) || ops.isSelfEvent(plugin, from) || !to || !from) return;
  if (ops.isExcluded(plugin, to) || ops.isExcluded(plugin, from)) return;
  plugin.queue.remoteDeletedDirs.delete(to);
  plugin.queue.remoteDeletedDirs.delete(from);
  plugin.queue.renames.push({ from, to });
  plugin.queue.dirty.add(to);
  plugin.queue.dirtyDeleted.add(from);
  ops.scheduleEditSync(plugin);
  ops.schedulePersist(plugin);
}
function noteFolderRename(plugin, to, from) {
  if (ops.isSelfEvent(plugin, to) || ops.isSelfEvent(plugin, from) || !to || !from) return;
  if (ops.isExcluded(plugin, to) || ops.isExcluded(plugin, from)) return;
  plugin.queue.remoteDeletedDirs.delete(to);
  plugin.queue.remoteDeletedDirs.delete(from);
  plugin.queue.renames.push({ from, to });
  plugin.queue.dirtyDeleted.add(from);
  ops.scheduleEditSync(plugin);
  ops.schedulePersist(plugin);
}
function scheduleEditSync(plugin) {
  if (!plugin.settings.syncOnEdit || !plugin.settings.serverUrl) return;
  if (plugin.sched.editTimer !== null) globalThis.clearTimeout(plugin.sched.editTimer);
  plugin.sched.editTimer = globalThis.setTimeout(() => {
    plugin.sched.editTimer = null;
    void ops.sync(plugin, false, true, true, "edit");
  }, 4e3);
}
function noteFolderCreate(plugin, path) {
  if (!path || ops.isSelfEvent(plugin, path) || ops.isExcluded(plugin, path)) return;
  const restored = plugin.queue.remoteDeletedDirs.delete(path);
  if (restored) ops.scheduleQueuePersist(plugin);
  if (plugin.index.folders[path] || plugin.queue.folderDirty.has(path)) return;
  plugin.queue.folderDirty.add(path);
  ops.scheduleQueuePersist(plugin);
  ops.scheduleEditSync(plugin);
}

// src/plugin/tokens.ts
var tokens_exports = {};
__export(tokens_exports, {
  createToken: () => createToken,
  listDevices: () => listDevices,
  listTokens: () => listTokens,
  refreshConnectionSettings: () => refreshConnectionSettings,
  revokeToken: () => revokeToken,
  showTokens: () => showTokens,
  testConnection: () => testConnection
});
async function listDevices(plugin) {
  var _a, _b, _c, _d;
  const d = await ops.getJson(plugin, "/v1/tokens");
  let serverVersion = String((_a = d.server_version) != null ? _a : "");
  if (!serverVersion) {
    try {
      const h = await ops.getJson(plugin, "/v1/health", 6e3);
      serverVersion = String((_b = h == null ? void 0 : h.version) != null ? _b : "");
    } catch (e) {
    }
  }
  return {
    tokens: (_c = d.tokens) != null ? _c : [],
    devices: Array.isArray(d.devices) ? d.devices : [],
    mainDevices: (_d = d.main_devices) != null ? _d : [],
    supportedDevices: Array.isArray(d.devices),
    serverVersion
  };
}
async function listTokens(plugin) {
  return (await ops.listDevices(plugin)).tokens;
}
async function createToken(plugin, name) {
  const d = await ops.post(plugin, "/v1/tokens", { name });
  return d.token;
}
async function revokeToken(plugin, idOrName, name) {
  const id = name !== void 0 ? idOrName : "";
  const nm = name !== void 0 ? name : idOrName;
  if (id) await ops.post(plugin, "/v1/tokens", { revoke_id: id });
  else await ops.post(plugin, "/v1/tokens", { revoke: nm });
}
function showTokens(plugin) {
  new DeviceTokenModal(plugin).open();
}
async function testConnection(plugin) {
  var _a, _b, _c;
  if (!plugin.settings.serverUrl) return "\u5148\u586B\u670D\u52A1\u5668\u5730\u5740";
  try {
    const res = await ops.req(
      plugin,
      { url: ops.url(plugin, "/v1/health"), method: "GET", headers: ops.headers(plugin), throw: false },
      12e3
    );
    if (res.status === 200) {
      const v = String((_b = (_a = res.json) == null ? void 0 : _a.version) != null ? _b : "");
      return v ? `\u8FDE\u63A5\u6B63\u5E38\uFF08\u670D\u52A1\u7AEF ${v}\uFF09` : "\u8FDE\u63A5\u6B63\u5E38";
    }
    if (res.status === 401) return "\u901A\u4E86\uFF0C\u4F46\u4EE4\u724C\u4E0D\u5BF9\uFF08401\uFF09";
    if (res.status === 403) return "\u901A\u4E86\uFF0C\u4F46\u8FD9\u4E2A\u4EE4\u724C\u6CA1\u6709\u6743\u9650\uFF08403\uFF09";
    return `\u670D\u52A1\u5668\u8FD4\u56DE HTTP ${res.status}`;
  } catch (e) {
    return "\u8FDE\u4E0D\u4E0A\uFF1A" + ((_c = e == null ? void 0 : e.message) != null ? _c : e);
  }
}
function refreshConnectionSettings(plugin) {
  plugin.failures.failedPaths.clear();
  plugin.list.failedReasons = {};
  plugin.list.remoteEntries = [];
  plugin.list.remoteCheckedAt = 0;
  plugin.list.remoteError = "";
  ops.clearRetry(plugin);
  ops.stopWatch(plugin);
  ops.startWatch(plugin);
  if (!plugin.run.syncing) ops.setStatus(plugin, plugin.settings.paused ? "\u4E91\u540C\u6B65 \xB7 \u5DF2\u6682\u505C" : "\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
}

// src/plugin/update.ts
var update_exports = {};
__export(update_exports, {
  changelogEntries: () => changelogEntries,
  checkUpdate: () => checkUpdate,
  currentVersion: () => currentVersion,
  githubRelease: () => githubRelease,
  installedVersion: () => installedVersion,
  pluginDir: () => pluginDir,
  readDiskVersion: () => readDiskVersion,
  runningVersion: () => runningVersion,
  updateMode: () => updateMode
});
var import_obsidian19 = require("obsidian");

// src/changelog.ts
var CHANGELOG = [
  {
    version: "1.1.15",
    date: "2026-12-31",
    items: [
      "\u4FEE\u590D iPad \u7AEF\u6587\u4EF6\u5217\u8868\u53F3\u4E0B\u89D2\u591A\u51FA\u4E00\u4E2A\u60AC\u6D6E\u300C\u540C\u6B65\u5217\u8868\u300D\u6309\u94AE\u5E76\u538B\u5728\u9F7F\u8F6E\u4E0A\u7684\u95EE\u9898\uFF1A\u624B\u673A\u4E13\u7528\u7684\u60AC\u6D6E\u6309\u94AE\u3001\u9876\u90E8\u538B\u7F29\u548C\u5E95\u90E8\u7559\u767D\u73B0\u5728\u53EA\u5728\u624B\u673A\u7AEF\u751F\u6548\uFF0CiPad \u4FDD\u6301\u539F\u6709\u4FA7\u680F\u5E03\u5C40"
    ]
  },
  {
    version: "1.1.14",
    date: "2026-12-30",
    items: [
      "\u4FEE\u6B63\u624B\u673A\u7AEF\u300C\u2026 \u2192 \u5173\u95ED\u300D\u5173\u6389\u540C\u6B65\u5217\u8868\u540E\u5165\u53E3\u4E22\u5931\u7684\u95EE\u9898\uFF1A\u89C6\u56FE\u5173\u95ED\u65F6\u4E5F\u4F1A\u81EA\u52A8\u8865\u56DE\u540C\u6B65\u5217\u8868\u9875\u7B7E\uFF1B\u6587\u4EF6\u5217\u8868\u62BD\u5C49\u53F3\u4E0A\u89D2\uFF08\u6216\u6807\u9898\u680F\uFF09\u65B0\u589E\u60AC\u6D6E\u7684\u300C\u540C\u6B65\u5217\u8868\u300D\u6309\u94AE",
      "\u538B\u7F29\u540C\u6B65\u5217\u8868\u9876\u90E8\u7A7A\u767D\uFF1A\u9762\u677F\u6253\u5F00\u65F6\u9690\u85CF\u7A7A\u7684\u89C6\u56FE\u6807\u9898\u680F\u548C\u62BD\u5C49\u6807\u9898\u884C\uFF0C\u5E76\u6536\u7D27\u9876\u90E8\u6458\u8981\u3001\u8FDB\u5EA6\u3001\u9875\u7B7E\u4E0E\u641C\u7D22\u680F\u7684\u95F4\u8DDD"
    ]
  },
  {
    version: "1.1.13",
    date: "2026-12-30",
    items: [
      "\u624B\u673A\u7AEF\u540C\u6B65\u5217\u8868\u6ED1\u5230\u63A5\u8FD1\u5E95\u90E8\u65F6\u81EA\u52A8\u52A0\u8F7D\u4E0B\u4E00\u9875\uFF0C\u4E0D\u518D\u4F9D\u8D56\u70B9\u51FB\u88AB\u5E95\u90E8\u60AC\u6D6E\u5DE5\u5177\u6761\u6321\u4F4F\u7684\u300C\u52A0\u8F7D\u66F4\u591A\u300D\uFF1B\u5217\u8868\u5E95\u90E8\u7559\u51FA\u60AC\u6D6E\u5DE5\u5177\u6761\u7A7A\u95F4",
      "\u624B\u673A\u7AEF\u6587\u4EF6\u5217\u8868\u9876\u90E8\u65B0\u589E\u56FA\u5B9A\u300C\u540C\u6B65\u5217\u8868\u300D\u6309\u94AE\uFF1B\u4ECE\u300C\u2026\u300D\u83DC\u5355\u5207\u56DE\u6587\u4EF6\u5217\u8868\u540E\u4F1A\u81EA\u52A8\u8865\u56DE\u540C\u6B65\u5217\u8868\u9875\u7B7E\uFF0C\u907F\u514D\u540C\u6B65\u5217\u8868\u5165\u53E3\u6D88\u5931"
    ]
  },
  {
    version: "1.1.12",
    date: "2026-12-30",
    items: [
      "\u540C\u6B65\u5217\u8868\u9762\u677F\u51CF\u91CD\uFF1A\u9876\u90E8\u6458\u8981\u53EA\u7559\u4E0A\u6B21\u540C\u6B65\u65F6\u95F4\uFF0C\u5F85\u540C\u6B65/\u5DF2\u540C\u6B65\u6570\u91CF\u53EA\u770B\u9875\u7B7E\uFF1B\u540C\u6B65\u8FDB\u5EA6\u4E0D\u518D\u91CD\u590D\u961F\u5217\u5F85\u540C\u6B65\u6570\uFF0C\u5E76\u4E14\u548C\u300C\u7ACB\u5373\u540C\u6B65\u300D\u6309\u94AE\u5171\u7528\u540C\u4E00\u884C\uFF0C\u4E0D\u518D\u591A\u4E00\u884C\u4E5F\u4E0D\u7559\u7A7A\u767D",
      "\u9762\u677F\u5E73\u65F6\u4E0D\u518D\u5728\u5E95\u90E8\u91CD\u590D\u663E\u793A\u300C\u5F85\u540C\u6B65 N \u4E2A\u300D\uFF0C\u53EA\u6709\u641C\u7D22\u65F6\u624D\u663E\u793A\u7B5B\u9009\u7ED3\u679C\u6570\u91CF\uFF1B\u6253\u5F00\u540C\u6B65\u5217\u8868\u65F6\uFF0C\u6587\u4EF6\u5217\u8868\u5E95\u90E8\u7684\u540C\u6B65\u72B6\u6001\u884C\u4F1A\u81EA\u52A8\u9690\u85CF\uFF0C\u5207\u56DE\u6587\u4EF6\u5217\u8868\u518D\u663E\u793A"
    ]
  },
  {
    version: "1.1.11",
    date: "2026-12-30",
    items: [
      "\u4FEE\u590D\u65E7\u76EE\u5F55\u5F85\u5220\u9664\u65F6\u88AB\u4E91\u7AEF\u53E6\u4E00\u53F0\u8BBE\u5907\u7684\u5B58\u6D3B\u6587\u4EF6\u963B\u585E\uFF1A\u4E0D\u518D\u6BCF 1.5 \u79D2\u81EA\u52A8\u91CD\u8DD1\u540C\u6B65\uFF0C\u4E5F\u4E0D\u518D\u53CD\u590D\u628A\u65E7\u76EE\u5F55\u4E0B\u7684\u5893\u7891/\u6587\u4EF6\u663E\u793A\u6210\u201C\u5F85\u4E0B\u8F7D\u201D",
      "\u88AB\u963B\u585E\u7684\u76EE\u5F55\u5220\u9664\u73B0\u5728\u4F1A\u660E\u786E\u6807\u4E3A\u201C\u5220\u9664\u5931\u8D25\u201D\u5E76\u8BF4\u660E\u4E91\u7AEF\u8FD8\u6709\u51E0\u4E2A\u6587\u4EF6\u672A\u5220\u9664\uFF0C\u65E7\u76EE\u5F55\u6B8B\u7559\u7D22\u5F15\u4F1A\u81EA\u52A8\u6E05\u7406",
      "\u4FEE\u590D\u540C\u6B65\u5F00\u59CB/\u7ED3\u675F\u65F6\u540C\u6B65\u6309\u94AE\u548C\u8FDB\u5EA6\u884C\u9690\u85CF\u5BFC\u81F4\u7684\u540C\u6B65\u5217\u8868\u6574\u4F53\u4E0A\u4E0B\u8DF3\u52A8\u548C\u95EA\u70C1\uFF0C\u4FDD\u6301\u9762\u677F\u5E03\u5C40\u7A33\u5B9A"
    ]
  },
  {
    version: "1.1.10",
    date: "2026-12-30",
    items: [
      "\u4FEE\u6B63\u62C9\u53D6\u5931\u8D25\u5FEB\u7167\u7684\u8FB9\u754C\u60C5\u51B5\uFF1A\u63A8\u9001\u9636\u6BB5\u5931\u8D25\u65F6\u4E0D\u518D\u8BEF\u628A\u4E0A\u4E00\u8F6E\u8DF3\u8FC7\u7684\u6587\u4EF6\u5F53\u6210\u5F85\u4E0B\u8F7D\u5FEB\u7167\uFF0C\u4E5F\u4E0D\u4F1A\u628A\u672C\u5730\u771F\u6B63\u5F85\u4E0A\u4F20\u7684\u6587\u4EF6\u85CF\u8D77\u6765",
      "\u65B0\u4E00\u8F6E\u62C9\u53D6\u62FF\u5230\u6E05\u5355\u540E\u7ACB\u5373\u4F5C\u5E9F\u4E0A\u4E00\u8F6E\u5931\u8D25\u5FEB\u7167\uFF0C\u907F\u514D\u65E7\u5FEB\u7167\u6B8B\u7559\u5BFC\u81F4\u5F85\u540C\u6B65\u5217\u8868\u663E\u793A\u8FC7\u671F\u6761\u76EE"
    ]
  },
  {
    version: "1.1.9",
    date: "2026-12-30",
    items: [
      "\u540C\u6B65\u5217\u8868\u65B0\u589E\u5355\u6587\u4EF6\u5B9E\u65F6\u540C\u6B65\u8FDB\u5EA6\uFF1A\u6B63\u5728\u4E0B\u8F7D/\u4E0A\u4F20\u7684\u6587\u4EF6\u884C\u4F1A\u663E\u793A\u5C0F\u5706\u73AF\u548C\u767E\u5206\u6BD4\uFF0C\u9762\u677F\u9876\u90E8\u540C\u65F6\u63D0\u793A\u5F53\u524D\u6587\u4EF6\u540D\u4E0E\u8FDB\u5EA6",
      "\u5927\u6587\u4EF6\u6539\u4E3A 1MiB \u5206\u5757\u65AD\u70B9\u4E0B\u8F7D\uFF0C\u5355\u5757\u72EC\u7ACB\u91CD\u8BD5\uFF0C\u4E0D\u518D\u56E0\u4E3A 120 \u79D2\u56FA\u5B9A\u8D85\u65F6\u53CD\u590D\u4ECE\u5934\u4E0A\u4F20/\u4E0B\u8F7D 30MB \u7EA7\u6587\u4EF6",
      "\u4FEE\u590D\u63D2\u4EF6\u70ED\u66F4\u65B0\u6216\u91CD\u542F\u540E\u65E7\u540C\u6B65\u5B9E\u4F8B\u6CA1\u6709\u771F\u6B63\u505C\u6B62\uFF0CiPad \u4E0A\u540C\u65F6\u8DD1\u591A\u5957\u540C\u6B65\u5FAA\u73AF\u3001\u91CD\u590D\u4E0B\u8F7D\u540C\u4E00\u6587\u4EF6\u5E76\u62A2\u5360\u5E26\u5BBD\u7684\u95EE\u9898"
    ],
    fixes: [
      "\u540C\u6B65\u5931\u8D25\u5F85\u673A\u65F6\u4E0D\u518D\u56DE\u9000\u5230\u672A\u6838\u5BF9\u7684 5000+ \u672C\u5730\u6587\u4EF6\uFF0C\u5F85\u540C\u6B65\u6570\u4E0E\u9762\u677F/\u5E95\u680F\u8FDB\u5EA6\u4FDD\u6301\u4E00\u81F4",
      "\u540C\u6B65\u7ED3\u675F\u6216\u53D6\u6D88\u540E\u6E05\u7406\u5355\u6587\u4EF6\u8FDB\u5EA6\u56FE\u6807\uFF0C\u907F\u514D\u6B8B\u7559"
    ]
  },
  {
    version: "1.1.8",
    date: "2026-12-30",
    items: [
      "\u5F85\u540C\u6B65\u5217\u8868\u6062\u590D\u6309\u8DEF\u5F84\u6B63\u5E8F\u6392\u5217\uFF0C\u548C\u540C\u6B65\u5904\u7406\u987A\u5E8F\u4E00\u81F4\uFF0C\u6761\u76EE\u4ECE\u5217\u8868\u9876\u90E8\u4F9D\u6B21\u5F80\u4E0B\u540C\u6B65\u79FB\u9664",
      "\u66F4\u65B0\u5B8C\u6210\u5F39\u7A97\u6587\u6848\u8C03\u6574\uFF1A\u6807\u9898\u300C\u66F4\u65B0\u5DF2\u5C31\u7EEA\u300D\uFF0C\u6B63\u6587\u300CCloud Merge Sync \u5DF2\u66F4\u65B0\u81F3 x.y.z\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548\u3002\u300D\uFF0C\u526F\u63D0\u793A\u6539\u4E3A\u300C\u8BF7\u5B8C\u5168\u9000\u51FA Obsidian\uFF08iPad / iPhone \u53EF\u4ECE\u540E\u53F0\u5212\u6389\uFF09\uFF0C\u518D\u91CD\u65B0\u6253\u5F00\u3002\u300D\uFF0C\u6B21\u6309\u94AE\u6539\u4E3A\u300C\u7A0D\u540E\u300D"
    ]
  },
  {
    version: "1.1.7",
    date: "2026-12-30",
    items: [
      "\u540C\u6B65\u5217\u8868\uFF08\u5F85\u540C\u6B65\uFF09\u540C\u7C7B\u578B\u6761\u76EE\u9ED8\u8BA4\u6309\u8DEF\u5F84\u5012\u5E8F\u6392\u5217\uFF0C\u540C\u6B65\u8FC7\u7A0B\u4E2D\u9876\u90E8\u5185\u5BB9\u4F1A\u968F\u6761\u76EE\u5904\u7406\u53D8\u5316"
    ]
  },
  {
    version: "1.1.6",
    date: "2026-12-30",
    items: [
      "\u540C\u6B65\u72B6\u6001\u80F6\u56CA\u300C\u540C\u6B65\u4E2D / \u5F85\u547D\u300D\u79FB\u5230\u6458\u8981\u884C\u53F3\u4FA7\uFF0C\u53BB\u6389\u9876\u90E8\u5355\u72EC\u7684\u540C\u6B65\u56FE\u6807",
      "\u5220\u9664\u5E95\u90E8\u300C\u590D\u5236\u6E05\u5355\u300D\u6309\u94AE\uFF0C\u53EA\u4FDD\u7559\u8BA1\u6570\u6587\u5B57",
      "\u538B\u7F29\u5934\u90E8\u6458\u8981\u3001\u9875\u7B7E\u3001\u641C\u7D22\u6846\u4E0E\u5E95\u90E8\u95F4\u8DDD\uFF0C\u5217\u8868\u5185\u5BB9\u533A\u62C9\u957F"
    ]
  },
  {
    version: "1.1.5",
    date: "2026-12-30",
    items: [
      "\u5F7B\u5E95\u4FEE\u6B63\u540C\u6B65\u5217\u8868\u5F85\u540C\u6B65\u6570\u865A\u9AD8\uFF1A\u62C9\u53D6/\u626B\u63CF\u9636\u6BB5\u4E0D\u518D\u5C55\u793A\u4EFB\u4F55\u672A\u6838\u5BF9\u7684\u672C\u5730 dirty \u79CD\u5B50\uFF08\u5373\u4F7F\u5DF2\u6709\u7D22\u5F15\u8BB0\u5F55\uFF09\uFF0C\u53EA\u663E\u793A\u672C\u8F6E\u771F\u5B9E\u5F85\u4E0B\u8F7D\u6761\u76EE\uFF0C\u6570\u91CF\u4E0E\u5E95\u680F\u5269\u4F59\u6570\u4E00\u81F4",
      "\u672C\u5730 mtime \u6F02\u79FB\u4EA7\u751F\u7684\u5047\u5F85\u4E0A\u4F20\u6761\u76EE\u8981\u7B49\u4E0A\u4F20\u9636\u6BB5\u54C8\u5E0C\u6838\u5BF9\u786E\u8BA4\u540E\u624D\u4F1A\u8BA1\u5165\u5F85\u540C\u6B65"
    ]
  },
  {
    version: "1.1.4",
    date: "2026-12-30",
    items: [
      "\u5DE6\u4FA7\u680F\u542F\u52A8\u65F6\u5C31\u5E38\u9A7B\u4E00\u4E2A\u975E\u6FC0\u6D3B\u7684\u300C\u540C\u6B65\u5217\u8868\u300D\u9875\u7B7E\uFF1A\u62BD\u5C49\u9876\u90E8\u4E0B\u62C9\u5217\u8868\u4E00\u5F00\u59CB\u5C31\u80FD\u770B\u5230\u5E76\u76F4\u63A5\u5207\u6362\uFF0C\u4E0D\u7528\u5148\u70B9\u6700\u5DE6\u4FA7\u540C\u6B65\u6309\u94AE",
      "\u6536\u8D77\u540C\u6B65\u5217\u8868\u65F6\u6539\u4E3A\u5207\u56DE\u6587\u4EF6\u5217\u8868\u9875\u7B7E\uFF0C\u4E0D\u518D\u5220\u9664\u540C\u6B65\u5217\u8868\u9875\u7B7E\uFF0C\u4E0B\u62C9\u5217\u8868\u91CC\u59CB\u7EC8\u4FDD\u7559\u5165\u53E3",
      "\u641C\u7D22\u6846\u5360\u4F4D\u6587\u5B57\u6539\u4E3A\u300C\u641C\u7D22\u6587\u4EF6\u2026\u300D"
    ]
  },
  {
    version: "1.1.3",
    date: "2026-12-30",
    items: [
      "\u4FEE\u6B63\u540C\u6B65\u5217\u8868\u5728\u62C9\u53D6\u9636\u6BB5\u628A\u672C\u5730\u5BF9\u8D26\u79CD\u5B50\u8BEF\u5F53\u6210\u300C\u5F85\u4E0A\u4F20\u300D\u7684\u95EE\u9898\uFF1A\u62C9\u53D6/\u626B\u63CF\u9636\u6BB5\u6539\u4E3A\u5C55\u793A\u672C\u8F6E\u771F\u5B9E\u5F85\u4E0B\u8F7D\u6761\u76EE\uFF0C\u5904\u7406\u4E00\u9879\u79FB\u9664\u4E00\u9879\uFF0C\u6570\u91CF\u548C\u5E95\u680F\u8FDB\u5EA6\u4E00\u81F4",
      "\u540C\u6B65\u5217\u8868\u5F85\u540C\u6B65\u6570\u4E0D\u518D\u5728\u542F\u52A8\u5BF9\u8D26\u540E\u7A81\u7136\u4ECE\u5C11\u91CF\u8DF3\u6210 5000+ \u7684\u5047\u961F\u5217\uFF1B\u672A\u6838\u5BF9\u5185\u5BB9\u7684\u672C\u5730\u6587\u4EF6\u7B49\u62C9\u53D6\u8BA4\u9886\u5B8C\u6210\u3001\u771F\u6B63\u8FDB\u5165\u4E0A\u4F20\u9636\u6BB5\u540E\u624D\u8BA1\u5165\u5F85\u4E0A\u4F20"
    ]
  },
  {
    version: "1.1.2",
    date: "2026-12-30",
    items: [
      "\u6062\u590D\u79FB\u52A8\u7AEF\u62BD\u5C49\u5E95\u90E8\u539F\u6709\u72B6\u6001\u680F\uFF08\u6587\u4EF6\u6570 / \u540C\u6B65\u72B6\u6001\uFF09\uFF0C\u4E0D\u518D\u9690\u85CF",
      "\u540C\u6B65\u4E2D\u4E0D\u518D\u663E\u793A\u5927\u957F\u6761\u300C\u540C\u6B65\u4E2D\u2026\u300D\u6309\u94AE\uFF0C\u6539\u4E3A\u5217\u8868\u9876\u90E8\u540C\u6B65\u56FE\u6807\u95EA\u70C1\u63D0\u793A",
      "\u8FDB\u5EA6\u6587\u6848\u540C\u65F6\u663E\u793A\u9636\u6BB5\u8FDB\u5EA6\u548C\u961F\u5217\u5F85\u540C\u6B65\u603B\u6570\uFF0C\u4F8B\u5982\u300C\u4E0B\u8F7D\u9636\u6BB5 133 / 534 \xB7 \u961F\u5217\u5F85\u540C\u6B65 5198 \xB7 419KB/s\u300D\uFF0C\u4E0D\u518D\u548C 5000+ \u603B\u6570\u770B\u8D77\u6765\u5BF9\u4E0D\u4E0A"
    ]
  },
  {
    version: "1.1.1",
    date: "2026-12-30",
    items: [
      "\u540C\u6B65\u5217\u8868\u91CC\u7684\u8FDB\u5EA6\u884C\u6539\u4E3A\u300C\u672C\u8F6E\u4E0A\u4F20 / \u4E0B\u8F7D / \u626B\u63CF \u5DF2\u5B8C\u6210 / \u603B\u6570\u300D\uFF0C\u4E0D\u518D\u548C\u603B\u961F\u5217\u7684\u300C\u5F85\u540C\u6B65 / \u5DF2\u540C\u6B65\u300D\u649E\u8BCD",
      "\u53BB\u6389\u9762\u677F\u5185\u91CD\u590D\u7684\u300C\u540C\u6B65\u5217\u8868\u300D\u6807\u9898\uFF1B\u540C\u6B65\u8FDB\u884C\u4E2D\u63D0\u793A\u6539\u4E3A\u300C\u7ED3\u675F\u540E\u81EA\u52A8\u68C0\u67E5\u4E91\u7AEF\u66F4\u65B0\u300D",
      "\u5217\u8868\u884C\u6539\u4E3A\u7D27\u51D1\u5206\u5272\u7EBF\u6837\u5F0F\uFF0C\u538B\u6389\u4E3B\u9898\u81EA\u5E26\u7684\u5361\u7247\u63CF\u8FB9\u4E0E\u95F4\u8DDD\uFF0C\u5FBD\u6807\u5F31\u5316\u4E3A\u7EAF\u6587\u5B57\u8BA1\u6570\u6837\u5F0F",
      "\u540C\u6B65\u5217\u8868\u5C55\u5F00\u65F6\u9690\u85CF\u79FB\u52A8\u7AEF\u62BD\u5C49\u5E95\u680F\uFF0C\u907F\u514D\u6587\u4EF6\u6570\u3001\u540C\u6B65\u8FDB\u5EA6\u4E24\u5C42\u5E95\u680F\u53E0\u5728\u4E00\u8D77"
    ],
    fixes: [
      "\u540C\u6B65\u4E2D\u7981\u7528\u7684\u300C\u540C\u6B65\u4E2D\u2026\u300D\u6309\u94AE\u5728\u7C73\u8272\u4E3B\u9898\u4E0B\u6587\u5B57\u51E0\u4E4E\u4E0D\u53EF\u89C1"
    ]
  },
  {
    version: "1.1.0",
    date: "2026-12-30",
    items: [
      "\u65B0\u589E\u300C\u540C\u6B65\u5217\u8868\u300D\u5DE6\u4FA7\u680F\u9762\u677F\uFF08\u4E0E\u6587\u4EF6\u5217\u8868\u540C\u533A\uFF09\uFF1A\u5F85\u540C\u6B65 / \u5DF2\u540C\u6B65\u4E24\u4E2A\u9875\u7B7E\uFF0C\u652F\u6301\u641C\u7D22\u3001\u5206\u9875\u3001\u70B9\u6761\u76EE\u6253\u5F00\u6587\u4EF6\u3001\u590D\u5236\u6E05\u5355",
      "\u5F85\u540C\u6B65\u5408\u5E76\u672C\u5730\u4E0A\u4F20\u3001\u91CD\u547D\u540D\u3001\u5220\u9664\u3001\u65B0\u5EFA / \u5220\u9664\u76EE\u5F55\u3001\u4E91\u7AEF\u5F85\u4E0B\u8F7D\u548C\u4E0A\u4F20 / \u4E0B\u8F7D\u5931\u8D25\uFF08\u9644\u5931\u8D25\u539F\u56E0\uFF09\uFF1B\u5DF2\u540C\u6B65\u6309\u540C\u6B65\u65F6\u95F4\u5012\u5E8F\u5C55\u793A",
      "\u70B9\u4E1D\u5E26\u540C\u6B65\u6309\u94AE\uFF08\u56FE\u6807\u4E0D\u53D8\uFF09\u6216\u5E95\u680F\u540C\u6B65\u72B6\u6001\u6587\u5B57\u5373\u53EF\u5C55\u5F00 / \u6536\u8D77\u9762\u677F\uFF1BiPad \u4E0A\u521A\u597D\u76D6\u4F4F\u6587\u4EF6\u76EE\u5F55\u533A\uFF0C\u4E0D\u6321\u6700\u5DE6\u5DE5\u5177\u680F\u4E0E\u6B63\u6587\uFF1B\u6536\u8D77\u540E\u6062\u590D\u539F\u4FA7\u680F\u72B6\u6001",
      "\u539F\u4E1D\u5E26\u6309\u94AE\u7684\u300C\u7ACB\u5373\u540C\u6B65 / \u51B2\u7A81\u5904\u7406\u300D\u79FB\u5165\u9762\u677F\u9876\u90E8\u6309\u94AE\u4E0E\u547D\u4EE4\u9762\u677F\uFF08\u300C\u7ACB\u5373\u540C\u6B65\uFF08\u589E\u91CF\uFF09\u300D\u300C\u5168\u91CF\u5BF9\u8D26\u300D\u4FDD\u7559\uFF09\uFF1B\u8BBE\u7F6E\u9875\u65B0\u589E\u300C\u540C\u6B65\u5217\u8868\u300D\u5165\u53E3",
      "\u540C\u6B65\u8BB0\u5F55\u65B0\u589E\u672C\u5730\u5B57\u6BB5 syncedAt\uFF0C\u7528\u4E8E\u5DF2\u540C\u6B65\u5217\u8868\u6309\u6700\u8FD1\u540C\u6B65\u65F6\u95F4\u6392\u5E8F\uFF08\u4E0D\u4E0A\u4F20\u670D\u52A1\u5668\uFF09"
    ]
  },
  {
    version: "1.0.1",
    date: "2026-12-18",
    items: [
      "data.json \u6539\u4E3A\u201C\u5148\u5199\u4E34\u65F6\u6587\u4EF6\u518D\u539F\u5B50\u66FF\u6362\u201D\uFF0C\u5E76\u4E0E sync-queue.json \u5171\u7528\u4E32\u884C\u843D\u76D8",
      "\u72B6\u6001\u680F\u5728\u5B58\u5728\u5F85\u91CD\u8BD5\u6761\u76EE\u65F6\u663E\u793A\u201C\u90E8\u5206\u540C\u6B65 \xB7 \u5F85\u91CD\u8BD5 N \u9879\u201D\uFF0C\u4E0D\u518D\u53EA\u663E\u793A\u201C\u5DF2\u540C\u6B65\u201D"
    ],
    fixes: [
      "\u5199\u5165\u4E2D\u9014\u88AB\u4E2D\u65AD\u65F6 data.json \u53EF\u80FD\u88AB\u622A\u65AD\u635F\u574F\uFF0C\u91CD\u542F\u540E\u5927\u91CF\u6587\u4EF6\u88AB\u8BEF\u6807\u4E3A\u201C\u5F85\u5168\u91CF\u4E0A\u4F20\u201D\u5E76\u5BFC\u81F4\u961F\u5217\u5361\u4F4F"
    ]
  },
  {
    version: "1.0.0",
    date: "2026-12-14",
    items: [
      "\u7ED3\u6784\u8FC1\u79FB\u540E\u7684\u6B63\u5F0F\u7248\uFF1A\u6E90\u7801\u6309\u804C\u8D23\u62C6\u5206",
      "\u7ED9\u6A21\u5757\u8C03\u7528\u5165\u53E3\u8865\u4E86\u7C7B\u578B"
    ],
    fixes: [
      "\u72EC\u7ACB\u51FD\u6570\u91CC\u5F39\u7A97\u8BEF\u7528 this\uFF1A\u6253\u5305\u540E this \u4E0D\u662F\u63D2\u4EF6\u5B9E\u4F8B\uFF0C\u5DF2\u6539\u4E3A\u4F20\u5165 plugin"
    ]
  },
  {
    version: "0.11.8",
    date: "2026-12-11",
    items: [
      "\u76EE\u5F55\u5220\u9664\u8BB0\u5F55\u6539\u4E3A\u6301\u4E45\u5316\uFF1A\u91CD\u542F\u540E\u7EE7\u7EED\u6E05\u7406\u7A7A\u58F3\uFF0C\u4E0D\u518D\u56E0\u4E3A\u5185\u5B58\u4E22\u5931\u800C\u53EA\u7559\u7740\u672C\u5730\u76EE\u5F55",
      "\u5168\u91CF\u4E0A\u4F20\u76EE\u5F55\u524D\u5148\u6309\u8DEF\u5F84\u6838\u5BF9\u670D\u52A1\u7AEF\uFF1A\u670D\u52A1\u7AEF\u5DF2\u5220\u7684\u76EE\u5F55\u4E0D\u518D\u88AB\u672C\u5730\u7A7A\u58F3\u91CD\u65B0\u63A8\u6D3B",
      "\u542F\u52A8\u5BF9\u8D26\u9047\u5230\u201C\u5F85\u5220\u6587\u4EF6\u5939\u4ECD\u5B58\u5728\u201D\u65F6\uFF0C\u771F\u7A7A\u58F3\u5148\u5220\u6389\u5E76\u4FDD\u7559\u5220\u9664\u610F\u56FE\uFF0C\u4E0D\u518D\u4E00\u5F8B\u53D6\u6D88\u5220\u9664",
      "\u670D\u52A1\u7AEF /v1/path-status \u4E0A\u7EBF\u540E\uFF0C\u63A8\u65AD\u5220\u9664\u3001\u76EE\u5F55\u5220\u9664\u3001\u76EE\u5F55\u4E0A\u4F20\u5171\u7528\u540C\u4E00\u4EFD\u6743\u5A01\u72B6\u6001",
      "\u6062\u590D\u6574\u4E2A\u76EE\u5F55\u524D\u663E\u793A\u5C06\u5E26\u56DE\u7684\u5B50\u9879\u6570\u91CF\uFF0C\u5E76\u63D0\u793A\u4F1A\u5305\u542B\u66F4\u65E9\u5355\u72EC\u5220\u9664\u7684\u4FDD\u7559\u671F\u5B50\u9879",
      "\u540C\u540D\u6587\u4EF6/\u76EE\u5F55\u7684\u7C7B\u578B\u5207\u6362\u6539\u4E3A\u663E\u5F0F\u51B2\u7A81\uFF0C\u4E0D\u518D\u9759\u9ED8\u7528\u6587\u4EF6\u66FF\u6362\u5DF2\u5220\u9664\u76EE\u5F55",
      "\u5220\u9664\u4E8B\u4EF6\u6291\u5236\u53EA\u4F5C\u7528\u4E8E\u63D2\u4EF6\u81EA\u5DF1 trash/rmdir \u7684\u8DEF\u5F84\uFF0C5 \u79D2\u5185\u7528\u6237\u624B\u52A8\u5220\u9664\u540C\u4E00\u8DEF\u5F84\u4E0D\u518D\u88AB\u541E"
    ],
    fixes: [
      "iPad \u5220\u9664\u76EE\u5F55\u540E\uFF0CWindows \u7AEF\u5168\u91CF\u540C\u6B65\u628A 13 \u4E2A\u7A7A\u76EE\u5F55\u91CD\u65B0 mkdir \u5230\u670D\u52A1\u7AEF\uFF0C\u5BFC\u81F4\u201C\u5220\u4E86\u53C8\u56DE\u6765\u201D",
      "\u76EE\u5F55\u5220\u9664\u5931\u8D25\u6216\u5F53\u65F6\u8FD8\u6709\u5B50\u9879\u65F6\uFF0C\u6E05\u7406\u8BB0\u5F55\u88AB\u76F4\u63A5\u4E22\u6389\uFF0C\u4E4B\u540E\u6CA1\u6709\u4EFB\u4F55\u91CD\u8BD5",
      "\u6539\u540D\u7559\u4E0B\u7684\u65E7\u8DEF\u5F84\u5893\u7891\u54C8\u5E0C\u4E3A\u7A7A\uFF0C\u65E7\u8BBE\u5907\u91CD\u4F20\u6539\u540D\u524D\u7248\u672C\u65F6\u5893\u7891\u4FDD\u62A4\u5931\u6548",
      "\u76EE\u5F55\u5893\u7891\u6CA1\u6709\u4FDD\u62A4\uFF0C\u4EFB\u4F55\u8BBE\u5907\u7684\u5EFA\u76EE\u5F55\u8BF7\u6C42\u90FD\u80FD\u628A\u5DF2\u5220\u9664\u76EE\u5F55\u6062\u590D"
    ]
  },
  {
    version: "0.11.7",
    date: "2026-12-10",
    items: [],
    fixes: [
      "\u5E95\u680F\u7F51\u901F\u65F6\u6709\u65F6\u65E0\uFF1A\u901F\u7387\u7EDF\u8BA1\u7A97\u53E3\u4ECE 2 \u79D2\u653E\u5BBD\u5230 10 \u79D2\uFF1B\u8FD9\u4E00\u523B\u7B97\u4E0D\u51FA\u65B0\u901F\u5EA6\u65F6\u7EE7\u7EED\u663E\u793A\u4E0A\u4E00\u6B21\u7684\u901F\u5EA6",
      "\u4E0A\u4F20 4MB \u4EE5\u4E0A\u5927\u6587\u4EF6\u65F6\uFF0C\u624B\u673A\u5E95\u680F\u4E0D\u518D\u88AB\u300C\u6587\u4EF6\u540D \u767E\u5206\u6BD4\u300D\u6574\u884C\u66FF\u6362\uFF0C\u4FDD\u7559\u7D27\u51D1\u8FDB\u5EA6\u548C\u7F51\u901F"
    ]
  },
  {
    version: "0.11.6",
    date: "2026-12-10",
    items: [
      "\u624B\u673A/iPad \u6587\u4EF6\u5217\u8868\u5E95\u680F\u7684\u540C\u6B65\u8FDB\u5EA6\u6539\u6210\u7D27\u51D1\u683C\u5F0F\uFF1A\u2193 \u271335 \u25CB76 120KB/s\uFF08\u4E0B\u8F7D \u2193 \u84DD\u8272\u3001\u4E0A\u4F20 \u2191 \u7EFF\u8272\uFF0C\u2713 \u4E3A\u5DF2\u540C\u6B65\u3001\u25CB \u4E3A\u5F85\u540C\u6B65\uFF09\uFF0C\u7F51\u901F\u540C\u4E00\u884C\u663E\u793A\uFF0C\u4E0D\u518D\u88AB\u7701\u7565\u53F7\u622A\u6389",
      "\u626B\u63CF\u9636\u6BB5\u5E95\u680F\u663E\u793A\u300C\u626B\u63CF \u2713N \u25CBM\u300D\uFF1B\u540C\u6B65\u7ED3\u675F\u3001\u5931\u8D25\u3001\u6682\u505C\u7B49\u5176\u4ED6\u5E95\u680F\u6587\u6848\u548C\u684C\u9762\u72B6\u6001\u680F\u4E0D\u53D8"
    ]
  },
  {
    version: "0.11.5",
    date: "2026-12-10",
    items: [
      "\u624B\u673A\u6587\u4EF6\u5217\u8868\u5E95\u680F\uFF08\u6587\u4EF6\u6570\u65C1\uFF09\u663E\u793A\u540C\u6B65\u72B6\u6001\uFF1A\u5DF2\u540C\u6B65/\u5F85\u540C\u6B65\u6587\u4EF6\u6570\u548C\u901F\u5EA6",
      "\u540C\u6B65\u8FDB\u5EA6\u4E0D\u518D\u5F39\u6D6E\u7A97\uFF1B\u81EA\u52A8\u540C\u6B65\u7684\u4E2D\u65AD/\u5931\u8D25\u6539\u5199\u5230\u5E95\u680F",
      "\u5207\u5230\u540E\u53F0\u65F6 data.json \u4E0E\u961F\u5217\u4E00\u5E76\u843D\u76D8\uFF0C\u56DE\u5230\u524D\u53F0\u4ECE\u6E38\u6807\u65AD\u70B9\u7EED\u4F20\uFF1B\u5E95\u680F\u663E\u793A\u300C\u540E\u53F0\u5DF2\u6682\u505C\u300D",
      "\u540C\u6B65\u7ED3\u675F\u7684\u7ED3\u679C\u6C47\u603B\uFF08\u542B\u90E8\u5206\u5931\u8D25\uFF09\u4E0D\u518D\u5F39\u7A97\uFF0C\u6539\u5199\u5230\u5E95\u680F\uFF1B\u79FB\u9664\u4E0D\u518D\u4F7F\u7528\u7684\u8FDB\u5EA6\u6D6E\u7A97\u5165\u53E3",
      "\u901F\u5EA6\u53EA\u7EDF\u8BA1\u771F\u6B63\u7ECF\u7F51\u7EDC\u4F20\u8F93\u7684\u5B57\u8282\uFF08\u4E0B\u8F7D blob\u3001\u4E0A\u4F20\u6210\u529F\u7684\u5185\u5BB9\uFF09\uFF0Cnoop/\u8DF3\u8FC7\u4E0D\u7B97",
      "\u5DF2\u540C\u6B65/\u5F85\u540C\u6B65\u6309\u6587\u4EF6\u8BA1\uFF0C\u4E0D\u542B\u76EE\u5F55\u548C\u5893\u7891"
    ],
    fixes: [
      "\u70B9\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u53EA\u67E5\u8FD9\u4E00\u6B21\uFF1A\u540C\u6B65\u4E2D\u5F53\u573A\u67E5\uFF0C\u6B63\u5728\u67E5\u65F6\u518D\u70B9\u4E0D\u4F1A\u518D\u6392\u4E00\u8F6E"
    ]
  },
  {
    version: "0.11.4",
    date: "2026-12-09",
    items: [],
    fixes: [
      "data.json \u843D\u76D8\uFF1AsaveData \u56E0\u76EE\u6807\u5DF2\u5B58\u5728\u5931\u8D25\u65F6\u6539\u7528\u539F\u5B50\u5199\uFF1B\u542F\u52A8\u53EF\u4ECE data.json.tmp \u6062\u590D\u6E38\u6807",
      "atomicWriteText\uFF1A\u8986\u76D6\u5199\u82E5\u4E5F\u629B Destination file already exists\uFF0C\u5148\u5220\u76EE\u6807\u518D\u5199\uFF0C\u4E14\u6210\u529F\u524D\u4FDD\u7559\u5B8C\u6574 tmp",
      "\u62C9\u53D6\u4E2D\u9014 checkpoint \u843D\u76D8\u5931\u8D25\u4E0D\u518D\u6253\u65AD\u6574\u8F6E\uFF0C\u6E38\u6807\u80FD\u4ECE\u5361\u6B7B\u7684 since \u7EE7\u7EED\u524D\u8FDB",
      "\u82F1\u6587 already exists \u7B97\u672C\u5730\u5199\u76D8\u9519\u8BEF\uFF1BcreateBinary \u649E\u5DF2\u5B58\u5728\u6587\u4EF6\u65F6\u6539 adapter.writeBinary \u8986\u76D6"
    ]
  },
  {
    version: "0.11.3",
    date: "2026-12-09",
    items: [],
    fixes: [
      "\u961F\u5217\u843D\u76D8\uFF1A\u76EE\u6807\u6587\u4EF6\u5DF2\u5B58\u5728\u65F6\u4E5F\u80FD\u66FF\u6362 sync-queue.json\uFF0C\u4E0D\u518D\u56E0 Destination file already exists \u5728\u4E0A\u4F20\u524D\u6574\u8F6E\u5931\u8D25",
      "\u542F\u52A8\u65F6\u82E5 sync-queue.json.tmp \u662F\u66F4\u65B0\u7684\u5408\u6CD5\u5FEB\u7167\u5219\u7528\u5B83\u6062\u590D\uFF0C\u907F\u514D rename \u5931\u8D25\u540E\u4E22\u6389 dirty",
      "\u9759\u9ED8\u540C\u6B65\uFF08\u7F16\u8F91/watch/\u91CD\u8BD5\uFF09\u8FDE\u7EED\u5931\u8D25\u540E\u4E0D\u518D\u5F39\u300C\u540C\u6B65\u5931\u8D25\u300D\u7A97\uFF0C\u53EA\u66F4\u65B0\u72B6\u6001\u680F\uFF1B\u624B\u52A8\u540C\u6B65\u4ECD\u63D0\u793A"
    ]
  },
  {
    version: "0.11.2",
    date: "2026-12-09",
    items: [],
    fixes: [
      "iPad \u589E\u91CF\u6E38\u6807\u5361\u4F4F\u3001\u62C9\u4E0D\u5230\u521A\u6062\u590D\u7684\u6587\u6863\uFF1AfullRescan \u4E0D\u518D\u628A watch/\u7F16\u8F91\u5E26\u8FDB\u5168\u91CF since=0",
      "\u9759\u9ED8\u540C\u6B65\u5931\u8D25\u53EA\u66F4\u65B0\u72B6\u6001\u680F\uFF0C\u4E0D\u518D\u9891\u7E41\u5F39\u5931\u8D25\u7A97\uFF1Bnginx 499 \u548C\u8D85\u65F6\u4E0D\u7B97 watch \u6545\u969C",
      "\u91CD\u5EFA\u57FA\u7EBF\u540E\uFF0C\u672C\u5730\u6709\u800C\u4E91\u7AEF\u6CA1\u6709\u7684\u6587\u4EF6\u4F1A\u8FDB\u5F85\u51B3\u7B56\u5217\u8868\uFF0C\u4E0D\u518D\u9759\u9ED8\u5F53\u65B0\u5EFA\u4E0A\u4F20",
      "\u540C\u6B65\u8FDB\u884C\u4E2D\u6392\u961F\u8865\u8DD1\u4F1A\u4FDD\u7559\u9759\u9ED8\uFF0Cwatch \u8865\u8DD1\u4E0D\u518D\u53D8\u6210\u5927\u58F0\u901A\u77E5",
      "pendingInferredDeletes \u4F1A\u5728\u672C\u8F6E\u771F\u6B63\u6D88\u8D39\uFF0C\u4E0D\u518D\u53EA\u5199\u5165\u4E0D\u5904\u7406",
      "\u5220\u9664\u51B2\u7A81\u526F\u672C\u548C (local) \u5907\u4EFD\u4E0D\u518D\u8BB0\u6210\u5F85\u5220",
      "\u63A8\u65AD\u5220\u9664\u548C\u76EE\u5F55\u5220\u9664\u6539\u8D70 POST /v1/path-status \u6309\u8DEF\u5F84\u6838\u5BF9\uFF1B\u65E7\u670D\u52A1\u7AEF\u81EA\u52A8\u9000\u56DE\u5B8C\u6574\u6E05\u5355"
    ]
  },
  {
    version: "0.11.1",
    date: "2026-12-09",
    items: [
      "\u5FC3\u8DF3\u9ED8\u8BA4 30 \u5206\u949F\u4E14\u53EA\u8DD1\u589E\u91CF\uFF1B\u8BBE\u7F6E\u9879\u6539\u540D\u300C\u81EA\u52A8\u68C0\u67E5\u95F4\u9694\uFF08\u4EC5\u589E\u91CF\uFF09\u300D",
      "\u65B0\u589E\u300C\u6BCF\u65E5\u5168\u91CF\u5BF9\u8D26\u300D\u95F4\u9694\uFF0812/24/48/168 \u5C0F\u65F6\uFF09\uFF0C\u6D3B\u8DC3\u65F6\u5230\u671F\u81EA\u52A8\u6267\u884C",
      "\u624B\u52A8\u62C6\u53CC\u5165\u53E3\uFF1A\u300C\u7ACB\u5373\u540C\u6B65\uFF08\u589E\u91CF\uFF09\u300D\u79D2\u7EA7\u5B8C\u6210\uFF1B\u300C\u5168\u91CF\u5BF9\u8D26\u300D\u72EC\u7ACB\u547D\u4EE4\uFF0B\u8BBE\u7F6E\u6309\u94AE",
      "\u6062\u590D\u5386\u53F2\u7248\u672C/\u6574\u76EE\u5F55\u540E\u6539\u5355\u6587\u4EF6\u589E\u91CF\u62C9\u53D6\uFF0C\u4E0D\u518D\u626B\u5168\u5E93",
      "\u5B9E\u65F6\u76D1\u542C\u8FDE\u7EED\u5931\u8D25 3 \u6B21\u81EA\u52A8\u964D\u7EA7\u4E3A 5 \u5206\u949F\u8F6E\u8BE2\uFF0C\u6210\u529F\u4E00\u8F6E\u540E\u81EA\u52A8\u6062\u590D\u5B9E\u65F6",
      "\u65B0\u589E\u300C\u8C03\u5EA6\u6A21\u5F0F\u300D\u8BBE\u7F6E\uFF1A\u53EF\u4E00\u952E\u56DE\u6EDA\u65E7\u7248\u5B9A\u65F6\u5168\u91CF\u884C\u4E3A"
    ],
    fixes: [
      "\u5931\u8D25\u91CD\u8BD5\u9000\u907F\u7EDF\u4E00\u4E3A 1s/2s/5s/10s/30s\uFF0B\u6296\u52A8\uFF0C\u9650\u6D41\uFF08429\uFF09\u4F18\u5148\u6309 Retry-After"
    ]
  },
  {
    version: "0.11.0",
    date: "2026-12-09",
    items: [
      "\u534A\u4E3B\u52A8\u540C\u6B65 Phase 1\uFF1A\u5B9A\u65F6/watch \u53EA\u8DD1\u589E\u91CF\uFF08\u62C9 since \u6E38\u6807\uFF0B\u63A8\u6539\u52A8\u961F\u5217\uFF09\uFF0C\u4E0D\u518D\u6BCF 5 \u5206\u949F\u5168\u5E93\u626B\u63CF",
      "\u672A\u4E0A\u4F20\u7F16\u8F91\u771F\u6301\u4E45\u5316\uFF1A\u65B0\u589E sync-queue.json \u961F\u5217\u6587\u4EF6\uFF0C\u7F16\u8F91\u540E 1 \u79D2\u5185\u843D\u76D8\uFF0C\u6740\u8FDB\u7A0B/\u91CD\u542F\u4E0D\u4E22",
      "\u542F\u52A8/\u56DE\u5230\u524D\u53F0\u672C\u5730\u5BF9\u8D26\uFF1A\u5173\u95ED\u671F\u95F4\u5916\u90E8\u5DE5\u5177\u65B0\u589E/\u4FEE\u6539\u7684\u6587\u4EF6\u542F\u52A8\u5373\u8865\u4F20\uFF0C\u4E0D\u7528\u7B49\u5168\u91CF",
      "\u76EE\u5F55\u65B0\u5EFA/\u5220\u9664\u5728\u589E\u91CF\u8F6E\u751F\u6548\uFF1B\u5220\u9664\u961F\u5217\u7C7B\u578B\u5316\uFF0C\u91CD\u542F\u4E0D\u4E22\u5F85\u5220\u610F\u56FE",
      "\u670D\u52A1\u5668\u56DE\u6EDA/\u6362\u5E93/\u8D85\u957F\u79BB\u7EBF\u4FDD\u62A4\uFF1A\u8FDB\u5165\u53EA\u8BFB\u6838\u5BF9\uFF0C\u786E\u8BA4\u540E\u624D\u91CD\u5EFA\u57FA\u7EBF\uFF0C\u4E0D\u4F1A\u628A\u65E7\u7A3F\u63A8\u56DE\u65B0\u5E93",
      "\u663E\u5F0F\u6279\u91CF\u5220\u9664 >100 \u6761\uFF1A\u4E00\u6B21\u786E\u8BA4\u540E\u7EE7\u7EED\u5220\u5230\u6E05\u7A7A\uFF0C\u4E0D\u518D\u534A\u622A\u5361\u6B7B"
    ],
    fixes: [
      "\u7F16\u8F91\u51B2\u7A81\u526F\u672C/(local\u2026)\u5907\u4EFD\u540E\u4E0D\u518D\u51FA\u73B0 1.5 \u79D2\u4E00\u6B21\u7684\u540C\u6B65\u7A7A\u8F6C",
      "watch \u89E6\u53D1\u7684\u540C\u6B65\u4E0D\u518D\u6BCF\u6B21\u5F39\u300C\u4E0A\u4F20 0\uFF5C\u4E0B\u8F7D 1\u300D\u901A\u77E5",
      "\u5220\u9664\u95F8\u95E8\u6539\u4E3A >20 \u6761\u6216\u5927\u5E93 >5% \u624D\u62E6\u622A\uFF0C\u5C0F\u5E93\u5220\u4E00\u4E24\u4E2A\u6587\u4EF6\u4E0D\u518D\u88AB\u8BEF\u62E6"
    ]
  },
  {
    version: "0.10.7",
    date: "2026-12-09",
    fixes: [
      "\u641C\u7D22\u9762\u677F\u9AD8\u5EA6\u56FA\u5B9A\uFF0C\u5207\u6362\u300C\u5F53\u524D\u7B14\u8BB0 / \u5168\u90E8\u7B14\u8BB0\u300D\u65F6\u7A97\u53E3\u4E0D\u518D\u8DF3\u52A8",
      "\u641C\u7D22\u65F6\u5148\u4FDD\u7559\u65E7\u7ED3\u679C\uFF0C\u7B49\u65B0\u7ED3\u679C\u5230\u8FBE\u518D\u6574\u4F53\u66FF\u6362\uFF0C\u4E0D\u518D\u95EA\u6210\u7A7A\u767D",
      "\u8303\u56F4\u6807\u7B7E\u70B9\u51FB\u4E0D\u518D\u62A2\u7126\u70B9\uFF0C\u952E\u76D8\u4E0D\u4F1A\u56E0\u4E3A\u5207\u6362\u800C\u6536\u8D77"
    ],
    items: []
  },
  {
    version: "0.10.6",
    date: "2026-12-09",
    items: [
      "\u641C\u7D22\u9762\u677F\u5207\u6362\u300C\u5F53\u524D\u7B14\u8BB0 / \u5168\u90E8\u7B14\u8BB0\u300D\u4E0D\u518D\u95EA\u8DF3\uFF1A\u7ED3\u679C\u9010\u6761\u8FFD\u52A0\u3001\u5217\u8868\u9AD8\u5EA6\u56FA\u5B9A\u3001\u70B9\u6807\u7B7E\u4E0D\u62A2\u7126\u70B9",
      "\u641C\u7D22\u9762\u677F\u65B0\u589E\u300C\u6700\u8FD1\u641C\u7D22\u300D\uFF1A\u81EA\u52A8\u8BB0\u4F4F\u6700\u8FD1 12 \u4E2A\u8BCD\uFF0C\u70B9\u4E00\u4E0B\u91CD\u641C\uFF0C\u53EF\u5355\u6761\u5220\u9664\u6216\u4E00\u952E\u6E05\u7A7A"
    ]
  },
  {
    version: "0.10.5",
    date: "2026-12-09",
    items: [
      "\u7F16\u8F91\u3001\u9605\u8BFB\u9875\u9762\u53F3\u4E0A\u89D2\u65B0\u589E\u300C\u641C\u7D22\u300D\uFF1A\u8F93\u5165\u5373\u641C\uFF0C\u300C\u5F53\u524D\u7B14\u8BB0 / \u5168\u90E8\u7B14\u8BB0\u300D\u53EF\u5207\u6362\uFF0C\u7ED3\u679C\u5E26\u884C\u53F7\uFF0C\u2191\u2193 \u9009\u62E9\u3001Enter \u8DF3\u8F6C"
    ]
  },
  {
    version: "0.10.4",
    date: "2026-12-09",
    fixes: [
      "\u81EA\u52A8\u201C\u4FDD\u7559\u670D\u52A1\u7AEF\u7248\u672C\u201D\u540E\u540C\u6B65\u6E05\u7406\u51B2\u7A81\u526F\u672C\u548C\u8BB0\u5F55\uFF0C\u4E0D\u518D\u51FA\u73B0\u201C\u89E3\u51B3\u4E86\u53C8\u56DE\u6765\u201D",
      "\u4E3B\u6587\u4EF6\u6CA1\u6709\u51B2\u7A81\u6807\u8BB0\u65F6\uFF0C\u201C\u5904\u7406\u201D\u6539\u4E3A\u6253\u5F00\u5E76\u6392\u5BF9\u6BD4\uFF0C\u4E0D\u518D\u63D0\u793A\u201C\u6CA1\u6709\u51B2\u7A81\u6807\u8BB0\u201D",
      "\u62C9\u53D6\u5931\u8D25\u7684\u8DEF\u5F84\u4E0D\u518D\u8FDB\u5165\u5220\u9664\u5217\u8868\uFF0C\u5F00\u542F\u6279\u91CF\u5220\u9664\u4E5F\u4E0D\u4F1A\u8BEF\u5220",
      "(local \u2026) \u5907\u4EFD\u53EA\u7559\u672C\u5730\u3001\u4E0D\u518D\u4E0A\u4F20\uFF1B\u540C\u5185\u5BB9\u5907\u4EFD\u81EA\u52A8\u590D\u7528",
      "\u6539\u540D\u540E\u3001\u540C\u6B65\u524D\u7684\u7F16\u8F91\u4E0D\u518D\u88AB\u6E05\u6389 dirty\uFF0C\u53EF\u6B63\u5E38\u589E\u91CF\u4E0A\u4F20",
      "\u540C\u6B65\u5927\u6587\u4EF6\u65F6\u4E0D\u518D\u541E\u6389\u5176\u4ED6\u7B14\u8BB0\u7684\u7F16\u8F91\u4E8B\u4EF6",
      "\u6709\u51B2\u7A81\u65F6\u70B9 ribbon \u76F4\u63A5\u8FDB\u51B2\u7A81\u5217\u8868\uFF1B\u5220\u9664\u526F\u672C/\u6E05\u7406\u8BB0\u5F55\u9700\u4E8C\u6B21\u786E\u8BA4"
    ],
    items: []
  },
  {
    version: "0.10.3",
    date: "2026-12-08",
    fixes: [
      "\u5220\u9664/\u5F52\u6863\u51B2\u7A81\u526F\u672C\u65F6\u540C\u6B65\u6E05\u6389 dirtyDeleted\uFF0C\u907F\u514D\u6B8B\u7559\u5220\u9664\u610F\u56FE\u4E0B\u4E00\u8F6E\u518D\u649E\u670D\u52A1\u7AEF",
      "\u670D\u52A1\u7AEF\u8FD4\u56DE\u7A7A conflict_path \u65F6\u4E0D\u518D\u8BEF\u5339\u914D\u65E7\u51B2\u7A81\u8BB0\u5F55"
    ],
    items: []
  },
  {
    version: "0.10.2",
    date: "2026-12-08",
    fixes: [
      "\u51B2\u7A81\u8BB0\u5F55\u6309 conflictPath \u533A\u5206\uFF1A\u540C\u4E00\u4E3B\u6587\u4EF6\u6709\u591A\u4EFD\u526F\u672C\u65F6\u5404\u7559\u4E00\u6761\uFF0C\u4E0D\u518D\u4E92\u76F8\u8986\u76D6\u6210\u5B64\u513F",
      "\u5C31\u5730\u89E3\u51B3\u6309\u5F53\u524D\u884C\u4F20\u5165\u7684\u526F\u672C\u8DEF\u5F84\u627E\u8BB0\u5F55\uFF0C\u907F\u514D\u591A\u526F\u672C\u65F6\u5220\u9519\u90A3\u4E00\u4EFD",
      "\u67E5\u770B\u5931\u8D25\u6587\u4EF6\u91CC\u7684\u590D\u5236\u515C\u5E95\u52A0\u4E8C\u6B21\u4FDD\u62A4\uFF0C\u526A\u8D34\u677F\u4E0D\u53EF\u7528\u65F6\u7ED9\u51FA\u660E\u786E\u63D0\u793A"
    ],
    items: []
  },
  {
    version: "0.10.1",
    date: "2026-12-08",
    fixes: [
      "\u540C\u8DEF\u5F84\u4ECE\u6587\u4EF6\u53D8\u6210\u76EE\u5F55\u65F6\u4E0D\u518D\u56E0\u65E7 hash \u76F8\u540C\u8BEF\u5224 noop\uFF0C\u7C7B\u578B\u51B2\u7A81\u4F1A\u8FDB\u5165\u8DF3\u8FC7/\u5F85\u5904\u7406\u800C\u4E0D\u662F\u9759\u9ED8\u5361\u4F4F",
      "\u5927\u6587\u4EF6 mtime \u5BB9\u5DEE\u5728\u672C\u5730\u5339\u914D\u548C\u4E0A\u4F20\u540E\u7ADE\u6001\u5224\u65AD\u91CC\u7EDF\u4E00\u4E3A 2 \u79D2\uFF0C\u51CF\u5C11 iOS \u56DE\u5199\u6F02\u79FB\u5BFC\u81F4\u7684\u5047\u51B2\u7A81/\u91CD\u4F20",
      "\u53D6\u6D88\u540C\u6B65\u540E\u7B49\u65E7\u8F6E\u771F\u6B63\u9000\u51FA\u518D\u653E\u5F00\uFF0C\u907F\u514D\u65E7\u8F6E\u672A\u7ED3\u675F\u65F6\u65B0\u4E00\u8F6E\u540C\u65F6\u5199\u7D22\u5F15",
      "\u4ECE\u5386\u53F2\u7248\u672C\u6062\u590D\u4E0D\u518D\u8BEF\u6E05\u540C\u4E00\u6587\u4EF6\u7684\u5176\u4ED6\u51B2\u7A81\u526F\u672C\u8BB0\u5F55"
    ],
    items: []
  },
  {
    version: "0.10.0",
    date: "2026-12-08",
    fixes: [
      "\u63A8\u65AD\u5220\u9664\u4E0D\u8BBA\u591A\u5C11\u6761\u90FD\u5148\u6309\u670D\u52A1\u7AEF\u6E05\u5355\u6838\u5BF9\uFF0C\u5835\u4F4F 12\u201319 \u6761\u7ED5\u8FC7 20 \u6761\u95F8\u95E8\u7684\u7F3A\u53E3",
      "\u670D\u52A1\u5668/\u4ED3\u5E93 ID \u53D8\u66F4\u65F6\u81EA\u52A8\u6E05\u7A7A lastRev \u4E0E\u672C\u5730\u7D22\u5F15\uFF0C\u4E0D\u518D\u62FF\u65E7\u6E38\u6807\u62C9\u65B0\u5E93",
      "\u62C9\u53D6\u5355\u4E2A\u6587\u4EF6\u5931\u8D25\u4E0D\u518D\u963B\u585E\u6574\u5E93\u4E0A\u4F20\uFF1A\u5931\u8D25\u9879\u8FDB deferred \u91CD\u8BD5\uFF0C\u53EA\u8DF3\u8FC7\u8BE5\u8DEF\u5F84",
      "\u51B2\u7A81\u526F\u672C\u53EF\u9010\u6761\u5220\u9664\uFF1B\u6062\u590D\u7248\u672C/\u5C31\u5730\u89E3\u51B3\u540E\u540C\u6B65\u6E05\u7406\u526F\u672C\uFF1B\u6E05\u9664\u8BB0\u5F55\u4E0D\u518D\u8C0E\u62A5",
      "\u51B2\u7A81\u89E3\u51B3\u524D\u6821\u9A8C\u6587\u4EF6\u672A\u88AB\u6539\u8FC7\uFF0C\u907F\u514D\u7528\u6253\u5F00\u65F6\u7684\u65E7\u6B63\u6587\u6574\u4EFD\u8986\u76D6",
      "\u5893\u7891\u9047\u5230\u672C\u5730\u540C\u540D\u76EE\u5F55\u76F4\u63A5\u8DF3\u8FC7\uFF0C\u4E0D\u518D\u53EF\u80FD\u9012\u5F52 trash \u6574\u4E2A\u76EE\u5F55",
      "\u670D\u52A1\u7AEF chunk/finish \u6309 upload id \u4E92\u65A5\uFF0C\u6162\u5BA2\u6237\u7AEF\u4E0D\u518D\u963B\u585E\u5176\u4ED6\u4E0A\u4F20",
      "\u63D2\u4EF6\u542F\u52A8\u65F6\u5148\u88C5\u56DE files/conflicts \u7B49\u7D22\u5F15\u518D\u843D\u76D8\uFF0C\u907F\u514D\u5347\u7EA7\u77AC\u95F4\u7528\u7A7A\u5BF9\u8C61\u8986\u76D6\u672C\u5730\u7D22\u5F15"
    ],
    items: [
      "\u540C\u6B65\u8FDB\u5EA6\u6D6E\u7A97\u52A0\u53D6\u6D88\u6309\u94AE\uFF1B\u81EA\u52A8\u540C\u6B65\u8D85\u8FC7 1.5 \u79D2\u624D\u663E\u793A\u8FDB\u5EA6",
      "\u7F16\u8F91\u89E6\u53D1\u7684\u81EA\u52A8\u540C\u6B65\u4E0D\u518D\u5F39\u6210\u529F\u63D0\u793A",
      "\u66F4\u65B0\u5931\u8D25\u4E0D\u518D\u6C38\u4E45\u6302\u201C\u6B63\u5728\u66F4\u65B0\u5230\u2026\u201D\uFF0C\u66F4\u65B0\u5B8C\u6210\u5F39\u7A97\u52A0\u201C\u7ACB\u5373\u91CD\u542F\u201D",
      "\u5931\u8D25\u63D0\u793A\u5E26\u524D 3 \u4E2A\u5931\u8D25\u8DEF\u5F84\uFF1B\u547D\u4EE4\u9762\u677F\u53EF\u67E5\u770B/\u590D\u5236\u5168\u90E8\u5931\u8D25\u8DEF\u5F84\uFF1B\u6E05\u7406\u5931\u8D25\u4E0D\u518D\u8BA1\u6210\u529F",
      "\u672C\u673A\u4EE4\u724C\u540A\u9500\u9700\u4E8C\u6B21\u786E\u8BA4\uFF1B\u957F\u8F6E\u8BE2 401/403 \u660E\u786E\u63D0\u793A",
      "\u624B\u673A\u7AEF\u51B2\u7A81\u5BF9\u6BD4\u6539\u4E3A\u4E0A\u4E0B\u5355\u5217",
      "\u5927\u4E8E 4MB \u6587\u4EF6 mtime \u5BB9\u5DEE\u653E\u5BBD\u5230 2 \u79D2\uFF0C\u51CF\u5C11\u53CD\u590D\u91CD\u4F20"
    ]
  },
  {
    version: "0.9.19",
    date: "2026-12-08",
    fixes: [
      "\u4E0A\u4F20\u5B8C\u6210\u540E\u5224\u65AD\u672C\u5730\u662F\u5426\u53C8\u88AB\u4FEE\u6539\u65F6\uFF0Cmtime \u5BB9\u5DEE\u4ECE 1ms \u653E\u5BBD\u5230 2ms\uFF0C\u907F\u514D JSON \u53D6\u6574\u628A\u6210\u529F\u7684\u4E0A\u4F20\u8BEF\u5224\u6210\u7ADE\u6001\u3001\u53CD\u590D\u91CD\u4F20\u5927\u9644\u4EF6"
    ],
    items: []
  },
  {
    version: "0.9.18",
    date: "2026-12-08",
    fixes: [
      "mtime \u6BD4\u8F83\u653E\u5BBD 2ms \u5BB9\u5DEE\uFF0C\u4FEE\u590D JSON \u53D6\u6574\u5BFC\u81F4 4MB \u4EE5\u4E0A\u5927\u9644\u4EF6\u6BCF\u8F6E\u88AB\u8BEF\u5224\u4FEE\u6539\u3001\u53CD\u590D\u91CD\u4F20"
    ],
    items: []
  },
  {
    version: "0.9.17",
    date: "2026-12-08",
    fixes: [
      "\u63A8\u65AD\u5220\u9664\u8FBE\u5230 20 \u6761\u65F6\uFF0C\u4E0D\u518D\u76F4\u63A5\u4E2D\u6B62\uFF1A\u5148\u6309\u670D\u52A1\u7AEF\u6E05\u5355\u6838\u5BF9\uFF0C\u670D\u52A1\u7AEF\u8FD8\u6D3B\u7740\u7684\u6587\u4EF6/\u76EE\u5F55\u62C9\u56DE\u672C\u5730\uFF0C\u5893\u7891\u53EA\u6E05\u7D22\u5F15\uFF0C\u7EDD\u4E0D\u628A\u7F3A\u5931\u8BEF\u5224\u6210\u4E91\u7AEF\u5220\u9664",
      "\u62C9\u53D6\u5893\u7891\u65F6\u672C\u5730\u56DE\u6536\u7AD9\u5220\u9664\u5931\u8D25\uFF0C\u6539\u4E3A\u4FDD\u7559\u5893\u7891\u4E0B\u8F6E\u91CD\u8BD5\uFF0C\u4E0D\u518D\u8BA9\u6574\u8F6E\u540C\u6B65\u5931\u8D25\u6216\u6E05\u6389\u7D22\u5F15",
      "\u6BCF 7 \u5929\u81EA\u52A8\u5168\u91CF\u5BF9\u8D26\u4E00\u6B21\uFF0C\u515C\u5E95 lastRev \u8D8A\u8FC7\u5893\u7891\u9020\u6210\u7684\u65E7\u6587\u4EF6\u6C38\u4E45\u6B8B\u7559"
    ],
    items: []
  },
  {
    version: "0.9.16",
    date: "2026-12-08",
    fixes: [
      "\u51B2\u7A81\u526F\u672C\u4E0D\u518D\u5F53\u666E\u901A\u7B14\u8BB0\u4E0A\u4F20\uFF1A\u65E7\u8BBE\u5907\u4E0D\u4F1A\u518D\u628A\u670D\u52A1\u7AEF\u5DF2\u5220\u7684 (conflict \u2026) \u6587\u4EF6\u63A8\u6D3B",
      "\u670D\u52A1\u7AEF\u5893\u7891\u5230\u8FBE\u65F6\uFF0C\u672C\u5730\u5220\u9664\u5931\u8D25\u4E0D\u518D\u6E05\u6389\u7D22\u5F15\u8BB0\u5F55\uFF0C\u907F\u514D\u4E0B\u4E00\u8F6E\u628A\u65E7\u6587\u4EF6\u5F53\u65B0\u6587\u4EF6\u91CD\u65B0\u4E0A\u4F20",
      "\u5220\u9664\u51B2\u7A81\u526F\u672C\u65F6\u540C\u65F6\u6E05\u6389 conflictPath \u8BB0\u5F55\uFF0C\u624B\u673A\u7AEF\u4E0D\u518D\u6302\u7740\u6253\u4E0D\u5F00\u7684\u65E7\u51B2\u7A81",
      "\u63D2\u4EF6\u5347\u7EA7\u540E\u81EA\u52A8\u5168\u91CF\u5BF9\u8D26\u4E00\u6B21\uFF0C\u6E05\u6389\u65E7\u7248\u672C\u6F0F\u6389\u7684\u5893\u7891\uFF0C\u5E76\u628A\u670D\u52A1\u7AEF\u6709\u3001\u672C\u5730\u7F3A\u7684\u6587\u4EF6\u8865\u56DE\u6765"
    ],
    items: []
  },
  {
    version: "0.9.15",
    date: "2026-12-08",
    items: [
      "\u540C\u6B65\u626B\u63CF\u9636\u6BB5\u663E\u793A\u201C\u626B\u63CF \u5DF2\u5B8C\u6210 / \u672A\u5B8C\u6210\u201D\uFF0C\u6BCF 100 \u4E2A\u6587\u4EF6\u8BA9\u51FA\u4E00\u6B21\u754C\u9762\uFF0C\u4E0D\u518D\u770B\u8D77\u6765\u50CF\u5361\u6B7B",
      "\u62C9\u53D6\u3001\u4E0A\u4F20\u3001\u5220\u9664\u3001\u6700\u7EC8\u56DE\u62C9\u56DB\u4E2A\u9636\u6BB5\u5206\u522B\u843D\u76D8\uFF1B\u4E2D\u9014\u9000\u51FA\u6216\u5207\u540E\u53F0\uFF0C\u4E0D\u7528\u4ECE\u5934\u4E0A\u4F20"
    ]
  },
  {
    version: "0.9.14",
    date: "2026-12-08",
    fixes: [
      "\u63A8\u65AD\u5220\u9664\u8D85\u8FC7 20 \u6761\u65F6\u76F4\u63A5\u4E2D\u6B62\u672C\u8F6E\uFF0C\u4E0D\u518D\u51FA\u73B0\u201C\u5BA2\u6237\u7AEF\u653E\u884C\u3001\u670D\u52A1\u7AEF\u5220\u5230 100 \u6761 409\u201D\u53EA\u5220\u4E00\u534A\u7684\u60C5\u51B5",
      "\u663E\u5F0F\u6279\u91CF\u5220\u9664\u649E\u5230\u670D\u52A1\u7AEF 100 \u6761/10 \u79D2\u4FDD\u62A4\u65F6\uFF0C\u7B49\u7A97\u53E3\u8FC7\u53BB\u7EE7\u7EED\u5220\uFF0C\u4E0D\u518D\u5220\u5230\u4E00\u534A\u5C31\u505C",
      "\u5220\u9664\u76EE\u5F55\u524D\u5148\u67E5\u670D\u52A1\u7AEF\u5B58\u6D3B\u5B50\u9879\uFF1B\u6709\u5B50\u9879\u5C31\u4FDD\u7559\u5220\u9664\u610F\u56FE\uFF0C\u4E0B\u4E00\u8F6E\u518D\u8BD5\uFF0C\u4E0D\u518D\u88AB 409 need-children \u6C38\u4E45\u653E\u5F03"
    ],
    items: []
  },
  {
    version: "0.9.11",
    date: "2026-12-06",
    items: [
      "\u4FEE\u590D\u540C\u6B65\u8FDB\u884C\u4E2D\u70B9\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u53EA\u95EA\u4E00\u4E0B\u3001\u6CA1\u6709\u7ED3\u679C\u7684\u95EE\u9898\uFF1B\u540C\u6B65\u7ED3\u675F\u540E\u4F1A\u81EA\u52A8\u518D\u68C0\u67E5\uFF0C\u6700\u65B0\u7248\u672C\u4F1A\u76F4\u63A5\u63D0\u793A"
    ]
  },
  {
    version: "0.9.10",
    date: "2026-12-06",
    items: [
      "\u51B2\u7A81\u5BF9\u6BD4\u91CC\u7684\u7B2C\u4E00\u4EBA\u79F0\u6539\u6210\u300C\u672C\u5730\u300D\uFF0C\u548C\u670D\u52A1\u5668\u7248\u672C\u533A\u5206\u5F97\u66F4\u6E05\u695A"
    ]
  },
  {
    version: "0.9.9",
    date: "2026-12-06",
    items: [
      "\u628A\u300C\u5173\u4E8E\u300D\u5F39\u7A97\u548C\u63D2\u4EF6\u63CF\u8FF0\u6539\u6210\u4E86\u66F4\u81EA\u7136\u7684\u8BF4\u6CD5"
    ]
  },
  {
    version: "0.9.8",
    date: "2026-12-06",
    items: [
      "\u8BBE\u5907\u6388\u6743\u6539\u6210\u6309\u8BBE\u5907\u663E\u793A\uFF1A\u540C\u4E00\u53F0\u8BBE\u5907\u6362\u8FC7\u4EE4\u724C\u53EA\u5360\u4E00\u884C\uFF1B\u6CA1\u5728\u7528\u7684\u65E7\u4EE4\u724C\u6536\u8FDB\u300C\u672A\u4F7F\u7528\u7684\u4EE4\u724C\u300D\uFF0C\u53EF\u4EE5\u9010\u6761\u6E05\u7406",
      "\u670D\u52A1\u7AEF\u7248\u672C\u4E0D\u591F\u65F6\uFF0C\u5F39\u7A97\u4F1A\u76F4\u63A5\u663E\u793A\u5F53\u524D\u7248\u672C\u5E76\u63D0\u793A\u5347\u7EA7\uFF08\u4F8B\u5982 0.10.0 \u9700\u8981\u5347\u5230 0.11.4 \u624D\u4F1A\u51FA\u73B0 Windows/\u624B\u673A\uFF09",
      "\u68C0\u67E5\u66F4\u65B0\u6539\u6210\u4E00\u6B21\u6027\u8BF7\u6C42\uFF0C\u4E0D\u518D\u56E0\u4E3A\u91CD\u8BD5\u5361\u4E8C\u5341\u591A\u79D2"
    ]
  },
  {
    version: "0.9.7",
    date: "2026-12-06",
    items: [
      "\u8BBE\u5907\u6388\u6743\u5217\u8868\u4E5F\u4F1A\u663E\u793A\u7528\u4E3B\u4EE4\u724C\u7684\u8BBE\u5907\uFF08\u540D\u79F0\u3001IP\u3001\u5E73\u53F0\u3001\u6700\u8FD1\u6D3B\u8DC3\uFF09\uFF0C\u6807\u300C\u4E3B\u4EE4\u724C\u300D\uFF1B\u8FD9\u7C7B\u8BBE\u5907\u4E0D\u80FD\u5355\u72EC\u540A\u9500",
      "\u63D2\u4EF6\u4F1A\u628A\u8BBE\u5907\u540D\u548C\u5E73\u53F0\u4E00\u5E76\u544A\u8BC9\u81EA\u5DF1\u7684\u670D\u52A1\u5668\uFF08\u4E0D\u4F1A\u53D1\u7ED9 GitHub\uFF09"
    ],
    fixes: ["\u914D\u5408\u670D\u52A1\u7AEF 0.11.2\uFF1AWindows / \u624B\u673A\u5373\u4F7F\u8FD8\u5728\u7528\u4E3B\u4EE4\u724C\uFF0C\u4E5F\u80FD\u5728\u5217\u8868\u91CC\u770B\u5230"]
  },
  {
    version: "0.9.6",
    date: "2026-12-06",
    items: [
      "\u5220\u9664\u524D\u6309\u6587\u4EF6\u7CFB\u7EDF\u590D\u6838\uFF1AObsidian \u7D22\u5F15\u6CA1\u52A0\u8F7D\u5168\u65F6\uFF08\u4F8B\u5982\u672C\u5730\u53EA\u626B\u5230 1599/1848 \u4E2A\uFF09\uFF0C\u8DEF\u5F84\u8FD8\u5728\u5C31\u8DF3\u8FC7\u5220\u9664\uFF0C\u4E0D\u518D\u4E2D\u6B62\u6574\u8F6E\u540C\u6B65\uFF0C\u4E5F\u4E0D\u4F1A\u8BEF\u5220\u4E91\u7AEF",
      "\u5D4C\u5957\u5728\u5B50\u76EE\u5F55\u91CC\u7684 .git / .obsidian / .trash \u4E0D\u518D\u540C\u6B65",
      "\u8BBE\u5907\u4EE4\u724C\u5F39\u7A97\u8865\u4E86\u4E00\u53E5\uFF1A\u7528\u4E3B\u4EE4\u724C\u7684\u8BBE\u5907\u4E0D\u4F1A\u51FA\u73B0\u5728\u5217\u8868\u91CC"
    ]
  },
  {
    version: "0.9.5",
    date: "2026-12-06",
    items: [
      "\u68C0\u67E5\u66F4\u65B0\uFF1A\u670D\u52A1\u5668\u548C GitHub \u5E76\u884C\u67E5\u8BE2\uFF1B\u81EA\u52A8\u68C0\u67E5\u8FD8\u6CA1\u7ED3\u675F\u65F6\u70B9\u624B\u52A8\u68C0\u67E5\u4F1A\u6392\u961F\uFF0C\u4E0D\u518D\u53EA\u95EA\u4E00\u4E0B\u63D0\u793A",
      "\u4E0B\u8F7D\u5B8C\u6210\u540E\u5F39\u7A97\u63D0\u793A\u91CD\u542F\uFF0C\u8BBE\u7F6E\u9875\u6309\u94AE\u4F1A\u53D8\u6210\u300C\u91CD\u542F\u540E\u751F\u6548\u300D"
    ],
    fixes: [
      "\u8BF7\u6C42 GitHub \u65F6\u4E0D\u518D\u5E26\u4E0A\u540C\u6B65\u4EE4\u724C",
      "\u66F4\u65B0\u5931\u8D25\u65F6\u63D0\u793A\u53EF\u4EE5\u6539\u7528 BRAT \u66F4\u65B0"
    ]
  },
  {
    version: "0.9.4",
    date: "2026-12-06",
    items: [
      "\u8BBE\u7F6E\u9875\u63A7\u4EF6\u5C3A\u5BF8\u7EDF\u4E00\uFF1A\u6309\u94AE\u3001\u8F93\u5165\u6846\u3001\u4E0B\u62C9\u6846\u9AD8\u5EA6 30\u201332px\uFF0C\u5B57\u53F7\u548C\u6807\u9898\u6BD4\u4F8B\u534F\u8C03\uFF1B\u5F00\u5173\u7F29\u5C0F\uFF1B\u53BB\u6389\u5361\u7247\u80CC\u666F\u548C\u591A\u4F59\u95F4\u8DDD\uFF0C\u5217\u8868\u66F4\u7D27\u51D1"
    ]
  },
  {
    version: "0.9.3",
    date: "2026-12-06",
    items: [
      "\u8BBE\u5907\u6388\u6743\u5217\u8868\u91CD\u505A\uFF1A\u53EA\u5217\u5DF2\u6388\u6743\u8BBE\u5907\uFF0C\u663E\u793A IP\u3001\u8BBE\u5907\u6807\u8BC6\u548C\u6700\u8FD1\u4F7F\u7528\u65F6\u95F4\uFF1B\u5DF2\u540A\u9500\u7684\u6536\u8FDB\u300C\u6388\u6743\u5386\u53F2\u300D\u6298\u53E0\u533A",
      "\u6BCF\u53F0\u8BBE\u5907\u4F1A\u5E26\u4E00\u4E2A\u63D2\u4EF6\u751F\u6210\u7684\u8BBE\u5907\u6807\u8BC6\uFF0C\u670D\u52A1\u7AEF\u636E\u6B64\u533A\u5206\u540C\u540D\u8BBE\u5907\uFF08MAC \u5728 iOS/\u6D4F\u89C8\u5668\u91CC\u62FF\u4E0D\u5230\uFF09",
      "\u89E3\u9664\u6388\u6743\u6539\u6210\u6309\u8BBE\u5907\u7CBE\u786E\u540A\u9500\uFF0C\u540C\u540D\u8BBE\u5907\u4E0D\u4F1A\u4E00\u6B21\u5168\u706D",
      "\u65B0\u589E\u300C\u6D4B\u8BD5\u8FDE\u63A5\u300D\uFF1A\u5728\u670D\u52A1\u5668\u5730\u5740\u65C1\u8FB9\u76F4\u63A5\u6D4B\u5730\u5740\u548C\u4EE4\u724C",
      "\u5173\u4E8E\u6539\u6210\u5F39\u7A97\uFF1A\u9879\u76EE\u4ECB\u7ECD\u3001\u7248\u672C\u548C\u8BB8\u53EF\uFF0C\u6700\u4E0B\u9762\u662F GitHub",
      "\u8BBE\u7F6E\u9875\u63A7\u4EF6\u95F4\u8DDD\u6536\u7D27\uFF0C\u624B\u673A\u4E0A\u4E0D\u518D\u4E00\u4E2A\u6309\u94AE\u5360\u4E00\u6574\u884C"
    ],
    fixes: [
      "\u70B9\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u7ACB\u523B\u663E\u793A\u201C\u6B63\u5728\u68C0\u67E5\u66F4\u65B0\u2026\u201D\uFF0C\u4E0D\u4F1A\u518D\u51FA\u73B0\u70B9\u4E86\u6CA1\u53CD\u5E94",
      "\u68C0\u67E5\u66F4\u65B0\u6539\u8D70 GitHub Release \u76F4\u94FE\uFF0C\u4E0D\u518D\u4F9D\u8D56\u7ECF\u5E38\u8FDE\u4E0D\u4E0A\u7684 api.github.com"
    ]
  },
  {
    version: "0.9.2",
    date: "2026-12-06",
    items: [
      "\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u73B0\u5728\u540C\u65F6\u770B\u670D\u52A1\u5668\u548C GitHub\uFF1A\u670D\u52A1\u5668\u4E0A\u6CA1\u653E\u65B0\u63D2\u4EF6\u5305\u65F6\uFF0C\u4E5F\u80FD\u4ECE GitHub \u7684 Release \u66F4\u65B0",
      "\u8BBE\u7F6E\u9875\u6700\u4E0B\u65B9\u65B0\u589E\u300C\u5173\u4E8E\u300D"
    ],
    fixes: [
      "\u624B\u52A8\u70B9\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u4E0D\u518D\u53D7\u300C\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0\u300D\u5F00\u5173\u5F71\u54CD\uFF1B\u5DF2\u662F\u6700\u65B0\u65F6\u4E5F\u4F1A\u660E\u786E\u63D0\u793A",
      "\u7248\u672C\u8BF4\u660E\u4E0D\u518D\u628A\u65E7\u670D\u52A1\u5668\u7248\u672C\u8BEF\u5199\u6210\u201C\u670D\u52A1\u5668\u6700\u65B0\u201D"
    ]
  },
  {
    version: "0.9.1",
    date: "2026-12-06",
    items: [
      "\u8BBE\u7F6E\u9875\u53EA\u7559\u65E5\u5E38\u4F1A\u7528\u5230\u7684\u51E0\u9879\uFF1A\u4E0D\u540C\u6B65\u7684\u76EE\u5F55\u3001\u8BBE\u5907\u4EE4\u724C\u3001\u624B\u52A8\u540C\u6B65\u548C\u7248\u672C\u68C0\u67E5",
      "\u300C\u4E0D\u540C\u6B65\u7684\u76EE\u5F55 / \u6587\u4EF6\u300D\u6539\u6210\u4E00\u53E5\u76F4\u767D\u7684\u8BF4\u660E\uFF1A.obsidian \u662F\u914D\u7F6E\u548C\u63D2\u4EF6\u3001.trash \u662F\u56DE\u6536\u7AD9\u3001node_modules \u662F\u4EE3\u7801\u4F9D\u8D56"
    ],
    fixes: [
      "\u53BB\u6389\u300C\u91CD\u590D\u5B89\u88C5\u7684\u63D2\u4EF6\u526F\u672C\u300D\u7684\u626B\u63CF/\u6E05\u7406\u6309\u94AE\u548C\u76F8\u5173\u547D\u4EE4\uFF0C\u63D2\u4EF6\u4E0D\u518D\u78B0\u81EA\u5DF1\u7684\u5B89\u88C5\u76EE\u5F55",
      "\u53BB\u6389\u300C\u8FDE\u63A5\u81EA\u68C0\u300D\u6309\u94AE\uFF1A\u76F4\u63A5\u70B9\u540C\u6B65\u5C31\u80FD\u77E5\u9053\u901A\u4E0D\u901A",
      "\u53BB\u6389\u300C\u8BCA\u65AD\u300D\u5165\u53E3\u548C\u300C\u590D\u5236\u8BCA\u65AD\u4FE1\u606F\u300D\u547D\u4EE4"
    ]
  },
  {
    version: "0.9.0",
    date: "2026-12-06",
    items: [
      "\u76EE\u5F55\u5220\u9664\u7EB3\u5165\u7EDF\u4E00\u95F8\u95E8\uFF1A\u5148\u9010\u6587\u4EF6\u5220\u9664\u3001\u518D\u6309\u6DF1\u5EA6\u4ECE\u5B50\u5230\u7236\u5220\u76EE\u5F55\uFF0C\u670D\u52A1\u7AEF\u8FD8\u6709\u5B58\u6D3B\u5B50\u9879\u65F6\u4FDD\u7559\u76EE\u5F55\u5E76\u63D0\u793A",
      "\u9996\u6B21\u540C\u6B65\u9047\u5230\u672C\u5730\u540C\u540D\u6587\u4EF6\u5148\u5907\u4EFD\u6210\u540C\u76EE\u5F55\u526F\u672C\u518D\u8986\u76D6\uFF0C\u4E0D\u518D\u9759\u9ED8\u4E22\u6389\u672C\u5730\u5185\u5BB9",
      "\u62C9\u53D6\u5220\u9664\u5C0A\u91CD\u672C\u5730\u6539\u52A8\uFF1A\u5893\u7891\u5230\u8FBE\u65F6\u672C\u5730\u6539\u8FC7\u7684\u6587\u4EF6\u4E0D\u5220\uFF0C\u4E0B\u4E00\u8F6E\u4EE5\u6700\u540E\u540C\u6B65\u7684 base \u6062\u590D\u56DE\u670D\u52A1\u7AEF",
      "\u6587\u4EF6\u5939\u6539\u540D\u4F1A\u8D70\u670D\u52A1\u7AEF rename\uFF0C\u5386\u53F2\u8DDF\u7740\u8FC1\u79FB\uFF0C\u4E0D\u518D\u201C\u5220\u6574\u68F5\u6811\u518D\u91CD\u4F20\u201D",
      "\u4E0A\u4F20\u65F6\u628A\u6574\u4EFD sha256 \u4EA4\u7ED9\u670D\u52A1\u7AEF\u6821\u9A8C\uFF0C\u5206\u5757\u62FC\u63A5\u9519\u4E86\u4F1A\u8981\u6C42\u91CD\u4F20\uFF0C\u800C\u4E0D\u662F\u628A\u574F\u5185\u5BB9\u8BBE\u6210\u6700\u65B0\u7248\u672C",
      "\u51B2\u7A81\u7B56\u7565\u201C\u4FDD\u7559\u670D\u52A1\u7AEF\u7248\u672C\u201D\u73B0\u5728\u4FDD\u7559\u5E72\u51C0\u7684\u670D\u52A1\u7AEF\u90A3\u4E00\u7248\uFF08\u4E0D\u662F\u5E26\u51B2\u7A81\u6807\u8BB0\u7684\u5408\u5E76\u7A3F\uFF09",
      "\u9009\u62E9\u6027\u540C\u6B65\u6539\u6392\u9664\u9879\u4E0D\u518D\u6E05\u7A7A\u540C\u6B65\u6E38\u6807\uFF0C\u907F\u514D\u628A\u672C\u5730\u5DF2\u5220\u6587\u4EF6\u53C8\u62C9\u56DE\u6765"
    ],
    fixes: [
      "\u4FEE\u590D\u201C\u65B0\u5EFA\u540E\u7ACB\u523B\u6539\u540D / \u5220\u9664\u540E\u64A4\u9500 / \u5220\u5230\u6392\u9664\u76EE\u5F55\u5185\u201D\u4F1A\u8BA9\u6539\u540D\u548C\u5220\u9664\u961F\u5217\u6C38\u4E0D\u6E05\u7A7A\u3001\u6BCF 600ms \u81EA\u89E6\u53D1\u4E00\u8F6E\u540C\u6B65\u7684\u95EE\u9898",
      "\u4FEE\u590D\u53EA\u6BD4\u8F83 mtime \u5BFC\u81F4\u201C\u4FDD\u7559\u4E86 mtime \u7684\u5185\u5BB9\u4FEE\u6539\u201D\u6C38\u8FDC\u4F20\u4E0D\u4E0A\u53BB\u7684\u95EE\u9898\uFF08\u73B0\u5728\u540C\u65F6\u6BD4\u8F83\u5927\u5C0F\uFF09",
      "\u672C\u5730\u5199\u76D8\u9519\u8BEF\uFF08\u78C1\u76D8\u6EE1\u3001\u975E\u6CD5\u6587\u4EF6\u540D\u3001iOS \u6587\u4EF6\u63D0\u4F9B\u8005\uFF09\u4E0D\u518D\u5F53\u6210\u81F4\u547D\u9519\u8BEF\uFF0C\u4E0D\u518D\u8BA9\u6574\u8F6E\u4E0B\u8F7D\u6C38\u4E45\u5361\u4F4F",
      "\u670D\u52A1\u7AEF\u8FD4\u56DE 409\uFF08\u7C7B\u578B\u51B2\u7A81 / \u76EE\u5F55\u8FD8\u6709\u5B50\u9879 / \u6279\u91CF\u5220\u9664\u4FDD\u62A4\uFF09\u65F6\u6309\u5355\u6587\u4EF6\u5931\u8D25\u5904\u7406\u5E76\u5C55\u793A\u539F\u6587\uFF0C\u4E0D\u518D\u6574\u8F6E\u4E2D\u6B62\u6216\u9759\u9ED8\u91CD\u8BD5",
      "\u4FEE\u590D\u4E0A\u4F20\u671F\u95F4\u7528\u6237\u7EE7\u7EED\u7F16\u8F91\u65F6\uFF0C\u65B0\u6539\u52A8\u88AB\u670D\u52A1\u7AEF\u7ED3\u679C\u8986\u76D6\u5E76\u6E05\u6389 dirty \u6807\u8BB0\u7684\u95EE\u9898",
      "\u4FEE\u590D `/v1/upload/chunk` \u5728\u5E76\u53D1/\u5F02\u5E38 offset \u4E0B\u53EF\u80FD\u6B7B\u5FAA\u73AF\u7684\u95EE\u9898",
      "\u5F52\u6863\u51B2\u7A81\u526F\u672C\u65F6\u540C\u65F6\u5220\u9664\u670D\u52A1\u7AEF\u8BB0\u5F55\uFF0C\u65B0\u8BBE\u5907\u4E0D\u4F1A\u518D\u628A\u5B83\u62C9\u56DE\u6765",
      "\u63D2\u4EF6\u5378\u8F7D\u65F6\u6E05\u6389\u6240\u6709\u5B9A\u65F6\u5668\u548C\u5728\u9014\u8FDB\u5EA6\uFF0C\u5E76\u843D\u76D8\u4E00\u6B21"
    ]
  },
  {
    version: "0.8.2",
    date: "2026-12-03",
    items: [
      "\u65B0\u589E\u300C\u5141\u8BB8\u6279\u91CF\u5220\u9664\uFF08\u5371\u9669\uFF09\u300D\u5F00\u5173\uFF0C\u9ED8\u8BA4\u5173\u95ED\uFF1B\u672C\u5730\u6587\u4EF6\u6570\u9AA4\u964D\u65F6\u5148\u4E2D\u6B62\u540C\u6B65\uFF0C\u4E0D\u518D\u628A\u4E91\u7AEF\u6587\u4EF6\u8BEF\u5224\u6210\u672C\u5730\u5220\u9664",
      "\u9996\u6B21\u540C\u6B65\u62C9\u53D6\u672A\u5B8C\u6210\u65F6\u4E0D\u518D\u7EE7\u7EED\u4E0A\u4F20\uFF0C\u907F\u514D\u7D22\u5F15\u6CA1\u52A0\u8F7D\u5B8C\u5C31\u628A\u4E91\u7AEF\u5220\u7A7A"
    ],
    fixes: [
      "\u4FEE\u590D iPhone \u66F4\u65B0/\u91CD\u542F\u540E\u540C\u6B65\u53EF\u80FD\u628A\u5927\u91CF\u4E91\u7AEF\u6587\u4EF6\u5F53\u6210\u201C\u672C\u5730\u5DF2\u5220\u9664\u201D\u5E76\u63A8\u9001\u5220\u9664\u7684\u95EE\u9898",
      "\u626B\u63CF\u540E\u6587\u4EF6\u88AB iOS \u56DE\u6536\u3001\u63D0\u793A\u201C\u6587\u4EF6\u4E0D\u5B58\u5728\u201D\u65F6\u6309\u8DF3\u8FC7\u5904\u7406\uFF0C\u4E0D\u518D\u4E2D\u65AD\u6574\u8F6E\u540C\u6B65",
      "\u6279\u91CF\u5220\u9664\u4FDD\u62A4\u4F1A\u540C\u65F6\u8986\u76D6\u6587\u4EF6\u548C\u76EE\u5F55\uFF0C\u5E76\u5728\u5220\u9664\u524D\u7ED9\u51FA\u660E\u786E\u63D0\u793A"
    ]
  },
  {
    version: "0.8.1",
    date: "2026-12-03",
    items: [
      "\u8BBE\u7F6E\u9875\u7248\u672C\u6587\u6848\u6539\u4E3A\u539F\u5730\u5237\u65B0\uFF0C\u68C0\u67E5\u66F4\u65B0\u540E\u4FDD\u6301\u5728\u5F53\u524D\u4F4D\u7F6E",
      "\u4E00\u952E\u914D\u5BF9\u6539\u4E3A\u76F4\u63A5\u56DE\u586B\u5730\u5740\u548C\u4EE4\u724C\uFF0C\u4E0D\u518D\u91CD\u5EFA\u8BBE\u7F6E\u9875"
    ],
    fixes: [
      "iPhone \u8BBE\u7F6E\u9875\u9876\u90E8\u7684\u8FD4\u56DE\u3001\u5173\u95ED\u6309\u94AE\u4E0D\u518D\u663E\u793A\u7A81\u5140\u7684\u767D\u8272\u5E95\u5757\uFF0C\u6062\u590D\u6210\u900F\u660E\u56FE\u6807\u6309\u94AE",
      "\u70B9\u300C\u68C0\u67E5\u66F4\u65B0\u300D\u4E0D\u518D\u91CD\u5EFA\u6574\u4E2A\u8BBE\u7F6E\u9875\u3001\u6EDA\u56DE\u63D2\u4EF6\u9876\u90E8"
    ]
  },
  {
    version: "0.8.0",
    date: "2026-12-03",
    items: [
      "\u684C\u9762\u7AEF\u5927\u6587\u4EF6\u5206\u5757\u4E0A\u4F20\u6539\u6210\u6309\u504F\u79FB\u8BFB\u78C1\u76D8\uFF0C\u4E0D\u518D\u5148\u628A\u6574\u4EFD\u6587\u4EF6\u8BFB\u8FDB\u5185\u5B58\uFF1B\u624B\u673A\u7AEF\u4ECD\u53D7\u5355\u6587\u4EF6\u4E0A\u9650\u4FDD\u62A4",
      "\u65B0\u589E\u8FD1\u5B9E\u65F6\u76D1\u542C\uFF1A25 \u79D2\u957F\u8F6E\u8BE2\u76EF\u670D\u52A1\u7AEF rev\uFF0C\u522B\u7684\u8BBE\u5907\u4E00\u6539\u5C31\u5C3D\u5FEB\u62C9\uFF0C\u5931\u8D25\u81EA\u52A8\u9000\u56DE\u5B9A\u65F6\u540C\u6B65",
      "\u65B0\u589E\u51B2\u7A81\u9ED8\u8BA4\u7B56\u7565\uFF1A\u6BCF\u6B21\u8BE2\u95EE / \u4FDD\u7559\u672C\u673A / \u4FDD\u7559\u670D\u52A1\u7AEF / \u4FDD\u7559\u8F83\u65B0\u7248\u672C\uFF0C\u81EA\u52A8\u88C1\u51B3\u540E\u4E0D\u518D\u5806\u51B2\u7A81\u526F\u672C",
      "\u65B0\u589E\u6682\u505C / \u7EE7\u7EED\u81EA\u52A8\u540C\u6B65\u547D\u4EE4\uFF1B\u6682\u505C\u65F6\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528",
      "\u76EE\u5F55\u6539\u540D\u73B0\u5728\u4F1A\u8FDE\u540C\u5B50\u6587\u4EF6\u8DEF\u5F84\u3001\u5386\u53F2\u4E00\u8D77\u8FC1\u79FB\uFF1B\u5916\u90E8\u5DE5\u5177\u6539\u540D\u4E5F\u4F1A\u7528\u540C\u54C8\u5E0C\u8BC6\u522B\uFF0C\u5386\u53F2\u4E0D\u65AD\u6863",
      "\u300C\u6700\u8FD1\u5220\u9664\u300D\u652F\u6301\u6574\u76EE\u5F55\u6062\u590D\uFF1A\u76EE\u5F55\u548C\u91CC\u9762\u88AB\u5220\u7684\u6587\u4EF6\u4E00\u8D77\u590D\u6D3B",
      "\u8BCA\u65AD\u4FE1\u606F\u91CC\u52A0\u5165\u670D\u52A1\u7AEF\u5065\u5EB7\u3001\u78C1\u76D8\u4F59\u91CF\u3001\u4FDD\u7559\u671F\u4E0E\u9650\u6D41\u72B6\u6001"
    ],
    fixes: [
      "\u670D\u52A1\u7AEF blob \u4E0B\u8F7D\u6539\u4E3A\u6309\u6587\u4EF6\u6D41\u53D1\u9001\uFF0CRange \u4ECD\u53EF\u7528\uFF0C\u5927\u9644\u4EF6\u4E0D\u518D\u6574\u4EFD\u8BFB\u8FDB\u5185\u5B58",
      "\u5206\u5757\u4E0A\u4F20 finish \u6539\u8D70\u6D41\u5F0F\u5FEB\u901F\u8DEF\u5F84\uFF0C\u5E72\u51C0\u5FEB\u8FDB\u65F6\u4E0D\u518D\u628A\u6574\u4EFD\u6587\u4EF6\u8BFB\u8FDB\u5185\u5B58",
      "\u76EE\u5F55\u6539\u540D\u4E0D\u518D\u53EA\u6539\u76EE\u5F55\u5934\uFF0C\u5B50\u5B59\u8DEF\u5F84\u4E0E\u5386\u53F2\u4E00\u8D77\u8FC1\u79FB",
      "\u51B2\u7A81\u88C1\u51B3\u65B0\u589E /v1/resolve\uFF1A\u81EA\u52A8\u4FDD\u7559\u672C\u5730/\u670D\u52A1\u7AEF\u7248\u672C\u65F6\uFF0C\u670D\u52A1\u7AEF head \u4F1A\u771F\u6B63\u843D\u6210\u9009\u4E2D\u7684\u90A3\u4E00\u7248",
      "\u670D\u52A1\u7AEF\u589E\u52A0\u6BCF IP \u9650\u6D41\uFF0C\u9632\u6B62\u5F02\u5E38\u5BA2\u6237\u7AEF\u628A\u8BF7\u6C42\u6253\u6EE1",
      "\u4FEE\u590D\u6539\u540D\u5893\u7891\u88AB\u201C\u6700\u8FD1\u5220\u9664\u201D\u8BEF\u5217\u51FA\u7684\u95EE\u9898"
    ]
  },
  {
    version: "0.7.0",
    date: "2026-12-02",
    items: [
      "\u7F16\u8F91\u540E\u81EA\u52A8\u540C\u6B65\uFF1A\u505C\u7B14\u7EA6 4 \u79D2\u5C31\u63A8\u4E00\u6B21\uFF0C\u53EA\u63A8\u6539\u8FC7\u7684\u6587\u4EF6\uFF1B\u5207\u56DE\u524D\u53F0\u4ECD\u4F1A\u8865\u4E00\u8F6E",
      "\u51B2\u7A81\u53EF\u4EE5\u5C31\u5730\u9010\u6BB5\u89E3\u51B3\uFF1A\u6BCF\u6BB5\u9009\u670D\u52A1\u5668\u90A3\u7248\u3001\u672C\u5730\u7248\u6216\u4E24\u8FB9\u90FD\u8981\uFF0C\u4E0D\u7528\u6574\u4EFD\u53D6\u820D",
      "\u65B0\u589E\u201C\u6700\u8FD1\u5220\u9664\u201D\uFF1A\u88AB\u540C\u6B65\u5220\u6389\u7684\u6587\u4EF6\u96C6\u4E2D\u5217\u51FA\uFF0C\u53EF\u76F4\u63A5\u6062\u590D",
      "\u7A7A\u6587\u4EF6\u5939\u4E5F\u4F1A\u540C\u6B65\uFF1B\u91CD\u547D\u540D\u4F1A\u628A\u7248\u672C\u5386\u53F2\u4E00\u8D77\u642C\u5230\u65B0\u8DEF\u5F84",
      "\u540C\u6B65\u8FDB\u5EA6\u5E38\u9A7B\u4FA7\u8FB9\u680F\u56FE\u6807\uFF1A\u624B\u673A\u7AEF\u4E5F\u80FD\u770B\u5230\u6B63\u5728\u540C\u6B65 / \u90E8\u5206\u5B8C\u6210 / \u5931\u8D25",
      "\u8BBE\u7F6E\u9875\u65B0\u589E\u201C\u5355\u6587\u4EF6\u4E0A\u9650\u201D\uFF0C\u8D85\u8FC7\u4E0A\u9650\u7684\u6587\u4EF6\u8DF3\u8FC7\u5E76\u8BA1\u6570\uFF0C\u4E0D\u518D\u62D6\u6B7B\u6574\u8F6E",
      "\u65B0\u589E\u8BCA\u65AD\u4FE1\u606F\u4E00\u952E\u590D\u5236\uFF1A\u7248\u672C\u3001\u5E73\u53F0\u3001\u670D\u52A1\u5668\u3001rev\u3001\u6587\u4EF6\u6570\u548C\u6700\u8FD1\u65E5\u5FD7",
      "\u65E5\u5FD7\u843D\u76D8\u4FDD\u5B58\uFF0CObsidian \u5D29\u6E83\u540E\u8FD8\u80FD\u770B\u5230\u4E0A\u4E00\u8F6E\u505A\u4E86\u4EC0\u4E48"
    ],
    fixes: [
      "\u70ED\u66F4\u65B0\u4E0B\u8F7D\u540E\u5148\u6821\u9A8C\u5927\u5C0F\u548C sha256\uFF0C\u518D\u539F\u5B50\u66FF\u6362 main.js\uFF0C\u622A\u65AD\u7684\u5305\u4E0D\u4F1A\u5199\u574F\u63D2\u4EF6",
      "\u62C9\u53D6\u6587\u4EF6\u540E\u6821\u9A8C\u54C8\u5E0C\uFF0C\u574F\u5185\u5BB9\u4E0D\u4F1A\u88AB\u6C38\u4E45\u8BB0\u6210\u201C\u5DF2\u540C\u6B65\u201D\uFF0C\u4E5F\u4E0D\u4F1A\u518D\u63A8\u56DE\u670D\u52A1\u5668",
      "\u7248\u672C\u5386\u53F2\u4E0D\u518D\u5217\u51FA\u6B63\u6587\u5DF2\u88AB\u6E05\u7406\u7684\u7248\u672C\uFF0C\u6062\u590D\u6309\u94AE\u4F1A\u660E\u786E\u663E\u793A\u201C\u5DF2\u8FC7\u671F\u201D",
      "\u5206\u5757\u4E0A\u4F20\u7528\u5E26\u8D85\u65F6\u7684\u8BF7\u6C42\uFF1B\u7EED\u4F20\u540C\u65F6\u6BD4\u5BF9 base \u548C mtime\uFF0C\u540C\u957F\u5EA6\u7F16\u8F91\u4E0D\u4F1A\u62FC\u9519\uFF1Bfinish \u5E42\u7B49\uFF0C\u4E22\u54CD\u5E94\u540E\u91CD\u8BD5\u4E0D\u518D 404",
      "\u5355\u4E2A\u6587\u4EF6\u5931\u8D25\u4E0D\u518D\u4E2D\u65AD\u6574\u8F6E\uFF1A\u975E\u81F4\u547D\u9519\u8BEF\u8DF3\u8FC7\u7EE7\u7EED\uFF0C\u7F51\u7EDC / \u9274\u6743 / 5xx \u624D\u7EC8\u6B62",
      "\u6B63\u5728\u540C\u6B65\u65F6\u6062\u590D\u7248\u672C\u6216\u518D\u70B9\u540C\u6B65\uFF0C\u4F1A\u5728\u672C\u8F6E\u7ED3\u675F\u540E\u8865\u8DD1\uFF0C\u4E0D\u518D\u9759\u9ED8\u4E22\u5F03",
      "\u51B2\u7A81\u526F\u672C\u53EF\u4E00\u952E\u5F52\u6863\u5230\u56DE\u6536\u7AD9\uFF0C\u4E0D\u518D\u53EA\u589E\u4E0D\u51CF",
      "\u201C\u8FD0\u884C\u7248\u672C\u201D\u548C\u201C\u5DF2\u5B89\u88C5\u7248\u672C\u201D\u5206\u5F00\u663E\u793A\uFF0C\u70ED\u66F4\u65B0\u540E\u4E0D\u4F1A\u628A\u78C1\u76D8\u4E0A\u7684\u65B0\u7248\u672C\u5F53\u6210\u6B63\u5728\u8DD1\u7684\u4EE3\u7801"
    ]
  },
  {
    version: "0.6.9",
    date: "2026-12-02",
    items: ["\u81EA\u52A8\u540C\u6B65\u95F4\u9694\u53EA\u7559\u5E38\u7528\u6863\u4F4D\uFF1A\u624B\u52A8\u30015 / 15 / 30 \u5206\u949F\u30011 / 2 / 6 \u5C0F\u65F6\uFF0CiPad \u4E0A\u4E0D\u518D\u5F39\u51FA\u5360\u534A\u5C4F\u7684\u957F\u5217\u8868"]
  },
  {
    version: "0.6.8",
    date: "2026-12-02",
    items: ["\u81EA\u52A8\u540C\u6B65\u95F4\u9694\u6539\u6210\u666E\u901A\u4E0B\u62C9\u5217\u8868\uFF0C\u70B9\u5F00\u9009\u5206\u949F\u6570\uFF0C\u4E0D\u518D\u5F39\u7A97"],
    fixes: ["iPhone \u4E0A\u66F4\u65B0\u65E5\u5FD7\u4ECD\u6709\u4E24\u4E2A\u5173\u95ED\u6309\u94AE\uFF1A\u4E0D\u518D\u81EA\u7ED8 \xD7\uFF0C\u7EDF\u4E00\u7528 Obsidian \u81EA\u5E26\u7684\u90A3\u4E00\u4E2A"]
  },
  {
    version: "0.6.7",
    date: "2026-12-02",
    items: [
      "\u66F4\u65B0\u65E5\u5FD7\u4E00\u6B21\u5217\u51FA\u5168\u90E8\u7248\u672C\uFF0C\u4E0D\u518D\u53EA\u663E\u793A\u6700\u8FD1 3 \u4E2A\u3001\u4E5F\u4E0D\u518D\u6709\u201C\u5C55\u5F00\u66F4\u65E9\u7684\u7248\u672C\u201D\u6309\u94AE",
      "\u66F4\u65B0\u65E5\u5FD7\u5F39\u7A97\u91CC\u4E0D\u518D\u653E\u201C\u81EA\u52A8\u66F4\u65B0\u201D\u5F00\u5173\uFF0C\u7EDF\u4E00\u653E\u56DE\u8BBE\u7F6E\u9875",
      "\u81EA\u52A8\u540C\u6B65\u95F4\u9694\u6539\u6210\u53EF\u6EDA\u52A8\u7684\u6570\u5B57\u5217\u8868\uFF0C\u70B9\u4E00\u4E0B\u5C31\u80FD\u9009\uFF0C\u4E0D\u7528\u518D\u624B\u8F93"
    ],
    fixes: ["iPad \u4E0A\u51FA\u73B0\u4E24\u4E2A\u5173\u95ED\u6309\u94AE\uFF1A\u5B98\u65B9\u7684\u5706\u5F62\u6309\u94AE\u6CA1\u88AB\u9690\u85CF\u5E72\u51C0\uFF0C\u7559\u4E0B\u4E00\u4E2A\u7070\u8272\u5706\u5757", "\u5173\u95ED\u6309\u94AE\u4E0E\u6807\u9898\u5BF9\u9F50"]
  },
  {
    version: "0.6.6",
    date: "2026-12-02",
    items: [
      "\u65B0\u589E\u201C\u91CD\u590D\u5B89\u88C5\u7684\u63D2\u4EF6\u526F\u672C\u201D\u6E05\u7406\uFF1A\u626B\u63CF\u51FA\u591A\u4F59\u7684\u6587\u4EF6\u5939\uFF0C\u9010\u4E2A\u6216\u4E00\u952E\u5220\u9664\uFF0C\u53EA\u7559\u5F53\u524D\u8FD9\u4EFD",
      "\u66F4\u65B0\u65E5\u5FD7\u5F39\u7A97\u6362\u6210\u56FA\u5B9A\u6807\u9898\u680F\uFF0C\u53EA\u6709\u6B63\u6587\u6EDA\u52A8\uFF0C\u6807\u9898\u4E0A\u65B9\u4E0D\u4F1A\u518D\u7A7A\u51FA\u4E00\u6761",
      "\u201C\u5DF2\u662F\u6700\u65B0 / \u4E0A\u6B21\u68C0\u67E5\u65F6\u95F4\u201D\u5E76\u8FDB\u6807\u9898\u680F\uFF0C\u6EDA\u5230\u54EA\u91CC\u90FD\u5728",
      "\u5173\u95ED\u6309\u94AE\u6539\u6210\u6807\u9898\u680F\u91CC\u7684\u6241\u5E73 \xD7\uFF0C\u4E0D\u518D\u7528\u5B98\u65B9\u90A3\u4E2A\u6DF1\u8272\u5706\u997C",
      "\u5F39\u7A97\u5E95\u90E8\u76F4\u63A5\u653E\u201C\u81EA\u52A8\u66F4\u65B0\u201D\u5F00\u5173\uFF0C\u4E0D\u7528\u518D\u8DD1\u56DE\u8BBE\u7F6E\u9875",
      "\u8BBE\u7F6E\u9875\u62C6\u6210\u201C\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0\u201D\u548C\u201C\u53D1\u73B0\u65B0\u7248\u672C\u540E\u201D\u4E24\u9879\uFF0C\u5404\u81EA\u5355\u72EC\u5F00\u5173",
      "\u201C\u4E0D\u540C\u6B65\u7684\u76EE\u5F55 / \u6587\u4EF6\u201D\u8865\u4E86\u8BF4\u660E\uFF1A\u9ED8\u8BA4\u4E09\u9879\u5404\u662F\u4EC0\u4E48\u3001\u8DEF\u5F84\u600E\u4E48\u586B"
    ],
    fixes: [
      "iPad \u4E0A\u6807\u9898\u4E0A\u65B9\u9732\u51FA\u7684\u7A7A\u767D\u5E26\u4E0E\u7D2B\u8272\u5361\u7247\u63CF\u8FB9",
      "\u91CD\u590D\u526F\u672C\u53EA\u80FD\u6539\u540D\u505C\u7528\u3001\u5220\u4E0D\u6389\uFF0C\u63D2\u4EF6\u5217\u8868\u91CC\u4E00\u76F4\u6302\u7740",
      "\u8BBE\u7F6E\u91CC\u201C\u81EA\u52A8\u5B89\u88C5\u4F1A\u5728\u540E\u53F0\u4E0B\u8F7D\u5E76\u91CD\u8F7D\u63D2\u4EF6\u201D\u7684\u65E7\u6587\u6848\uFF0C\u5B9E\u9645\u4E0D\u91CD\u8F7D"
    ]
  },
  {
    version: "0.6.5",
    date: "2026-12-02",
    items: [
      "\u201C\u63D2\u4EF6\u66F4\u65B0\u201D\u6539\u6210\u4E09\u6863\uFF1A\u81EA\u52A8\u5B89\u88C5 / \u53EA\u63D0\u793A / \u4E0D\u68C0\u67E5\u66F4\u65B0",
      "\u66F4\u65B0\u65B9\u5F0F\u6539\u6210\u4E0B\u8F7D\u5B8C\u63D0\u793A\u91CD\u542F\uFF0C\u4E0D\u518D\u81EA\u52A8\u91CD\u8F7D\u63D2\u4EF6",
      "\u542F\u52A8\u65F6\u81EA\u52A8\u6E05\u7406\u91CD\u590D\u5B89\u88C5\u7684\u540C\u540D\u63D2\u4EF6\u526F\u672C\uFF08\u53EA\u505C\u7528\uFF0C\u4E0D\u5220\u6587\u4EF6\uFF09"
    ],
    fixes: [
      "\u6253\u5F00\u63D2\u4EF6\u8BBE\u7F6E\u5C31\u88AB\u91CD\u8F7D\u9876\u56DE\u4E0A\u4E00\u9875\uFF0C\u600E\u4E48\u70B9\u90FD\u8FDB\u4E0D\u53BB",
      "\u4E00\u6B21\u66F4\u65B0\u8FDE\u5F39\u56DB\u4E94\u4E2A\u6D6E\u7A97",
      "\u66F4\u65B0\u540E\u63D2\u4EF6\u5217\u8868\u91CC\u5192\u51FA\u4E00\u5806\u4E00\u6A21\u4E00\u6837\u7684 Cloud Merge Sync",
      "\u66F4\u65B0\u5B8C\u4E86\u8FD8\u8BA4\u4E3A\u81EA\u5DF1\u6709\u65B0\u7248\u672C\uFF0C\u65E0\u9650\u5FAA\u73AF\u4E0B\u8F7D"
    ]
  },
  {
    version: "0.6.4",
    date: "2026-12-02",
    items: [
      "\u66F4\u65B0\u65E5\u5FD7\u5F39\u7A97\u91CD\u505A\uFF1A\u4E00\u7248\u4E00\u5F20\u5361\u7247\uFF0C\u5F53\u524D\u7248\u672C\u9AD8\u4EAE\uFF0C\u80FD\u4E00\u773C\u770B\u6E05\u8FD9\u7248\u6539\u4E86\u4EC0\u4E48",
      "\u9ED8\u8BA4\u53EA\u5217\u6700\u8FD1 3 \u4E2A\u7248\u672C\uFF0C\u66F4\u65E9\u7684\u70B9\u201C\u5C55\u5F00\u66F4\u65E9\u7684\u7248\u672C\u201D\uFF0C\u4E0D\u7528\u4E00\u8DEF\u6ED1\u5230\u5E95",
      "\u9876\u90E8\u538B\u6210\u4E00\u884C\uFF1A\u5F53\u524D\u7248\u672C\u53F7\u3001\u662F\u5426\u5DF2\u662F\u6700\u65B0\u3001\u4E0A\u6B21\u68C0\u67E5\u65F6\u95F4",
      "\u957F\u5217\u8868\u53EA\u5728\u5F39\u7A97\u5185\u90E8\u6EDA\u52A8\uFF0C\u6EDA\u5230\u5934\u4E5F\u4E0D\u4F1A\u628A\u6574\u4E2A\u754C\u9762\u5E26\u7740\u8DD1"
    ],
    fixes: [
      "\u5F39\u7A97\u9876\u90E8\u7A7A\u51FA\u4E00\u5927\u5757\u3001\u6807\u9898\u88AB\u4E00\u6761\u9ED1\u5E26\u76D6\u4F4F",
      "\u5185\u5BB9\u6EDA\u5230\u5E95\u88AB\u622A\u65AD\uFF0C\u6700\u540E\u4E00\u6761\u770B\u4E0D\u5230",
      "\u7248\u672C\u53F7\u548C\u65E5\u671F\u6324\u6210\u4E00\u5768\uFF0C\u957F\u82F1\u6587\u5355\u8BCD\u88AB\u786C\u62C6\u6210\u4E24\u884C",
      "\u624B\u673A\u7AEF\u5173\u95ED\u6309\u94AE\u538B\u5728\u6807\u9898\u4E0A"
    ]
  },
  {
    version: "0.6.3",
    date: "2026-12-02",
    items: [
      "\u9996\u6B21\u540C\u6B65\u6539\u6210\u201C\u5148\u5C0F\u540E\u5927\u201D\uFF1A\u5C0F\u4E8E 256KB \u7684\u7B14\u8BB0\u5148\u62C9\uFF0C\u51E0\u5341 MB \u7684 PDF\u3001\u56FE\u7247\u653E\u540E\u9762\u8865\uFF0C\u80FD\u66F4\u65E9\u5F00\u59CB\u8BB0\u7B14\u8BB0",
      "\u5C0F\u6587\u4EF6 4 \u8DEF\u5E76\u53D1\u4E0B\u8F7D\uFF0C\u5927\u6587\u4EF6\u4ECD\u7136\u4E32\u884C\uFF0C\u907F\u514D\u4E92\u76F8\u62A2\u5E26\u5BBD",
      "\u72B6\u6001\u680F\u548C\u540C\u6B65\u6D6E\u7A97\u663E\u793A\u201C\u540C\u6B65\u4E2D \xB7 \u5DF2\u5B8C\u6210 X / \u672A\u5B8C\u6210 Y \xB7 \u5DF2\u4F20 / \u603B\u91CF\u201D"
    ],
    fixes: ["\u591A\u8DEF\u5E76\u53D1\u843D\u76D8\u65F6 data.json \u53EF\u80FD\u4E92\u76F8\u8986\u76D6\uFF0C\u6539\u6210\u4E32\u884C\u961F\u5217\u5199\u5165"]
  },
  {
    version: "0.6.2",
    date: "2026-12-02",
    items: [
      "\u7248\u672C\u4FE1\u606F\u632A\u5230\u8BBE\u7F6E\u9875\u6700\u5E95\u90E8\uFF0C\u8DDF\u5176\u4ED6\u63D2\u4EF6\u7684\u4E60\u60EF\u4E00\u81F4",
      "\u201C\u7ACB\u5373\u540C\u6B65\u201D\u6539\u6210\u6807\u51C6\u8BBE\u7F6E\u6761\u76EE\uFF0C\u4E0D\u518D\u662F\u5B64\u96F6\u96F6\u4E00\u4E2A\u901A\u680F\u6309\u94AE",
      "\u66F4\u65B0\u65E5\u5FD7\u5F39\u7A97\uFF1A\u6807\u9898\u56FA\u5B9A\u5728\u9876\u90E8\uFF0C\u6B63\u6587\u533A\u57DF\u5185\u90E8\u6EDA\u52A8"
    ],
    fixes: ["\u7A84\u5C4F\u4E0B\u6807\u9898\u88AB\u53F3\u4E0A\u89D2\u5173\u95ED\u6309\u94AE\u6321\u4F4F", "\u957F\u5217\u8868\u6574\u9875\u6EDA\u52A8\u3001\u6807\u9898\u8DDF\u7740\u8DD1\u98DE"]
  },
  {
    version: "0.6.1",
    date: "2026-12-02",
    items: [
      "\u8BBE\u7F6E\u9875\u663E\u793A\u5F53\u524D\u7248\u672C\u4E0E\u670D\u52A1\u5668\u6700\u65B0\u7248\u672C\uFF0C\u53EF\u4E00\u952E\u68C0\u67E5\u66F4\u65B0",
      "\u65B0\u589E\u201C\u66F4\u65B0\u65E5\u5FD7\u201D\u9762\u677F\uFF0C\u6309\u7248\u672C\u5217\u51FA\u6BCF\u7248\u6539\u4E86\u4EC0\u4E48",
      "\u81EA\u52A8\u66F4\u65B0\u65F6\uFF0C\u63D0\u793A\u91CC\u76F4\u63A5\u5199\u660E\u8FD9\u6B21\u66F4\u65B0\u5E26\u6765\u7684\u53D8\u5316"
    ],
    fixes: ["\u6B63\u5728\u540C\u6B65\u65F6\u91CD\u8F7D\u63D2\u4EF6\u4F1A\u6253\u65AD\u4F20\u8F93", "\u624B\u673A\u7AEF\u8BBE\u7F6E\u9875\u8D34\u8FB9\u3001\u6309\u94AE\u9876\u6EE1\u5C4F\u5E55"]
  },
  {
    version: "0.6.0",
    date: "2026-12-02",
    items: [
      "\u65AD\u7EBF\u81EA\u52A8\u7EED\u4F20\uFF1A\u8BF7\u6C42\u5E26\u8D85\u65F6\uFF0C\u5931\u8D25\u6309 3\u219230 \u79D2\u6307\u6570\u9000\u907F\u91CD\u8BD5\uFF0C\u6700\u591A 8 \u6B21",
      "\u56DE\u524D\u53F0\u81EA\u6108\uFF1A\u8BC6\u522B iOS \u6302\u8D77\u5BFC\u81F4\u7684\u201C\u5047\u6B7B\u201D\uFF0C\u5207\u56DE\u6765\u81EA\u52A8\u63A5\u7740\u4F20",
      "\u63D2\u4EF6\u70ED\u66F4\u65B0\uFF1A\u4ECE\u81EA\u5EFA\u670D\u52A1\u5668\u62C9\u65B0\u7248\u5E76\u81EA\u52A8\u91CD\u8F7D\uFF0C\u4E0D\u518D\u4F9D\u8D56 GitHub"
    ],
    fixes: ["\u540C\u6B65\u4E2D\u65AD\u540E\u4ECE\u5934\u518D\u6765\uFF0C\u6D6A\u8D39\u65F6\u95F4\u4E0E\u6D41\u91CF"]
  },
  {
    version: "0.5.1",
    date: "2026-12-02",
    items: ["\u540C\u6B65\u8FC7\u7A0B\u4E2D\u6BCF 50 \u4E2A\u6587\u4EF6\u843D\u4E00\u6B21\u76D8\uFF0C\u5173\u7A97\u53E3\u6216\u5D29\u6E83\u4E0D\u4E22\u8FDB\u5EA6"]
  },
  {
    version: "0.5.0",
    date: "2026-12-02",
    items: [
      "\u8BBE\u5907\u4EE4\u724C\uFF1A\u6BCF\u53F0\u8BBE\u5907\u72EC\u7ACB\u4EE4\u724C\uFF0C\u53EF\u968F\u65F6\u540A\u9500",
      "\u51B2\u7A81\u5E76\u6392\u5BF9\u6BD4\uFF1A\u5DE6\u53F3\u4E24\u680F\u9010\u884C\u5BF9\u9F50\uFF0C\u53EF\u9009\u62E9\u6574\u4EFD\u91C7\u7528\u54EA\u4E00\u8FB9",
      "\u9009\u62E9\u6027\u540C\u6B65\uFF1A\u6309\u76EE\u5F55 / \u6587\u4EF6\u6392\u9664\uFF0C\u968F\u65F6\u6062\u590D",
      "\u5927\u6587\u4EF6\u5206\u5757\u4E0A\u4F20\uFF0C\u652F\u6301\u65AD\u70B9\u7EED\u4F20"
    ]
  },
  {
    version: "0.4.0",
    date: "2026-12-01",
    items: ["\u7248\u672C\u5386\u53F2\u4E0E\u5DEE\u5F02\u5BF9\u6BD4\uFF1A\u53EF\u67E5\u770B\u4EFB\u4E00\u6587\u4EF6\u7684\u5386\u6B21\u7248\u672C\u5E76\u56DE\u6EDA"]
  },
  {
    version: "0.3.0",
    date: "2026-12-01",
    items: ["\u51B2\u7A81\u526F\u672C\u547D\u540D\u89C4\u8303\u5316\uFF0C\u51B2\u7A81\u8BB0\u5F55\u6301\u4E45\u5316\uFF0C\u53EF\u5728\u547D\u4EE4\u9762\u677F\u96C6\u4E2D\u5904\u7406"],
    fixes: ["\u51B2\u7A81\u6587\u4EF6\u8D8A\u6512\u8D8A\u591A\u3001\u540D\u5B57\u5404\u4E0D\u76F8\u540C\uFF0C\u4E8B\u540E\u627E\u4E0D\u5230"]
  },
  {
    version: "0.2.0",
    date: "2026-12-01",
    items: ["\u670D\u52A1\u7AEF\u4E09\u65B9\u5408\u5E76\uFF1A\u4E24\u8FB9\u6539\u7684\u662F\u4E0D\u540C\u6BB5\u843D\u5C31\u81EA\u52A8\u5408\uFF0C\u4E0D\u6253\u6270\u4F60"]
  },
  {
    version: "0.1.1",
    date: "2026-12-01",
    items: ["\u9996\u6B21\u540C\u6B65\u5148\u62C9\u540E\u63A8\uFF0C\u907F\u514D\u6574\u5E93\u88AB\u5224\u5B9A\u4E3A\u5E76\u53D1\u65B0\u5EFA"]
  },
  {
    version: "0.1.0",
    date: "2026-12-01",
    items: ["\u6700\u5C0F\u53EF\u7528\uFF1A\u589E\u91CF\u6E05\u5355 + \u6309\u54C8\u5E0C\u53BB\u91CD\u7684\u6587\u4EF6\u5B58\u50A8 + \u57FA\u7840\u63A8\u9001 / \u62C9\u53D6"]
  }
];

// src/plugin/update.ts
function runningVersion(plugin) {
  return plugin.manifest.version;
}
function installedVersion(plugin) {
  return plugin.updates.diskVersion && isNewerVersion(plugin.updates.diskVersion, plugin.manifest.version) ? plugin.updates.diskVersion : plugin.manifest.version;
}
function currentVersion(plugin) {
  return ops.installedVersion(plugin);
}
function pluginDir(plugin) {
  const cfg = plugin.app.vault.configDir || ".obsidian";
  const id = plugin.manifest.id;
  const own = (plugin.manifest.dir || "").replace(/\/+$/, "");
  if (own && own.endsWith(`/plugins/${id}`)) return own;
  return `${cfg}/plugins/${id}`;
}
async function readDiskVersion(plugin) {
  var _a;
  try {
    const raw = await plugin.app.vault.adapter.read(`${ops.pluginDir(plugin)}/manifest.json`);
    const v = (_a = JSON.parse(raw)) == null ? void 0 : _a.version;
    if (typeof v === "string" && v) plugin.updates.diskVersion = v;
  } catch (e) {
  }
  return ops.currentVersion(plugin);
}
function updateMode(plugin) {
  if (plugin.settings.updateMode === "auto" || plugin.settings.updateMode === "notify" || plugin.settings.updateMode === "off") {
    return plugin.settings.updateMode;
  }
  return plugin.settings.autoUpdate === false ? "off" : "auto";
}
async function githubRelease(plugin) {
  var _a;
  const manifestUrl = `${GITHUB_DL_LATEST}/manifest.json`;
  try {
    const man = await ops.getJsonOnce(plugin, manifestUrl, 6e3);
    const ver = String((_a = man == null ? void 0 : man.version) != null ? _a : "");
    if (!ver) return null;
    return {
      source: "github",
      version: ver,
      manifest: man,
      mainUrl: `${GITHUB_DL_LATEST}/main.js`,
      stylesUrl: `${GITHUB_DL_LATEST}/styles.css`,
      size: 0,
      sha256: ""
    };
  } catch (e) {
    return null;
  }
}
async function checkUpdate(plugin, silent, manual = false) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l;
  if (plugin.updates.busy) {
    if (manual) plugin.updates.userClicked = true;
    return;
  }
  if (!manual && ops.updateMode(plugin) === "off") return;
  if (silent && Date.now() - plugin.updates.lastCheckAt < 6e4) return;
  plugin.updates.lastCheckAt = Date.now();
  if (plugin.run.syncing && !manual) {
    globalThis.setTimeout(() => void ops.checkUpdate(plugin, silent, manual), 6e4);
    return;
  }
  plugin.updates.busy = true;
  if (manual) plugin.updates.userClicked = true;
  let updNotice = null;
  try {
    const [info, gh] = await Promise.all([
      ops.getJsonOnce(plugin, "/v1/plugin/latest", 6e3),
      ops.githubRelease(plugin)
    ]);
    const srvVer = String((_a = info == null ? void 0 : info.version) != null ? _a : "");
    const ghVer = String((_b = gh == null ? void 0 : gh.version) != null ? _b : "");
    let remote = "";
    let pack = null;
    if (srvVer) {
      remote = srvVer;
      pack = {
        source: "server",
        version: srvVer,
        manifest: (_c = info == null ? void 0 : info.manifest) != null ? _c : null,
        mainUrl: "/v1/plugin/main.js",
        stylesUrl: "/v1/plugin/styles.css",
        size: Number((_d = info == null ? void 0 : info.size) != null ? _d : 0),
        sha256: String((_e = info == null ? void 0 : info.sha256) != null ? _e : "")
      };
    }
    if (ghVer && (!remote || isNewerVersion(ghVer, remote))) {
      remote = ghVer;
      pack = gh;
    }
    if (remote) {
      plugin.updates.latestRemote = { version: remote, checkedAt: Date.now() };
      plugin.updates.remoteNotes = (pack == null ? void 0 : pack.source) === "server" && Array.isArray(info == null ? void 0 : info.notes) ? info.notes.map((x) => String(x)) : [];
    }
    if (!remote) {
      if (!silent || plugin.updates.userClicked) new import_obsidian19.Notice("\u68C0\u67E5\u66F4\u65B0\u5931\u8D25\uFF1A\u670D\u52A1\u5668\u548C GitHub \u90FD\u8FDE\u4E0D\u4E0A", 6e3);
      return;
    }
    const cur = await ops.readDiskVersion(plugin);
    const done = (_f = plugin.settings.installedVersion) != null ? _f : "";
    const baseline = isNewerVersion(done, cur) ? done : cur;
    if (!remote || !isNewerVersion(remote, baseline)) {
      if (!silent || plugin.updates.userClicked) new import_obsidian19.Notice(`\u5DF2\u662F\u6700\u65B0\u7248\u672C ${cur}`);
      return;
    }
    if (ops.updateMode(plugin) === "notify" && !manual && !plugin.updates.userClicked) {
      new import_obsidian19.Notice(`\u53D1\u73B0\u65B0\u7248\u672C ${remote}\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u624B\u52A8\u66F4\u65B0`, 8e3);
      return;
    }
    const needApp = String((_h = (_g = pack == null ? void 0 : pack.manifest) == null ? void 0 : _g.minAppVersion) != null ? _h : "");
    const haveApp = String((_i = plugin.app.appVersion) != null ? _i : "");
    if (needApp && haveApp && isNewerVersion(needApp, haveApp)) {
      new import_obsidian19.Notice(`\u65B0\u7248\u672C\u9700\u8981 Obsidian ${needApp}\uFF0C\u5F53\u524D\u662F ${haveApp}\uFF0C\u5DF2\u8DF3\u8FC7`, 1e4);
      return;
    }
    updNotice = new import_obsidian19.Notice(`\u6B63\u5728\u66F4\u65B0\u5230 ${remote}\u2026`, 0);
    const expected = String((_j = pack == null ? void 0 : pack.sha256) != null ? _j : "");
    const expectSize = Number((_k = pack == null ? void 0 : pack.size) != null ? _k : 0);
    const buf = await ops.getBin(plugin, pack.mainUrl, 18e4);
    if (expectSize > 0 && buf.byteLength !== expectSize) {
      throw new Error(`\u4E0B\u8F7D\u4E0D\u5B8C\u6574\uFF1A${buf.byteLength}/${expectSize} \u5B57\u8282`);
    }
    if (expected) {
      const got = await sha256Hex(buf);
      if (!got) {
        console.warn("[cloud-merge-sync] \u5F53\u524D\u73AF\u5883\u6CA1\u6709 WebCrypto\uFF0C\u8DF3\u8FC7\u63D2\u4EF6\u5305\u54C8\u5E0C\u6821\u9A8C");
      } else if (got !== expected) {
        throw new Error(`\u63D2\u4EF6\u5305\u6821\u9A8C\u5931\u8D25\uFF1Asha256 ${got.slice(0, 12)}\u2026 != ${expected.slice(0, 12)}\u2026`);
      }
    }
    const dir = ops.pluginDir(plugin);
    const adapter = plugin.app.vault.adapter;
    await adapter.writeBinary(`${dir}/main.js.new`, buf);
    try {
      await adapter.rename(`${dir}/main.js.new`, `${dir}/main.js`);
    } catch (e) {
      await adapter.writeBinary(`${dir}/main.js`, buf);
      try {
        await adapter.remove(`${dir}/main.js.new`);
      } catch (e2) {
      }
    }
    const manOk = (pack == null ? void 0 : pack.manifest) && pack.manifest.id === plugin.manifest.id ? pack.manifest : null;
    await adapter.write(
      `${dir}/manifest.json`,
      JSON.stringify(manOk != null ? manOk : { ...plugin.manifest, version: remote }, null, "	")
    );
    try {
      const css = await ops.getText(plugin, pack.stylesUrl);
      if (css.trim()) await adapter.write(`${dir}/styles.css`, css);
    } catch (e) {
    }
    plugin.settings.installedVersion = remote;
    plugin.updates.diskVersion = remote;
    await ops.persist(plugin);
    updNotice.hide();
    if (!silent || plugin.updates.userClicked) {
      try {
        new UpdateReadyModal(plugin, remote).open();
      } catch (e) {
        new import_obsidian19.Notice(`\u5DF2\u4E0B\u8F7D\u65B0\u7248\u672C ${remote}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548`, 1e4);
      }
    } else {
      new import_obsidian19.Notice(`\u5DF2\u4E0B\u8F7D\u65B0\u7248\u672C ${remote}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548`, 1e4);
    }
  } catch (e) {
    if (!silent || plugin.updates.userClicked) {
      new import_obsidian19.Notice(`\u66F4\u65B0\u5931\u8D25\uFF1A${(_l = e == null ? void 0 : e.message) != null ? _l : e}\uFF1B\u53EF\u4EE5\u5728 BRAT \u91CC\u70B9 Check for updates \u66F4\u65B0`, 12e3);
    }
  } finally {
    try {
      updNotice == null ? void 0 : updNotice.hide();
    } catch (e) {
    }
    plugin.updates.busy = false;
    plugin.updates.userClicked = false;
  }
}
function changelogEntries(plugin) {
  const list = CHANGELOG.map((e) => ({ ...e, items: [...e.items] }));
  const remoteVer = plugin.updates.latestRemote.version;
  if (remoteVer && plugin.updates.remoteNotes.length) {
    const hit = list.find((e) => e.version === remoteVer);
    if (hit) hit.items = [...plugin.updates.remoteNotes];
    else list.unshift({ version: remoteVer, date: "", items: [...plugin.updates.remoteNotes] });
  }
  return list;
}

// src/plugin/schedule.ts
var schedule_exports = {};
__export(schedule_exports, {
  cancelSync: () => cancelSync,
  clearRetry: () => clearRetry,
  confirmRebuildBaseline: () => confirmRebuildBaseline,
  connectionKey: () => connectionKey,
  enqueueSync: () => enqueueSync,
  ensureConnectionState: () => ensureConnectionState,
  gateReason: () => gateReason,
  nextRetryDelay: () => nextRetryDelay,
  noteFullFailure: () => noteFullFailure,
  queuedSyncSnapshot: () => queuedSyncSnapshot,
  resetQueuedSync: () => resetQueuedSync,
  restartTimer: () => restartTimer,
  resumeFromBackground: () => resumeFromBackground,
  scheduleQueuedRerun: () => scheduleQueuedRerun,
  setReadOnlyGate: () => setReadOnlyGate,
  startWatch: () => startWatch,
  stopTimer: () => stopTimer,
  stopWatch: () => stopWatch,
  sync: () => sync,
  watchBackoff: () => watchBackoff,
  watchLoop: () => watchLoop
});
var import_obsidian20 = require("obsidian");
function restartTimer(plugin) {
  ops.stopTimer(plugin);
  if (plugin.settings.paused) return;
  const mins = plugin.sched.watchDegraded ? 5 : Number(plugin.settings.autoSyncMinutes);
  if (!mins || mins <= 0) return;
  plugin.sched.timer = globalThis.setInterval(() => {
    if (plugin.unloaded) return;
    if (!plugin.run.syncing) void ops.sync(plugin, false, plugin.settings.schedulerMode !== "legacy", true, "timer");
  }, mins * 60 * 1e3);
  plugin.registerInterval(plugin.sched.timer);
}
function stopTimer(plugin) {
  if (plugin.sched.timer !== null) {
    globalThis.clearInterval(plugin.sched.timer);
    plugin.sched.timer = null;
  }
}
function startWatch(plugin) {
  ops.stopWatch(plugin);
  if (!plugin.settings.realtime || !plugin.settings.serverUrl || plugin.settings.paused) return;
  if (plugin.sched.readOnlyGate) return;
  plugin.sched.watchStopped = false;
  const gen = ++plugin.sched.watchGen;
  void ops.watchLoop(plugin, gen);
}
function stopWatch(plugin) {
  plugin.sched.watchStopped = true;
  plugin.sched.watchGen++;
  if (plugin.sched.watchTimer !== null) {
    globalThis.clearTimeout(plugin.sched.watchTimer);
    plugin.sched.watchTimer = null;
  }
}
function watchBackoff(plugin) {
  plugin.sched.watchFailures++;
  if (plugin.sched.watchFailures >= 3) {
    plugin.sched.watchDegraded = true;
    ops.stopWatch(plugin);
    ops.restartTimer(plugin);
    ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u5B9E\u65F6\u964D\u7EA7\uFF0C\u6BCF 5 \u5206\u949F\u68C0\u67E5");
    new import_obsidian20.Notice("\u5B9E\u65F6\u540C\u6B65\u8FDE\u7EED\u5931\u8D25\uFF0C\u5DF2\u964D\u7EA7\u4E3A\u6BCF 5 \u5206\u949F\u68C0\u67E5\uFF1B\u6062\u590D\u540E\u81EA\u52A8\u56DE\u5230\u5B9E\u65F6", 8e3);
    return false;
  }
  return true;
}
async function watchLoop(plugin, gen) {
  var _a, _b, _c;
  const alive = () => !plugin.unloaded && !plugin.sched.watchStopped && gen === plugin.sched.watchGen;
  while (alive()) {
    let changed = false;
    try {
      const res = await ops.req(
        plugin,
        {
          url: ops.url(
            plugin,
            `/v1/watch?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=${plugin.settings.lastRev}&timeout=25`
          ),
          method: "GET",
          headers: ops.headers(plugin),
          throw: false
        },
        35e3
      );
      if (!alive()) return;
      if (res.status === 200) {
        plugin.sched.watchFailures = 0;
        const rev = Number((_a = res.json) == null ? void 0 : _a.rev);
        if (rev > 0) plugin.sched.lastKnownServerRev = rev;
      }
      if (res.status === 200 && ((_b = res.json) == null ? void 0 : _b.changed)) {
        changed = true;
        if (plugin.run.syncing) ops.enqueueSync(plugin, false, true, "watch");
        else await ops.sync(plugin, false, true, true, "watch");
      } else if (res.status === 401 || res.status === 403) {
        ops.stopWatch(plugin);
        ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u4EE4\u724C\u5931\u6548");
        new import_obsidian20.Notice("\u540C\u6B65\u4EE4\u724C\u5DF2\u5931\u6548\uFF08401/403\uFF09\uFF0C\u5B9E\u65F6\u540C\u6B65\u5DF2\u505C\u6B62\uFF1B\u8BF7\u5230\u63D2\u4EF6\u8BBE\u7F6E\u66F4\u65B0\u4EE4\u724C", 12e3);
        return;
      } else if (isSoftWatchHttpStatus(res.status)) {
        await sleep(1200);
        continue;
      } else if (res.status >= 400) {
        if (!ops.watchBackoff(plugin)) return;
        await sleep(1e4);
        continue;
      }
    } catch (e) {
      if (!alive()) return;
      if (isSoftWatchError(String((_c = e == null ? void 0 : e.message) != null ? _c : e))) {
        await sleep(1200);
        continue;
      }
      if (!ops.watchBackoff(plugin)) return;
      await sleep(1e4);
      continue;
    }
    if (!alive()) return;
    await sleep(changed ? plugin.sched.failCount > 0 ? 15e3 : 3e3 : 1200);
  }
}
function cancelSync(plugin) {
  if (!plugin.run.syncing) return;
  plugin.run.cancelRequested = true;
  plugin.run.cancelToken = plugin.run.currentToken;
  plugin.run.token++;
  ops.resetQueuedSync(plugin);
  plugin.status.progressNotice = null;
  plugin.status.progressTextEl = null;
  ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u6B63\u5728\u53D6\u6D88\u2026");
}
function connectionKey(plugin) {
  return `${String(plugin.settings.serverUrl || "").replace(/\/+$/, "")}
${plugin.settings.vaultId}`;
}
async function ensureConnectionState(plugin) {
  const key = ops.connectionKey(plugin);
  if (!plugin.settings.connKey) {
    plugin.settings.connKey = key;
    if (plugin.settings.lastRev > 0) {
      plugin.settings.lastRev = 0;
      plugin.settings.lastFullRescan = 0;
      plugin.sched.fullRescan = true;
      plugin.sched.pendingFullReconcile = true;
      await ops.persist(plugin);
      new import_obsidian20.Notice("\u9996\u6B21\u542F\u7528\u8FDE\u63A5\u6821\u9A8C\uFF0C\u5DF2\u91CD\u7F6E\u540C\u6B65\u6E38\u6807\u5E76\u5168\u91CF\u5BF9\u8D26\u4E00\u6B21", 8e3);
    }
    return;
  }
  if (plugin.settings.connKey === key) return;
  plugin.settings.connKey = key;
  plugin.index.files = {};
  plugin.index.folders = {};
  plugin.conflict.records = [];
  plugin.queue.dirty.clear();
  plugin.queue.dirtyDeleted.clear();
  plugin.queue.renames = [];
  plugin.run.deferred.clear();
  plugin.run.skippedEntries = [];
  plugin.run.pullFailed.clear();
  plugin.queue.remoteDeletedDirs.clear();
  plugin.failures.failedPaths.clear();
  plugin.list.failedReasons = {};
  plugin.list.remoteEntries = [];
  plugin.list.pullEntries = [];
  plugin.list.pendingSnapshot = [];
  plugin.list.hideUnverifiedDirty = false;
  plugin.list.remoteCheckedAt = 0;
  plugin.list.remoteError = "";
  plugin.run.fileProgress.clear();
  plugin.queue.folderDirty.clear();
  plugin.queue.pendingInferredDeletes.clear();
  plugin.queue.heldLocal.clear();
  plugin.sched.baselineOrphansPending = false;
  plugin.sched.lastFullManifestLive.clear();
  plugin.sched.readOnlyGate = "";
  plugin.sched.vaultEpoch = "";
  plugin.sched.pendingEpoch = "";
  plugin.settings.lastRev = 0;
  plugin.settings.lastFullRescan = 0;
  plugin.sched.fullRescan = true;
  plugin.sched.pendingFullReconcile = true;
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
  ops.refreshConflictBadge(plugin);
  new import_obsidian20.Notice("\u670D\u52A1\u5668\u6216\u4ED3\u5E93\u5DF2\u53D8\u66F4\uFF0C\u5DF2\u91CD\u7F6E\u540C\u6B65\u7D22\u5F15\uFF1B\u672C\u8F6E\u4F1A\u5168\u91CF\u62C9\u53D6", 8e3);
}
async function setReadOnlyGate(plugin, reason, serverEpoch = "") {
  if (plugin.sched.readOnlyGate === reason) return;
  plugin.sched.readOnlyGate = reason;
  plugin.sched.pendingEpoch = serverEpoch;
  plugin.sched.pendingFullReconcile = true;
  ops.stopWatch(plugin);
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
  ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u9700\u786E\u8BA4");
  const why = reason === "epoch" ? "\u670D\u52A1\u5668\u4ED3\u5E93\u88AB\u91CD\u5EFA\uFF08\u6362\u5E93\uFF09" : reason === "rollback" ? "\u670D\u52A1\u5668\u7248\u672C\u56DE\u9000" : "\u79BB\u7EBF\u8FC7\u4E45\uFF0C\u90E8\u5206\u5220\u9664\u8BB0\u5F55\u5DF2\u8FC7\u671F";
  new import_obsidian20.Notice(
    `\u540C\u6B65\u4FDD\u62A4\uFF1A${why}\u3002\u786E\u8BA4\u524D\u4E0D\u4F1A\u63A8\u9001\u6216\u5220\u9664\u3002\u8BF7\u8FD0\u884C\u547D\u4EE4\u300C\u786E\u8BA4\u5E76\u91CD\u5EFA\u540C\u6B65\u57FA\u7EBF\u300D\u6216\u5728\u8BBE\u7F6E\u91CC\u70B9\u6309\u94AE\u6062\u590D\u3002`,
    15e3
  );
}
async function confirmRebuildBaseline(plugin) {
  if (!plugin.sched.readOnlyGate) {
    new import_obsidian20.Notice("\u5F53\u524D\u6CA1\u6709\u5F85\u786E\u8BA4\u7684\u540C\u6B65\u4FDD\u62A4");
    return;
  }
  if (plugin.sched.pendingEpoch) plugin.sched.vaultEpoch = plugin.sched.pendingEpoch;
  plugin.sched.readOnlyGate = "";
  plugin.sched.pendingEpoch = "";
  plugin.settings.lastRev = 0;
  plugin.sched.pendingFullReconcile = true;
  plugin.sched.baselineOrphansPending = true;
  plugin.sched.lastFullManifestLive.clear();
  plugin.run.deferred.clear();
  plugin.run.pullFailed.clear();
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
  ops.startWatch(plugin);
  void ops.sync(plugin, true, false, false, "manual");
}
function enqueueSync(plugin, manual, quiet, trigger) {
  const next = queueSyncRequest(ops.queuedSyncSnapshot(plugin), { manual, quiet, trigger });
  plugin.run.pendingSync = next.pending;
  plugin.run.pendingManual = next.manual;
  plugin.run.pendingQuiet = next.quiet;
  plugin.run.pendingTrigger = next.trigger;
}
function queuedSyncSnapshot(plugin) {
  return {
    pending: plugin.run.pendingSync,
    manual: plugin.run.pendingManual,
    quiet: plugin.run.pendingQuiet,
    trigger: plugin.run.pendingTrigger
  };
}
function resetQueuedSync(plugin) {
  plugin.run.pendingSync = EMPTY_QUEUED_SYNC.pending;
  plugin.run.pendingManual = EMPTY_QUEUED_SYNC.manual;
  plugin.run.pendingQuiet = EMPTY_QUEUED_SYNC.quiet;
  plugin.run.pendingTrigger = EMPTY_QUEUED_SYNC.trigger;
}
function scheduleQueuedRerun(plugin) {
  const args = queuedRerunArgs(ops.queuedSyncSnapshot(plugin));
  ops.resetQueuedSync(plugin);
  if (plugin.run.pendingTimer !== null) globalThis.clearTimeout(plugin.run.pendingTimer);
  plugin.run.pendingTimer = globalThis.setTimeout(() => {
    plugin.run.pendingTimer = null;
    if (plugin.unloaded) return;
    void ops.sync(plugin, args.manual, args.incremental, args.quiet, args.trigger);
  }, 1500);
}
function gateReason(plugin) {
  return plugin.sched.readOnlyGate;
}
async function sync(plugin, manual, incremental = false, quiet = false, trigger = "") {
  var _a, _b, _c, _d, _e;
  if (plugin.unloaded) return;
  if (plugin.sched.readOnlyGate) {
    ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u9700\u786E\u8BA4");
    if (manual) new import_obsidian20.Notice("\u540C\u6B65\u4FDD\u62A4\u4E2D\uFF1A\u8BF7\u5148\u8FD0\u884C\u300C\u786E\u8BA4\u5E76\u91CD\u5EFA\u540C\u6B65\u57FA\u7EBF\u300D", 8e3);
    return;
  }
  if (plugin.settings.paused && !manual) return;
  if (plugin.run.syncing) {
    ops.enqueueSync(plugin, manual, quiet, trigger || (manual ? "manual" : ""));
    if (manual) new import_obsidian20.Notice("\u6B63\u5728\u540C\u6B65\u4E2D\uFF0C\u5B8C\u6210\u540E\u518D\u8DD1\u4E00\u8F6E");
    return;
  }
  if (!plugin.settings.serverUrl) {
    if (manual) new import_obsidian20.Notice("\u5148\u5230\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u586B\u670D\u52A1\u5668\u5730\u5740");
    return;
  }
  plugin.run.cancelRequested = false;
  await ops.ensureConnectionState(plugin);
  if (plugin.unloaded) return;
  if (plugin.run.syncing) {
    ops.enqueueSync(plugin, manual, quiet, trigger || (manual ? "manual" : ""));
    if (manual) new import_obsidian20.Notice("\u6B63\u5728\u540C\u6B65\u4E2D\uFF0C\u5B8C\u6210\u540E\u518D\u8DD1\u4E00\u8F6E");
    return;
  }
  if (plugin.run.cancelRequested) {
    plugin.run.cancelRequested = false;
    if (manual) new import_obsidian20.Notice("\u5DF2\u53D6\u6D88\u672C\u8F6E\u540C\u6B65", 4e3);
    return;
  }
  const legacy = plugin.settings.schedulerMode === "legacy";
  if (!legacy && !plugin.sched.fullRescan && !plugin.sched.pendingFullReconcile && plugin.settings.lastRev > 0 && !isLightSyncTrigger(trigger)) {
    const hours = Number((_a = plugin.settings.fullReconcileHours) != null ? _a : 24) || 24;
    const last = plugin.sched.lastFullReconcile || Number((_b = plugin.settings.lastFullRescan) != null ? _b : 0);
    if (Date.now() - last > hours * 3600 * 1e3 || Date.now() < last) {
      plugin.sched.pendingFullReconcile = true;
      void ops.persistQueue(plugin);
    }
  }
  if (legacy && !plugin.sched.fullRescan && plugin.settings.lastRev > 0 && Date.now() - Number((_c = plugin.settings.lastFullRescan) != null ? _c : 0) > 7 * 24 * 3600 * 1e3) {
    plugin.sched.fullRescan = true;
  }
  const fullDecision = shouldRunFull({
    manual,
    trigger,
    lastRev: plugin.settings.lastRev,
    fullRescan: plugin.sched.fullRescan,
    pendingFullReconcile: plugin.sched.pendingFullReconcile,
    legacy,
    incremental,
    knownServerRev: plugin.sched.lastKnownServerRev,
    lastFullFailAt: plugin.sched.lastFullFailAt,
    fullBackoffMs: plugin.sched.fullBackoffMs
  });
  const runFull = fullDecision.runFull;
  if (!runFull && (plugin.sched.fullRescan || plugin.sched.pendingFullReconcile) && (fullDecision.reason === "full-backoff" || fullDecision.reason === "small-gap")) {
    console.warn("[cloud-merge-sync] \u63A8\u8FDF\u5168\u91CF\u5BF9\u8D26\uFF0C\u672C\u8F6E\u6539\u589E\u91CF\uFF1A", fullDecision.reason);
  }
  plugin.run.syncing = true;
  plugin.sched.lastTick = Date.now();
  ops.clearRetry(plugin);
  const token = ++plugin.run.token;
  plugin.run.currentToken = token;
  plugin.run.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0, hashCalls: 0, hashedBytes: 0, sweepMs: 0, manifestEntries: 0, trigger: "", mode: "" };
  plugin.run.stats.trigger = trigger || (manual ? "manual" : incremental ? "incremental" : "auto");
  plugin.run.stats.mode = runFull ? "full" : "incremental";
  plugin.failures.failedPaths.clear();
  plugin.list.failedReasons = {};
  plugin.list.remoteEntries = [];
  plugin.list.pullEntries = [];
  plugin.list.remoteError = "";
  plugin.list.hideUnverifiedDirty = true;
  plugin.run.fileProgress.clear();
  plugin.run.skippedEntries = [];
  plugin.run.pullFailed.clear();
  plugin.run.issues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] };
  plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
  plugin.status.speedSamples = [];
  plugin.status.lastSpeedBps = null;
  plugin.run.transferBytes = 0;
  plugin.run.backgroundPaused = false;
  ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u540C\u6B65\u4E2D\u2026");
  plugin.status.progressNotice = null;
  plugin.status.progressTextEl = null;
  let ok = false;
  let pullActive = false;
  let pullOk = false;
  const runPull = async (forceFull = false) => {
    pullActive = true;
    try {
      const pulled = await ops.pullChanges(plugin, forceFull);
      pullActive = false;
      if (pulled) {
        pullOk = true;
      } else if (plugin.list.pullEntries.length || plugin.run.skippedEntries.length || plugin.run.pullFailed.size) {
        pullActive = true;
      }
      return pulled;
    } catch (e) {
      pullActive = true;
      throw e;
    }
  };
  try {
    if (runFull) {
      plugin.sched.lastFullAttempt = Date.now();
      void ops.persistQueue(plugin);
      const first = plugin.settings.lastRev === 0;
      const pulled = await runPull(plugin.sched.fullRescan);
      if (!pulled) {
        if (plugin.sched.readOnlyGate) throw new Error(SUPERSEDED);
        throw new Error(
          `${first ? "\u9996\u6B21\u540C\u6B65" : "\u5168\u91CF\u91CD\u626B"}\u62C9\u53D6\u672A\u5B8C\u6210\uFF0C\u5DF2\u4E2D\u6B62\u4E0A\u4F20\uFF0C\u907F\u514D\u628A\u4E91\u7AEF\u6587\u4EF6\u8BEF\u5224\u4E3A\u672C\u5730\u5220\u9664\uFF1B\u7A0D\u540E\u4F1A\u81EA\u52A8\u91CD\u8BD5`
        );
      }
      await ops.persist(plugin);
      await ops.pushChanges(plugin, false);
      await runPull();
      await ops.persist(plugin);
      plugin.sched.fullRescan = false;
      plugin.settings.lastFullRescan = Date.now();
      plugin.sched.lastFullReconcile = Date.now();
      plugin.sched.pendingFullReconcile = false;
      plugin.queue.pendingInferredDeletes.clear();
      plugin.sched.fullFailStreak = 0;
      plugin.sched.lastFullFailAt = 0;
      plugin.sched.fullBackoffMs = 0;
      await ops.persistQueue(plugin);
    } else {
      ops.statSweep(plugin);
      const pulled = await runPull();
      if (!pulled) {
        if (plugin.sched.readOnlyGate) throw new Error(SUPERSEDED);
        throw new Error("\u62C9\u53D6\u672A\u5B8C\u6210\uFF0C\u5DF2\u4E2D\u6B62\u4E0A\u4F20\uFF0C\u907F\u514D\u5728\u65E7 base \u4E0A\u76F2\u76EE\u5408\u5E76\uFF1B\u7A0D\u540E\u4F1A\u81EA\u52A8\u91CD\u8BD5");
      }
      await ops.persist(plugin);
      await ops.pushDirty(plugin);
      await runPull();
      await ops.persist(plugin);
    }
    plugin.settings.lastSync = Date.now();
    plugin.list.remoteEntries = [];
    plugin.list.pullEntries = [];
    plugin.list.pendingSnapshot = [];
    plugin.list.hideUnverifiedDirty = false;
    plugin.run.fileProgress.clear();
    plugin.list.remoteCheckedAt = 0;
    plugin.list.remoteError = "";
    await ops.persist(plugin);
    plugin.sched.failCount = 0;
    ok = true;
    const s = plugin.run.stats;
    const issues = ops.issueSummary(plugin);
    let msg = `\u4E0A\u4F20 ${s.push}\uFF5C\u4E0B\u8F7D ${s.pull}\uFF5C\u5220\u9664 ${s.del}` + (s.dirs ? `\uFF5C\u76EE\u5F55 ${s.dirs}` : "") + (s.conflict ? `\uFF5C\u51B2\u7A81 ${s.conflict}` : "") + (s.moved ? `\uFF5C\u91CD\u547D\u540D ${s.moved}` : "") + (s.skipped ? `\uFF5C\u8DF3\u8FC7 ${s.skipped}` : "") + (s.kept ? `\uFF5C\u4FDD\u7559\u672C\u5730 ${s.kept}` : "") + (s.failed ? `\uFF5C\u5931\u8D25 ${s.failed}` : "");
    if (s.failed && plugin.failures.failedPaths.size) {
      const sample = Array.from(plugin.failures.failedPaths).slice(0, 3);
      msg += `\uFF1B\u5931\u8D25\u793A\u4F8B\uFF1A${sample.join("\u3001")}${plugin.failures.failedPaths.size > 3 ? "\u2026" : ""}`;
    }
    if (issues) msg += `\uFF5C${issues}`;
    ops.recordLog(plugin, s.failed === 0, msg);
    plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
    plugin.status.speedSamples = [];
    plugin.status.lastSpeedBps = null;
    ops.refreshConflictBadge(plugin);
    ops.setStatus(plugin, ops.syncResultStatus(plugin, s, issues));
    if (manual && plugin.settings.conflictPolicy === "manual" && plugin.conflict.records.length > 0) {
      ops.showConflicts(plugin);
    } else if (!manual && plugin.settings.conflictPolicy === "manual" && plugin.conflict.records.length > plugin.conflict.noticeCount) {
      new import_obsidian20.Notice(
        `\u6709 ${plugin.conflict.records.length} \u4E2A\u672A\u5904\u7406\u51B2\u7A81\uFF0C\u6253\u5F00\u547D\u4EE4\u9762\u677F\u300C\u67E5\u770B\u672A\u5904\u7406\u7684\u51B2\u7A81\u300D\u5904\u7406`,
        8e3
      );
    }
    plugin.conflict.noticeCount = plugin.conflict.records.length;
  } catch (e) {
    const msg = String((_d = e == null ? void 0 : e.message) != null ? _d : e);
    if (msg === SUPERSEDED || plugin.unloaded) return;
    console.error("[cloud-merge-sync]", e);
    try {
      await ops.persist(plugin);
    } catch (e2) {
    }
    if (pullActive) {
      const snap = /* @__PURE__ */ new Map();
      for (const x of plugin.list.pullEntries) {
        if ((x == null ? void 0 : x.path) && !x.dir && !x.deleted) snap.set(String(x.path), { path: String(x.path), size: Number(x.size) || void 0 });
      }
      for (const x of plugin.run.skippedEntries) {
        if ((x == null ? void 0 : x.path) && !x.dir && !x.deleted) snap.set(String(x.path), { path: String(x.path), size: Number(x.size) || void 0 });
      }
      for (const path of plugin.run.pullFailed) {
        if (snap.has(path)) continue;
        const x = (_e = plugin.run.deferred.get(path)) != null ? _e : plugin.run.skippedEntries.find((it) => (it == null ? void 0 : it.path) === path);
        if (x && !x.dir && !x.deleted) snap.set(path, { path, size: Number(x.size) || void 0 });
      }
      if (snap.size) {
        plugin.list.pendingSnapshot = Array.from(snap.values());
        plugin.list.hideUnverifiedDirty = true;
      }
    } else if (pullOk) {
      plugin.list.hideUnverifiedDirty = false;
    }
    ops.recordLog(plugin, false, msg);
    plugin.run.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
    plugin.run.fileProgress.clear();
    plugin.status.speedSamples = [];
    plugin.status.lastSpeedBps = null;
    const brief = shortFailReason(msg);
    const wait = ops.nextRetryDelay(plugin, msg);
    if (wait > 0) {
      ops.setStatus(plugin, `\u4E91\u540C\u6B65 \xB7 \u4E2D\u65AD\uFF1A${brief}\uFF0C${Math.round(wait / 1e3)}s \u540E\u7EED\u4F20`);
    } else {
      ops.setStatus(plugin, `\u4E91\u540C\u6B65 \xB7 \u5931\u8D25\uFF1A${brief}`);
    }
  } finally {
    if (!ok && runFull && !plugin.unloaded) ops.noteFullFailure(plugin);
    if (plugin.unloaded) {
      if (plugin.run.token === token) plugin.run.syncing = false;
      return;
    }
    if (token === plugin.run.token) {
      plugin.status.progressNotice = null;
      plugin.status.progressTextEl = null;
      plugin.list.pullEntries = [];
      plugin.run.fileProgress.clear();
      plugin.run.syncing = false;
      if (ok && plugin.sched.watchDegraded) {
        plugin.sched.watchDegraded = false;
        plugin.sched.watchFailures = 0;
        ops.restartTimer(plugin);
        ops.startWatch(plugin);
      }
      const pushableDirty = Array.from(plugin.queue.dirty).some((p) => !ops.isUnpushablePath(plugin, p));
      if (plugin.run.pendingSync || ok && plugin.run.stats.failed === 0 && (pushableDirty || plugin.queue.renames.length || plugin.queue.folderDirty.size)) {
        if (!plugin.run.pendingSync) {
          const t = trigger === "watch" || trigger === "edit" ? trigger : "edit";
          ops.enqueueSync(plugin, false, quiet, t);
        }
        ops.scheduleQueuedRerun(plugin);
      }
    } else if (plugin.run.cancelRequested && token === plugin.run.cancelToken) {
      plugin.run.cancelRequested = false;
      plugin.run.syncing = false;
      ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u5DF2\u53D6\u6D88");
      if (plugin.run.pendingSync) {
        ops.scheduleQueuedRerun(plugin);
      }
    }
  }
}
function clearRetry(plugin) {
  if (plugin.sched.retryTimer !== null) {
    globalThis.clearTimeout(plugin.sched.retryTimer);
    plugin.sched.retryTimer = null;
  }
}
function nextRetryDelay(plugin, msg) {
  if (plugin.unloaded) return 0;
  if (!plugin.settings.autoRetry) return 0;
  if (msg.includes("\u5B89\u5168\u68C0\u67E5\uFF1A")) return 0;
  const m = /HTTP (\d{3})/.exec(msg);
  const code = m ? Number(m[1]) : 0;
  if (code && code < 500 && code !== 429) return 0;
  if (plugin.sched.failCount >= 8) return 0;
  const table = [1e3, 2e3, 5e3, 1e4, 3e4];
  let delay = table[Math.min(plugin.sched.failCount, table.length - 1)];
  if (code === 429) {
    const ra = /retry-after[:\s]+(\d+)/i.exec(msg);
    delay = ra ? Math.max(1e3, Number(ra[1]) * 1e3) : Math.max(1e4, delay);
  }
  delay = Math.round(delay * (0.8 + Math.random() * 0.4));
  plugin.sched.failCount++;
  ops.clearRetry(plugin);
  ops.setStatus(
    plugin,
    code === 429 ? `\u4E91\u540C\u6B65 \xB7 \u88AB\u9650\u6D41\uFF0C${Math.round(delay / 1e3)} \u79D2\u540E\u91CD\u8BD5` : `\u4E91\u540C\u6B65 \xB7 ${Math.round(delay / 1e3)} \u79D2\u540E\u91CD\u8BD5`
  );
  plugin.sched.retryTimer = globalThis.setTimeout(() => {
    plugin.sched.retryTimer = null;
    if (plugin.unloaded) return;
    void ops.sync(plugin, false, plugin.settings.schedulerMode !== "legacy", true, "retry");
  }, delay);
  return delay;
}
function noteFullFailure(plugin) {
  const now = Date.now();
  if (plugin.sched.lastFullFailAt && now - plugin.sched.lastFullFailAt < 2e3) return;
  plugin.sched.fullFailStreak++;
  plugin.sched.lastFullFailAt = now;
  plugin.sched.fullBackoffMs = nextFullBackoffMs(plugin.sched.fullFailStreak);
  void ops.persistQueue(plugin);
}
function resumeFromBackground(plugin) {
  if (plugin.unloaded) return;
  const wasBackgroundPaused = plugin.run.backgroundPaused;
  plugin.run.backgroundPaused = false;
  if (plugin.run.syncing && Date.now() - plugin.sched.lastTick > 9e4) {
    const wasFull = plugin.run.stats.mode === "full";
    plugin.run.token++;
    plugin.run.syncing = false;
    if (wasFull) ops.noteFullFailure(plugin);
    ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u8FDE\u63A5\u5DF2\u65AD\u5F00\uFF0C\u51C6\u5907\u7EED\u4F20");
  } else if (wasBackgroundPaused && plugin.run.syncing) {
    ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 \u540C\u6B65\u4E2D\u2026");
  }
  void (async () => {
    await ops.localReconcile(plugin, "resume");
    const inc = plugin.settings.schedulerMode !== "legacy";
    if (plugin.sched.retryTimer !== null) {
      ops.clearRetry(plugin);
      if (!plugin.run.syncing) void ops.sync(plugin, false, inc, true, "foreground");
      return;
    }
    if (plugin.settings.syncOnFocus && !plugin.run.syncing) void ops.sync(plugin, false, inc, true, "foreground");
  })();
}

// src/plugin/pull.ts
var pull_exports = {};
__export(pull_exports, {
  cleanupDeletedDirs: () => cleanupDeletedDirs,
  ensureFolder: () => ensureFolder,
  ensureFolderPath: () => ensureFolderPath,
  fetchBlob: () => fetchBlob,
  listDirCounts: () => listDirCounts,
  localMatchesRecord: () => localMatchesRecord,
  localMatchesRemote: () => localMatchesRemote,
  pullBatch: () => pullBatch,
  pullChanges: () => pullChanges,
  pullOne: () => pullOne,
  skipEntry: () => skipEntry,
  writeBinary: () => writeBinary
});
var import_obsidian21 = require("obsidian");
async function pullChanges(plugin, forceFull = false) {
  var _a, _b, _c;
  const token = plugin.run.token;
  plugin.run.pullFailed.clear();
  const since = forceFull ? 0 : plugin.settings.lastRev;
  const q = `/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=${since}`;
  const man = await ops.getJson(plugin, q);
  plugin.run.stats.manifestEntries = (_b = (_a = man.entries) == null ? void 0 : _a.length) != null ? _b : 0;
  const manRev = Number(man.rev);
  if (manRev > 0) plugin.sched.lastKnownServerRev = Math.max(plugin.sched.lastKnownServerRev, manRev);
  if (since === 0 || forceFull) {
    plugin.sched.lastFullManifestLive = /* @__PURE__ */ new Set();
    for (const e of man.entries) {
      if (!(e == null ? void 0 : e.deleted) && !(e == null ? void 0 : e.dir) && (e == null ? void 0 : e.path)) plugin.sched.lastFullManifestLive.add(String(e.path));
    }
  }
  const serverEpoch = String((_c = man.vault_epoch) != null ? _c : "");
  if (serverEpoch) {
    if (!plugin.sched.vaultEpoch) {
      plugin.sched.vaultEpoch = serverEpoch;
      ops.scheduleQueuePersist(plugin);
    } else if (serverEpoch !== plugin.sched.vaultEpoch) {
      await ops.setReadOnlyGate(plugin, "epoch", serverEpoch);
      return false;
    }
  }
  if (plugin.settings.lastRev > 0 && man.rev < plugin.settings.lastRev) {
    await ops.setReadOnlyGate(plugin, "rollback", serverEpoch);
    return false;
  }
  if (man.full_required) {
    await ops.setReadOnlyGate(plugin, "tombstone-gap", serverEpoch);
    return false;
  }
  const fresh = /* @__PURE__ */ new Map();
  for (const e of man.entries) {
    if (!ops.isExcluded(plugin, e.path)) fresh.set(e.path, e);
  }
  for (const [p, e] of plugin.run.deferred) {
    if (ops.isExcluded(plugin, p)) continue;
    if (!fresh.has(p)) fresh.set(p, e);
  }
  const entries = Array.from(fresh.values());
  const live = entries.filter((e) => !e.deleted && !e.dir);
  const failedBefore = plugin.run.stats.failed;
  plugin.run.pullSkipped = 0;
  plugin.run.skippedEntries = [];
  plugin.run.progress = {
    phase: "pull",
    done: 0,
    total: live.length,
    bytesDone: 0,
    bytesTotal: live.reduce((a, e) => {
      var _a2;
      return a + ((_a2 = e.size) != null ? _a2 : 0);
    }, 0)
  };
  plugin.list.pendingSnapshot = [];
  plugin.list.pullEntries = live.map((e) => ({ path: e.path, size: e.size }));
  ops.paint(plugin, true);
  if (plugin.settings.lastRev === 0) {
    const small = entries.filter((e) => {
      var _a2;
      return !e.deleted && !e.dir && ((_a2 = e.size) != null ? _a2 : 0) <= SMALL_FILE;
    });
    const rest = entries.filter((e) => {
      var _a2;
      return e.deleted || e.dir || ((_a2 = e.size) != null ? _a2 : 0) > SMALL_FILE;
    });
    await ops.pullBatch(plugin, small, 4);
    await ops.pullBatch(plugin, rest, 1);
  } else {
    await ops.pullBatch(plugin, entries, 1);
  }
  await ops.cleanupDeletedDirs(plugin);
  plugin.run.deferred = new Map(plugin.run.skippedEntries.map((e) => [e.path, e]));
  const failedNow = plugin.run.stats.failed - failedBefore;
  if (plugin.settings.lastRev === 0 && failedNow > 0) return false;
  plugin.settings.lastRev = Math.max(plugin.settings.lastRev, man.rev);
  return true;
}
async function pullBatch(plugin, list, concurrency) {
  const token = plugin.run.token;
  let idx = 0;
  let sincePersist = 0;
  let fatal = null;
  const worker = async () => {
    for (; ; ) {
      if (fatal) return;
      if (token !== plugin.run.token) throw new Error(SUPERSEDED);
      const i = idx++;
      if (i >= list.length) return;
      const e = list[i];
      try {
        const r = await ops.pullOne(plugin, e);
        if (r === "skipped") plugin.run.pullSkipped++;
      } catch (err) {
        if (ops.isFatal(plugin, err)) {
          fatal = err;
          return;
        }
        ops.noteFailure(plugin, e.path, err);
        plugin.run.skippedEntries.push(e);
        plugin.run.pullFailed.add(e.path);
      }
      ops.clearFileProgress(plugin, e.path);
      if (!e.dir && !e.deleted) {
        plugin.run.progress.done++;
        const idx2 = plugin.list.pullEntries.findIndex((x) => (x == null ? void 0 : x.path) === e.path);
        if (idx2 >= 0) plugin.list.pullEntries.splice(idx2, 1);
      }
      ops.paint(plugin);
      if (++sincePersist % 50 === 0) {
        try {
          await ops.persist(plugin);
        } catch (pe) {
          console.warn("[cloud-merge-sync] \u62C9\u53D6\u4E2D\u9014 checkpoint \u843D\u76D8\u5931\u8D25\uFF0C\u672C\u8F6E\u7EE7\u7EED:", pe);
        }
      }
    }
  };
  const n = Math.max(1, Math.min(concurrency, list.length));
  if (!list.length) return;
  await Promise.all(Array.from({ length: n }, () => worker()));
  if (fatal) throw fatal;
}
async function listDirCounts(plugin, p) {
  const adapter = plugin.app.vault.adapter;
  if (typeof (adapter == null ? void 0 : adapter.list) === "function") {
    const r = await adapter.list(p);
    if (r && Array.isArray(r.files) && Array.isArray(r.folders)) {
      return { files: r.files.length, folders: r.folders.length };
    }
  }
  const af = plugin.app.vault.getAbstractFileByPath(p);
  const kids = Array.isArray(af == null ? void 0 : af.children) ? af.children : [];
  let files = 0;
  let folders = 0;
  for (const c of kids) {
    if (c instanceof import_obsidian21.TFolder || Array.isArray(c == null ? void 0 : c.children)) folders++;
    else files++;
  }
  return { files, folders };
}
async function cleanupDeletedDirs(plugin) {
  const token = plugin.run.token;
  const list = Array.from(plugin.queue.remoteDeletedDirs).sort((a, b) => pathDepth(b) - pathDepth(a));
  let changed = false;
  for (const p of list) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (!plugin.queue.remoteDeletedDirs.has(p)) continue;
    const af = plugin.app.vault.getAbstractFileByPath(p);
    if (!af || !(af instanceof import_obsidian21.TFolder) && !Array.isArray(af.children)) {
      plugin.queue.remoteDeletedDirs.delete(p);
      changed = true;
      continue;
    }
    let counts;
    try {
      counts = await ops.listDirCounts(plugin, p);
    } catch (e) {
      console.warn("\u4E91\u540C\u6B65\uFF1A\u8BFB\u53D6\u5F85\u5220\u76EE\u5F55\u5185\u5BB9\u5931\u8D25\uFF0C\u4FDD\u7559\u8BB0\u5F55\u4E0B\u8F6E\u91CD\u8BD5", p, e);
      continue;
    }
    if (counts.files > 0 || counts.folders > 0) {
      continue;
    }
    try {
      ops.beginRemoteWrite(plugin, p);
      ops.beginRemoteDelete(plugin, p);
      await plugin.app.vault.adapter.rmdir(p, false);
      plugin.queue.remoteDeletedDirs.delete(p);
      changed = true;
      plugin.run.stats.del++;
    } catch (e) {
      console.warn("\u4E91\u540C\u6B65\uFF1A\u5220\u9664\u7A7A\u76EE\u5F55\u5931\u8D25\uFF0C\u4FDD\u7559\u8BB0\u5F55\u4E0B\u8F6E\u91CD\u8BD5", p, e);
    }
  }
  if (changed) ops.scheduleQueuePersist(plugin);
}
async function localMatchesRecord(plugin, af, path, rec) {
  var _a, _b;
  if (!af || !rec) return false;
  const size = Number((_b = (_a = af.stat) == null ? void 0 : _a.size) != null ? _b : 0);
  if (size <= BIG_THRESHOLD) {
    try {
      const buf = await plugin.app.vault.readBinary(af);
      const h = await hashForCompare(path, buf);
      if (h) return h === rec.hash;
    } catch (e) {
    }
  }
  const cur = await ops.mtimeOf(plugin, path);
  const drift = Math.abs(cur - rec.mtime);
  if (size > BIG_THRESHOLD) {
    if (drift <= 1) return true;
    if (drift > 2e3) return false;
    try {
      const buf = await plugin.app.vault.readBinary(af);
      const h = await hashForCompare(path, buf);
      return !!h && h === rec.hash;
    } catch (e) {
      return false;
    }
  }
  return drift <= 1;
}
async function localMatchesRemote(plugin, af, path, buf) {
  try {
    const lh = await hashForCompare(path, await plugin.app.vault.readBinary(af));
    if (!lh) return false;
    const rh = await hashForCompare(path, buf);
    return !!rh && lh === rh;
  } catch (e) {
    return false;
  }
}
function skipEntry(plugin, e) {
  plugin.run.skippedEntries.push(e);
  return "skipped";
}
async function pullOne(plugin, e) {
  var _a, _b, _c, _d;
  if (plugin.queue.dirtyDeleted.has(e.path) || ops.hasPendingDeleteAncestor(plugin, e.path)) {
    const af2 = plugin.app.vault.getAbstractFileByPath(e.path);
    if (!af2) {
      plugin.run.deferred.delete(e.path);
      if (!plugin.queue.dirty.has(e.path)) delete plugin.index.files[e.path];
      return "noop";
    }
    return ops.skipEntry(plugin, e);
  }
  if (e.dir) {
    if (e.deleted) {
      for (const k of Array.from(plugin.run.deferred.keys())) {
        if (k === e.path || k.startsWith(e.path + "/")) plugin.run.deferred.delete(k);
      }
      const prefix = e.path + "/";
      plugin.conflict.records = plugin.conflict.records.filter(
        (c) => {
          var _a2;
          return c.path !== e.path && !c.path.startsWith(prefix) && c.conflictPath !== e.path && !((_a2 = c.conflictPath) != null ? _a2 : "").startsWith(prefix);
        }
      );
      plugin.queue.remoteDeletedDirs.add(e.path);
      ops.scheduleQueuePersist(plugin);
      delete plugin.index.folders[e.path];
      return "applied";
    }
    await ops.ensureFolderPath(plugin, e.path);
    plugin.queue.remoteDeletedDirs.delete(e.path);
    plugin.index.folders[e.path] = true;
    plugin.run.stats.dirs++;
    return "applied";
  }
  if (e.deleted) {
    plugin.run.deferred.delete(e.path);
    plugin.conflict.records = plugin.conflict.records.filter(
      (c) => c.path !== e.path && c.conflictPath !== e.path
    );
    const af2 = plugin.app.vault.getAbstractFileByPath(e.path);
    const rec2 = plugin.index.files[e.path];
    if (af2 && !(af2 instanceof import_obsidian21.TFile)) return ops.skipEntry(plugin, e);
    let localChanged = false;
    if (af2 && rec2) {
      localChanged = !await ops.localMatchesRecord(plugin, af2, e.path, rec2);
    }
    if (af2 && rec2 && localChanged) {
      const backup = await ops.preserveLocalCopy(plugin, e.path, af2);
      if (!backup) return ops.skipEntry(plugin, e);
      plugin.run.stats.kept++;
      ops.noteIssue(plugin, "backup", e.path);
      delete plugin.index.files[e.path];
      plugin.queue.dirty.delete(e.path);
      return "applied";
    }
    if (af2 && !rec2) {
      if (!(af2 instanceof import_obsidian21.TFile)) return ops.skipEntry(plugin, e);
      let rebuilt = false;
      if (af2 instanceof import_obsidian21.TFile) {
        try {
          const cur = await ops.mtimeOf(plugin, e.path);
          rebuilt = cur > Number((_a = e.mtime) != null ? _a : 0) + 5e3;
        } catch (e2) {
          rebuilt = false;
        }
      }
      if (rebuilt) {
        plugin.queue.dirty.add(e.path);
        return "applied";
      }
      const backup = await ops.preserveLocalCopy(plugin, e.path, af2);
      if (!backup) return ops.skipEntry(plugin, e);
      plugin.run.stats.kept++;
      ops.noteIssue(plugin, "backup", e.path);
      delete plugin.index.files[e.path];
      plugin.queue.dirty.delete(e.path);
      return "applied";
    }
    if (af2 instanceof import_obsidian21.TFile) {
      ops.beginRemoteWrite(plugin, e.path);
      ops.beginRemoteDelete(plugin, e.path);
      try {
        await plugin.app.vault.trash(af2, true);
        plugin.run.stats.del++;
      } catch (err) {
        console.warn("[cloud-merge-sync] \u62C9\u53D6\u5220\u9664\u5931\u8D25\uFF0C\u4FDD\u7559\u5893\u7891\u91CD\u8BD5", e.path, err);
        ops.noteIssue(plugin, "deleteRefused", e.path);
        return ops.skipEntry(plugin, e);
      }
    }
    delete plugin.index.files[e.path];
    plugin.queue.dirty.delete(e.path);
    return "applied";
  }
  const rec = plugin.index.files[e.path];
  const af = plugin.app.vault.getAbstractFileByPath(e.path);
  if (rec && rec.hash === e.hash && af instanceof import_obsidian21.TFile) return "noop";
  if (af && rec && !await ops.localMatchesRecord(plugin, af, e.path, rec)) {
    plugin.queue.dirty.add(e.path);
    return ops.skipEntry(plugin, e);
  }
  const blobUrl = `/v1/blob?vault=${encodeURIComponent(plugin.settings.vaultId)}&hash=${e.hash}`;
  const blobSize = Math.max(0, Number((_b = e.size) != null ? _b : 0) || 0);
  const token = plugin.run.token;
  let reported = 0;
  const readBlob = async () => {
    var _a2;
    reported = 0;
    ops.setFileProgress(plugin, e.path, "download", 0, blobSize);
    const b = await ops.getBin(plugin, blobUrl, 0, {
      size: blobSize,
      shouldStop: () => token !== plugin.run.token || !!plugin.unloaded,
      onProgress: (done, total) => {
        const safeTotal = Math.max(0, Number(total) || blobSize || Number(done) || 0);
        const safeDone = Math.max(0, Math.min(safeTotal || Number(done) || 0, Number(done) || 0));
        if (safeDone > reported) {
          ops.noteTransferBytes(plugin, safeDone - reported);
          reported = safeDone;
        }
        ops.setFileProgress(plugin, e.path, "download", safeDone, safeTotal);
      }
    });
    const gotBytes = Number((_a2 = b == null ? void 0 : b.byteLength) != null ? _a2 : 0);
    if (gotBytes > reported) {
      ops.noteTransferBytes(plugin, gotBytes - reported);
      reported = gotBytes;
    }
    ops.setFileProgress(plugin, e.path, "download", gotBytes, blobSize || gotBytes);
    return b;
  };
  let buf;
  try {
    buf = await readBlob();
    const wantHash = /^[0-9a-f]{64}$/i.test(e.hash) ? e.hash.toLowerCase() : "";
    if (wantHash) {
      let got = await sha256Hex(buf);
      if (got && got !== wantHash) {
        buf = await readBlob();
        got = await sha256Hex(buf);
        if (got && got !== wantHash) {
          throw new Error(`\u6587\u4EF6\u6821\u9A8C\u5931\u8D25\uFF1A${e.path}\uFF08\u54C8\u5E0C\u4E0D\u4E00\u81F4\uFF0C\u5DF2\u91CD\u8BD5\u4E00\u6B21\uFF09`);
        }
      }
    }
  } finally {
    ops.clearFileProgress(plugin, e.path);
  }
  const localAf = plugin.app.vault.getAbstractFileByPath(e.path);
  if (localAf && rec && !await ops.localMatchesRecord(plugin, localAf, e.path, rec)) {
    plugin.queue.dirty.add(e.path);
    return ops.skipEntry(plugin, e);
  }
  if (localAf && !rec) {
    if (await ops.localMatchesRemote(plugin, localAf, e.path, buf)) {
      const st2 = await ops.currentStat(plugin, e.path);
      plugin.index.files[e.path] = {
        hash: e.hash,
        mtime: st2 ? st2.mtime : Date.now(),
        size: st2 ? st2.size : buf.byteLength,
        syncedAt: Date.now()
      };
      plugin.run.stats.pull++;
      ops.notePulledConflict(plugin, e.path, e.hash);
      ops.refreshConflictOursHash(plugin, e.path, e.hash);
      return "applied";
    }
    let backup = "";
    try {
      ops.beginRemoteWrite(plugin, e.path);
      backup = await ops.backupLocalFile(plugin, e.path, localAf);
    } catch (err) {
      throw new Error(`\u672C\u5730\u540C\u540D\u6587\u4EF6\u5907\u4EFD\u5931\u8D25\uFF0C\u5DF2\u8DF3\u8FC7\u8986\u76D6\uFF1A${(_c = err == null ? void 0 : err.message) != null ? _c : err}`);
    }
    ops.noteIssue(plugin, "backup", e.path);
  }
  ops.beginRemoteWrite(plugin, e.path);
  await ops.writeBinary(plugin, e.path, buf);
  const st = await ops.currentStat(plugin, e.path);
  plugin.index.files[e.path] = {
    hash: e.hash,
    mtime: st ? st.mtime : await ops.mtimeOf(plugin, e.path),
    size: st ? st.size : Number((_d = e.size) != null ? _d : buf.byteLength),
    syncedAt: Date.now()
  };
  plugin.run.stats.pull++;
  ops.notePulledConflict(plugin, e.path, e.hash);
  ops.refreshConflictOursHash(plugin, e.path, e.hash);
  return "applied";
}
async function ensureFolderPath(plugin, path) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return;
  let cur = "";
  for (const seg of parts) {
    cur = cur ? cur + "/" + seg : seg;
    if (!plugin.app.vault.getAbstractFileByPath(cur)) {
      try {
        await plugin.app.vault.createFolder(cur);
      } catch (e) {
      }
    }
  }
}
async function ensureFolder(plugin, path) {
  const parts = path.split("/").slice(0, -1);
  if (!parts.length) return;
  await ops.ensureFolderPath(plugin, parts.join("/"));
}
async function writeBinary(plugin, path, buf) {
  await ops.ensureFolder(plugin, path);
  ops.beginRemoteWrite(plugin, path);
  const af = plugin.app.vault.getAbstractFileByPath(path);
  if (af instanceof import_obsidian21.TFile) {
    await plugin.app.vault.modifyBinary(af, buf);
  } else {
    try {
      await plugin.app.vault.createBinary(path, buf);
    } catch (e) {
      if (!isDestExistsError(e)) throw e;
      await plugin.app.vault.adapter.writeBinary(path, buf);
    }
  }
}
async function fetchBlob(plugin, hash) {
  return await ops.getBin(
    plugin,
    `/v1/blob?vault=${encodeURIComponent(plugin.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
  );
}

// src/plugin/push.ts
var push_exports = {};
__export(push_exports, {
  applyBaselineDecisions: () => applyBaselineDecisions,
  applyPushResult: () => applyPushResult,
  currentStat: () => currentStat,
  desktopReader: () => desktopReader,
  detectExternalMoves: () => detectExternalMoves,
  ensureBaselineOrphanDecisions: () => ensureBaselineOrphanDecisions,
  hashForMove: () => hashForMove,
  hashOf: () => hashOf,
  hashReader: () => hashReader,
  isUnpushablePath: () => isUnpushablePath,
  localReconcile: () => localReconcile,
  pushChanges: () => pushChanges,
  pushDirty: () => pushDirty,
  pushExplicitDeletes: () => pushExplicitDeletes,
  pushFolderCreates: () => pushFolderCreates,
  pushFolderDeletes: () => pushFolderDeletes,
  pushFolders: () => pushFolders,
  pushRenames: () => pushRenames,
  statSweep: () => statSweep,
  uploadChunked: () => uploadChunked,
  uploadFiles: () => uploadFiles
});
var import_obsidian22 = require("obsidian");
function isUnpushablePath(plugin, p) {
  return ops.isExcluded(plugin, p) || ops.isConflictCopyPath(plugin, p) || ops.isLocalBackupPath(plugin, p) || plugin.queue.heldLocal.has(p);
}
async function hashOf(plugin, buf, path) {
  plugin.run.stats.hashCalls++;
  plugin.run.stats.hashedBytes += buf.byteLength;
  return hashForCompare(path, buf);
}
function statSweep(plugin) {
  var _a, _b, _c, _d;
  const t0 = Date.now();
  let added = 0;
  for (const f of plugin.app.vault.getFiles()) {
    if (ops.isUnpushablePath(plugin, f.path)) continue;
    const rec = plugin.index.files[f.path];
    if (!rec) {
      if (!plugin.queue.dirty.has(f.path)) {
        plugin.queue.dirty.add(f.path);
        added++;
      }
      continue;
    }
    const size = (_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0;
    const sizeChanged = typeof rec.size === "number" && size !== rec.size;
    if (sizeChanged || Math.abs(((_d = (_c = f.stat) == null ? void 0 : _c.mtime) != null ? _d : 0) - rec.mtime) > 2e3) {
      if (!plugin.queue.dirty.has(f.path)) {
        plugin.queue.dirty.add(f.path);
        added++;
      }
    }
  }
  plugin.run.stats.sweepMs = Date.now() - t0;
  if (added) ops.scheduleQueuePersist(plugin);
  return added;
}
async function localReconcile(plugin, mode) {
  var _a, _b, _c, _d;
  if (plugin.settings.schedulerMode === "legacy") return;
  if (mode === "resume" && Date.now() - plugin.sched.lastLocalScanAt < 6e4) {
    ops.statSweep(plugin);
    return;
  }
  const t0 = Date.now();
  let hashBudget = 200;
  const hashDeadline = t0 + 3e3;
  const localFiles = plugin.app.vault.getFiles();
  const localFolders2 = /* @__PURE__ */ new Set();
  for (const f of plugin.app.vault.getAllLoadedFiles()) {
    if (f instanceof import_obsidian22.TFolder) localFolders2.add(f.path);
  }
  for (const f of localFiles) {
    if (ops.isUnpushablePath(plugin, f.path)) continue;
    const rec = plugin.index.files[f.path];
    const size = (_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0;
    if (!rec) {
      plugin.queue.dirty.add(f.path);
      continue;
    }
    const sizeChanged = typeof rec.size === "number" && size !== rec.size;
    const drift = Math.abs(((_d = (_c = f.stat) == null ? void 0 : _c.mtime) != null ? _d : 0) - rec.mtime);
    if (!sizeChanged && drift <= 2e3) continue;
    if (!sizeChanged && size <= BIG_THRESHOLD && hashBudget > 0 && Date.now() < hashDeadline) {
      hashBudget--;
      try {
        const h = await ops.hashOf(plugin, await plugin.app.vault.readBinary(f), f.path);
        if (h && h === rec.hash) {
          rec.mtime = f.stat.mtime;
          rec.size = size;
          continue;
        }
      } catch (e) {
      }
    }
    plugin.queue.dirty.add(f.path);
  }
  for (const p of Array.from(plugin.queue.dirty)) {
    if (ops.isUnpushablePath(plugin, p)) {
      plugin.queue.dirty.delete(p);
      continue;
    }
    if (!plugin.app.vault.getAbstractFileByPath(p)) {
      plugin.queue.dirty.delete(p);
      if (plugin.index.files[p]) plugin.queue.pendingInferredDeletes.add(p);
    }
  }
  for (const p of Array.from(plugin.queue.dirtyDeleted)) {
    await ops.settleDeleteIntent(plugin, p);
  }
  const keptRenames = [];
  for (const r of plugin.queue.renames) {
    const fromExists = !!plugin.app.vault.getAbstractFileByPath(r.from);
    const toExists = !!plugin.app.vault.getAbstractFileByPath(r.to);
    if (!fromExists && toExists) {
      keptRenames.push(r);
      continue;
    }
    if (fromExists && !toExists) continue;
    if (!fromExists && !toExists) {
      if (plugin.index.files[r.from]) plugin.queue.pendingInferredDeletes.add(r.from);
      continue;
    }
    let same = false;
    try {
      const a = plugin.app.vault.getAbstractFileByPath(r.from);
      const b = plugin.app.vault.getAbstractFileByPath(r.to);
      if (a instanceof import_obsidian22.TFile && b instanceof import_obsidian22.TFile && a.stat.size === b.stat.size) {
        const ha = await ops.hashOf(plugin, await plugin.app.vault.readBinary(a), a.path);
        const hb = await ops.hashOf(plugin, await plugin.app.vault.readBinary(b), b.path);
        same = !!ha && ha === hb;
      }
    } catch (e) {
    }
    if (!same) {
      keptRenames.push(r);
      plugin.queue.dirty.add(r.to);
    }
  }
  plugin.queue.renames = keptRenames;
  for (const p of Array.from(plugin.queue.folderDirty)) {
    if (!localFolders2.has(p) || plugin.index.folders[p]) plugin.queue.folderDirty.delete(p);
  }
  const localPathSet = new Set(localFiles.map((f) => String(f.path)));
  const inferred = candidateInferredDeletes(
    Object.keys(plugin.index.files),
    localPathSet,
    (p) => ops.isUnpushablePath(plugin, p) || plugin.queue.dirtyDeleted.has(p),
    plugin.queue.pendingInferredDeletes,
    20
  );
  if (!inferred.overCap) {
    for (const p of inferred.candidates) {
      if (!await ops.pathExists(plugin, p)) plugin.queue.pendingInferredDeletes.add(p);
    }
  }
  plugin.sched.lastLocalScanAt = Date.now();
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
}
async function uploadChunked(plugin, f, rec, size, readChunk, sha256 = "") {
  var _a, _b;
  const init = await ops.post(plugin, "/v1/upload/init", {
    vault: plugin.settings.vaultId,
    path: f.path,
    device: plugin.settings.deviceName,
    base: rec ? rec.hash : "",
    size,
    mtime: Math.round(f.stat.mtime),
    // 整个文件的 sha256；服务端 finish 时会拿它校验拼接结果，旧服务端会忽略
    sha256: sha256 || void 0
  });
  const id = init.upload_id;
  let offset = init.offset || 0;
  ops.setFileProgress(plugin, f.path, "upload", offset, size);
  if (init.resumed && offset > 0) {
    ops.showChunkStatus(plugin, `\u4E91\u540C\u6B65 \xB7 \u7EED\u4F20 ${f.name} ${Math.floor(offset / size * 100)}%`);
  }
  while (offset < size) {
    const end = Math.min(offset + CHUNK_SIZE, size);
    const slice = await readChunk(offset, end);
    let attempt = 0;
    for (; ; ) {
      let res;
      try {
        res = await ops.req(
          plugin,
          {
            url: ops.url(
              plugin,
              `/v1/upload/chunk?vault=${encodeURIComponent(plugin.settings.vaultId)}&id=${id}&offset=${offset}`
            ),
            method: "POST",
            headers: ops.headers(plugin),
            contentType: "application/octet-stream",
            body: slice,
            throw: false
          },
          12e4
        );
      } catch (e) {
        if (String((_a = e == null ? void 0 : e.message) != null ? _a : e) === SUPERSEDED || plugin.unloaded) throw e;
        if (++attempt >= 3) throw e;
        await sleep(1e3 * attempt);
        if (plugin.unloaded) throw new Error(SUPERSEDED);
        continue;
      }
      if (res.status === 409) {
        const n = Number((_b = res.json) == null ? void 0 : _b.offset);
        if (!Number.isFinite(n) || n < 0) {
          throw new Error("\u5206\u5757\u4E0A\u4F20\u5BF9\u4E0D\u4E0A\u504F\u79FB\uFF08HTTP 409 \u4E14\u6CA1\u6709 offset\uFF09\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20");
        }
        if (n === offset && ++attempt >= 3) {
          throw new Error(`\u5206\u5757\u4E0A\u4F20\u504F\u79FB\u65E0\u6CD5\u5BF9\u9F50\uFF08${offset}/${size}\uFF09\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20`);
        }
        offset = n;
        ops.setFileProgress(plugin, f.path, "upload", offset, size);
        break;
      }
      if (res.status < 400) {
        const next = Number(res.json.offset);
        if (Number.isFinite(next) && next > offset) ops.noteTransferBytes(plugin, next - offset);
        else if (!Number.isFinite(next)) ops.noteTransferBytes(plugin, slice.byteLength);
        offset = Number.isFinite(next) ? next : offset + slice.byteLength;
        ops.setFileProgress(plugin, f.path, "upload", offset, size);
        break;
      }
      if (++attempt >= 3) {
        throw new Error(`\u5206\u5757\u4E0A\u4F20\u5931\u8D25\uFF08HTTP ${res.status}\uFF09\uFF0C\u5DF2\u4F20 ${offset}/${size}\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20`);
      }
      await sleep(1e3 * attempt);
    }
    ops.showChunkStatus(plugin, `\u4E91\u540C\u6B65 \xB7 ${f.name} ${Math.floor(offset / size * 100)}%`);
  }
  return await ops.post(plugin, "/v1/upload/finish", { vault: plugin.settings.vaultId, id });
}
function desktopReader(plugin, path) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  try {
    const g = globalThis;
    const req2 = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
    if (!req2) return null;
    const fs = req2("fs");
    const base = (_d = (_c = plugin.app.vault.adapter) == null ? void 0 : _c.getBasePath) == null ? void 0 : _d.call(_c);
    if (!fs || !base) return null;
    const full = String(base).replace(/[\\/]+$/, "") + "/" + path;
    if (!fs.existsSync(full)) return null;
    const fd = fs.openSync(full, "r");
    const B = (_h = (_f = g.Buffer) != null ? _f : (_e = g.window) == null ? void 0 : _e.Buffer) != null ? _h : (_g = req2("buffer")) == null ? void 0 : _g.Buffer;
    if (!B || typeof fs.readSync !== "function") {
      fs.closeSync(fd);
      return null;
    }
    return {
      read: async (start, end) => {
        const len = end - start;
        const b = B.allocUnsafe(len);
        let off = 0;
        while (off < len) {
          const n = fs.readSync(fd, b, off, len - off, start + off);
          if (!n) throw new Error("\u8BFB\u53D6\u672C\u5730\u6587\u4EF6\u63D0\u524D\u7ED3\u675F");
          off += n;
        }
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      },
      close: () => {
        try {
          fs.closeSync(fd);
        } catch (e) {
        }
      }
    };
  } catch (e) {
    return null;
  }
}
async function hashReader(plugin, reader, size) {
  var _a, _b;
  try {
    const g = globalThis;
    const req2 = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
    const crypto = req2 == null ? void 0 : req2("crypto");
    if (!(crypto == null ? void 0 : crypto.createHash)) return "";
    const h = crypto.createHash("sha256");
    for (let off = 0; off < size; off += CHUNK_SIZE) {
      h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
    }
    return String(h.digest("hex"));
  } catch (e) {
    return "";
  }
}
async function currentStat(plugin, path) {
  var _a, _b;
  try {
    const st = await plugin.app.vault.adapter.stat(path);
    return st ? { mtime: Number((_a = st.mtime) != null ? _a : 0), size: Number((_b = st.size) != null ? _b : 0) } : null;
  } catch (e) {
    return null;
  }
}
async function applyPushResult(plugin, f, res, beforeMtime, beforeSize) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
  plugin.run.stats.push++;
  if (res.status === "moved" && res.moved_from) {
    plugin.run.stats.moved++;
  }
  const start = await ops.currentStat(plugin, f.path);
  const racedTol = Number(beforeSize != null ? beforeSize : 0) > BIG_THRESHOLD ? 2e3 : 2;
  const raced = beforeMtime !== void 0 && (!start || Math.abs(start.mtime - beforeMtime) > racedTol || start.size !== beforeSize);
  if (res.status === "deleted-remotely") {
    if (raced) {
      plugin.queue.dirty.add(f.path);
      return false;
    }
    await ops.handleDeletedRemotely(plugin, f, res);
    return true;
  }
  if (res.conflict_path) {
    plugin.run.stats.conflict++;
    const policy = (_a = plugin.settings.conflictPolicy) != null ? _a : "manual";
    let decision = "manual";
    if (policy === "local") decision = "local";
    else if (policy === "remote") decision = "remote";
    else if (policy === "newer") {
      const localMs = Number((_c = (_b = f.stat) == null ? void 0 : _b.mtime) != null ? _c : 0);
      const remoteMs = Number((_d = res.mtime) != null ? _d : 0);
      const rms = remoteMs > 0 && remoteMs < 1e12 ? remoteMs * 1e3 : remoteMs;
      decision = localMs > rms ? "local" : "remote";
    }
    if (decision !== "manual") {
      const chosen = decision === "local" ? res.theirs_hash : res.ours_hash || res.hash;
      if (chosen) {
        try {
          let remoteBuf = null;
          if (decision === "remote" && !raced) {
            remoteBuf = await ops.fetchBlob(plugin, chosen);
          }
          await ops.post(plugin, "/v1/resolve", {
            vault: plugin.settings.vaultId,
            path: f.path,
            device: plugin.settings.deviceName,
            hash: chosen,
            conflict_path: res.conflict_path
          });
          if (remoteBuf) {
            ops.beginRemoteWrite(plugin, f.path);
            await plugin.app.vault.modifyBinary(f, remoteBuf);
          }
          if (res.conflict_path) {
            try {
              await ops.deleteConflictCopy(plugin, {
                path: f.path,
                conflictPath: String(res.conflict_path),
                oursHash: chosen,
                theirsHash: "",
                ts: Date.now()
              });
            } catch (e) {
              console.warn("\u4E91\u540C\u6B65\uFF1A\u81EA\u52A8\u89E3\u51B3\u540E\u6E05\u7406\u51B2\u7A81\u526F\u672C\u5931\u8D25", e);
            }
          }
          const now2 = raced ? start : await ops.currentStat(plugin, f.path);
          plugin.index.files[f.path] = {
            hash: chosen,
            mtime: now2 ? now2.mtime : Date.now(),
            size: now2 ? now2.size : Number((_f = (_e = f.stat) == null ? void 0 : _e.size) != null ? _f : 0),
            syncedAt: Date.now()
          };
          ops.noteIssue(plugin, "conflict", f.path);
          return !raced;
        } catch (e) {
          console.warn("\u4E91\u540C\u6B65\uFF1A\u81EA\u52A8\u89E3\u51B3\u51B2\u7A81\u5931\u8D25", e);
        }
      }
    }
    ops.noteIssue(plugin, "conflict", f.path);
    if (res.ours_hash) {
      const cp = String((_g = res.conflict_path) != null ? _g : "");
      const same = cp ? plugin.conflict.records.find((c) => c.conflictPath === cp) : void 0;
      if (same) {
        same.path = f.path;
        same.oursHash = res.ours_hash;
        same.theirsHash = (_h = res.theirs_hash) != null ? _h : "";
        same.ts = Date.now();
      } else {
        const legacy = plugin.conflict.records.find((c) => c.path === f.path && !c.conflictPath);
        if (legacy) {
          legacy.conflictPath = cp;
          legacy.oursHash = res.ours_hash;
          legacy.theirsHash = (_i = res.theirs_hash) != null ? _i : "";
          legacy.ts = Date.now();
        } else {
          plugin.conflict.records.push({
            path: f.path,
            oursHash: res.ours_hash,
            theirsHash: (_j = res.theirs_hash) != null ? _j : "",
            ts: Date.now(),
            conflictPath: cp
          });
        }
      }
      if (plugin.conflict.records.length > 200) plugin.conflict.records.splice(0, plugin.conflict.records.length - 200);
    }
  }
  if (res.content_b64 && !raced) {
    ops.beginRemoteWrite(plugin, f.path);
    await plugin.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
  }
  const now = raced ? start : await ops.currentStat(plugin, f.path);
  plugin.index.files[f.path] = {
    hash: res.hash,
    mtime: now ? now.mtime : (_l = (_k = f.stat) == null ? void 0 : _k.mtime) != null ? _l : Date.now(),
    size: now ? now.size : Number((_n = (_m = f.stat) == null ? void 0 : _m.size) != null ? _n : 0),
    syncedAt: Date.now()
  };
  return !raced;
}
async function pushFolders(plugin, incremental, dirs) {
  if (incremental) return;
  const token = plugin.run.token;
  const candidates = Array.from(dirs).filter((p) => !plugin.index.folders[p] && !ops.isExcluded(plugin, p));
  if (!candidates.length) return;
  let byPath = /* @__PURE__ */ new Map();
  try {
    const infos = await ops.queryRemotePaths(plugin, candidates);
    byPath = new Map(infos.map((i) => [i.path, i]));
  } catch (e) {
    console.warn("[cloud-merge-sync] \u76EE\u5F55\u4E0A\u4F20\u524D\u67E5\u8BE2\u8DEF\u5F84\u72B6\u6001\u5931\u8D25\uFF0C\u8DF3\u8FC7\u672C\u8F6E\u76EE\u5F55\u521B\u5EFA:", e);
    return;
  }
  for (const p of candidates) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (plugin.index.folders[p]) continue;
    const info = byPath.get(p);
    const explicit = plugin.queue.folderDirty.has(p);
    if ((info == null ? void 0 : info.kind) === "live" && info.dir) {
      plugin.index.folders[p] = true;
      plugin.queue.folderDirty.delete(p);
      plugin.queue.remoteDeletedDirs.delete(p);
      continue;
    }
    if ((info == null ? void 0 : info.kind) === "deleted" && info.dir && !explicit && !info.hasLiveChildren) {
      plugin.queue.remoteDeletedDirs.add(p);
      ops.scheduleQueuePersist(plugin);
      console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u5DF2\u5220\u9664\u8BE5\u76EE\u5F55\uFF0C\u8DF3\u8FC7\u672C\u5730\u7A7A\u58F3\u4E0A\u4F20:", p);
      continue;
    }
    if ((info == null ? void 0 : info.kind) === "deleted" && !info.dir && !explicit) {
      console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u540C\u8DEF\u5F84\u662F\u5DF2\u5220\u9664\u6587\u4EF6\uFF0C\u8DF3\u8FC7\u76EE\u5F55\u521B\u5EFA:", p);
      continue;
    }
    if (!info) {
      console.warn("[cloud-merge-sync] \u8DEF\u5F84\u72B6\u6001\u7F3A\u5C11\u6761\u76EE\uFF0C\u8DF3\u8FC7\u76EE\u5F55\u521B\u5EFA:", p);
      continue;
    }
    try {
      const res = await ops.post(plugin, "/v1/folder", {
        vault: plugin.settings.vaultId,
        path: p,
        device: plugin.settings.deviceName,
        explicit
      });
      if ((res == null ? void 0 : res.status) === "deleted-remotely") {
        plugin.queue.remoteDeletedDirs.add(p);
        plugin.queue.folderDirty.delete(p);
        ops.scheduleQueuePersist(plugin);
        continue;
      }
      plugin.index.folders[p] = true;
      plugin.queue.folderDirty.delete(p);
      plugin.queue.remoteDeletedDirs.delete(p);
      plugin.run.stats.dirs++;
    } catch (e) {
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
  }
}
async function pushFolderDeletes(plugin, folderDeletes) {
  var _a, _b, _c, _d, _e;
  if (!folderDeletes.length) return;
  const token = plugin.run.token;
  let childByPath = null;
  try {
    const infos = await ops.queryRemotePaths(plugin, folderDeletes);
    childByPath = new Map(infos.map((i) => [i.path, i]));
  } catch (e) {
    console.warn("[cloud-merge-sync] \u76EE\u5F55\u5220\u9664\u524D\u67E5\u8BE2\u8DEF\u5F84\u72B6\u6001\u5931\u8D25\uFF0C\u9000\u56DE\u9010\u4E2A\u5220\u9664:", e);
  }
  let aborted = false;
  for (const p of folderDeletes) {
    if (aborted) break;
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (!plugin.index.folders[p]) continue;
    if (plugin.app.vault.getAbstractFileByPath(p)) {
      plugin.queue.dirtyDeleted.delete(p);
      plugin.failures.folderNeedChildrenNotified.delete(p);
      continue;
    }
    const prefix = p + "/";
    for (const f of Object.keys(plugin.index.files)) {
      if ((f === p || f.startsWith(prefix)) && !plugin.app.vault.getAbstractFileByPath(f)) {
        delete plugin.index.files[f];
      }
    }
    for (const k of Array.from(plugin.run.deferred.keys())) {
      if (k === p || k.startsWith(prefix)) plugin.run.deferred.delete(k);
    }
    if (Object.keys(plugin.index.files).some((f) => f === p || f.startsWith(prefix))) continue;
    if (childByPath) {
      const info = childByPath.get(p);
      const skip = folderShouldSkipDelete(info);
      if (skip === true) {
        const n = (_a = info == null ? void 0 : info.liveFileCount) != null ? _a : info == null ? void 0 : info.liveChildCount;
        const reason = `\u4E91\u7AEF\u76EE\u5F55\u91CC\u8FD8\u6709 ${typeof n === "number" && n > 0 ? n + " \u4E2A" : "\u672A\u5220\u9664\u7684"}\u6587\u4EF6\uFF08\u53EF\u80FD\u6765\u81EA\u5176\u4ED6\u8BBE\u5907\uFF09\uFF0C\u6682\u65F6\u65E0\u6CD5\u5220\u9664`;
        console.warn("[cloud-merge-sync] \u76EE\u5F55\u4ECD\u6709\u670D\u52A1\u7AEF\u5B58\u6D3B\u5B50\u9879\uFF0C\u4FDD\u7559\u5F85\u5220:", p);
        plugin.run.stats.failed++;
        plugin.failures.failedPaths.add(p);
        plugin.list.failedReasons[p] = reason;
        if (!plugin.failures.folderNeedChildrenNotified.has(p)) {
          plugin.failures.folderNeedChildrenNotified.add(p);
          new import_obsidian22.Notice(`\u300C${p}\u300D${reason}\u3002\u8BF7\u5148\u5728\u53E6\u4E00\u53F0\u8BBE\u5907\u628A\u91CC\u9762\u7684\u6587\u4EF6\u79FB\u8D70\u6216\u5220\u9664\uFF0C\u518D\u540C\u6B65\u3002`, 1e4);
        }
        continue;
      }
    }
    try {
      await ops.post(
        plugin,
        "/v1/delete",
        {
          vault: plugin.settings.vaultId,
          path: p,
          device: plugin.settings.deviceName,
          base: ""
        },
        12e4,
        ops.bulkDeleteHeaders(plugin)
      );
      delete plugin.index.folders[p];
      plugin.queue.dirtyDeleted.delete(p);
      plugin.queue.remoteDeletedDirs.delete(p);
      for (const k of Array.from(plugin.run.deferred.keys())) {
        if (k === p || k.startsWith(p + "/")) plugin.run.deferred.delete(k);
      }
      plugin.failures.folderNeedChildrenNotified.delete(p);
      plugin.run.stats.dirs++;
    } catch (e) {
      if (ops.isBulkDeleteBlocked(plugin, e)) {
        plugin.run.stats.failed++;
        new import_obsidian22.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${ops.serverErrorText(plugin, e)}`, 1e4);
        aborted = true;
        break;
      }
      if (Number(e == null ? void 0 : e.status) === 409 && ((_b = e == null ? void 0 : e.json) == null ? void 0 : _b.status) === "need-children") {
        const info = (_c = e.json) != null ? _c : {};
        const children = Array.isArray(info.children) ? info.children.map((x) => String(x)) : [];
        const childCount = Number((_d = info.child_count) != null ? _d : children.length);
        console.warn("[cloud-merge-sync] \u76EE\u5F55\u5DF2\u4FDD\u7559\uFF08need-children\uFF09:", p, {
          child_count: childCount,
          children
        });
        const reason = childCount > 0 ? `\u4E91\u7AEF\u76EE\u5F55\u91CC\u8FD8\u6709 ${childCount} \u4E2A\u5B58\u6D3B\u5B50\u9879\uFF08\u53EF\u80FD\u6765\u81EA\u5176\u4ED6\u8BBE\u5907\uFF09\uFF0C\u6682\u65F6\u65E0\u6CD5\u5220\u9664` : "\u4E91\u7AEF\u76EE\u5F55\u91CC\u8FD8\u6709\u672A\u540C\u6B65\u6216\u5DF2\u88AB\u6539\u52A8\u7684\u6587\u4EF6\uFF0C\u6682\u65F6\u65E0\u6CD5\u5220\u9664";
        plugin.run.stats.failed++;
        plugin.failures.failedPaths.add(p);
        plugin.list.failedReasons[p] = reason;
        if (!plugin.failures.folderNeedChildrenNotified.has(p)) {
          plugin.failures.folderNeedChildrenNotified.add(p);
          const err = String(
            (_e = info.error) != null ? _e : "\u76EE\u5F55\u91CC\u8FD8\u6709\u672A\u540C\u6B65\u6216\u5DF2\u88AB\u6539\u52A8\u7684\u6587\u4EF6\uFF0C\u5DF2\u4FDD\u7559\uFF1B\u8BF7\u5148\u5904\u7406\u8FD9\u4E9B\u6587\u4EF6"
          );
          new import_obsidian22.Notice(`\u300C${p}\u300D${err}${childCount > 0 ? `\uFF08\u670D\u52A1\u7AEF\u8FD8\u6709 ${childCount} \u4E2A\u5B58\u6D3B\u5B50\u9879\uFF09` : ""}`, 1e4);
        }
        continue;
      }
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
  }
}
async function pushRenames(plugin) {
  if (!plugin.queue.renames.length) return;
  const token = plugin.run.token;
  const list = plugin.queue.renames;
  plugin.queue.renames = [];
  for (const r of list) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (ops.isExcluded(plugin, r.from) || ops.isExcluded(plugin, r.to)) continue;
    try {
      const res = await ops.post(plugin, "/v1/rename", {
        vault: plugin.settings.vaultId,
        from: r.from,
        to: r.to,
        device: plugin.settings.deviceName
      });
      if ((res == null ? void 0 : res.status) === "moved" || (res == null ? void 0 : res.status) === "kept") {
        const fromPrefix = r.from + "/";
        for (const p of Object.keys(plugin.index.files)) {
          if (p === r.from || p.startsWith(fromPrefix)) {
            const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
            plugin.index.files[np] = { ...plugin.index.files[p], syncedAt: Date.now() };
            delete plugin.index.files[p];
            if (plugin.queue.dirty.has(p)) {
              plugin.queue.dirty.delete(p);
              plugin.queue.dirty.add(np);
            }
            plugin.queue.dirtyDeleted.delete(p);
          }
        }
        for (const p of Object.keys(plugin.index.folders)) {
          if (p === r.from || p.startsWith(fromPrefix)) {
            const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
            plugin.index.folders[np] = true;
            delete plugin.index.folders[p];
          }
        }
        if (plugin.index.folders[r.from]) {
          delete plugin.index.folders[r.from];
          plugin.index.folders[r.to] = true;
        }
        plugin.queue.dirtyDeleted.delete(r.from);
        plugin.run.stats.moved++;
      } else {
        console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u6CA1\u6709\u65E7\u8DEF\u5F84\uFF0C\u6539\u540D\u6309\u65B0\u5EFA+\u5220\u9664\u5904\u7406:", r.from, "\u2192", r.to);
      }
    } catch (e) {
      if (ops.isFatal(plugin, e)) throw e;
      console.warn("[cloud-merge-sync] \u6539\u540D\u5931\u8D25\uFF0C\u6309\u65B0\u5EFA+\u5220\u9664\u5904\u7406:", r.from, "\u2192", r.to, e);
    }
  }
}
async function detectExternalMoves(plugin, all, deletes) {
  var _a, _b;
  const out = { deletes: /* @__PURE__ */ new Set(), news: /* @__PURE__ */ new Set() };
  const token = plugin.run.token;
  const candidates = Array.from(new Set(deletes));
  for (const f of all) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (plugin.index.files[f.path] || ops.isExcluded(plugin, f.path)) continue;
    const size = Number((_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0);
    if (!size) continue;
    const sameSize = candidates.filter((p) => {
      const rec = plugin.index.files[p];
      return rec && (!rec.size || rec.size === size);
    });
    if (!sameSize.length) continue;
    const h = await ops.hashForMove(plugin, f.path, size);
    if (!h) continue;
    const old = sameSize.find((p) => {
      var _a2;
      return ((_a2 = plugin.index.files[p]) == null ? void 0 : _a2.hash) === h;
    });
    if (!old) continue;
    try {
      const res = await ops.post(plugin, "/v1/rename", {
        vault: plugin.settings.vaultId,
        from: old,
        to: f.path,
        device: plugin.settings.deviceName
      });
      if ((res == null ? void 0 : res.status) === "moved" || (res == null ? void 0 : res.status) === "kept") {
        plugin.index.files[f.path] = { ...plugin.index.files[old], size, syncedAt: Date.now() };
        delete plugin.index.files[old];
        plugin.queue.dirty.delete(f.path);
        plugin.queue.dirtyDeleted.delete(old);
        out.deletes.add(old);
        out.news.add(f.path);
        plugin.run.stats.moved++;
      }
    } catch (e) {
      if (ops.isFatal(plugin, e)) throw e;
    }
  }
  return out;
}
async function hashForMove(plugin, path, size) {
  var _a, _b;
  try {
    const reader = ops.desktopReader(plugin, path);
    if (reader) {
      try {
        const g = globalThis;
        const req2 = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
        const crypto = req2 == null ? void 0 : req2("crypto");
        if (crypto == null ? void 0 : crypto.createHash) {
          const h = crypto.createHash("sha256");
          for (let off = 0; off < size; off += CHUNK_SIZE) {
            h.update(new Uint8Array(await reader.read(off, Math.min(off + CHUNK_SIZE, size))));
          }
          return String(h.digest("hex"));
        }
      } finally {
        reader.close();
      }
    }
    if (size <= 8 * 1024 * 1024) {
      const f = plugin.app.vault.getAbstractFileByPath(path);
      if (f) return await sha256Hex(await plugin.app.vault.readBinary(f));
    }
  } catch (e) {
  }
  return "";
}
async function uploadFiles(plugin, todo, maxBytes) {
  var _a, _b, _c, _d, _e, _f;
  const token = plugin.run.token;
  for (const f of todo) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    const rec = plugin.index.files[f.path];
    const size = (_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0;
    if (!plugin.app.vault.getAbstractFileByPath(f.path)) {
      plugin.queue.dirty.delete(f.path);
      plugin.run.progress.done++;
      ops.paint(plugin);
      continue;
    }
    if (maxBytes > 0 && size > maxBytes) {
      plugin.run.stats.skipped++;
      ops.noteIssue(plugin, "oversize", f.path);
      plugin.queue.dirty.delete(f.path);
      plugin.run.progress.done++;
      ops.paint(plugin);
      continue;
    }
    ops.setFileProgress(plugin, f.path, "upload", 0, size);
    try {
      let res;
      const beforeMtime = Number((_d = (_c = f.stat) == null ? void 0 : _c.mtime) != null ? _d : 0);
      const beforeSize = Number((_f = (_e = f.stat) == null ? void 0 : _e.size) != null ? _f : 0);
      if (size >= BIG_THRESHOLD) {
        const reader = ops.desktopReader(plugin, f.path);
        if (reader) {
          try {
            const sha = await ops.hashReader(plugin, reader, size);
            res = await ops.uploadChunked(plugin, f, rec, size, reader.read, sha);
          } finally {
            reader.close();
          }
        } else {
          const buf = await plugin.app.vault.readBinary(f);
          res = await ops.uploadChunked(plugin, f, rec, size, async (s, e) => buf.slice(s, e), await sha256Hex(buf));
        }
      } else {
        const buf = await plugin.app.vault.readBinary(f);
        res = await ops.post(plugin, "/v1/file", {
          vault: plugin.settings.vaultId,
          path: f.path,
          device: plugin.settings.deviceName,
          base: rec ? rec.hash : "",
          content_b64: abToB64(buf),
          mtime: Math.round(f.stat.mtime)
        });
        ops.noteTransferBytes(plugin, buf.byteLength);
        ops.setFileProgress(plugin, f.path, "upload", buf.byteLength, size || buf.byteLength);
      }
      const applied = await ops.applyPushResult(plugin, f, res, beforeMtime, beforeSize);
      if (applied) {
        plugin.queue.dirty.delete(f.path);
      } else {
        plugin.queue.dirty.add(f.path);
        console.warn("[cloud-merge-sync] \u4E0A\u4F20\u671F\u95F4\u6587\u4EF6\u53C8\u88AB\u4FEE\u6539\uFF0C\u5DF2\u4FDD\u7559\u672C\u5730\u65B0\u5185\u5BB9:", f.path);
      }
    } catch (e) {
      if (ops.isMissingFileError(plugin, e)) {
        plugin.queue.dirty.delete(f.path);
      } else if (ops.isFatal(plugin, e)) {
        throw e;
      } else {
        ops.noteFailure(plugin, f.path, e);
      }
    } finally {
      ops.clearFileProgress(plugin, f.path);
    }
    plugin.run.progress.done++;
    ops.paint(plugin);
    if (plugin.run.progress.done % 50 === 0) await ops.persist(plugin);
  }
}
async function pushFolderCreates(plugin) {
  const token = plugin.run.token;
  for (const p of Array.from(plugin.queue.folderDirty)) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (ops.isExcluded(plugin, p) || plugin.index.folders[p]) {
      plugin.queue.folderDirty.delete(p);
      continue;
    }
    const af = plugin.app.vault.getAbstractFileByPath(p);
    if (!(af instanceof import_obsidian22.TFolder) && !Array.isArray(af == null ? void 0 : af.children)) {
      plugin.queue.folderDirty.delete(p);
      continue;
    }
    try {
      const res = await ops.post(plugin, "/v1/folder", {
        vault: plugin.settings.vaultId,
        path: p,
        device: plugin.settings.deviceName,
        explicit: true
      });
      if ((res == null ? void 0 : res.status) === "deleted-remotely") {
        console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u4ECD\u5224\u76EE\u5F55\u4E3A\u5DF2\u5220\u9664\uFF0C\u4FDD\u7559\u65B0\u5EFA\u610F\u56FE:", p);
        continue;
      }
      plugin.index.folders[p] = true;
      plugin.queue.folderDirty.delete(p);
      plugin.queue.remoteDeletedDirs.delete(p);
      plugin.run.stats.dirs++;
    } catch (e) {
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
  }
}
async function pushExplicitDeletes(plugin) {
  const token = plugin.run.token;
  const list = Array.from(plugin.queue.dirtyDeleted).filter(
    (p) => !plugin.index.folders[p] && !ops.isExcluded(plugin, p) && !plugin.run.pullFailed.has(p)
  );
  if (!list.length) return true;
  let confirmed = !!plugin.settings.allowBulkDelete || plugin.queue.bulkDeleteConfirmed;
  let aborted = false;
  const waited = /* @__PURE__ */ new Set();
  for (const p of list) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (!plugin.queue.dirtyDeleted.has(p)) continue;
    const rec = plugin.index.files[p];
    const base = rec ? rec.hash : "";
    try {
      let res;
      let waitedForWindow = false;
      for (; ; ) {
        try {
          res = await ops.post(
            plugin,
            "/v1/delete",
            {
              vault: plugin.settings.vaultId,
              path: p,
              device: plugin.settings.deviceName,
              base
            },
            12e4,
            confirmed ? { "X-Bulk-Delete-Confirm": "1" } : ops.bulkDeleteHeaders(plugin)
          );
          break;
        } catch (e) {
          if (!ops.isBulkDeleteBlocked(plugin, e)) throw e;
          if (confirmed) throw e;
          if (list.length > 100 && !plugin.queue.bulkDeleteConfirmed) {
            const ok = await new BulkDeleteConfirmModal(plugin.app, list.length).openAndWait();
            if (token !== plugin.run.token) throw new Error(SUPERSEDED);
            if (!ok) {
              aborted = true;
              break;
            }
            plugin.queue.bulkDeleteConfirmed = true;
            confirmed = true;
            continue;
          }
          if (!waitedForWindow && !waited.has(p)) {
            waitedForWindow = true;
            waited.add(p);
            new import_obsidian22.Notice("\u670D\u52A1\u7AEF\u6279\u91CF\u5220\u9664\u4FDD\u62A4\uFF1A\u7B49\u5F85 10 \u79D2\u7A97\u53E3\u540E\u7EE7\u7EED\u5220\u9664\u5269\u4F59\u6761\u76EE\u2026", 8e3);
            await sleep(10500);
            if (token !== plugin.run.token) throw new Error(SUPERSEDED);
            continue;
          }
          throw e;
        }
      }
      if (aborted) break;
      if (res.status === "conflict") {
        ops.noteIssue(plugin, "deleteRefused", p);
        plugin.queue.dirtyDeleted.delete(p);
        plugin.run.deferred.delete(p);
        try {
          await ops.pullOne(plugin, { path: p, hash: res.hash, mtime: res.mtime, deleted: false });
        } catch (e) {
          ops.noteFailure(plugin, p, e);
        }
      } else {
        delete plugin.index.files[p];
        plugin.queue.dirtyDeleted.delete(p);
        plugin.run.deferred.delete(p);
        plugin.run.stats.del++;
      }
    } catch (e) {
      if (ops.isBulkDeleteBlocked(plugin, e)) {
        plugin.run.stats.failed++;
        new import_obsidian22.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${ops.serverErrorText(plugin, e)}`, 1e4);
        aborted = true;
        break;
      }
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
    plugin.run.progress.done++;
    ops.paint(plugin);
    if (plugin.run.progress.done % 50 === 0) {
      await ops.persist(plugin);
      await ops.persistQueue(plugin);
    }
  }
  return !aborted;
}
async function ensureBaselineOrphanDecisions(plugin) {
  if (!plugin.sched.baselineOrphansPending) return;
  let remote = plugin.sched.lastFullManifestLive;
  if (!remote.size) {
    try {
      const localFiles = plugin.app.vault.getFiles().map((f) => String(f.path)).filter(Boolean);
      const infos = await ops.queryRemotePaths(plugin, localFiles);
      remote = plugin.sched.lastFullManifestLive.size ? plugin.sched.lastFullManifestLive : remoteLiveFromPathStatus(infos);
    } catch (e) {
      if (ops.isFatal(plugin, e)) throw e;
      return;
    }
  }
  const localPaths = plugin.app.vault.getFiles().map((f) => f.path);
  const orphans = collectBaselineOrphans(localPaths, remote, (p) => ops.isUnpushablePath(plugin, p));
  if (orphans.length) {
    const decisions = await new BaselineOrphanModal(plugin.app, orphans).openAndWait();
    await ops.applyBaselineDecisions(plugin, orphans, decisions);
  }
  plugin.sched.baselineOrphansPending = false;
  await ops.persistQueue(plugin);
}
async function applyBaselineDecisions(plugin, paths, decisions) {
  const state = {
    heldLocal: plugin.queue.heldLocal,
    dirty: plugin.queue.dirty,
    exclude: ops.getExcludeList(plugin)
  };
  for (const p of paths) {
    const d = decisions[p] || "keep";
    applyBaselineDecisionState(p, d, state);
    if (d === "upload") delete plugin.index.files[p];
  }
  plugin.queue.heldLocal = state.heldLocal;
  plugin.queue.dirty = state.dirty;
  if (state.exclude.join(", ") !== ops.getExcludeList(plugin).join(", ")) {
    await ops.setExcludeList(plugin, state.exclude);
  }
  await ops.persistQueue(plugin);
}
async function pushDirty(plugin) {
  var _a, _b, _c, _d, _e;
  const token = plugin.run.token;
  await ops.ensureBaselineOrphanDecisions(plugin);
  await ops.pushRenames(plugin);
  await ops.pushFolderCreates(plugin);
  const maxBytes = Math.max(0, Number((_a = plugin.settings.maxFileMB) != null ? _a : 0)) * 1024 * 1024;
  const todo = [];
  for (const p of Array.from(plugin.queue.dirty)) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    if (ops.isUnpushablePath(plugin, p)) {
      plugin.queue.dirty.delete(p);
      continue;
    }
    if (plugin.run.pullFailed.has(p)) continue;
    const af = plugin.app.vault.getAbstractFileByPath(p);
    if (!(af instanceof import_obsidian22.TFile)) {
      plugin.queue.dirty.delete(p);
      if (plugin.index.files[p]) plugin.queue.pendingInferredDeletes.add(p);
      continue;
    }
    const rec = plugin.index.files[p];
    const size = (_c = (_b = af.stat) == null ? void 0 : _b.size) != null ? _c : 0;
    const sizeMatches = rec && typeof rec.size === "number" && size === rec.size;
    const mtimeClose = rec && Math.abs(((_e = (_d = af.stat) == null ? void 0 : _d.mtime) != null ? _e : 0) - rec.mtime) <= 2e3;
    if (sizeMatches && (mtimeClose || size <= BIG_THRESHOLD)) {
      if (size > BIG_THRESHOLD) {
        plugin.queue.dirty.delete(p);
        continue;
      }
      try {
        const h = await ops.hashOf(plugin, await plugin.app.vault.readBinary(af), p);
        if (h && h === rec.hash) {
          rec.mtime = af.stat.mtime;
          plugin.queue.dirty.delete(p);
          continue;
        }
      } catch (e) {
      }
    }
    todo.push(af);
  }
  const pendingFileDeletes = Array.from(plugin.queue.dirtyDeleted).filter((p) => !plugin.index.folders[p]).length;
  plugin.list.hideUnverifiedDirty = false;
  plugin.run.progress = {
    phase: "push",
    done: 0,
    total: todo.length + pendingFileDeletes,
    bytesDone: 0,
    bytesTotal: todo.reduce((a, f) => {
      var _a2, _b2;
      return a + ((_b2 = (_a2 = f.stat) == null ? void 0 : _a2.size) != null ? _b2 : 0);
    }, 0)
  };
  ops.paint(plugin, true);
  await ops.uploadFiles(plugin, todo, maxBytes);
  await ops.persist(plugin);
  const deleteOk = await ops.pushExplicitDeletes(plugin);
  const folderDeletes = Array.from(plugin.queue.dirtyDeleted).filter((p) => plugin.index.folders[p] && !plugin.run.pullFailed.has(p)).sort((a, b) => pathDepth(b) - pathDepth(a));
  if (deleteOk && folderDeletes.length) {
    await ops.pushFolderDeletes(plugin, folderDeletes);
    ops.paint(plugin);
  }
  for (const p of Array.from(plugin.queue.dirtyDeleted)) {
    if (ops.isExcluded(plugin, p)) plugin.queue.dirtyDeleted.delete(p);
  }
  if (plugin.queue.pendingInferredDeletes.size) {
    const files = plugin.app.vault.getFiles();
    let loaded = files.length;
    for (const f of plugin.app.vault.getAllLoadedFiles()) {
      if (f instanceof import_obsidian22.TFolder || Array.isArray(f == null ? void 0 : f.children)) loaded++;
    }
    await ops.processInferredFileDeletes(plugin, Array.from(plugin.queue.pendingInferredDeletes), files.length, loaded);
  }
  await ops.persist(plugin);
  await ops.persistQueue(plugin);
}
async function pushChanges(plugin, incremental) {
  var _a, _b, _c;
  const token = plugin.run.token;
  await ops.ensureBaselineOrphanDecisions(plugin);
  await ops.pushRenames(plugin);
  const tree = ops.localFolders(plugin);
  await ops.pushFolders(plugin, incremental, tree.dirs);
  const all = plugin.app.vault.getFiles();
  plugin.run.progress = { phase: "scan", done: 0, total: all.length, bytesDone: 0, bytesTotal: 0 };
  ops.paint(plugin, true);
  const seen = /* @__PURE__ */ new Set();
  const maxBytes = Math.max(0, Number((_a = plugin.settings.maxFileMB) != null ? _a : 0)) * 1024 * 1024;
  let todo = [];
  let scanned = 0;
  for (const f of all) {
    if (ops.isExcluded(plugin, f.path)) continue;
    seen.add(f.path);
    if (ops.isConflictCopyPath(plugin, f.path) || ops.isLocalBackupPath(plugin, f.path) || plugin.queue.heldLocal.has(f.path))
      continue;
    scanned++;
    if (scanned % 100 === 0) {
      plugin.run.progress.done = scanned;
      ops.paint(plugin);
      await sleep(0);
    }
    if (incremental && !plugin.queue.dirty.has(f.path)) continue;
    const rec = plugin.index.files[f.path];
    const size = (_c = (_b = f.stat) == null ? void 0 : _b.size) != null ? _c : 0;
    if (rec && !plugin.queue.dirty.has(f.path)) {
      const driftLimit = size > BIG_THRESHOLD ? 2e3 : 2;
      if (typeof rec.size === "number" && Math.abs(f.stat.mtime - rec.mtime) < driftLimit && rec.size === f.stat.size) {
        continue;
      }
      if (size <= BIG_THRESHOLD) {
        try {
          const buf = await plugin.app.vault.readBinary(f);
          const h = await hashForCompare(f.path, buf);
          if (h && h === rec.hash) {
            rec.mtime = f.stat.mtime;
            rec.size = f.stat.size;
            continue;
          }
        } catch (e) {
        }
      }
    } else if (rec && plugin.queue.dirty.has(f.path) && size <= BIG_THRESHOLD) {
      try {
        const buf = await plugin.app.vault.readBinary(f);
        const h = await hashForCompare(f.path, buf);
        if (h && h === rec.hash) {
          rec.mtime = f.stat.mtime;
          rec.size = f.stat.size;
          plugin.queue.dirty.delete(f.path);
          continue;
        }
      } catch (e) {
      }
    }
    todo.push(f);
  }
  if (plugin.run.pullFailed.size) {
    todo = todo.filter((f) => !plugin.run.pullFailed.has(f.path));
  }
  plugin.run.progress.done = all.length;
  ops.paint(plugin, true);
  const explicitDeletes = Array.from(plugin.queue.dirtyDeleted).filter(
    (p) => !ops.isExcluded(plugin, p) && !plugin.index.folders[p]
  );
  const inferredDeletes = incremental ? [] : mergeInferredDeletes(
    Object.keys(plugin.index.files).filter((p) => !seen.has(p) && !ops.isExcluded(plugin, p)),
    plugin.queue.pendingInferredDeletes,
    (p) => ops.isExcluded(plugin, p)
  );
  let deletes = Array.from(/* @__PURE__ */ new Set([...explicitDeletes, ...inferredDeletes]));
  if (!incremental && plugin.settings.lastRev > 0 && deletes.length && deletes.length <= 100) {
    const moved = await ops.detectExternalMoves(plugin, all, deletes);
    if (moved.deletes.size) {
      deletes = deletes.filter((p) => !moved.deletes.has(p));
      todo = todo.filter((f) => !moved.news.has(f.path));
    }
  }
  const rescued = [];
  if (deletes.length) {
    const gone = [];
    for (const p of deletes) {
      if (!await ops.pathExists(plugin, p)) {
        gone.push(p);
        continue;
      }
      const rec = plugin.index.files[p];
      const explicit = plugin.queue.dirtyDeleted.has(p);
      let same = false;
      if (explicit && rec) {
        const af = plugin.app.vault.getAbstractFileByPath(p);
        if (af instanceof import_obsidian22.TFile) {
          try {
            same = await ops.localMatchesRecord(plugin, af, p, rec);
          } catch (e) {
            same = false;
          }
        }
      }
      if (explicit && rec && same) {
        gone.push(p);
        continue;
      }
      if (explicit && rec && !same) {
        plugin.queue.dirtyDeleted.delete(p);
        plugin.run.stats.kept++;
        continue;
      }
      if (explicit && !rec) {
        plugin.queue.dirtyDeleted.delete(p);
        plugin.run.stats.kept++;
        continue;
      }
      seen.add(p);
      rescued.push(p);
    }
    deletes = gone;
  }
  let folderDeletes = incremental ? [] : Object.keys(plugin.index.folders).filter((p) => !tree.dirs.has(p) && !ops.isExcluded(plugin, p)).sort((a, b) => pathDepth(b) - pathDepth(a));
  if (plugin.run.pullFailed.size) {
    deletes = deletes.filter((p) => !plugin.run.pullFailed.has(p));
    folderDeletes = folderDeletes.filter((p) => !plugin.run.pullFailed.has(p));
  }
  if (folderDeletes.length) {
    const goneFolders = [];
    for (const p of folderDeletes) {
      if (!await ops.pathExists(plugin, p)) {
        goneFolders.push(p);
        continue;
      }
      const af = plugin.app.vault.getAbstractFileByPath(p);
      const empty = af && Array.isArray(af.children) ? af.children.length === 0 : false;
      if (plugin.queue.dirtyDeleted.has(p) && empty) {
        try {
          ops.beginRemoteWrite(plugin, p);
          ops.beginRemoteDelete(plugin, p);
          await plugin.app.vault.adapter.rmdir(p, false);
        } catch (e) {
        }
        goneFolders.push(p);
        continue;
      }
      rescued.push(p);
    }
    folderDeletes = goneFolders;
  }
  if (rescued.length) {
    plugin.run.stats.kept += rescued.length;
    console.warn(`[cloud-merge-sync] \u7D22\u5F15\u6CA1\u52A0\u8F7D\u5168\uFF0C\u5DF2\u8DF3\u8FC7 ${rescued.length} \u4E2A\u5220\u9664`, rescued.slice(0, 5));
  }
  const inferredFileDeletes = deletes.filter((p) => !plugin.queue.dirtyDeleted.has(p));
  const inferredFolderDeletes = folderDeletes.filter((p) => !plugin.queue.dirtyDeleted.has(p));
  const inferredTotal = inferredFileDeletes.length + inferredFolderDeletes.length;
  if (!plugin.settings.allowBulkDelete && inferredTotal > 0 && inferredTotal <= 200) {
    const repaired = await ops.repairInferredMissing(plugin, inferredFileDeletes, inferredFolderDeletes);
    if (repaired.size) {
      deletes = deletes.filter((p) => !repaired.has(p));
      folderDeletes = folderDeletes.filter((p) => !repaired.has(p));
      new import_obsidian22.Notice(
        `\u68C0\u6D4B\u5230 ${repaired.size} \u4E2A\u672C\u5730\u7F3A\u5931\u7684\u670D\u52A1\u7AEF\u6761\u76EE\uFF0C\u5DF2\u6309\u670D\u52A1\u7AEF\u6E05\u5355\u6838\u5BF9\uFF08\u80FD\u62C9\u56DE\u7684\u5DF2\u62C9\u56DE\uFF0C\u672A\u5220\u9664\u4E91\u7AEF\u6587\u4EF6\uFF09`,
        8e3
      );
    }
  }
  ops.assertDeleteSafety(
    plugin,
    all.length,
    tree.loaded,
    deletes.filter((p) => !plugin.queue.dirtyDeleted.has(p)),
    folderDeletes.filter((p) => !plugin.queue.dirtyDeleted.has(p))
  );
  plugin.list.hideUnverifiedDirty = false;
  plugin.run.progress = {
    phase: "push",
    done: 0,
    total: todo.length + deletes.length,
    bytesDone: 0,
    bytesTotal: todo.reduce((a, f) => {
      var _a2, _b2;
      return a + ((_b2 = (_a2 = f.stat) == null ? void 0 : _a2.size) != null ? _b2 : 0);
    }, 0)
  };
  ops.paint(plugin, true);
  await ops.uploadFiles(plugin, todo, maxBytes);
  await ops.persist(plugin);
  const explicitBefore = new Set(Array.from(plugin.queue.dirtyDeleted));
  let deleteAborted = !await ops.pushExplicitDeletes(plugin);
  for (const p of deletes) {
    if (deleteAborted) break;
    if (explicitBefore.has(p)) continue;
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    const rec = plugin.index.files[p];
    if (!rec) {
      plugin.run.deferred.delete(p);
      plugin.run.progress.done++;
      ops.paint(plugin);
      continue;
    }
    try {
      const res = await ops.post(
        plugin,
        "/v1/delete",
        {
          vault: plugin.settings.vaultId,
          path: p,
          device: plugin.settings.deviceName,
          base: rec.hash
        },
        12e4,
        ops.bulkDeleteHeaders(plugin)
      );
      if (res.status === "conflict") {
        ops.noteIssue(plugin, "deleteRefused", p);
        plugin.run.deferred.delete(p);
        try {
          await ops.pullOne(plugin, {
            path: p,
            hash: res.hash,
            mtime: res.mtime,
            deleted: false
          });
        } catch (e) {
          ops.noteFailure(plugin, p, e);
        }
      } else {
        delete plugin.index.files[p];
        plugin.run.deferred.delete(p);
        plugin.run.stats.del++;
      }
    } catch (e) {
      if (ops.isBulkDeleteBlocked(plugin, e)) {
        plugin.run.stats.failed++;
        new import_obsidian22.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${ops.serverErrorText(plugin, e)}`, 1e4);
        deleteAborted = true;
        break;
      }
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
    plugin.run.progress.done++;
    ops.paint(plugin);
    if (plugin.run.progress.done % 50 === 0) await ops.persist(plugin);
  }
  if (!deleteAborted) {
    await ops.pushFolderDeletes(plugin, folderDeletes);
    ops.paint(plugin);
  }
  for (const p of Array.from(plugin.queue.dirtyDeleted)) {
    if (ops.isExcluded(plugin, p)) plugin.queue.dirtyDeleted.delete(p);
  }
  await ops.persist(plugin);
}

// src/plugin/conflict.ts
var conflict_exports = {};
__export(conflict_exports, {
  archiveConflictCopies: () => archiveConflictCopies,
  backupLocalFile: () => backupLocalFile,
  backupPathFor: () => backupPathFor,
  checkOpenFileConflict: () => checkOpenFileConflict,
  clearConflictRecords: () => clearConflictRecords,
  conflictMainPath: () => conflictMainPath,
  deleteConflictCopy: () => deleteConflictCopy,
  findExistingLocalBackup: () => findExistingLocalBackup,
  isConflictCopyPath: () => isConflictCopyPath,
  isLocalBackupPath: () => isLocalBackupPath,
  loadDiff: () => loadDiff,
  notePulledConflict: () => notePulledConflict,
  openConflictResolver: () => openConflictResolver,
  refreshConflictOursHash: () => refreshConflictOursHash,
  restoreFolder: () => restoreFolder,
  restoreVersion: () => restoreVersion,
  showConflicts: () => showConflicts,
  showHistory: () => showHistory
});
var import_obsidian23 = require("obsidian");
function isConflictCopyPath(plugin, path) {
  return !!ops.conflictMainPath(plugin, path);
}
function conflictMainPath(plugin, copyPath) {
  var _a;
  const slash = copyPath.lastIndexOf("/");
  const dir = slash >= 0 ? copyPath.slice(0, slash + 1) : "";
  const name = slash >= 0 ? copyPath.slice(slash + 1) : copyPath;
  const m = /^(.*) \(conflict [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(name);
  if (!m) return "";
  return dir + m[1] + ((_a = m[2]) != null ? _a : "");
}
function isLocalBackupPath(plugin, path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.test(name);
}
async function findExistingLocalBackup(plugin, path, af) {
  var _a, _b, _c, _d, _e;
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash) : "";
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  const size = Number((_b = (_a = af == null ? void 0 : af.stat) == null ? void 0 : _a.size) != null ? _b : 0);
  let hash = "";
  try {
    hash = await hashForCompare(path, await plugin.app.vault.readBinary(af));
  } catch (e) {
    return "";
  }
  if (!hash) return "";
  for (const f of plugin.app.vault.getFiles()) {
    if (f.path === path) continue;
    const fdir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    if (fdir !== dir) continue;
    const fname = f.path.slice(f.path.lastIndexOf("/") + 1);
    const m = /^(.*) \(local [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(fname);
    if (!m) continue;
    if (m[1] !== base || ((_c = m[2]) != null ? _c : "") !== ext) continue;
    if (Number((_e = (_d = f.stat) == null ? void 0 : _d.size) != null ? _e : 0) !== size) continue;
    try {
      const h = await hashForCompare(f.path, await plugin.app.vault.readBinary(f));
      if (h && h === hash) return f.path;
    } catch (e) {
    }
  }
  return "";
}
function notePulledConflict(plugin, copyPath, copyHash) {
  var _a, _b;
  const mainPath = ops.conflictMainPath(plugin, copyPath);
  if (!mainPath) return;
  if (plugin.conflict.records.some((c) => c.conflictPath === copyPath)) return;
  const mainRec = plugin.index.files[mainPath];
  const legacy = plugin.conflict.records.find((c) => c.path === mainPath && !c.conflictPath);
  if (legacy) {
    legacy.conflictPath = copyPath;
    legacy.theirsHash = copyHash;
    legacy.oursHash = (_a = mainRec == null ? void 0 : mainRec.hash) != null ? _a : legacy.oursHash;
    legacy.ts = Date.now();
    return;
  }
  plugin.conflict.records.push({
    path: mainPath,
    oursHash: (_b = mainRec == null ? void 0 : mainRec.hash) != null ? _b : "",
    theirsHash: copyHash,
    ts: Date.now(),
    conflictPath: copyPath
  });
  if (plugin.conflict.records.length > 200) plugin.conflict.records.splice(0, plugin.conflict.records.length - 200);
}
function refreshConflictOursHash(plugin, path, hash) {
  if (!hash) return;
  for (const c of plugin.conflict.records) {
    if (c.path === path) c.oursHash = hash;
  }
}
function backupPathFor(plugin, path) {
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash) : "";
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  const dev = String(plugin.settings.deviceName || "device").replace(/[\\/:*?"<>|\s]+/g, "_") || "device";
  const d = /* @__PURE__ */ new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const prefix = dir ? dir + "/" : "";
  let target = `${prefix}${base} (local ${dev} ${stamp})${ext}`;
  for (let i = 2; plugin.app.vault.getAbstractFileByPath(target); i++) {
    target = `${prefix}${base} (local ${dev} ${stamp}-${i})${ext}`;
  }
  return target;
}
async function backupLocalFile(plugin, path, af) {
  const target = ops.backupPathFor(plugin, path);
  const vault = plugin.app.vault;
  ops.beginRemoteWrite(plugin, target);
  if (typeof vault.copy === "function") {
    await vault.copy(af, target);
    return target;
  }
  const buf = await vault.readBinary(af);
  await ops.writeBinary(plugin, target, buf);
  return target;
}
async function showHistory(plugin, file) {
  var _a;
  try {
    const q = `/v1/versions?vault=${encodeURIComponent(plugin.settings.vaultId)}&path=${encodeURIComponent(file.path)}`;
    const data = await ops.getJson(plugin, q);
    new HistoryModal(plugin, file.path, data).open();
  } catch (e) {
    new import_obsidian23.Notice("\u53D6\u5386\u53F2\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e), 6e3);
  }
}
async function loadDiff(plugin, fromHash, toHash) {
  var _a;
  const q = `/v1/diff?vault=${encodeURIComponent(plugin.settings.vaultId)}&from=${encodeURIComponent(fromHash)}&to=${encodeURIComponent(toHash)}`;
  const d = await ops.getJson(plugin, q);
  return (_a = d.diff) != null ? _a : "";
}
async function restoreVersion(plugin, path, hash, conflictPath = "") {
  await ops.post(plugin, "/v1/restore", {
    vault: plugin.settings.vaultId,
    path,
    device: plugin.settings.deviceName,
    hash
  });
  let copyDeleted = true;
  if (conflictPath) {
    copyDeleted = await ops.deleteConflictCopy(plugin, {
      path,
      conflictPath,
      oursHash: hash,
      theirsHash: "",
      ts: Date.now()
    }, false);
  }
  if (copyDeleted && conflictPath) {
    plugin.conflict.records = plugin.conflict.records.filter((c) => c.conflictPath !== conflictPath);
  }
  await ops.persist(plugin);
  ops.refreshConflictBadge(plugin);
  new import_obsidian23.Notice(copyDeleted ? "\u5DF2\u6062\u590D\uFF0C\u6B63\u5728\u62C9\u53D6\u5230\u672C\u5730\u2026" : "\u5DF2\u6062\u590D\u4E3B\u6587\u4EF6\uFF0C\u4F46\u51B2\u7A81\u526F\u672C\u5220\u9664\u5931\u8D25\uFF0C\u53EF\u5728\u51B2\u7A81\u5217\u8868\u91CC\u91CD\u8BD5", 8e3);
  await ops.sync(plugin, false, true, true, "restore");
}
async function restoreFolder(plugin, path) {
  var _a;
  const res = await ops.post(plugin, "/v1/restore", {
    vault: plugin.settings.vaultId,
    path,
    device: plugin.settings.deviceName,
    dir: true
  });
  await ops.persist(plugin);
  const n = Number((_a = res == null ? void 0 : res.count) != null ? _a : 0);
  new import_obsidian23.Notice(n > 1 ? `\u5DF2\u6062\u590D\u6574\u76EE\u5F55\uFF08\u542B ${n - 1} \u4E2A\u5B50\u9879\uFF09\uFF0C\u6B63\u5728\u62C9\u53D6\u5230\u672C\u5730\u2026` : "\u5DF2\u6062\u590D\u6574\u76EE\u5F55\uFF0C\u6B63\u5728\u62C9\u53D6\u5230\u672C\u5730\u2026");
  await ops.sync(plugin, false, true, true, "restore");
}
function showConflicts(plugin) {
  new ConflictListModal(plugin).open();
}
async function deleteConflictCopy(plugin, rec, removeRecord = true) {
  var _a, _b, _c, _d;
  const copyPath = String((_a = rec.conflictPath) != null ? _a : "");
  if (!copyPath) return true;
  const af = plugin.app.vault.getAbstractFileByPath(copyPath);
  if (af && !(af instanceof import_obsidian23.TFile)) {
    new import_obsidian23.Notice("\u672C\u5730\u540C\u8DEF\u5F84\u662F\u76EE\u5F55\uFF0C\u4E0D\u80FD\u6309\u51B2\u7A81\u526F\u672C\u5220\u9664\uFF1B\u8BF7\u5148\u786E\u8BA4\u8FD9\u4E2A\u76EE\u5F55\u662F\u4EC0\u4E48", 8e3);
    return false;
  }
  let base = (_c = (_b = plugin.index.files[copyPath]) == null ? void 0 : _b.hash) != null ? _c : "";
  if (!base && af instanceof import_obsidian23.TFile) {
    try {
      base = await hashForCompare(copyPath, await plugin.app.vault.readBinary(af));
    } catch (e) {
      base = "";
    }
  }
  try {
    let res = await ops.post(
      plugin,
      "/v1/delete",
      { vault: plugin.settings.vaultId, path: copyPath, device: plugin.settings.deviceName, base },
      12e4,
      { "X-Bulk-Delete-Confirm": "1" }
    );
    if ((res == null ? void 0 : res.status) === "conflict" && res.hash) {
      res = await ops.post(
        plugin,
        "/v1/delete",
        { vault: plugin.settings.vaultId, path: copyPath, device: plugin.settings.deviceName, base: String(res.hash) },
        12e4,
        { "X-Bulk-Delete-Confirm": "1" }
      );
    }
    if ((res == null ? void 0 : res.status) === "conflict") {
      new import_obsidian23.Notice("\u526F\u672C\u5728\u670D\u52A1\u7AEF\u5DF2\u7ECF\u53D8\u4E86\uFF0C\u5148\u540C\u6B65\u4E00\u6B21\u518D\u5220", 6e3);
      return false;
    }
    if ((res == null ? void 0 : res.status) === "need-children") {
      new import_obsidian23.Notice("\u8FD9\u4E2A\u526F\u672C\u8DEF\u5F84\u5728\u670D\u52A1\u7AEF\u662F\u76EE\u5F55\uFF0C\u4E0D\u80FD\u6309\u6587\u4EF6\u5220\u9664", 8e3);
      return false;
    }
  } catch (e) {
    new import_obsidian23.Notice("\u5220\u9664\u526F\u672C\u5931\u8D25\uFF1A" + ((_d = e == null ? void 0 : e.message) != null ? _d : e), 8e3);
    return false;
  }
  let localRemoved = !af;
  if (af instanceof import_obsidian23.TFile) {
    try {
      ops.beginRemoteWrite(plugin, copyPath);
      ops.beginRemoteDelete(plugin, copyPath);
      await plugin.app.vault.trash(af, true);
      plugin.run.stats.del++;
      localRemoved = true;
    } catch (e) {
      console.warn("[cloud-merge-sync] \u51B2\u7A81\u526F\u672C\u672C\u5730\u5220\u9664\u5931\u8D25\uFF0C\u7B49\u5893\u7891\u91CD\u8BD5", copyPath, e);
    }
  }
  if (localRemoved) delete plugin.index.files[copyPath];
  plugin.queue.dirty.delete(copyPath);
  plugin.queue.dirtyDeleted.delete(copyPath);
  plugin.run.deferred.delete(copyPath);
  if (removeRecord) {
    if (!localRemoved) {
      await ops.persist(plugin);
      ops.refreshConflictBadge(plugin);
      new import_obsidian23.Notice("\u526F\u672C\u5DF2\u4ECE\u4E91\u7AEF\u5220\u9664\uFF0C\u4F46\u672C\u5730\u6587\u4EF6\u5220\u4E0D\u6389\uFF1B\u8BB0\u5F55\u4FDD\u7559\uFF0C\u7A0D\u540E\u53EF\u518D\u8BD5", 8e3);
      return false;
    }
    plugin.conflict.records = plugin.conflict.records.filter((c) => {
      if (c.conflictPath) return c.conflictPath !== copyPath;
      return c.path !== rec.path;
    });
    await ops.persist(plugin);
    ops.refreshConflictBadge(plugin);
  }
  return localRemoved;
}
async function clearConflictRecords(plugin) {
  const archived = await ops.archiveConflictCopies(plugin);
  const before = plugin.conflict.records.length;
  plugin.conflict.records = plugin.conflict.records.filter((c) => {
    if (!c.conflictPath) return false;
    return !!plugin.app.vault.getAbstractFileByPath(c.conflictPath);
  });
  const dropped = before - plugin.conflict.records.length;
  await ops.persist(plugin);
  ops.refreshConflictBadge(plugin);
  const remaining = plugin.app.vault.getFiles().filter((f) => !!ops.conflictMainPath(plugin, f.path)).length;
  return { removed: archived.removed + dropped, kept: remaining };
}
async function archiveConflictCopies(plugin) {
  var _a, _b, _c, _d, _e;
  const copies = plugin.app.vault.getFiles().filter((f) => !!ops.conflictMainPath(plugin, f.path));
  let removed = 0;
  let kept = 0;
  for (const f of copies) {
    const mainPath = ops.conflictMainPath(plugin, f.path);
    const main = plugin.app.vault.getAbstractFileByPath(mainPath);
    if (!(main instanceof import_obsidian23.TFile)) {
      kept++;
      continue;
    }
    if (((_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0) > BIG_THRESHOLD || ((_d = (_c = main.stat) == null ? void 0 : _c.size) != null ? _d : 0) > BIG_THRESHOLD) {
      kept++;
      continue;
    }
    let copyHash = "";
    try {
      copyHash = await hashForCompare(f.path, await plugin.app.vault.readBinary(f));
      const mainHash = await hashForCompare(mainPath, await plugin.app.vault.readBinary(main));
      if (!copyHash || !mainHash || copyHash !== mainHash) {
        kept++;
        continue;
      }
    } catch (e) {
      kept++;
      continue;
    }
    const rec = plugin.index.files[f.path];
    try {
      const res = await ops.post(
        plugin,
        "/v1/delete",
        {
          vault: plugin.settings.vaultId,
          path: f.path,
          device: plugin.settings.deviceName,
          base: (_e = rec == null ? void 0 : rec.hash) != null ? _e : copyHash
        },
        12e4,
        ops.bulkDeleteHeaders(plugin)
      );
      if (res.status === "conflict" || res.status === "need-children") {
        kept++;
        continue;
      }
    } catch (e) {
      if (ops.isBulkDeleteBlocked(plugin, e)) {
        kept += copies.length - removed - kept;
        break;
      }
      kept++;
      continue;
    }
    try {
      ops.beginRemoteWrite(plugin, f.path);
      ops.beginRemoteDelete(plugin, f.path);
      await plugin.app.vault.trash(f, true);
    } catch (e) {
      kept++;
      continue;
    }
    delete plugin.index.files[f.path];
    plugin.queue.dirty.delete(f.path);
    plugin.queue.dirtyDeleted.delete(f.path);
    plugin.run.deferred.delete(f.path);
    plugin.conflict.records = plugin.conflict.records.filter((c) => c.conflictPath !== f.path);
    removed++;
  }
  if (removed) await ops.persist(plugin);
  return { removed, kept };
}
async function openConflictResolver(plugin, file, conflictPath = "") {
  var _a, _b, _c;
  let text = "";
  try {
    text = await plugin.app.vault.read(file);
  } catch (e) {
    new import_obsidian23.Notice("\u8BFB\u53D6\u6587\u4EF6\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e));
    return;
  }
  const hunks = parseConflictHunks(text);
  const rec = plugin.conflict.records.find(
    (c) => conflictPath ? c.conflictPath === conflictPath : c.path === file.path
  );
  if (!hunks.length) {
    if (rec == null ? void 0 : rec.conflictPath) {
      if (!rec.oursHash) rec.oursHash = (_c = (_b = plugin.index.files[rec.path]) == null ? void 0 : _b.hash) != null ? _c : "";
      new ConflictCompareModal(plugin, rec).open();
      return;
    }
    new import_obsidian23.Notice("\u8FD9\u4E2A\u6587\u4EF6\u6CA1\u6709\u51B2\u7A81\u6807\u8BB0\uFF0C\u4E5F\u6CA1\u6709\u627E\u5230\u5BF9\u5E94\u7684\u51B2\u7A81\u526F\u672C\u8BB0\u5F55");
    return;
  }
  new ConflictResolveModal(plugin, file, text, hunks, conflictPath || (rec == null ? void 0 : rec.conflictPath) || "").open();
}
async function checkOpenFileConflict(plugin, file) {
  var _a;
  const now = Date.now();
  if (now - ((_a = plugin.conflict.noticeAt[file.path]) != null ? _a : 0) < 10 * 60 * 1e3) return;
  try {
    const text = await plugin.app.vault.cachedRead ? await plugin.app.vault.cachedRead(file) : await plugin.app.vault.read(file);
    const hasMarkers = text.includes("<<<<<<<") && text.includes(">>>>>>>");
    const rec = plugin.conflict.records.find((c) => c.path === file.path && !!c.conflictPath);
    if (!hasMarkers && !rec) return;
    plugin.conflict.noticeAt[file.path] = now;
    new import_obsidian23.Notice(
      hasMarkers ? `\u300C${file.path}\u300D\u6709\u672A\u89E3\u51B3\u7684\u51B2\u7A81\uFF0C\u8FD0\u884C\u547D\u4EE4\u9762\u677F\u91CC\u7684\u300C\u89E3\u51B3\u5F53\u524D\u6587\u4EF6\u7684\u51B2\u7A81\u300D` : `\u300C${file.path}\u300D\u6709\u672A\u5904\u7406\u7684\u51B2\u7A81\uFF0C\u672C\u5730\u7A3F\u5728\u526F\u672C\u91CC\uFF1B\u8FD0\u884C\u300C\u89E3\u51B3\u5F53\u524D\u6587\u4EF6\u7684\u51B2\u7A81\u300D\u53EF\u5E76\u6392\u5BF9\u6BD4`,
      1e4
    );
  } catch (e) {
  }
}

// src/plugin/status.ts
var status_exports = {};
__export(status_exports, {
  MOBILE_SYNC_BUTTON_CLASS: () => MOBILE_SYNC_BUTTON_CLASS,
  activeFileProgress: () => activeFileProgress,
  applyExplorerStatusClasses: () => applyExplorerStatusClasses,
  attachExplorerStatus: () => attachExplorerStatus,
  attachMobileSyncEntry: () => attachMobileSyncEntry,
  clearAllFileProgress: () => clearAllFileProgress,
  clearFileProgress: () => clearFileProgress,
  detachExplorerStatus: () => detachExplorerStatus,
  displaySpeedBps: () => displaySpeedBps,
  ensureExplorerStatusObserver: () => ensureExplorerStatusObserver,
  fmtBytes: () => fmtBytes,
  isPhoneLayout: () => isPhoneLayout,
  noteTransferBytes: () => noteTransferBytes,
  paint: () => paint,
  paintExplorerStatus: () => paintExplorerStatus,
  progressText: () => progressText,
  refreshConflictBadge: () => refreshConflictBadge,
  setFileProgress: () => setFileProgress,
  setStatus: () => setStatus,
  showChunkStatus: () => showChunkStatus,
  syncResultStatus: () => syncResultStatus,
  writeExplorerStatus: () => writeExplorerStatus
});
function showChunkStatus(plugin, text) {
  var _a, _b;
  if (plugin.unloaded) return;
  if (plugin.run.progress.phase && plugin.run.progress.phase !== "scan") {
    ops.paint(plugin, true);
    (_b = (_a = plugin.status.statusEl) == null ? void 0 : _a.setText) == null ? void 0 : _b.call(_a, text);
    return;
  }
  ops.setStatus(plugin, text);
}
function displaySpeedBps(plugin) {
  const sp = computeSpeedBps(plugin.status.speedSamples);
  if (sp != null && Number.isFinite(sp) && sp > 0) plugin.status.lastSpeedBps = sp;
  return plugin.status.lastSpeedBps;
}
function fmtBytes(plugin, n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
  if (n >= 1024) return Math.round(n / 1024) + "KB";
  return Math.max(0, Math.round(n)) + "B";
}
function progressText(plugin) {
  const p = plugin.run.progress;
  if (!p.phase) return "";
  const speedBps = p.phase === "scan" ? null : ops.displaySpeedBps(plugin);
  return formatProgressStatus({
    phase: p.phase,
    done: p.done,
    total: p.total,
    speedBps
  });
}
function noteTransferBytes(plugin, n) {
  if (!plugin.run.syncing) return;
  if (!Number.isFinite(n) || n <= 0) return;
  plugin.run.transferBytes += n;
}
function setFileProgress(plugin, path, action, done, total) {
  var _a;
  if (plugin.unloaded || !path) return;
  const now = Date.now();
  const prev = plugin.run.fileProgress.get(path);
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeDone = Math.max(0, Math.min(safeTotal || Number(done) || 0, Number(done) || 0));
  plugin.run.fileProgress.set(path, {
    path,
    action,
    done: safeDone,
    total: safeTotal,
    startedAt: (_a = prev == null ? void 0 : prev.startedAt) != null ? _a : now,
    updatedAt: now
  });
  ops.paint(plugin);
}
function clearFileProgress(plugin, path) {
  if (!plugin.run.fileProgress.delete(path)) return;
  if (plugin.unloaded) return;
  ops.paint(plugin);
}
function clearAllFileProgress(plugin) {
  if (!plugin.run.fileProgress.size) return;
  plugin.run.fileProgress.clear();
  if (plugin.unloaded) return;
  ops.paint(plugin);
}
function activeFileProgress(plugin) {
  let latest = null;
  for (const v of plugin.run.fileProgress.values()) {
    if (!latest || v.updatedAt > latest.updatedAt) latest = v;
  }
  return latest;
}
function syncResultStatus(plugin, s, issues = "") {
  var _a, _b;
  const time = new Date(plugin.settings.lastSync || Date.now()).toLocaleTimeString().slice(0, 5);
  const parts = [];
  if (s.push) parts.push(`\u4E0A\u4F20 ${s.push}`);
  if (s.pull) parts.push(`\u4E0B\u8F7D ${s.pull}`);
  if (s.del) parts.push(`\u5220\u9664 ${s.del}`);
  if (s.conflict) parts.push(`\u51B2\u7A81 ${s.conflict}`);
  const tail = parts.length ? " \xB7 " + parts.join(" / ") : "";
  if (s.failed) return `\u4E91\u540C\u6B65 \xB7 \u90E8\u5206\u5B8C\u6210\uFF0C${s.failed} \u4E2A\u5931\u8D25${tail}`;
  const pending = (_b = (_a = plugin.run.deferred) == null ? void 0 : _a.size) != null ? _b : 0;
  if (pending > 0) {
    return `\u4E91\u540C\u6B65 \xB7 \u90E8\u5206\u540C\u6B65 ${time} \xB7 \u5F85\u91CD\u8BD5 ${pending} \u9879${tail}${issues ? " \xB7 " + issues : ""}`;
  }
  if (issues) return `\u4E91\u540C\u6B65 \xB7 \u5DF2\u540C\u6B65 ${time}${tail} \xB7 ${issues}`;
  return `\u4E91\u540C\u6B65 \xB7 \u5DF2\u540C\u6B65 ${time}${tail}`;
}
function paint(plugin, force = false) {
  if (plugin.unloaded) return;
  if (!plugin.run.progress.phase) return;
  const now = Date.now();
  if (!force && now - plugin.status.lastPaint < 200) return;
  plugin.status.lastPaint = now;
  if (plugin.run.progress.phase !== "scan") {
    plugin.status.speedSamples = pushSpeedSample(plugin.status.speedSamples, plugin.run.transferBytes, now);
  }
  const text = ops.progressText(plugin);
  const p = plugin.run.progress;
  const parts = compactProgressParts({
    phase: p.phase,
    done: p.done,
    total: p.total,
    speedBps: p.phase === "scan" ? null : ops.displaySpeedBps(plugin)
  });
  ops.setStatus(plugin, "\u4E91\u540C\u6B65 \xB7 " + text, { explorerParts: parts.length ? parts : null });
}
function setStatus(plugin, text, opts) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
  if (plugin.unloaded) return;
  plugin.status.lastStatusText = text;
  plugin.status.explorerProgressParts = (_a = opts == null ? void 0 : opts.explorerParts) != null ? _a : null;
  try {
    (_b = plugin.status.statusEl) == null ? void 0 : _b.setText(text);
  } catch (e) {
  }
  ops.paintExplorerStatus(plugin, text);
  try {
    (_d = (_c = plugin.status.ribbonEl) == null ? void 0 : _c.setAttribute) == null ? void 0 : _d.call(_c, "aria-label", text);
    (_f = (_e = plugin.status.ribbonEl) == null ? void 0 : _e.setAttribute) == null ? void 0 : _f.call(_e, "title", text);
    if (text.includes("\u540C\u6B65\u4E2D") || text.includes("\u540E\u53F0\u5DF2\u6682\u505C")) (_h = (_g = plugin.status.ribbonEl) == null ? void 0 : _g.addClass) == null ? void 0 : _h.call(_g, "cms-ribbon-busy");
    else (_j = (_i = plugin.status.ribbonEl) == null ? void 0 : _i.removeClass) == null ? void 0 : _j.call(_i, "cms-ribbon-busy");
  } catch (e) {
  }
  ops.notifySyncListChanged(plugin);
}
function paintExplorerStatus(plugin, text) {
  try {
    ops.attachExplorerStatus(plugin);
    const el = plugin.status.explorerStatusEl;
    if (!el) return;
    const hide = ops.syncListPanelVisible(plugin);
    if (el.style) el.style.display = hide ? "none" : "";
    if (hide) return;
    const short = text.replace(/^云同步 · /, "");
    ops.writeExplorerStatus(plugin, el, short);
    ops.applyExplorerStatusClasses(plugin, el, short);
  } catch (e) {
  }
}
function applyExplorerStatusClasses(plugin, el, short) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  (_b = (_a = el.classList) == null ? void 0 : _a.remove) == null ? void 0 : _b.call(_a, "is-busy", "is-error", "is-ok");
  if (short.includes("\u5931\u8D25") || short.includes("\u4E2D\u65AD") || short.includes("\u4EE4\u724C")) {
    (_d = (_c = el.classList) == null ? void 0 : _c.add) == null ? void 0 : _d.call(_c, "is-error");
  } else if (short.includes("\u540C\u6B65\u4E2D") || short.includes("\u540E\u53F0\u5DF2\u6682\u505C") || short.includes("\u91CD\u8BD5") || short.includes("\u53D6\u6D88")) {
    (_f = (_e = el.classList) == null ? void 0 : _e.add) == null ? void 0 : _f.call(_e, "is-busy");
  } else if (short.includes("\u5DF2\u540C\u6B65") || short.includes("\u5F85\u547D") || /\d{1,2}:\d{2}/.test(short)) {
    (_h = (_g = el.classList) == null ? void 0 : _g.add) == null ? void 0 : _h.call(_g, "is-ok");
  }
}
function writeExplorerStatus(plugin, el, short) {
  renderExplorerStatusContent(el, {
    text: short,
    parts: plugin.status.explorerProgressParts,
    ariaLabel: short
  });
}
var MOBILE_SYNC_BUTTON_CLASS = "cms-mobile-sync-btn";
function isPhoneLayout() {
  var _a, _b, _c, _d, _e, _f;
  if (typeof document === "undefined") return false;
  const body = document.body;
  if (!body) return false;
  let minSide = 0;
  try {
    const w = Number(window.innerWidth || 0);
    const h = Number(window.innerHeight || 0);
    if (w > 0 && h > 0) minSide = Math.min(w, h);
  } catch (e) {
  }
  if ((_b = (_a = body.classList) == null ? void 0 : _a.contains) == null ? void 0 : _b.call(_a, "is-tablet")) return false;
  if (minSide > 600) return false;
  if ((_d = (_c = body.classList) == null ? void 0 : _c.contains) == null ? void 0 : _d.call(_c, "is-phone")) return true;
  if (!((_f = (_e = body.classList) == null ? void 0 : _e.contains) == null ? void 0 : _f.call(_e, "is-mobile"))) return false;
  return minSide > 0 && minSide <= 500;
}
function attachMobileSyncEntry(plugin) {
  var _a, _b, _c, _d, _e;
  if (typeof document === "undefined") return;
  try {
    const phone = isPhoneLayout();
    try {
      (_c = (_b = (_a = document.body) == null ? void 0 : _a.classList) == null ? void 0 : _b.toggle) == null ? void 0 : _c.call(_b, "cms-phone-layout", phone);
    } catch (e) {
    }
    if (!phone) {
      (_d = document.querySelectorAll) == null ? void 0 : _d.call(document, "." + MOBILE_SYNC_BUTTON_CLASS).forEach((n) => {
        var _a2;
        return (_a2 = n.remove) == null ? void 0 : _a2.call(n);
      });
      return;
    }
    const header = document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header") || document.querySelector(".workspace-drawer-header") || document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header-info") || document.querySelector(".workspace-drawer-header-info");
    if (!header) return;
    let btn = header.querySelector("." + MOBILE_SYNC_BUTTON_CLASS);
    if (!btn) {
      btn = document.createElement("button");
      btn.className = MOBILE_SYNC_BUTTON_CLASS;
      btn.textContent = "\u540C\u6B65\u5217\u8868";
      (_e = btn.setAttribute) == null ? void 0 : _e.call(btn, "aria-label", "\u6253\u5F00\u540C\u6B65\u5217\u8868");
      header.appendChild(btn);
    }
    btn.onclick = (ev) => {
      var _a2, _b2;
      (_a2 = ev == null ? void 0 : ev.stopPropagation) == null ? void 0 : _a2.call(ev);
      (_b2 = ev == null ? void 0 : ev.preventDefault) == null ? void 0 : _b2.call(ev);
      void ops.openSyncListPanel(plugin);
    };
  } catch (e) {
  }
}
function attachExplorerStatus(plugin) {
  var _a;
  if (typeof document === "undefined") return;
  try {
    attachMobileSyncEntry(plugin);
  } catch (e) {
  }
  try {
    const host = findExplorerCountHost(document);
    if (!host) {
      plugin.status.explorerStatusEl = null;
      ops.ensureExplorerStatusObserver(plugin);
      return;
    }
    const el = ensureExplorerSyncStatusEl(host);
    plugin.status.explorerStatusEl = el;
    if (el) {
      try {
        (_a = el.setAttribute) == null ? void 0 : _a.call(el, "title", "\u70B9\u51FB\u5C55\u5F00 / \u6536\u8D77\u540C\u6B65\u5217\u8868");
        el.onclick = (ev) => {
          var _a2, _b;
          (_a2 = ev == null ? void 0 : ev.stopPropagation) == null ? void 0 : _a2.call(ev);
          (_b = ev == null ? void 0 : ev.preventDefault) == null ? void 0 : _b.call(ev);
          void ops.toggleSyncListPanel(plugin);
        };
      } catch (e) {
      }
    }
    if (el) {
      const hide = ops.syncListPanelVisible(plugin);
      if (el.style) el.style.display = hide ? "none" : "";
      if (hide) {
        ops.ensureExplorerStatusObserver(plugin);
        return;
      }
    }
    if (el && plugin.status.lastStatusText) {
      const short = plugin.status.lastStatusText.replace(/^云同步 · /, "");
      ops.writeExplorerStatus(plugin, el, short);
      ops.applyExplorerStatusClasses(plugin, el, short);
    }
    ops.ensureExplorerStatusObserver(plugin);
  } catch (e) {
    plugin.status.explorerStatusEl = null;
  }
}
function ensureExplorerStatusObserver(plugin) {
  if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
  if (plugin.status.explorerStatusObserver) return;
  try {
    const obs = new MutationObserver(() => {
      var _a, _b;
      const host = findExplorerCountHost(document);
      const el = plugin.status.explorerStatusEl;
      const missing = !host || !el || !((_a = host.contains) == null ? void 0 : _a.call(host, el));
      const staleHidden = !missing && ((_b = el == null ? void 0 : el.style) == null ? void 0 : _b.display) === "none" && !ops.syncListPanelVisible(plugin);
      let buttonMissing = false;
      try {
        if (isPhoneLayout()) {
          const header = document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header") || document.querySelector(".workspace-drawer-header") || document.querySelector(".workspace-drawer.mod-left .workspace-drawer-header-info") || document.querySelector(".workspace-drawer-header-info");
          buttonMissing = !!header && !header.querySelector("." + MOBILE_SYNC_BUTTON_CLASS);
        }
      } catch (e) {
      }
      if (!missing && !staleHidden && !buttonMissing) return;
      globalThis.setTimeout(() => {
        const latest = plugin.status.explorerStatusEl;
        if ((latest == null ? void 0 : latest.style) && !ops.syncListPanelVisible(plugin)) latest.style.display = "";
        ops.attachExplorerStatus(plugin);
        if (plugin.status.lastStatusText) ops.paintExplorerStatus(plugin, plugin.status.lastStatusText);
      }, 0);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    plugin.status.explorerStatusObserver = obs;
  } catch (e) {
    plugin.status.explorerStatusObserver = null;
  }
}
function detachExplorerStatus(plugin) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  try {
    (_b = (_a = plugin.status.explorerStatusObserver) == null ? void 0 : _a.disconnect) == null ? void 0 : _b.call(_a);
  } catch (e) {
  }
  plugin.status.explorerStatusObserver = null;
  try {
    (_d = (_c = plugin.status.explorerStatusEl) == null ? void 0 : _c.remove) == null ? void 0 : _d.call(_c);
  } catch (e) {
  }
  plugin.status.explorerStatusEl = null;
  try {
    (_e = document.querySelectorAll) == null ? void 0 : _e.call(document, "." + MOBILE_SYNC_BUTTON_CLASS).forEach((n) => {
      var _a2;
      return (_a2 = n.remove) == null ? void 0 : _a2.call(n);
    });
    (_h = (_g = (_f = document.body) == null ? void 0 : _f.classList) == null ? void 0 : _g.remove) == null ? void 0 : _h.call(_g, "cms-phone-layout");
  } catch (e) {
  }
}
function refreshConflictBadge(plugin) {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  try {
    const n = plugin.conflict.records.length;
    if (n > 0) {
      (_b = (_a = plugin.status.ribbonEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-ribbon-conflict");
      (_d = (_c = plugin.status.ribbonEl) == null ? void 0 : _c.setAttribute) == null ? void 0 : _d.call(_c, "aria-label", `\u4E91\u540C\u6B65 \xB7 ${n} \u4E2A\u672A\u5904\u7406\u51B2\u7A81\uFF08\u70B9\u51FB\u5C55\u5F00\u540C\u6B65\u5217\u8868\uFF09`);
    } else {
      (_f = (_e = plugin.status.ribbonEl) == null ? void 0 : _e.removeClass) == null ? void 0 : _f.call(_e, "cms-ribbon-conflict");
      (_h = (_g = plugin.status.ribbonEl) == null ? void 0 : _g.setAttribute) == null ? void 0 : _h.call(_g, "aria-label", "\u4E91\u540C\u6B65\uFF1A\u5C55\u5F00 / \u6536\u8D77\u540C\u6B65\u5217\u8868");
    }
    ops.notifySyncListChanged(plugin);
  } catch (e) {
  }
}

// src/plugin/persist.ts
var persist_exports = {};
__export(persist_exports, {
  dataPath: () => dataPath,
  flushQueue: () => flushQueue,
  loadQueue: () => loadQueue,
  persist: () => persist,
  persistQueue: () => persistQueue,
  queuePath: () => queuePath,
  readDataCandidate: () => readDataCandidate,
  readQueueCandidate: () => readQueueCandidate,
  recoverDataJson: () => recoverDataJson,
  schedulePersist: () => schedulePersist,
  scheduleQueuePersist: () => scheduleQueuePersist
});
function schedulePersist(plugin) {
  ops.notifySyncListChanged(plugin);
  if (plugin.persistState.timer !== null) return;
  plugin.persistState.timer = globalThis.setTimeout(() => {
    plugin.persistState.timer = null;
    void ops.persist(plugin);
  }, 500);
}
function queuePath(plugin) {
  return `${ops.pluginDir(plugin)}/sync-queue.json`;
}
function scheduleQueuePersist(plugin) {
  ops.notifySyncListChanged(plugin);
  if (plugin.queue.persistTimer !== null) return;
  plugin.queue.persistTimer = globalThis.setTimeout(() => {
    plugin.queue.persistTimer = null;
    void ops.persistQueue(plugin).catch(() => void 0);
  }, 1e3);
}
function dataPath(plugin) {
  return `${ops.pluginDir(plugin)}/data.json`;
}
async function readQueueCandidate(plugin, adapter, path) {
  var _a;
  try {
    if (!await adapter.exists(path)) return { ok: false, mtime: 0, data: null };
    let mtime = 0;
    try {
      const st = adapter.stat ? await adapter.stat(path) : null;
      mtime = Number((_a = st == null ? void 0 : st.mtime) != null ? _a : 0) || 0;
    } catch (e) {
    }
    const parsed = parseQueueSnapshot(await adapter.read(path));
    if (!parsed) return { ok: false, mtime, data: null };
    return { ok: true, mtime, data: parsed };
  } catch (e) {
    console.warn("[cloud-merge-sync] \u961F\u5217\u6587\u4EF6\u8BFB\u53D6\u5931\u8D25:", path, e);
    return { ok: false, mtime: 0, data: null };
  }
}
async function loadQueue(plugin) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
  const adapter = plugin.app.vault.adapter;
  const p = ops.queuePath(plugin);
  const dest = await ops.readQueueCandidate(plugin, adapter, p);
  const tmp = await ops.readQueueCandidate(plugin, adapter, p + QUEUE_TMP_SUFFIX);
  const bak = await ops.readQueueCandidate(plugin, adapter, p + QUEUE_BAK_SUFFIX);
  const which = chooseQueueFile(dest, tmp, bak);
  let q = null;
  if (which === "tmp") {
    q = tmp.data;
    console.warn(
      "[cloud-merge-sync] \u4ECE sync-queue.json.tmp \u6062\u590D\u961F\u5217\uFF08dirty",
      Array.isArray(q == null ? void 0 : q.dirty) ? q.dirty.length : 0,
      "\uFF09"
    );
  } else if (which === "bak") {
    q = bak.data;
    console.warn("[cloud-merge-sync] \u4ECE sync-queue.json.bak \u6062\u590D\u961F\u5217");
  } else if (which === "dest") {
    q = dest.data;
  }
  if (!q || typeof q !== "object") {
    plugin.sched.pendingFullReconcile = true;
    plugin.sched.lastFullReconcile = Number((_a = plugin.settings.lastFullRescan) != null ? _a : 0);
    plugin.sched.schedulerVersion = 1;
    await ops.persistQueue(plugin);
    return;
  }
  plugin.queue.dirty = new Set(Array.isArray(q.dirty) ? q.dirty : []);
  plugin.queue.folderDirty = new Set(Array.isArray(q.folderDirty) ? q.folderDirty : []);
  plugin.queue.pendingInferredDeletes = new Set(Array.isArray(q.pendingInferredDeletes) ? q.pendingInferredDeletes : []);
  plugin.queue.remoteDeletedDirs = new Set(Array.isArray(q.remoteDeletedDirs) ? q.remoteDeletedDirs.map(String) : []);
  plugin.queue.heldLocal = new Set(Array.isArray(q.heldLocal) ? q.heldLocal : []);
  plugin.sched.baselineOrphansPending = !!q.baselineOrphansPending;
  plugin.sched.pendingFullReconcile = !!q.pendingFullReconcile;
  plugin.sched.lastFullReconcile = Number((_b = q.lastFullReconcile) != null ? _b : 0);
  plugin.sched.lastFullAttempt = Number((_c = q.lastFullAttempt) != null ? _c : 0);
  if (q.fullRescan) plugin.sched.fullRescan = true;
  plugin.sched.lastFullFailAt = Number((_d = q.lastFullFailAt) != null ? _d : 0);
  plugin.sched.fullFailStreak = Number((_e = q.fullFailStreak) != null ? _e : 0);
  plugin.sched.fullBackoffMs = Number((_f = q.fullBackoffMs) != null ? _f : 0);
  plugin.sched.schedulerVersion = Number((_g = q.schedulerVersion) != null ? _g : 0);
  plugin.sched.readOnlyGate = String((_h = q.readOnlyGate) != null ? _h : "");
  plugin.sched.vaultEpoch = String((_i = q.vaultEpoch) != null ? _i : "");
  plugin.sched.pendingEpoch = String((_j = q.pendingEpoch) != null ? _j : "");
  const needRewrite = which === "tmp" || which === "bak" || plugin.sched.schedulerVersion < 1;
  if (plugin.sched.schedulerVersion < 1) {
    plugin.sched.schedulerVersion = 1;
    plugin.sched.pendingFullReconcile = true;
  }
  if (needRewrite) await ops.persistQueue(plugin);
}
function persistQueue(plugin) {
  const snapshot = {
    version: 1,
    dirty: Array.from(plugin.queue.dirty),
    folderDirty: Array.from(plugin.queue.folderDirty),
    pendingInferredDeletes: Array.from(plugin.queue.pendingInferredDeletes),
    remoteDeletedDirs: Array.from(plugin.queue.remoteDeletedDirs),
    heldLocal: Array.from(plugin.queue.heldLocal),
    baselineOrphansPending: plugin.sched.baselineOrphansPending,
    pendingFullReconcile: plugin.sched.pendingFullReconcile,
    lastFullReconcile: plugin.sched.lastFullReconcile,
    lastFullAttempt: plugin.sched.lastFullAttempt,
    fullRescan: plugin.sched.fullRescan,
    lastFullFailAt: plugin.sched.lastFullFailAt,
    fullFailStreak: plugin.sched.fullFailStreak,
    fullBackoffMs: plugin.sched.fullBackoffMs,
    schedulerVersion: plugin.sched.schedulerVersion,
    readOnlyGate: plugin.sched.readOnlyGate,
    vaultEpoch: plugin.sched.vaultEpoch,
    pendingEpoch: plugin.sched.pendingEpoch
  };
  const prev = plugin.queue.chain.catch(() => void 0);
  plugin.queue.chain = prev.then(async () => {
    const adapter = plugin.app.vault.adapter;
    await atomicWriteText(adapter, ops.queuePath(plugin), JSON.stringify(snapshot));
  });
  return plugin.queue.chain;
}
async function flushQueue(plugin) {
  if (plugin.queue.persistTimer !== null) {
    globalThis.clearTimeout(plugin.queue.persistTimer);
    plugin.queue.persistTimer = null;
  }
  if (plugin.persistState.timer !== null) {
    globalThis.clearTimeout(plugin.persistState.timer);
    plugin.persistState.timer = null;
  }
  try {
    await ops.persist(plugin);
  } catch (e) {
    try {
      await ops.persistQueue(plugin);
    } catch (e2) {
    }
  }
}
async function readDataCandidate(plugin, adapter, path) {
  var _a;
  try {
    if (!await adapter.exists(path)) return { ok: false, mtime: 0, data: null };
    let mtime = 0;
    try {
      const st = adapter.stat ? await adapter.stat(path) : null;
      mtime = Number((_a = st == null ? void 0 : st.mtime) != null ? _a : 0) || 0;
    } catch (e) {
    }
    const parsed = parseQueueSnapshot(await adapter.read(path));
    if (!parsed) return { ok: false, mtime, data: null };
    return { ok: true, mtime, data: parsed };
  } catch (e) {
    console.warn("[cloud-merge-sync] data.json \u8BFB\u53D6\u5931\u8D25:", path, e);
    return { ok: false, mtime: 0, data: null };
  }
}
async function recoverDataJson(plugin, fromLoad) {
  var _a, _b;
  const adapter = plugin.app.vault.adapter;
  const p = ops.dataPath(plugin);
  const dest = await ops.readDataCandidate(plugin, adapter, p);
  const tmp = await ops.readDataCandidate(plugin, adapter, p + QUEUE_TMP_SUFFIX);
  const bak = await ops.readDataCandidate(plugin, adapter, p + QUEUE_BAK_SUFFIX);
  const which = chooseQueueFile(dest, tmp, bak);
  if (which !== "tmp" && which !== "bak") return fromLoad;
  const chosen = which === "tmp" ? tmp.data : bak.data;
  if (!chosen) return fromLoad;
  console.warn(
    `[cloud-merge-sync] \u4ECE data.json.${which === "tmp" ? "tmp" : "bak"} \u6062\u590D\u63D2\u4EF6\u72B6\u6001\uFF08lastRev`,
    (_b = (_a = chosen.settings) == null ? void 0 : _a.lastRev) != null ? _b : "?",
    "\uFF09"
  );
  try {
    await atomicWriteText(adapter, p, JSON.stringify(chosen));
  } catch (e) {
    console.warn("[cloud-merge-sync] \u6062\u590D\u540E\u56DE\u5199 data.json \u5931\u8D25:", e);
  }
  return chosen;
}
async function persist(plugin) {
  const snapshot = {
    settings: plugin.settings,
    files: plugin.index.files,
    conflicts: plugin.conflict.records,
    logs: plugin.index.logs,
    folders: plugin.index.folders,
    dirtyDeleted: Array.from(plugin.queue.dirtyDeleted).map((p) => ({
      path: p,
      kind: plugin.index.folders[p] ? "folder" : "file"
    })),
    renames: plugin.queue.renames,
    pendingPull: Array.from(plugin.run.deferred.values())
  };
  const prev = plugin.persistState.chain.catch(() => void 0);
  plugin.persistState.chain = prev.then(async () => {
    const adapter = plugin.app.vault.adapter;
    await atomicWriteText(adapter, ops.dataPath(plugin), JSON.stringify(snapshot));
    await ops.persistQueue(plugin);
  });
  return plugin.persistState.chain;
}

// src/plugin/list.ts
var list_exports = {};
__export(list_exports, {
  closeSyncListPanel: () => closeSyncListPanel,
  ensureSyncListLeaf: () => ensureSyncListLeaf,
  getPendingSyncItems: () => getPendingSyncItems,
  getSyncListMeta: () => getSyncListMeta,
  getSyncedSyncItems: () => getSyncedSyncItems,
  notifySyncListChanged: () => notifySyncListChanged,
  onSyncListChanged: () => onSyncListChanged,
  openSyncListFile: () => openSyncListFile,
  openSyncListPanel: () => openSyncListPanel,
  refreshRemotePending: () => refreshRemotePending,
  scheduleEnsureSyncListLeaf: () => scheduleEnsureSyncListLeaf,
  syncListPanelVisible: () => syncListPanelVisible,
  toggleSyncListPanel: () => toggleSyncListPanel
});
var import_obsidian24 = require("obsidian");
function ensureSyncListLeaf(plugin) {
  var _a, _b, _c, _d, _e, _f;
  const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
  if (!ws) return;
  try {
    if (((_d = (_c = (_b = ws.getLeavesOfType) == null ? void 0 : _b.call(ws, SYNC_LIST_VIEW_TYPE)) == null ? void 0 : _c.length) != null ? _d : 0) > 0) return;
  } catch (e) {
  }
  try {
    if (typeof ws.ensureSideLeaf === "function") {
      void Promise.resolve(
        ws.ensureSideLeaf(SYNC_LIST_VIEW_TYPE, "left", { active: false, reveal: false })
      ).catch(() => {
      });
      return;
    }
  } catch (e) {
  }
  try {
    const base = (_e = ws.getLeftLeaf) == null ? void 0 : _e.call(ws, false);
    if (base && typeof ws.createLeafBySplit === "function") {
      const leaf = ws.createLeafBySplit(base, "vertical", false);
      void Promise.resolve((_f = leaf == null ? void 0 : leaf.setViewState) == null ? void 0 : _f.call(leaf, { type: SYNC_LIST_VIEW_TYPE, active: false })).catch(() => {
      });
    }
  } catch (e) {
  }
}
function scheduleEnsureSyncListLeaf(plugin) {
  if (plugin.unloaded) return;
  if (plugin.list.leafRestoreTimer !== null) return;
  plugin.list.leafRestoreTimer = globalThis.setTimeout(() => {
    var _a, _b, _c, _d;
    plugin.list.leafRestoreTimer = null;
    if (plugin.unloaded) return;
    const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
    try {
      if (((_d = (_c = (_b = ws == null ? void 0 : ws.getLeavesOfType) == null ? void 0 : _b.call(ws, SYNC_LIST_VIEW_TYPE)) == null ? void 0 : _c.length) != null ? _d : 0) > 0) return;
    } catch (e) {
    }
    ensureSyncListLeaf(plugin);
  }, 150);
}
function onSyncListChanged(plugin, cb) {
  plugin.list.listeners.add(cb);
  return () => {
    plugin.list.listeners.delete(cb);
  };
}
function notifySyncListChanged(plugin) {
  if (plugin.unloaded || !plugin.list.listeners.size) return;
  if (plugin.list.notifyTimer !== null) return;
  plugin.list.notifyTimer = globalThis.setTimeout(() => {
    plugin.list.notifyTimer = null;
    for (const cb of Array.from(plugin.list.listeners)) {
      try {
        cb();
      } catch (e) {
      }
    }
  }, 350);
}
function pendingListInput(plugin) {
  const phase = plugin.run.progress.phase;
  const beforePush = !!plugin.run.syncing && phase !== "push";
  const failedPull = !plugin.run.syncing && (plugin.list.hideUnverifiedDirty || plugin.list.pendingSnapshot.length > 0);
  const hideDirty = beforePush || failedPull;
  return {
    dirty: hideDirty ? /* @__PURE__ */ new Set() : plugin.queue.dirty,
    dirtyDeleted: plugin.queue.dirtyDeleted,
    renames: plugin.queue.renames,
    folderDirty: plugin.queue.folderDirty,
    folders: plugin.index.folders,
    deferred: hideDirty ? [] : plugin.run.deferred.values(),
    remoteEntries: beforePush ? plugin.list.pullEntries : plugin.run.syncing ? [] : plugin.list.pendingSnapshot.length ? plugin.list.pendingSnapshot : plugin.list.remoteEntries,
    failedPaths: plugin.failures.failedPaths,
    failedReasons: plugin.list.failedReasons,
    isUnpushable: (p) => ops.isUnpushablePath(plugin, p),
    isExcluded: (p) => ops.isExcluded(plugin, p)
  };
}
function progressPercent(done, total) {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round(Math.max(0, done) / total * 100)));
}
function getPendingSyncItems(plugin, query = "") {
  const items = buildPendingSyncItems(pendingListInput(plugin));
  for (const it of items) {
    const fp = plugin.run.fileProgress.get(it.path);
    if (!fp) continue;
    it.progress = {
      action: fp.action,
      done: fp.done,
      total: fp.total,
      percent: progressPercent(fp.done, fp.total)
    };
  }
  const q = String(query || "").trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (i) => i.path.toLowerCase().includes(q) || String(i.detail || "").toLowerCase().includes(q)
  );
}
function getSyncedSyncItems(plugin, query = "", offset = 0, limit = 100) {
  const pending = new Set(buildPendingSyncItems(pendingListInput(plugin)).map((i) => i.path));
  return buildSyncedSyncItems(plugin.index.files, pending, query, offset, limit);
}
function formatSyncListProgress(plugin) {
  const p = plugin.run.progress;
  if (!p.phase) return "";
  const label = p.phase === "push" ? "\u4E0A\u4F20" : p.phase === "scan" ? "\u626B\u63CF" : "\u4E0B\u8F7D";
  const done = Math.max(0, Number(p.done) || 0);
  const total = Math.max(0, Number(p.total) || 0);
  let text = `${label}\u9636\u6BB5 ${done} / ${total}`;
  if (p.phase !== "scan") {
    const sp = ops.displaySpeedBps(plugin);
    const spText = sp != null && Number.isFinite(sp) && sp > 0 ? formatSpeed(sp) : "";
    if (spText) text += ` \xB7 ${spText}`;
  }
  return text;
}
function getSyncListMeta(plugin) {
  const pending = buildPendingSyncItems(pendingListInput(plugin));
  const pendingPaths = new Set(pending.map((i) => i.path));
  let synced = 0;
  for (const p of Object.keys(plugin.index.files)) {
    if (!pendingPaths.has(p)) synced++;
  }
  const active = ops.activeFileProgress(plugin);
  const currentFile = active ? {
    path: active.path,
    action: active.action,
    done: active.done,
    total: active.total,
    percent: progressPercent(active.done, active.total)
  } : null;
  return {
    pendingCount: pending.length,
    syncedCount: synced,
    conflictCount: plugin.conflict.records.length,
    failedCount: plugin.failures.failedPaths.size,
    lastSync: Number(plugin.settings.lastSync || 0),
    paused: !!plugin.settings.paused,
    syncing: !!plugin.run.syncing,
    statusText: plugin.status.lastStatusText || "",
    configured: !!String(plugin.settings.serverUrl || "").trim(),
    readonly: !!plugin.sched.readOnlyGate,
    remoteCheckedAt: plugin.list.remoteCheckedAt,
    remoteLoading: plugin.list.remoteLoading,
    remoteError: plugin.list.remoteError,
    progressText: formatSyncListProgress(plugin),
    currentFile
  };
}
async function refreshRemotePending(plugin, force = false) {
  var _a, _b, _c;
  if (!String(plugin.settings.serverUrl || "").trim() || plugin.sched.readOnlyGate) return;
  if (plugin.list.remoteLoading || plugin.run.syncing) return;
  const now = Date.now();
  if (!force && now - plugin.list.remoteCheckedAt < 15e3) return;
  plugin.list.remoteLoading = true;
  plugin.list.remoteError = "";
  ops.notifySyncListChanged(plugin);
  try {
    const since = Number(plugin.settings.lastRev || 0);
    const q = `/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=${since}`;
    const man = await ops.getJsonOnce(plugin, q, 2e4);
    if (!man) throw new Error("\u65E0\u6CD5\u8FDE\u63A5\u670D\u52A1\u5668");
    const rev = Number((_a = man == null ? void 0 : man.rev) != null ? _a : 0);
    const entries = Array.isArray(man == null ? void 0 : man.entries) ? man.entries : [];
    if (rev > since) {
      plugin.list.remoteEntries = entries.filter(
        (e) => (e == null ? void 0 : e.path) && !(e == null ? void 0 : e.dir) && !ops.isExcluded(plugin, String(e.path))
      );
    } else {
      plugin.list.remoteEntries = [];
    }
    plugin.list.remoteCheckedAt = Date.now();
  } catch (e) {
    plugin.list.remoteError = shortFailReason(String((_c = (_b = e == null ? void 0 : e.message) != null ? _b : e) != null ? _c : "\u8FDE\u63A5\u5931\u8D25"), 40);
    plugin.list.remoteCheckedAt = Date.now();
  } finally {
    plugin.list.remoteLoading = false;
    ops.notifySyncListChanged(plugin);
  }
}
function openSyncListFile(plugin, path) {
  var _a, _b;
  try {
    const af = plugin.app.vault.getAbstractFileByPath(path);
    if (!af || !(af instanceof import_obsidian24.TFile)) return;
    const leaf = (_b = (_a = plugin.app.workspace).getLeaf) == null ? void 0 : _b.call(_a, false);
    if (leaf == null ? void 0 : leaf.openFile) void leaf.openFile(af);
  } catch (e) {
  }
}
function leftSidebarVisible(plugin) {
  var _a, _b, _c, _d, _e;
  const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
  if (!ws) return false;
  try {
    if (ws.leftSplit && typeof ws.leftSplit.collapsed === "boolean" && ws.leftSplit.collapsed) return false;
  } catch (e) {
  }
  try {
    const explorer = (_c = (_b = ws.getLeavesOfType) == null ? void 0 : _b.call(ws, "file-explorer")) == null ? void 0 : _c[0];
    const el = ((_d = explorer == null ? void 0 : explorer.view) == null ? void 0 : _d.containerEl) || (explorer == null ? void 0 : explorer.containerEl);
    const rect = (_e = el == null ? void 0 : el.getBoundingClientRect) == null ? void 0 : _e.call(el);
    if (rect && typeof window !== "undefined") {
      const vw = window.innerWidth || 0;
      return rect.width > 2 && rect.height > 2 && rect.right > 1 && rect.left < vw;
    }
  } catch (e) {
  }
  return true;
}
function syncListPanelVisible(plugin) {
  var _a, _b, _c, _d, _e;
  const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
  if (!ws) return false;
  const leaf = (_c = (_b = ws.getLeavesOfType) == null ? void 0 : _b.call(ws, SYNC_LIST_VIEW_TYPE)) == null ? void 0 : _c[0];
  if (!leaf) return false;
  try {
    if (ws.leftSplit && typeof ws.leftSplit.collapsed === "boolean" && ws.leftSplit.collapsed) return false;
  } catch (e) {
  }
  try {
    const parent = leaf.parent;
    if (parent && parent.activeTab && parent.activeTab !== leaf) return false;
  } catch (e) {
  }
  try {
    const el = ((_d = leaf.view) == null ? void 0 : _d.containerEl) || leaf.containerEl;
    const rect = (_e = el == null ? void 0 : el.getBoundingClientRect) == null ? void 0 : _e.call(el);
    if (rect && typeof window !== "undefined") {
      if (rect.width < 2 || rect.height < 2) return false;
      if (rect.right <= 1 || rect.bottom <= 1 || rect.left >= (window.innerWidth || 0)) return false;
    }
  } catch (e) {
  }
  return true;
}
async function openSyncListPanel(plugin) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
  const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
  if (!ws) return;
  plugin.list.leftSidebarWasOpen = leftSidebarVisible(plugin);
  let leaf = (_c = (_b = ws.getLeavesOfType) == null ? void 0 : _b.call(ws, SYNC_LIST_VIEW_TYPE)) == null ? void 0 : _c[0];
  if (!leaf) leaf = (_d = ws.getLeftLeaf) == null ? void 0 : _d.call(ws, false);
  if (!leaf) return;
  try {
    if (((_f = (_e = leaf.view) == null ? void 0 : _e.getViewType) == null ? void 0 : _f.call(_e)) !== SYNC_LIST_VIEW_TYPE) {
      await leaf.setViewState({ type: SYNC_LIST_VIEW_TYPE, active: true });
    }
  } catch (e) {
    return;
  }
  try {
    (_g = ws.revealLeaf) == null ? void 0 : _g.call(ws, leaf);
  } catch (e) {
  }
  try {
    if ((_h = leaf.parent) == null ? void 0 : _h.setActiveLeaf) leaf.parent.setActiveLeaf(leaf);
  } catch (e) {
  }
  try {
    (_j = (_i = ws.leftSplit) == null ? void 0 : _i.expand) == null ? void 0 : _j.call(_i);
  } catch (e) {
  }
  ops.notifySyncListChanged(plugin);
  ops.paintExplorerStatus(plugin, plugin.status.lastStatusText || "");
  void ops.refreshRemotePending(plugin, false);
}
async function closeSyncListPanel(plugin) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l;
  const ws = (_a = plugin.app) == null ? void 0 : _a.workspace;
  if (!ws) return;
  const leaves = (_c = (_b = ws.getLeavesOfType) == null ? void 0 : _b.call(ws, SYNC_LIST_VIEW_TYPE)) != null ? _c : [];
  const explorer = (_f = (_e = (_d = ws.getLeavesOfType) == null ? void 0 : _d.call(ws, "file-explorer")) == null ? void 0 : _e[0]) != null ? _f : null;
  let switched = false;
  if (explorer && leaves.length && !leaves.includes(explorer)) {
    try {
      (_g = ws.setActiveLeaf) == null ? void 0 : _g.call(ws, explorer, { focus: false });
      switched = true;
    } catch (e) {
    }
    try {
      (_i = (_h = explorer == null ? void 0 : explorer.parent) == null ? void 0 : _h.setActiveLeaf) == null ? void 0 : _i.call(_h, explorer, { focus: false });
      switched = true;
    } catch (e) {
    }
  }
  if (!switched) {
    for (const leaf of leaves) {
      try {
        (_j = leaf.detach) == null ? void 0 : _j.call(leaf);
      } catch (e) {
      }
    }
  }
  if (!plugin.list.leftSidebarWasOpen) {
    try {
      (_l = (_k = ws.leftSplit) == null ? void 0 : _k.collapse) == null ? void 0 : _l.call(_k);
    } catch (e) {
    }
  }
  ops.notifySyncListChanged(plugin);
  ops.paintExplorerStatus(plugin, plugin.status.lastStatusText || "");
}
async function toggleSyncListPanel(plugin) {
  if (ops.syncListPanelVisible(plugin)) await ops.closeSyncListPanel(plugin);
  else await ops.openSyncListPanel(plugin);
}

// src/plugin/delete-ops.ts
var delete_ops_exports = {};
__export(delete_ops_exports, {
  assertDeleteSafety: () => assertDeleteSafety,
  bulkDeleteHeaders: () => bulkDeleteHeaders,
  handleDeletedRemotely: () => handleDeletedRemotely,
  hasPendingDeleteAncestor: () => hasPendingDeleteAncestor,
  isBulkDeleteBlocked: () => isBulkDeleteBlocked,
  localFolders: () => localFolders,
  preserveLocalCopy: () => preserveLocalCopy,
  processInferredFileDeletes: () => processInferredFileDeletes,
  queryRemotePaths: () => queryRemotePaths,
  queryRemotePathsViaManifest: () => queryRemotePathsViaManifest,
  repairInferredMissing: () => repairInferredMissing,
  settleDeleteIntent: () => settleDeleteIntent
});
var import_obsidian25 = require("obsidian");
async function settleDeleteIntent(plugin, p) {
  const af = plugin.app.vault.getAbstractFileByPath(p);
  if (!af) return;
  const isFolder = af instanceof import_obsidian25.TFolder || !(af instanceof import_obsidian25.TFile) && (Array.isArray(af.children) || !!plugin.index.folders[p]);
  if (isFolder) {
    let counts;
    try {
      counts = await ops.listDirCounts(plugin, p);
    } catch (e) {
      return;
    }
    if (counts.files === 0 && counts.folders === 0) {
      try {
        ops.beginRemoteWrite(plugin, p);
        ops.beginRemoteDelete(plugin, p);
        await plugin.app.vault.adapter.rmdir(p, false);
      } catch (e) {
        console.warn("\u4E91\u540C\u6B65\uFF1A\u542F\u52A8\u6E05\u7406\u7A7A\u76EE\u5F55\u5931\u8D25\uFF0C\u4FDD\u7559\u5220\u9664\u610F\u56FE", p, e);
      }
      return;
    }
    plugin.queue.dirtyDeleted.delete(p);
    plugin.run.stats.kept++;
    return;
  }
  plugin.queue.dirtyDeleted.delete(p);
  if (af instanceof import_obsidian25.TFile) {
    const rec = plugin.index.files[p];
    let same = false;
    if (rec) {
      try {
        same = await ops.localMatchesRecord(plugin, af, p, rec);
      } catch (e) {
        same = false;
      }
    }
    if (!same) plugin.queue.dirty.add(p);
  }
  plugin.run.stats.kept++;
}
async function handleDeletedRemotely(plugin, f, res) {
  const rec = plugin.index.files[f.path];
  let same = false;
  try {
    const buf = await plugin.app.vault.readBinary(f);
    const h = await hashForCompare(f.path, buf);
    same = !!h && (h === res.hash || !!rec && h === rec.hash);
  } catch (e) {
    same = false;
  }
  if (same) {
    ops.beginRemoteWrite(plugin, f.path);
    ops.beginRemoteDelete(plugin, f.path);
    try {
      await plugin.app.vault.trash(f, true);
      plugin.run.stats.del++;
    } catch (e) {
      console.warn("[cloud-merge-sync] \u672C\u5730\u5220\u9664\u5931\u8D25\uFF0C\u4FDD\u7559\u5893\u7891\u4E0B\u8F6E\u91CD\u8BD5", f.path, e);
      plugin.run.deferred.set(f.path, { path: f.path, deleted: true, hash: res.hash, mtime: res.mtime });
      ops.noteIssue(plugin, "deleteRefused", f.path);
      plugin.queue.dirty.delete(f.path);
      return;
    }
    delete plugin.index.files[f.path];
    plugin.queue.dirty.delete(f.path);
    plugin.run.deferred.delete(f.path);
    return;
  }
  const copy = await ops.preserveLocalCopy(plugin, f.path, f);
  if (!copy) {
    ops.noteIssue(plugin, "backup", f.path);
    plugin.queue.dirty.add(f.path);
    return;
  }
  plugin.run.stats.kept++;
  ops.noteIssue(plugin, "backup", f.path);
  delete plugin.index.files[f.path];
  plugin.queue.dirty.delete(f.path);
  plugin.run.deferred.delete(f.path);
}
function bulkDeleteHeaders(plugin) {
  return plugin.settings.allowBulkDelete ? { "X-Bulk-Delete-Confirm": "1" } : {};
}
function isBulkDeleteBlocked(plugin, e) {
  var _a, _b, _c, _d, _e;
  return Number(e == null ? void 0 : e.status) === 409 && (((_a = e == null ? void 0 : e.json) == null ? void 0 : _a.code) === "batch-delete-protect" || /批量删除保护/.test(String((_e = (_d = (_c = (_b = e == null ? void 0 : e.json) == null ? void 0 : _b.error) != null ? _c : e == null ? void 0 : e.text) != null ? _d : e == null ? void 0 : e.message) != null ? _e : "")));
}
async function queryRemotePaths(plugin, paths, opts = {}) {
  var _a;
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (!unique.length) return [];
  if (!plugin.sched.pathStatusMissing) {
    try {
      const merged = [];
      for (const batch of chunkPaths(unique, PATH_STATUS_BATCH)) {
        const body = await ops.post(plugin, PATH_STATUS_ENDPOINT, {
          vault: plugin.settings.vaultId,
          paths: batch
        });
        const parsed = parsePathStatusResponse(body, batch);
        if (!parsed) {
          const err = new Error("path-status \u54CD\u5E94\u65E0\u6CD5\u89E3\u6790");
          err.status = 400;
          throw err;
        }
        const manRev = Number(body == null ? void 0 : body.rev);
        if (manRev > 0) plugin.sched.lastKnownServerRev = Math.max(plugin.sched.lastKnownServerRev, manRev);
        merged.push(...parsed);
      }
      if (!opts.needEntry || pathStatusesReadyForPull(merged)) return merged;
      console.warn("[cloud-merge-sync] path-status \u7F3A hash\uFF0C\u6539\u7528\u5B8C\u6574\u6E05\u5355");
    } catch (e) {
      const status = Number((_a = e == null ? void 0 : e.status) != null ? _a : 0);
      if (isPathStatusUnsupported(status)) {
        plugin.sched.pathStatusMissing = true;
        console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u6CA1\u6709 path-status\uFF0C\u6539\u7528\u5B8C\u6574\u6E05\u5355");
      } else if (status === 401 || status === 403) {
        throw e;
      } else if (ops.isFatal(plugin, e) && status !== 400) {
        throw e;
      } else {
        console.warn("[cloud-merge-sync] path-status \u5931\u8D25\uFF0C\u6539\u7528\u5B8C\u6574\u6E05\u5355:", e);
      }
    }
  }
  return ops.queryRemotePathsViaManifest(plugin, unique);
}
async function queryRemotePathsViaManifest(plugin, paths) {
  const man = await ops.getJson(
    plugin,
    `/v1/manifest?vault=${encodeURIComponent(plugin.settings.vaultId)}&since=0`
  );
  const entries = Array.isArray(man == null ? void 0 : man.entries) ? man.entries : [];
  plugin.sched.lastFullManifestLive = /* @__PURE__ */ new Set();
  for (const e of entries) {
    if (!(e == null ? void 0 : e.deleted) && !(e == null ? void 0 : e.dir) && (e == null ? void 0 : e.path)) plugin.sched.lastFullManifestLive.add(String(e.path));
  }
  const manRev = Number(man.rev);
  if (manRev > 0) plugin.sched.lastKnownServerRev = Math.max(plugin.sched.lastKnownServerRev, manRev);
  return pathStatusFromManifest(entries, paths);
}
async function repairInferredMissing(plugin, fileDeletes, folderDeletes) {
  var _a, _b;
  const repaired = /* @__PURE__ */ new Set();
  const token = plugin.run.token;
  const all = Array.from(/* @__PURE__ */ new Set([...fileDeletes, ...folderDeletes]));
  if (!all.length) return repaired;
  const infos = await ops.queryRemotePaths(plugin, all, { needEntry: true });
  const byPath = new Map(infos.map((i) => [i.path, i]));
  for (const p of all) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    const info = (_a = byPath.get(p)) != null ? _a : { path: p, kind: "absent", dir: false };
    if (info.kind === "absent") {
      delete plugin.index.files[p];
      delete plugin.index.folders[p];
      repaired.add(p);
      continue;
    }
    const entry = (_b = info.entry) != null ? _b : {
      path: p,
      deleted: info.kind === "deleted",
      dir: info.dir
    };
    try {
      await ops.pullOne(plugin, entry);
      repaired.add(p);
    } catch (err) {
      if (ops.isFatal(plugin, err)) throw err;
      ops.noteFailure(plugin, p, err);
      repaired.add(p);
    }
  }
  await ops.cleanupDeletedDirs(plugin);
  return repaired;
}
function assertDeleteSafety(plugin, localFiles, localEntries, fileDeletes, folderDeletes = []) {
  if (plugin.settings.allowBulkDelete) return;
  const trackedFiles = Object.keys(plugin.index.files).length;
  const trackedFolders = Object.keys(plugin.index.folders).length;
  const tracked = trackedFiles + trackedFolders;
  const totalDeletes = fileDeletes.length + folderDeletes.length;
  const fail = (detail) => {
    throw new Error(
      `\u5B89\u5168\u68C0\u67E5\uFF1A${detail}\uFF0C\u5DF2\u4E2D\u6B62\u672C\u8F6E\u540C\u6B65\uFF0C\u672A\u5220\u9664\u4EFB\u4F55\u4E91\u7AEF\u6587\u4EF6\u3002\u8BF7\u786E\u8BA4 Obsidian \u5DF2\u5B8C\u6210\u52A0\u8F7D\uFF1B\u5982\u786E\u5B9E\u8981\u6279\u91CF\u5220\u9664\uFF0C\u8BF7\u5728\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u4E34\u65F6\u6253\u5F00\u300C\u5141\u8BB8\u6279\u91CF\u5220\u9664\uFF08\u5371\u9669\uFF09\u300D\u3002`
    );
  };
  if (totalDeletes > 20) {
    throw new Error(
      `\u5B89\u5168\u68C0\u67E5\uFF1A\u672C\u8F6E\u63A8\u65AD\u51FA ${totalDeletes} \u4E2A\u5220\u9664\uFF08\u8D85\u8FC7\u5355\u8F6E\u4E0A\u9650 20 \u6761\uFF09\uFF0C\u5DF2\u4E2D\u6B62\uFF0C\u672A\u5220\u9664\u4EFB\u4F55\u4E91\u7AEF\u6587\u4EF6\u3002\u8FD9\u591A\u534A\u662F\u672C\u5730\u7D22\u5F15\u7F3A\u5931\uFF0C\u6216\u6587\u4EF6\u5728 Obsidian \u5916\u88AB\u5220\u3002\u8BF7\u5148\u7528\u6E05\u7406\u6E05\u5355\u9010\u6761\u6838\u5BF9\uFF0C\u786E\u8BA4\u540E\u518D\u5904\u7406\uFF1B\u4E0D\u8981\u76F4\u63A5\u6253\u5F00\u300C\u5141\u8BB8\u6279\u91CF\u5220\u9664\u300D\u3002`
    );
  }
  if (tracked >= 100 && totalDeletes / tracked > 0.05) {
    fail(
      `\u672C\u8F6E\u63A8\u65AD\u51FA ${totalDeletes} \u4E2A\u5220\u9664\uFF0C\u5360\u8DDF\u8E2A\u6761\u76EE ${Math.round(totalDeletes / tracked * 100)}%\uFF08\u8D85\u8FC7 5%\uFF09\uFF0C\u7591\u4F3C\u7D22\u5F15\u4E0D\u5B8C\u6574`
    );
  }
  if (plugin.settings.lastRev > 0 && tracked > 0 && localEntries === 0) {
    fail(`\u672C\u5730\u626B\u63CF\u5230 0 \u4E2A\u6587\u4EF6/\u76EE\u5F55\uFF0C\u4F46\u8DDF\u8E2A\u8BB0\u5F55\u91CC\u8FD8\u6709 ${tracked} \u4E2A\uFF0C\u7591\u4F3C vault \u7D22\u5F15\u5C1A\u672A\u52A0\u8F7D`);
  }
  if (tracked >= 30 && localFiles === 0 && totalDeletes > 0) {
    fail(`\u672C\u5730\u626B\u63CF\u5230 0 \u4E2A\u6587\u4EF6\uFF0C\u4F46\u8DDF\u8E2A\u8BB0\u5F55\u91CC\u8FD8\u6709 ${tracked} \u4E2A\uFF0C\u7591\u4F3C vault \u7D22\u5F15\u5C1A\u672A\u52A0\u8F7D`);
  }
  if (tracked >= 200 && totalDeletes >= 50 && localFiles < trackedFiles) {
    fail(
      `\u672C\u8F6E\u8981\u5220\u9664 ${totalDeletes} \u4E2A\u4E91\u7AEF\u6761\u76EE\uFF0C\u800C\u672C\u5730\u53EA\u626B\u63CF\u5230 ${localFiles} \u4E2A\uFF08\u8DDF\u8E2A ${tracked} \u4E2A\uFF09\uFF0C\u7591\u4F3C\u6587\u4EF6\u7D22\u5F15\u4E0D\u5B8C\u6574`
    );
  }
  if (tracked >= 50) {
    const ratio = totalDeletes / tracked;
    if (totalDeletes >= 20 && (ratio >= 0.2 || localFiles < trackedFiles * 0.6)) {
      fail(
        `\u672C\u8F6E\u8981\u5220\u9664 ${totalDeletes} \u4E2A\u4E91\u7AEF\u6761\u76EE\uFF08\u6587\u4EF6+\u76EE\u5F55\uFF0C\u5360\u8DDF\u8E2A\u6761\u76EE ${Math.round(ratio * 100)}%\uFF09\uFF0C\u672C\u5730\u53EA\u626B\u63CF\u5230 ${localFiles} \u4E2A`
      );
    }
    if (totalDeletes >= 30 && ratio >= 0.25) {
      fail(
        `\u672C\u8F6E\u8981\u5220\u9664 ${totalDeletes} \u4E2A\u4E91\u7AEF\u6761\u76EE\uFF08\u6587\u4EF6+\u76EE\u5F55\uFF09\uFF0C\u5360\u8DDF\u8E2A\u6761\u76EE ${Math.round(ratio * 100)}%`
      );
    }
  }
  if (trackedFolders >= 20) {
    const ratio = folderDeletes.length / trackedFolders;
    if (folderDeletes.length >= 10 && ratio >= 0.2) {
      fail(`\u672C\u8F6E\u8981\u5220\u9664 ${folderDeletes.length} \u4E2A\u4E91\u7AEF\u76EE\u5F55\uFF08\u5360\u8DDF\u8E2A\u76EE\u5F55 ${Math.round(ratio * 100)}%\uFF09`);
    }
  }
}
function localFolders(plugin) {
  var _a;
  const vault = plugin.app.vault;
  const all = typeof vault.getAllLoadedFiles === "function" ? vault.getAllLoadedFiles() : [];
  const dirs = /* @__PURE__ */ new Set();
  for (const f of all) {
    if (!(f instanceof import_obsidian25.TFolder) && !Array.isArray(f.children)) continue;
    const p = String((_a = f.path) != null ? _a : "");
    if (!p || p === "/" || ops.isExcluded(plugin, p)) continue;
    dirs.add(p);
  }
  return { dirs, loaded: all.length };
}
async function processInferredFileDeletes(plugin, paths, localFiles, localEntries) {
  const token = plugin.run.token;
  let deletes = [];
  for (const p of paths) {
    if (ops.isExcluded(plugin, p) || plugin.index.folders[p] || plugin.run.pullFailed.has(p) || !plugin.index.files[p]) {
      plugin.queue.pendingInferredDeletes.delete(p);
      continue;
    }
    if (await ops.pathExists(plugin, p)) {
      plugin.queue.pendingInferredDeletes.delete(p);
      continue;
    }
    deletes.push(p);
  }
  if (!deletes.length) return;
  if (!plugin.settings.allowBulkDelete && deletes.length <= 200) {
    const repaired = await ops.repairInferredMissing(plugin, deletes, []);
    if (repaired.size) {
      deletes = deletes.filter((p) => !repaired.has(p));
      for (const p of repaired) plugin.queue.pendingInferredDeletes.delete(p);
      new import_obsidian25.Notice(
        `\u68C0\u6D4B\u5230 ${repaired.size} \u4E2A\u672C\u5730\u7F3A\u5931\u7684\u670D\u52A1\u7AEF\u6761\u76EE\uFF0C\u5DF2\u6309\u670D\u52A1\u7AEF\u6E05\u5355\u6838\u5BF9\uFF08\u80FD\u62C9\u56DE\u7684\u5DF2\u62C9\u56DE\uFF0C\u672A\u5220\u9664\u4E91\u7AEF\u6587\u4EF6\uFF09`,
        8e3
      );
    }
  }
  if (!deletes.length) return;
  ops.assertDeleteSafety(plugin, localFiles, localEntries, deletes, []);
  for (const p of deletes) {
    if (token !== plugin.run.token) throw new Error(SUPERSEDED);
    const rec = plugin.index.files[p];
    if (!rec) {
      plugin.queue.pendingInferredDeletes.delete(p);
      continue;
    }
    try {
      const res = await ops.post(
        plugin,
        "/v1/delete",
        {
          vault: plugin.settings.vaultId,
          path: p,
          device: plugin.settings.deviceName,
          base: rec.hash
        },
        12e4,
        ops.bulkDeleteHeaders(plugin)
      );
      if (res.status === "conflict") {
        ops.noteIssue(plugin, "deleteRefused", p);
        plugin.queue.pendingInferredDeletes.delete(p);
        try {
          await ops.pullOne(plugin, { path: p, hash: res.hash, mtime: res.mtime, deleted: false });
        } catch (e) {
          ops.noteFailure(plugin, p, e);
        }
      } else {
        delete plugin.index.files[p];
        plugin.run.deferred.delete(p);
        plugin.queue.pendingInferredDeletes.delete(p);
        plugin.run.stats.del++;
      }
    } catch (e) {
      if (ops.isBulkDeleteBlocked(plugin, e)) {
        plugin.run.stats.failed++;
        new import_obsidian25.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${ops.serverErrorText(plugin, e)}`, 1e4);
        break;
      }
      if (ops.isFatal(plugin, e)) throw e;
      ops.noteFailure(plugin, p, e);
    }
  }
}
function hasPendingDeleteAncestor(plugin, p) {
  let i = p.indexOf("/");
  while (i > 0) {
    if (plugin.queue.dirtyDeleted.has(p.slice(0, i))) return true;
    i = p.indexOf("/", i + 1);
  }
  return false;
}
async function preserveLocalCopy(plugin, path, af) {
  try {
    ops.beginRemoteWrite(plugin, path);
    const existing = await ops.findExistingLocalBackup(plugin, path, af);
    const backup = existing || await ops.backupLocalFile(plugin, path, af);
    ops.beginRemoteWrite(plugin, path);
    ops.beginRemoteDelete(plugin, path);
    await plugin.app.vault.trash(af, true);
    plugin.run.stats.del++;
    return backup;
  } catch (e) {
    console.warn("[cloud-merge-sync] \u4FDD\u7559\u672C\u5730\u526F\u672C\u5931\u8D25\uFF0C\u6682\u4E0D\u5904\u7406\u8FD9\u6761\u5220\u9664:", path, e);
    return "";
  }
}

// src/plugin/network.ts
var network_exports = {};
__export(network_exports, {
  getBin: () => getBin,
  getJson: () => getJson,
  getJsonOnce: () => getJsonOnce,
  getText: () => getText,
  headers: () => headers,
  headersFor: () => headersFor,
  platformName: () => platformName,
  post: () => post,
  req: () => req,
  url: () => url,
  withRetry: () => withRetry
});
var import_obsidian26 = require("obsidian");
function url(plugin, p) {
  if (/^https?:\/\//i.test(p)) return p;
  return plugin.settings.serverUrl.replace(/\/+$/, "") + p;
}
function headers(plugin) {
  const h = {};
  if (plugin.settings.token) h["X-Sync-Token"] = plugin.settings.token;
  if (plugin.settings.deviceId) h["X-Device-Id"] = plugin.settings.deviceId;
  if (plugin.settings.deviceName) h["X-Device-Name"] = plugin.settings.deviceName;
  const platform = ops.platformName(plugin);
  if (platform) h["X-Device-Platform"] = platform;
  return h;
}
function platformName(plugin) {
  var _a, _b;
  const ua = String((_b = (_a = globalThis.navigator) == null ? void 0 : _a.userAgent) != null ? _b : "");
  if (/iPad/i.test(ua)) return "iPadOS";
  if (/iPhone|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Linux/i.test(ua)) return "Linux";
  return "";
}
function headersFor(plugin, p) {
  if (/^https?:\/\//i.test(p)) return {};
  return ops.headers(plugin);
}
async function req(plugin, opt, timeoutMs) {
  if (plugin.unloaded) throw new Error(SUPERSEDED);
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = globalThis.setTimeout(() => reject(new Error("\u7F51\u7EDC\u8D85\u65F6\uFF08\u8FDE\u63A5\u88AB\u6302\u8D77\uFF09")), timeoutMs);
  });
  try {
    const res = await Promise.race([(0, import_obsidian26.requestUrl)(opt), timeout]);
    if (plugin.unloaded) throw new Error(SUPERSEDED);
    return res;
  } finally {
    globalThis.clearTimeout(timer);
    plugin.sched.lastTick = Date.now();
  }
}
async function getJson(plugin, p, timeoutMs = 3e4) {
  return ops.withRetry(plugin, async () => {
    const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, timeoutMs);
    if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
    return res.json;
  });
}
var BIN_CHUNK = 1024 * 1024;
function binTimeoutFor(bytes) {
  return Math.max(6e4, Math.ceil(Math.max(1, bytes) / (50 * 1024) * 1e3 * 1.5));
}
async function getBinChunked(plugin, p, opts, total) {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i;
  const out = new Uint8Array(total);
  let offset = 0;
  (_a = opts.onProgress) == null ? void 0 : _a.call(opts, 0, total);
  while (offset < total) {
    if (plugin.unloaded || ((_b = opts.shouldStop) == null ? void 0 : _b.call(opts))) throw new Error(SUPERSEDED);
    const end = Math.min(offset + BIN_CHUNK, total) - 1;
    const expect = end - offset + 1;
    const timeoutMs = Math.max(12e4, binTimeoutFor(expect));
    let done = false;
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (plugin.unloaded || ((_c = opts.shouldStop) == null ? void 0 : _c.call(opts))) throw new Error(SUPERSEDED);
      try {
        const headers2 = { ...ops.headersFor(plugin, p), Range: `bytes=${offset}-${end}` };
        const res = await ops.req(
          plugin,
          { url: ops.url(plugin, p), method: "GET", headers: headers2, throw: false },
          timeoutMs
        );
        if (res.status >= 400) {
          const err = new Error(`${p} -> HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        const ab = res.arrayBuffer;
        const bytes = new Uint8Array(ab);
        if (res.status === 200) {
          if (bytes.byteLength >= total && offset === 0) {
            out.set(bytes.subarray(0, total), 0);
            offset = total;
            (_d = opts.onProgress) == null ? void 0 : _d.call(opts, total, total);
            return out.buffer;
          }
          if (bytes.byteLength === total) {
            out.set(bytes.subarray(offset, end + 1), offset);
            offset += expect;
            (_e = opts.onProgress) == null ? void 0 : _e.call(opts, offset, total);
            done = true;
            break;
          }
          throw new Error(`\u5206\u5757\u4E0B\u8F7D\u54CD\u5E94\u5F02\u5E38\uFF08HTTP 200\uFF0C${bytes.byteLength}/${total}\uFF09`);
        }
        if (bytes.byteLength < expect) {
          throw new Error(`\u5206\u5757\u4E0B\u8F7D\u4E0D\u5B8C\u6574\uFF08${offset}/${total}\uFF09`);
        }
        out.set(bytes.subarray(0, expect), offset);
        offset += expect;
        (_f = opts.onProgress) == null ? void 0 : _f.call(opts, offset, total);
        done = true;
        break;
      } catch (e) {
        lastErr = e;
        const msg = String((_g = e == null ? void 0 : e.message) != null ? _g : e);
        if (msg === SUPERSEDED) throw e;
        if (plugin.unloaded || ((_h = opts.shouldStop) == null ? void 0 : _h.call(opts))) throw new Error(SUPERSEDED);
        const st = Number((_i = e == null ? void 0 : e.status) != null ? _i : 0);
        if (st && st < 500 && st !== 429) throw e;
        if (attempt < 3) await sleep(500 * attempt);
      }
    }
    if (!done) throw lastErr != null ? lastErr : new Error(`\u5206\u5757\u4E0B\u8F7D\u5931\u8D25\uFF08${offset}/${total}\uFF09`);
  }
  return out.buffer;
}
async function getBin(plugin, p, timeoutMs = 12e4, opts = {}) {
  var _a;
  const size = Math.max(0, Math.floor(Number((_a = opts.size) != null ? _a : 0) || 0));
  if (size > BIN_CHUNK) return getBinChunked(plugin, p, opts, size);
  const wait = Math.max(timeoutMs || 0, size > 0 ? binTimeoutFor(size) : 12e4);
  return ops.withRetry(plugin, async () => {
    var _a2;
    const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, wait);
    if (res.status >= 400) {
      const err = new Error(`${p} -> HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const ab = res.arrayBuffer;
    (_a2 = opts.onProgress) == null ? void 0 : _a2.call(opts, ab.byteLength, size || ab.byteLength);
    return ab;
  });
}
async function getText(plugin, p, timeoutMs = 6e4) {
  return ops.withRetry(plugin, async () => {
    var _a;
    const res = await ops.req(plugin, { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false }, timeoutMs);
    if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
    return String((_a = res.text) != null ? _a : "");
  });
}
async function withRetry(plugin, fn) {
  var _a, _b, _c, _d;
  let last = null;
  for (let i = 0; i < 3; i++) {
    if (plugin.unloaded) throw new Error(SUPERSEDED);
    try {
      return await fn();
    } catch (e) {
      last = e;
      const raw = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
      if (raw === SUPERSEDED || plugin.unloaded) throw e;
      const m = /HTTP (\d{3})/.exec(raw);
      const code = m ? Number(m[1]) : 0;
      if (code === 429) {
        const h = (_b = e == null ? void 0 : e.headers) != null ? _b : {};
        const ra = Number((_d = (_c = h["retry-after"]) != null ? _c : h["Retry-After"]) != null ? _d : 0);
        if (i < 2) {
          await sleep(Math.min(3e4, ra > 0 ? ra * 1e3 : 5e3 * (i + 1)));
          if (plugin.unloaded) throw new Error(SUPERSEDED);
          continue;
        }
      }
      if (code && code < 500 && code !== 429) throw e;
      if (i < 2) {
        await sleep(500 * (i + 1));
        if (plugin.unloaded) throw new Error(SUPERSEDED);
      }
    }
  }
  throw last;
}
async function post(plugin, p, payload, timeoutMs = 12e4, extraHeaders = {}) {
  return ops.withRetry(plugin, async () => {
    var _a, _b;
    const res = await ops.req(
      plugin,
      {
        url: ops.url(plugin, p),
        method: "POST",
        headers: { ...ops.headers(plugin), ...extraHeaders },
        contentType: "application/json",
        body: JSON.stringify(payload),
        throw: false
      },
      timeoutMs
    );
    if (res.status >= 400) {
      const err = new Error(`${p} -> HTTP ${res.status} ${(_a = res.text) != null ? _a : ""}`);
      err.status = res.status;
      err.json = res.json;
      err.text = res.text;
      err.headers = (_b = res.headers) != null ? _b : {};
      throw err;
    }
    return res.json;
  });
}
async function getJsonOnce(plugin, p, timeoutMs) {
  try {
    const res = await ops.req(
      plugin,
      { url: ops.url(plugin, p), method: "GET", headers: ops.headersFor(plugin, p), throw: false },
      timeoutMs
    );
    if (res.status >= 400) return null;
    return res.json;
  } catch (e) {
    return null;
  }
}

// src/plugin/bind-ops.ts
var bound = false;
function bindOps() {
  if (bound) return;
  bound = true;
  Object.assign(
    impl,
    conflict_exports,
    delete_ops_exports,
    errors_exports,
    events_exports,
    list_exports,
    network_exports,
    persist_exports,
    pull_exports,
    push_exports,
    schedule_exports,
    status_exports,
    tokens_exports,
    update_exports
  );
}
bindOps();

// src/plugin/state.ts
function createIndexState() {
  return { files: {}, folders: {}, logs: [] };
}
function createQueueState() {
  return {
    dirty: /* @__PURE__ */ new Set(),
    dirtyDeleted: /* @__PURE__ */ new Set(),
    folderDirty: /* @__PURE__ */ new Set(),
    pendingInferredDeletes: /* @__PURE__ */ new Set(),
    heldLocal: /* @__PURE__ */ new Set(),
    renames: [],
    remoteDeletedDirs: /* @__PURE__ */ new Set(),
    bulkDeleteConfirmed: false,
    persistTimer: null,
    chain: Promise.resolve()
  };
}
function createPersistState() {
  return { timer: null, chain: Promise.resolve() };
}
function createConflictState() {
  return { records: [], noticeAt: {}, noticeCount: 0 };
}
function createRunState() {
  return {
    syncing: false,
    token: 0,
    cancelRequested: false,
    currentToken: 0,
    cancelToken: 0,
    pendingSync: false,
    pendingManual: false,
    pendingQuiet: true,
    pendingTrigger: "",
    pendingTimer: null,
    pullSkipped: 0,
    pullFailed: /* @__PURE__ */ new Set(),
    deferred: /* @__PURE__ */ new Map(),
    skippedEntries: [],
    issues: { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] },
    stats: {
      push: 0,
      pull: 0,
      del: 0,
      conflict: 0,
      moved: 0,
      dirs: 0,
      failed: 0,
      skipped: 0,
      kept: 0,
      hashCalls: 0,
      hashedBytes: 0,
      sweepMs: 0,
      manifestEntries: 0,
      trigger: "",
      mode: ""
    },
    progress: { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 },
    fileProgress: /* @__PURE__ */ new Map(),
    transferBytes: 0,
    backgroundPaused: false
  };
}
function createScheduleState() {
  return {
    timer: null,
    watchStopped: true,
    watchGen: 0,
    watchTimer: null,
    watchFailures: 0,
    watchDegraded: false,
    retryTimer: null,
    failCount: 0,
    lastTick: Date.now(),
    editTimer: null,
    baselineOrphansPending: false,
    lastFullManifestLive: /* @__PURE__ */ new Set(),
    pendingFullReconcile: false,
    lastFullReconcile: 0,
    lastFullAttempt: 0,
    lastFullFailAt: 0,
    fullFailStreak: 0,
    fullBackoffMs: 0,
    lastKnownServerRev: 0,
    schedulerVersion: 0,
    fullRescan: false,
    lastLocalScanAt: 0,
    readOnlyGate: "",
    vaultEpoch: "",
    pendingEpoch: "",
    pathStatusMissing: false
  };
}
function createStatusState() {
  return {
    statusEl: null,
    ribbonEl: null,
    lastPaint: 0,
    progressNotice: null,
    progressTextEl: null,
    explorerStatusEl: null,
    explorerStatusObserver: null,
    speedSamples: [],
    lastSpeedBps: null,
    lastStatusText: "",
    explorerProgressParts: null
  };
}
function createGuardState() {
  return {
    suppressUntil: 0,
    remoteWriteUntil: /* @__PURE__ */ new Map(),
    remoteDeleteUntil: /* @__PURE__ */ new Map()
  };
}
function createFailureState() {
  return {
    failedPaths: /* @__PURE__ */ new Set(),
    folderNeedChildrenNotified: /* @__PURE__ */ new Set()
  };
}
function createSyncListState() {
  return {
    listeners: /* @__PURE__ */ new Set(),
    notifyTimer: null,
    failedReasons: {},
    remoteEntries: [],
    pullEntries: [],
    pendingSnapshot: [],
    hideUnverifiedDirty: false,
    remoteCheckedAt: 0,
    remoteError: "",
    remoteLoading: false,
    leftSidebarWasOpen: true,
    leafRestoreTimer: null
  };
}
function createUpdateState() {
  return {
    latestRemote: { version: "", checkedAt: 0 },
    remoteNotes: [],
    busy: false,
    userClicked: false,
    lastCheckAt: 0,
    diskVersion: ""
  };
}

// src/cloud-merge-sync.ts
var CloudMergeSync = class extends import_obsidian27.Plugin {
  constructor() {
    super(...arguments);
    /** 1.1.9：插件卸载/热更新后置 true，阻止旧实例的同步循环继续下载、刷新 DOM 或重新挂重试定时器 */
    this.unloaded = false;
    this.settings = { ...DEFAULTS };
    this.index = createIndexState();
    this.queue = createQueueState();
    this.persistState = createPersistState();
    this.conflict = createConflictState();
    this.run = createRunState();
    this.sched = createScheduleState();
    this.status = createStatusState();
    this.guards = createGuardState();
    this.failures = createFailureState();
    this.list = createSyncListState();
    this.updates = createUpdateState();
  }
  async onload() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    this.unloaded = false;
    let data = (_a = await this.loadData()) != null ? _a : {};
    data = await this.recoverDataJson(data);
    this.settings = { ...DEFAULTS, ...(_b = data.settings) != null ? _b : {} };
    this.index.files = (_c = data.files) != null ? _c : {};
    this.conflict.records = (_d = data.conflicts) != null ? _d : [];
    this.index.logs = (_e = data.logs) != null ? _e : [];
    this.index.folders = (_f = data.folders) != null ? _f : {};
    this.queue.dirtyDeleted = new Set(
      ((_g = data.dirtyDeleted) != null ? _g : []).map((x) => {
        var _a2;
        return typeof x === "string" ? x : String((_a2 = x == null ? void 0 : x.path) != null ? _a2 : "");
      }).filter(Boolean)
    );
    this.queue.renames = Array.isArray(data.renames) ? data.renames : [];
    this.run.deferred = new Map(
      (Array.isArray(data.pendingPull) ? data.pendingPull : []).map((e) => [e.path, e])
    );
    await this.loadQueue();
    let needPersist = false;
    if (!this.settings.deviceId) {
      this.settings.deviceId = makeDeviceId();
      needPersist = true;
    }
    const runVersion = this.manifest.version;
    if (this.settings.lastRunVersion !== runVersion) {
      this.settings.lastRunVersion = runVersion;
      this.sched.fullRescan = true;
      this.sched.pendingFullReconcile = true;
      void this.persistQueue();
      needPersist = true;
    }
    if (needPersist) void this.persist();
    void this.readDiskVersion();
    this.status.statusEl = this.addStatusBarItem();
    this.setStatus(this.settings.paused ? "\u4E91\u540C\u6B65 \xB7 \u5DF2\u6682\u505C" : "\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
    try {
      (_i = (_h = this.status.statusEl) == null ? void 0 : _h.addClass) == null ? void 0 : _i.call(_h, "cms-status-clickable");
      (_k = (_j = this.status.statusEl) == null ? void 0 : _j.setAttribute) == null ? void 0 : _k.call(_j, "title", "\u70B9\u51FB\u5C55\u5F00 / \u6536\u8D77\u540C\u6B65\u5217\u8868");
      if (this.status.statusEl) this.registerDomEvent(this.status.statusEl, "click", () => void this.toggleSyncListPanel());
    } catch (e) {
    }
    this.registerView(SYNC_LIST_VIEW_TYPE, (leaf) => new SyncListView(leaf, this));
    this.registerRibbon();
    this.registerCommands();
    try {
      this.registerEvent(
        this.app.workspace.on("file-menu", (menu, file) => {
          const p = file == null ? void 0 : file.path;
          if (!p) return;
          const list = this.getExcludeList();
          const covered = list.some((x) => p === x || p.startsWith(x + "/"));
          menu.addItem(
            (item) => item.setTitle(covered ? "\u4E91\u540C\u6B65\uFF1A\u6062\u590D\u540C\u6B65" : "\u4E91\u540C\u6B65\uFF1A\u4E0D\u540C\u6B65\u8FD9\u4E2A").setIcon(covered ? "refresh-cw" : "eye-off").onClick(async () => {
              if (covered) {
                await this.setExcludeList(list.filter((x) => !(p === x || p.startsWith(x + "/"))));
                new import_obsidian27.Notice(`\u300C${p}\u300D\u5DF2\u6062\u590D\u540C\u6B65`);
              } else {
                await this.setExcludeList([...list, p]);
                new import_obsidian27.Notice(`\u300C${p}\u300D\u5DF2\u6392\u9664\uFF0C\u4E0D\u518D\u4E0A\u4F20\u4E0B\u8F7D`);
              }
            })
          );
        })
      );
    } catch (e) {
    }
    this.attachSearchAction();
    this.attachExplorerStatus();
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        this.attachSearchAction();
        scheduleEnsureSyncListLeaf(this);
        this.attachExplorerStatus();
      })
    );
    try {
      this.registerEvent(
        this.app.workspace.on("active-leaf-change", () => {
          scheduleEnsureSyncListLeaf(this);
          this.attachExplorerStatus();
        })
      );
    } catch (e) {
    }
    this.addSettingTab(new SyncSettingTab(this.app, this));
    if (typeof window !== "undefined") {
      this.registerDomEvent(window, "focus", () => this.resumeFromBackground());
      this.registerDomEvent(window, "online", () => {
        if (this.settings.autoRetry && !this.run.syncing)
          void this.sync(false, this.settings.schedulerMode !== "legacy", true, "online");
      });
      this.registerDomEvent(window, "beforeunload", () => {
        void this.flushQueue();
      });
    }
    if (typeof document !== "undefined") {
      this.registerDomEvent(document, "visibilitychange", () => {
        if (document.hidden) {
          if (this.run.syncing) {
            this.run.backgroundPaused = true;
            this.setStatus("\u4E91\u540C\u6B65 \xB7 \u540E\u53F0\u5DF2\u6682\u505C");
          }
          void this.flushQueue();
        } else this.resumeFromBackground();
      });
    }
    try {
      this.registerEvent(this.app.workspace.on("resumed", () => this.resumeFromBackground()));
    } catch (e) {
    }
    this.registerVaultEvents();
    try {
      this.registerEvent(
        this.app.workspace.on("file-open", (f) => {
          if (f instanceof import_obsidian27.TFile) void this.checkOpenFileConflict(f);
        })
      );
    } catch (e) {
    }
    this.app.workspace.onLayoutReady(() => {
      ensureSyncListLeaf(this);
      void (async () => {
        await this.ensureConnectionState();
        await this.localReconcile("startup");
        if (this.settings.serverUrl) void this.sync(false, false, false, "load");
      })();
      this.attachSearchAction();
      this.attachExplorerStatus();
      this.restartTimer();
      this.startWatch();
      globalThis.setTimeout(() => void this.checkUpdate(true), 1e4);
      this.registerInterval(globalThis.setInterval(() => void this.checkUpdate(true), 6 * 3600 * 1e3));
    });
  }
  registerRibbon() {
    this.status.ribbonEl = this.addRibbonIcon("refresh-cw", "\u4E91\u540C\u6B65\uFF1A\u5C55\u5F00 / \u6536\u8D77\u540C\u6B65\u5217\u8868", () => {
      void this.toggleSyncListPanel();
    });
    this.refreshConflictBadge();
  }
  registerCommands() {
    this.addCommand({
      id: "cloud-merge-sync-list",
      name: "\u5C55\u5F00 / \u6536\u8D77\u540C\u6B65\u5217\u8868",
      callback: () => void this.toggleSyncListPanel()
    });
    this.addCommand({
      id: "cloud-merge-sync-now",
      name: "\u7ACB\u5373\u540C\u6B65\uFF08\u589E\u91CF\uFF09",
      callback: () => this.sync(false, true, false, "manual")
    });
    this.addCommand({
      id: "cloud-merge-full-reconcile",
      name: "\u5168\u91CF\u5BF9\u8D26\uFF08\u626B\u63CF\u6574\u4E2A\u4ED3\u5E93\uFF09",
      callback: () => this.sync(true, false, false, "manual-full")
    });
    this.addCommand({
      id: "cloud-merge-confirm-baseline",
      name: "\u786E\u8BA4\u5E76\u91CD\u5EFA\u540C\u6B65\u57FA\u7EBF\uFF08\u670D\u52A1\u5668\u56DE\u6EDA/\u6362\u5E93\u4FDD\u62A4\uFF09",
      callback: () => void this.confirmRebuildBaseline()
    });
    this.addCommand({
      id: "cloud-merge-file-history",
      name: "\u67E5\u770B\u5F53\u524D\u6587\u4EF6\u7684\u5386\u53F2\u7248\u672C",
      checkCallback: (checking) => {
        const f = this.app.workspace.getActiveFile();
        if (!f) return false;
        if (!checking) this.showHistory(f);
        return true;
      }
    });
    this.addCommand({
      id: "cloud-merge-show-log",
      name: "\u67E5\u770B\u540C\u6B65\u65E5\u5FD7",
      callback: () => this.showLog()
    });
    this.addCommand({
      id: "cloud-merge-failed-files",
      name: "\u67E5\u770B\u540C\u6B65\u5931\u8D25\u7684\u6587\u4EF6",
      callback: () => this.showFailedFiles()
    });
    this.addCommand({
      id: "cloud-merge-conflicts",
      name: "\u67E5\u770B\u672A\u5904\u7406\u7684\u51B2\u7A81\uFF08\u5E76\u6392\u5BF9\u6BD4\uFF09",
      callback: () => this.showConflicts()
    });
    this.addCommand({
      id: "cloud-merge-resolve",
      name: "\u89E3\u51B3\u5F53\u524D\u6587\u4EF6\u7684\u51B2\u7A81",
      checkCallback: (checking) => {
        const f = this.app.workspace.getActiveFile();
        if (!f) return false;
        if (!checking) void this.openConflictResolver(f);
        return true;
      }
    });
    this.addCommand({
      id: "cloud-merge-deleted",
      name: "\u6700\u8FD1\u5220\u9664\u7684\u6587\u4EF6\uFF08\u53EF\u6062\u590D\uFF09",
      callback: () => void this.showDeleted()
    });
    this.addCommand({
      id: "cloud-merge-pause",
      name: "\u6682\u505C / \u7EE7\u7EED\u81EA\u52A8\u540C\u6B65",
      callback: async () => {
        this.settings.paused = !this.settings.paused;
        await this.persist();
        this.setStatus(this.settings.paused ? "\u4E91\u540C\u6B65 \xB7 \u5DF2\u6682\u505C" : "\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
        new import_obsidian27.Notice(this.settings.paused ? "\u5DF2\u6682\u505C\u81EA\u52A8\u540C\u6B65\uFF1B\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528" : "\u5DF2\u6062\u590D\u81EA\u52A8\u540C\u6B65");
        this.startWatch();
        this.restartTimer();
      }
    });
    this.addCommand({
      id: "cloud-merge-sync-status",
      name: "\u67E5\u770B\u540C\u6B65\u72B6\u6001",
      callback: () => {
        const n = Object.keys(this.index.files).length;
        new import_obsidian27.Notice(
          `rev=${this.settings.lastRev}\uFF5C\u8DDF\u8E2A ${n} \u4E2A\u6587\u4EF6\uFF5C\u4E0A\u6B21\u540C\u6B65 ${this.settings.lastSync ? new Date(this.settings.lastSync).toLocaleString() : "\u4ECE\u672A"}`
        );
      }
    });
    this.addCommand({
      id: "cloud-merge-check-update",
      name: "\u68C0\u67E5\u63D2\u4EF6\u66F4\u65B0",
      callback: () => void this.checkUpdate(false, true)
    });
    this.addCommand({
      id: "cloud-merge-search-notes",
      name: "\u641C\u7D22\u7B14\u8BB0",
      callback: () => new NoteSearchModal(this).open()
    });
  }
  /** 给每个笔记视图的操作栏挂一个放大镜；编辑页和阅读页都有 */
  attachSearchAction() {
    var _a, _b, _c;
    const workspace = this.app.workspace;
    const leaves = (_b = (_a = workspace == null ? void 0 : workspace.getLeavesOfType) == null ? void 0 : _a.call(workspace, "markdown")) != null ? _b : [];
    for (const leaf of leaves) {
      const view = leaf == null ? void 0 : leaf.view;
      if (!view || view._cmsSearchAction) continue;
      try {
        const icon = (_c = view.addAction) == null ? void 0 : _c.call(view, "search", "\u641C\u7D22\u7B14\u8BB0", () => new NoteSearchModal(this).open());
        view._cmsSearchAction = true;
        view._cmsSearchActionEl = icon != null ? icon : null;
      } catch (e) {
      }
    }
  }
  async onunload() {
    var _a, _b, _c, _d, _e, _f, _g;
    this.unloaded = true;
    this.run.cancelRequested = true;
    this.run.token++;
    this.run.currentToken = this.run.token;
    this.run.syncing = false;
    this.run.fileProgress.clear();
    this.clearRetry();
    if (this.run.pendingTimer !== null) {
      globalThis.clearTimeout(this.run.pendingTimer);
      this.run.pendingTimer = null;
    }
    try {
      const leaves = (_c = (_b = (_a = this.app.workspace).getLeavesOfType) == null ? void 0 : _b.call(_a, "markdown")) != null ? _c : [];
      for (const leaf of leaves) {
        const view = leaf == null ? void 0 : leaf.view;
        try {
          (_e = (_d = view == null ? void 0 : view._cmsSearchActionEl) == null ? void 0 : _d.remove) == null ? void 0 : _e.call(_d);
        } catch (e) {
        }
        if (view) {
          delete view._cmsSearchAction;
          delete view._cmsSearchActionEl;
        }
      }
    } catch (e) {
    }
    try {
      if (typeof document !== "undefined") document.body.classList.remove("cms-settings-open");
    } catch (e) {
    }
    this.stopTimer();
    this.stopWatch();
    this.clearRetry();
    if (this.sched.editTimer !== null) {
      globalThis.clearTimeout(this.sched.editTimer);
      this.sched.editTimer = null;
    }
    if (this.run.pendingTimer !== null) {
      globalThis.clearTimeout(this.run.pendingTimer);
      this.run.pendingTimer = null;
    }
    if (this.persistState.timer !== null) {
      globalThis.clearTimeout(this.persistState.timer);
      this.persistState.timer = null;
    }
    if (this.queue.persistTimer !== null) {
      globalThis.clearTimeout(this.queue.persistTimer);
      this.queue.persistTimer = null;
    }
    this.status.progressNotice = null;
    this.detachExplorerStatus();
    if (this.list.notifyTimer !== null) {
      globalThis.clearTimeout(this.list.notifyTimer);
      this.list.notifyTimer = null;
    }
    if (this.list.leafRestoreTimer !== null) {
      globalThis.clearTimeout(this.list.leafRestoreTimer);
      this.list.leafRestoreTimer = null;
    }
    try {
      (_g = (_f = this.app.workspace).detachLeavesOfType) == null ? void 0 : _g.call(_f, SYNC_LIST_VIEW_TYPE);
    } catch (e) {
    }
    try {
      await this.persist();
      await this.flushQueue();
    } catch (e) {
    }
  }
  /** 监听仓库改动：停笔 4 秒后只把改动过的文件推上去 */
  registerVaultEvents() {
    return registerVaultEvents(this);
  }
  /**
   * 启动/resume 本地对账（A3/A12）：补回关闭期间的外部改动、校验队列。
   * 只补记 dirty，不做删除推断；离线可执行；哈希确认带 3 秒/200 文件预算（C5）。
   */
  async localReconcile(mode) {
    return localReconcile(this, mode);
  }
  /* -------------------------- 定时器 -------------------------- */
  restartTimer() {
    return restartTimer(this);
  }
  stopTimer() {
    return stopTimer(this);
  }
  /**
   * 长轮询监听：服务端最多挂 25 秒，有变化立刻返回。
   * 比 WebSocket 简单，requestUrl 和手机端都能用；失败就退回定时同步。
   */
  startWatch() {
    return startWatch(this);
  }
  stopWatch() {
    return stopWatch(this);
  }
  /* --------------------------- 同步 --------------------------- */
  setStatus(text, opts) {
    return setStatus(this, text, opts);
  }
  /**
   * 挂到 .workspace-drawer-header-info（手机左侧抽屉文件数那一行）。
   * 桌面没有这个节点时静默跳过；抽屉重建后靠 MutationObserver / layout-change 补回。
   */
  scheduleSyncListLeafRestore() {
    scheduleEnsureSyncListLeaf(this);
  }
  attachExplorerStatus() {
    return attachExplorerStatus(this);
  }
  detachExplorerStatus() {
    return detachExplorerStatus(this);
  }
  /** 取消当前轮：推进 runToken，让所有循环在下一个检查点退出 */
  cancelSync() {
    return cancelSync(this);
  }
  refreshConflictBadge() {
    return refreshConflictBadge(this);
  }
  connectionKey() {
    return connectionKey(this);
  }
  /**
   * 服务器或仓库 ID 变了必须重置游标和本地索引：
   * 旧 lastRev 拉到新库会跳过全部历史，旧 files 索引还会把新库文件误判成删除。
   * 只在 sync 开头做一次，避免设置页每敲一个字符就清一次索引。
   */
  async ensureConnectionState() {
    return ensureConnectionState(this);
  }
  /** 用户确认后重建基线：采纳新 epoch、游标归零、跑一次全量（保留 files 索引，同 hash 不重下） */
  async confirmRebuildBaseline() {
    return confirmRebuildBaseline(this);
  }
  /** 同步中再来一轮：记下 quiet/trigger，补跑时沿用（D9） */
  enqueueSync(manual, quiet, trigger) {
    return enqueueSync(this, manual, quiet, trigger);
  }
  /** 设置页用：当前闸门原因 */
  gateReason() {
    return gateReason(this);
  }
  async sync(manual, incremental = false, quiet = false, trigger = "") {
    return sync(this, manual, incremental, quiet, trigger);
  }
  /* ---------------------- 断线自动续传 ---------------------- */
  clearRetry() {
    return clearRetry(this);
  }
  /** 从后台回来时，判断上次是不是“假死”，是就强行解锁；然后先本地对账再增量（A12/C5） */
  resumeFromBackground() {
    return resumeFromBackground(this);
  }
  /* ------------------------ 自动热更新 ------------------------ */
  /** 正在跑的代码版本（热更新写盘后重启前，这个版本不会变） */
  runningVersion() {
    return runningVersion(this);
  }
  /** 磁盘上已安装的版本：热更新后会比 runningVersion 新，提示“重启生效” */
  installedVersion() {
    return installedVersion(this);
  }
  /** 兼容旧调用：更新基线看的是磁盘版本，不是正在跑的版本 */
  currentVersion() {
    return currentVersion(this);
  }
  /** 插件自己所在的目录。manifest.dir 可能是空的，这时按 configDir 推一个，绝不写到别处 */
  pluginDir() {
    return pluginDir(this);
  }
  /** 热更新会改写 manifest.json，但 Obsidian 不会刷新内存里的 manifest，这里补一刀 */
  async readDiskVersion() {
    return readDiskVersion(this);
  }
  /** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
  updateMode() {
    return updateMode(this);
  }
  /** 从服务器或 GitHub 拿新版本。manual=true 表示用户主动点了「检查更新」 */
  async checkUpdate(silent, manual = false) {
    return checkUpdate(this, silent, manual);
  }
  /** 合并内置说明与服务器给的最新说明 */
  changelogEntries() {
    return changelogEntries(this);
  }
  getExcludeList() {
    return getExcludeList(this);
  }
  async setExcludeList(list) {
    return setExcludeList(this, list);
  }
  /* ---------------------- 调度队列持久化（D4） ---------------------- */
  queuePath() {
    return queuePath(this);
  }
  /** 读 sync-queue.json；缺失/损坏时用空队列重建，并强制一次全量补回旧版未落盘的 dirty */
  async loadQueue() {
    return loadQueue(this);
  }
  /** 原子写队列：完整 tmp + 替换 dest（目标已存在也能成功）；串行化避免并发互相覆盖 */
  persistQueue() {
    return persistQueue(this);
  }
  async flushQueue() {
    return flushQueue(this);
  }
  dataPath() {
    return dataPath(this);
  }
  /**
   * 启动时若 data.json.tmp（或 bak）是更新的合法快照则用它恢复，
   * 与 loadQueue 同策略；回写 dest 以免 Obsidian 下次 saveData 盖回旧内容。
   */
  async recoverDataJson(fromLoad) {
    return recoverDataJson(this, fromLoad);
  }
  async persist() {
    return persist(this);
  }
  /* ------------------------ 版本历史 ------------------------ */
  async showHistory(file) {
    return showHistory(this, file);
  }
  async loadDiff(fromHash, toHash) {
    return loadDiff(this, fromHash, toHash);
  }
  async restoreVersion(path, hash, conflictPath = "") {
    return restoreVersion(this, path, hash, conflictPath);
  }
  async restoreFolder(path) {
    return restoreFolder(this, path);
  }
  showConflicts() {
    return showConflicts(this);
  }
  /**
   * 删除一条冲突副本：先删服务端（带用户明确的批量删除确认头），再删本地。
   * base 不对时服务端会回 conflict + 当前 hash，用新 hash 重试一次，避免先拉整份清单。
   */
  async deleteConflictCopy(rec, removeRecord = true) {
    return deleteConflictCopy(this, rec, removeRecord);
  }
  /**
   * “清除全部冲突记录”不能只清数组：
   * 先归档完全重复的副本，再移除已经找不到副本文件的记录；
   * 内容不同的副本保留记录，交给用户逐条决定。
   */
  async clearConflictRecords() {
    return clearConflictRecords(this);
  }
  /** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
  /**
   * 只归档“内容和主文件完全相同”的冲突副本。
   * 旧实现见到 (conflict …) 就删，内容不同的副本也会被丢；这里必须先比哈希。
   */
  async archiveConflictCopies() {
    return archiveConflictCopies(this);
  }
  async fetchBlob(hash) {
    return fetchBlob(this, hash);
  }
  showLog() {
    return showLog(this);
  }
  showFailedFiles() {
    return showFailedFiles(this);
  }
  async listDeleted() {
    return listDeleted(this);
  }
  async showDeleted() {
    return showDeleted(this);
  }
  async openConflictResolver(file, conflictPath = "") {
    return openConflictResolver(this, file, conflictPath);
  }
  /** 打开冲突文件时提醒一次：带标记的旧稿，或“主文件干净 + 本地稿在副本里”的新冲突 */
  async checkOpenFileConflict(file) {
    return checkOpenFileConflict(this, file);
  }
  /* ------------------------ 设备令牌 ------------------------ */
  async listDevices() {
    return listDevices(this);
  }
  async listTokens() {
    return listTokens(this);
  }
  async createToken(name) {
    return createToken(this, name);
  }
  /** 新服务端按短 ID 精确吊销；只传名字时退回按名字（兼容旧调用） */
  async revokeToken(idOrName, name) {
    return revokeToken(this, idOrName, name);
  }
  showTokens() {
    return showTokens(this);
  }
  /** 设置页「测试连接」：直接打 /v1/health，返回一句人话 */
  async testConnection() {
    return testConnection(this);
  }
  /** 服务器地址 / 令牌改了：清掉失败缓存和停止状态，重启长轮询 */
  refreshConnectionSettings() {
    return refreshConnectionSettings(this);
  }
  /* ---------------------- 同步列表（1.1.0） ---------------------- */
  onSyncListChanged(cb) {
    return onSyncListChanged(this, cb);
  }
  getPendingSyncItems(query = "") {
    return getPendingSyncItems(this, query);
  }
  getSyncedSyncItems(query = "", offset = 0, limit = 100) {
    return getSyncedSyncItems(this, query, offset, limit);
  }
  getSyncListMeta() {
    return getSyncListMeta(this);
  }
  async refreshRemotePending(force = false) {
    return refreshRemotePending(this, force);
  }
  openSyncListFile(path) {
    return openSyncListFile(this, path);
  }
  syncListPanelVisible() {
    return syncListPanelVisible(this);
  }
  async openSyncListPanel() {
    return openSyncListPanel(this);
  }
  async closeSyncListPanel() {
    return closeSyncListPanel(this);
  }
  async toggleSyncListPanel() {
    return toggleSyncListPanel(this);
  }
};

// src/main.ts
var main_default = CloudMergeSync;
