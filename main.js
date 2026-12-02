var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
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
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  ChangelogModal: () => ChangelogModal,
  ConflictCompareModal: () => ConflictCompareModal,
  ConflictListModal: () => ConflictListModal,
  DeviceTokenModal: () => DeviceTokenModal,
  default: () => CloudMergeSync
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/changelog.ts
var CHANGELOG = [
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

// src/main.ts
var DEFAULTS = {
  serverUrl: "",
  token: "",
  vaultId: "main",
  deviceName: "device",
  autoSyncMinutes: 5,
  syncOnFocus: true,
  autoRetry: true,
  autoUpdate: true,
  updateMode: "auto",
  installedVersion: "",
  excluded: ".obsidian, .trash, node_modules",
  lastRev: 0,
  lastSync: 0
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
var BIG_THRESHOLD = 4 * 1024 * 1024;
var CHUNK_SIZE = 1024 * 1024;
var SUPERSEDED = "__superseded__";
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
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
var _CloudMergeSync = class _CloudMergeSync extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    __publicField(this, "settings", { ...DEFAULTS });
    __publicField(this, "files", {});
    __publicField(this, "conflicts", []);
    __publicField(this, "syncing", false);
    /** 每次同步自增；老的一轮发现变了就自己退出，避免两轮同时改文件 */
    __publicField(this, "runToken", 0);
    /** 服务器上的最新版本，设置页和更新日志用 */
    __publicField(this, "latestRemote", { version: "", checkedAt: 0 });
    /** 服务器给的新版本说明，用于本地还没有这版时显示改了什么 */
    __publicField(this, "remoteNotes", []);
    __publicField(this, "statusEl", null);
    __publicField(this, "logs", []);
    /* -------------------------- 定时器 -------------------------- */
    __publicField(this, "timer", null);
    /** 最近一次有网络活动的时刻：判活用，iOS 挂起后靠它识别“假死” */
    __publicField(this, "lastTick", Date.now());
    /* --------------------------- 同步 --------------------------- */
    __publicField(this, "stats", { push: 0, pull: 0, del: 0, conflict: 0, moved: 0 });
    /** 当前同步进度：阶段、已完成/总数、已完成字节/总字节 */
    __publicField(this, "progress", { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 });
    __publicField(this, "lastPaint", 0);
    __publicField(this, "progressNotice", null);
    /* ---------------------- 断线自动续传 ---------------------- */
    __publicField(this, "retryTimer", null);
    __publicField(this, "failCount", 0);
    /* ------------------------ 自动热更新 ------------------------ */
    __publicField(this, "updateBusy", false);
    __publicField(this, "lastCheckAt", 0);
    /** 磁盘上 manifest.json 的版本。热更新后就地重载时，内存里的 manifest 还是旧的，只能自己读盘 */
    __publicField(this, "diskVersion", "");
    __publicField(this, "persistChain", Promise.resolve());
  }
  async onload() {
    var _a, _b, _c, _d;
    const data = (_a = await this.loadData()) != null ? _a : {};
    this.settings = { ...DEFAULTS, ...(_b = data.settings) != null ? _b : {} };
    this.files = (_c = data.files) != null ? _c : {};
    this.conflicts = (_d = data.conflicts) != null ? _d : [];
    void this.readDiskVersion();
    globalThis.setTimeout(() => {
      void this.disableDuplicateInstalls().then((n) => {
        if (n > 0) new import_obsidian.Notice(`\u5DF2\u505C\u7528 ${n} \u4EFD\u91CD\u590D\u5B89\u88C5\u7684\u540C\u540D\u63D2\u4EF6\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u5220\u9664\uFF0C\u91CD\u542F\u540E\u5217\u8868\u5C31\u5E72\u51C0\u4E86`, 1e4);
      });
    }, 4e3);
    this.statusEl = this.addStatusBarItem();
    this.setStatus("\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
    this.addRibbonIcon("refresh-cw", "\u4E91\u540C\u6B65\uFF1A\u7ACB\u5373\u540C\u6B65", () => this.sync(true));
    this.addCommand({
      id: "cloud-merge-sync-now",
      name: "\u7ACB\u5373\u540C\u6B65",
      callback: () => this.sync(true)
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
      id: "cloud-merge-conflicts",
      name: "\u67E5\u770B\u672A\u5904\u7406\u7684\u51B2\u7A81\uFF08\u5E76\u6392\u5BF9\u6BD4\uFF09",
      callback: () => this.showConflicts()
    });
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
                new import_obsidian.Notice(`\u300C${p}\u300D\u5DF2\u6062\u590D\u540C\u6B65`);
              } else {
                await this.setExcludeList([...list, p]);
                new import_obsidian.Notice(`\u300C${p}\u300D\u5DF2\u6392\u9664\uFF0C\u4E0D\u518D\u4E0A\u4F20\u4E0B\u8F7D`);
              }
            })
          );
        })
      );
    } catch (e) {
    }
    this.addCommand({
      id: "cloud-merge-sync-status",
      name: "\u67E5\u770B\u540C\u6B65\u72B6\u6001",
      callback: () => {
        const n = Object.keys(this.files).length;
        new import_obsidian.Notice(
          `rev=${this.settings.lastRev}\uFF5C\u8DDF\u8E2A ${n} \u4E2A\u6587\u4EF6\uFF5C\u4E0A\u6B21\u540C\u6B65 ${this.settings.lastSync ? new Date(this.settings.lastSync).toLocaleString() : "\u4ECE\u672A"}`
        );
      }
    });
    this.addCommand({
      id: "cloud-merge-check-update",
      name: "\u68C0\u67E5\u63D2\u4EF6\u66F4\u65B0",
      callback: () => void this.checkUpdate(false)
    });
    this.addCommand({
      id: "cloud-merge-dedupe",
      name: "\u6E05\u7406\u91CD\u590D\u5B89\u88C5\u7684\u63D2\u4EF6\u526F\u672C",
      callback: () => void this.openDuplicateCleanup()
    });
    this.addSettingTab(new SyncSettingTab(this.app, this));
    if (typeof window !== "undefined") {
      this.registerDomEvent(window, "focus", () => this.resumeFromBackground());
      this.registerDomEvent(window, "online", () => {
        if (this.settings.autoRetry && !this.syncing) void this.sync(false);
      });
    }
    if (typeof document !== "undefined") {
      this.registerDomEvent(document, "visibilitychange", () => {
        if (!document.hidden) this.resumeFromBackground();
      });
    }
    try {
      this.registerEvent(this.app.workspace.on("resumed", () => this.resumeFromBackground()));
    } catch (e) {
    }
    this.app.workspace.onLayoutReady(() => {
      if (this.settings.serverUrl) void this.sync(false);
      this.restartTimer();
      globalThis.setTimeout(() => void this.checkUpdate(true), 1e4);
      this.registerInterval(globalThis.setInterval(() => void this.checkUpdate(true), 6 * 3600 * 1e3));
    });
  }
  onunload() {
    this.stopTimer();
  }
  restartTimer() {
    this.stopTimer();
    const mins = Number(this.settings.autoSyncMinutes);
    if (!mins || mins <= 0) return;
    this.timer = globalThis.setInterval(() => {
      if (!this.syncing) void this.sync(false);
    }, mins * 60 * 1e3);
    this.registerInterval(this.timer);
  }
  stopTimer() {
    if (this.timer !== null) {
      globalThis.clearInterval(this.timer);
      this.timer = null;
    }
  }
  /* --------------------------- 请求 --------------------------- */
  url(p) {
    return this.settings.serverUrl.replace(/\/+$/, "") + p;
  }
  headers() {
    const h = {};
    if (this.settings.token) h["X-Sync-Token"] = this.settings.token;
    return h;
  }
  /**
   * 带超时的请求。iOS 切后台会把 JS 冻住，请求既不返回也不报错，
   * 没有超时的话 syncing 会永远卡在 true，回前台就再也不同步了。
   */
  async req(opt, timeoutMs) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = globalThis.setTimeout(() => reject(new Error("\u7F51\u7EDC\u8D85\u65F6\uFF08\u8FDE\u63A5\u88AB\u6302\u8D77\uFF09")), timeoutMs);
    });
    try {
      return await Promise.race([(0, import_obsidian.requestUrl)(opt), timeout]);
    } finally {
      globalThis.clearTimeout(timer);
      this.lastTick = Date.now();
    }
  }
  /** 网络抖动重试 3 次；4xx 是逻辑错误，重试没意义，直接抛 */
  async withRetry(fn) {
    var _a;
    let last = null;
    for (let i = 0; i < 3; i++) {
      try {
        return await fn();
      } catch (e) {
        last = e;
        const m = /HTTP (\d{3})/.exec(String((_a = e == null ? void 0 : e.message) != null ? _a : e));
        if (m && Number(m[1]) < 500) throw e;
        if (i < 2) await sleep(500 * (i + 1));
      }
    }
    throw last;
  }
  async post(p, payload, timeoutMs = 12e4) {
    return this.withRetry(async () => {
      var _a;
      const res = await this.req(
        {
          url: this.url(p),
          method: "POST",
          headers: this.headers(),
          contentType: "application/json",
          body: JSON.stringify(payload),
          throw: false
        },
        timeoutMs
      );
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status} ${(_a = res.text) != null ? _a : ""}`);
      return res.json;
    });
  }
  async getJson(p, timeoutMs = 3e4) {
    return this.withRetry(async () => {
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
      return res.json;
    });
  }
  async getBin(p, timeoutMs = 12e4) {
    return this.withRetry(async () => {
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
      return res.arrayBuffer;
    });
  }
  async getText(p, timeoutMs = 6e4) {
    return this.withRetry(async () => {
      var _a;
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headers(), throw: false }, timeoutMs);
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
      return String((_a = res.text) != null ? _a : "");
    });
  }
  fmtBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + "MB";
    if (n >= 1024) return Math.round(n / 1024) + "KB";
    return Math.max(0, Math.round(n)) + "B";
  }
  /** 「同步中 · 下载 已完成 1234 / 未完成 614 · 7.2MB/94.6MB」 */
  progressText() {
    const p = this.progress;
    if (!p.phase) return "";
    const label = p.phase === "push" ? "\u4E0A\u4F20" : "\u4E0B\u8F7D";
    const left = Math.max(0, p.total - p.done);
    return `\u540C\u6B65\u4E2D \xB7 ${label} \u5DF2\u5B8C\u6210 ${p.done} / \u672A\u5B8C\u6210 ${left} \xB7 ${this.fmtBytes(p.bytesDone)}/${this.fmtBytes(p.bytesTotal)}`;
  }
  /** 状态栏和手动同步的浮窗一起刷新，200ms 节流，避免刷屏拖慢同步 */
  paint(force = false) {
    var _a, _b, _c;
    if (!this.progress.phase) return;
    const now = Date.now();
    if (!force && now - this.lastPaint < 200) return;
    this.lastPaint = now;
    const text = this.progressText();
    this.setStatus("\u4E91\u540C\u6B65 \xB7 " + text);
    try {
      (_c = (_b = (_a = this.progressNotice) == null ? void 0 : _a.noticeEl) == null ? void 0 : _b.setText) == null ? void 0 : _c.call(_b, text);
    } catch (e) {
    }
  }
  setStatus(text) {
    var _a;
    try {
      (_a = this.statusEl) == null ? void 0 : _a.setText(text);
    } catch (e) {
    }
  }
  async sync(manual) {
    var _a;
    if (this.syncing) return;
    if (!this.settings.serverUrl) {
      if (manual) new import_obsidian.Notice("\u5148\u5230\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u586B\u670D\u52A1\u5668\u5730\u5740");
      return;
    }
    this.syncing = true;
    this.lastTick = Date.now();
    this.clearRetry();
    const token = ++this.runToken;
    this.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0 };
    this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
    this.setStatus("\u4E91\u540C\u6B65 \xB7 \u540C\u6B65\u4E2D\u2026");
    const notice = manual ? new import_obsidian.Notice("\u4E91\u540C\u6B65\u4E2D\u2026", 0) : null;
    this.progressNotice = manual ? notice : null;
    try {
      if (this.settings.lastRev === 0) {
        await this.pullChanges();
        await this.pushChanges();
      } else {
        await this.pushChanges();
        await this.pullChanges();
      }
      this.settings.lastSync = Date.now();
      await this.persist();
      this.failCount = 0;
      const s = this.stats;
      const msg = `\u4E0A\u4F20 ${s.push}\uFF5C\u4E0B\u8F7D ${s.pull}\uFF5C\u5220\u9664 ${s.del}` + (s.conflict ? `\uFF5C\u51B2\u7A81 ${s.conflict}` : "") + (s.moved ? `\uFF5C\u91CD\u547D\u540D ${s.moved}` : "");
      this.recordLog(true, msg);
      this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
      this.setStatus(
        s.conflict ? `\u4E91\u540C\u6B65 \xB7 \u51B2\u7A81 ${s.conflict}` : `\u4E91\u540C\u6B65 \xB7 ${(/* @__PURE__ */ new Date()).toLocaleTimeString().slice(0, 5)}`
      );
      if (manual || s.conflict || s.push + s.pull + s.del > 0) {
        new import_obsidian.Notice(msg, s.conflict ? 8e3 : 4e3);
      }
    } catch (e) {
      const msg = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
      if (msg === SUPERSEDED) return;
      console.error("[cloud-merge-sync]", e);
      try {
        await this.persist();
      } catch (e2) {
      }
      this.recordLog(false, msg);
      this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
      this.setStatus("\u4E91\u540C\u6B65 \xB7 \u5931\u8D25");
      const wait = this.nextRetryDelay(msg);
      if (wait > 0) {
        new import_obsidian.Notice(`\u540C\u6B65\u4E2D\u65AD\uFF1A${msg}\uFF1B${Math.round(wait / 1e3)} \u79D2\u540E\u81EA\u52A8\u7EED\u4F20`, 8e3);
      } else {
        new import_obsidian.Notice("\u540C\u6B65\u5931\u8D25\uFF1A" + msg, 1e4);
      }
    } finally {
      if (token === this.runToken) this.syncing = false;
      this.progressNotice = null;
      notice == null ? void 0 : notice.hide();
    }
  }
  clearRetry() {
    if (this.retryTimer !== null) {
      globalThis.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
  /** 返回重试等待毫秒数；0 表示不重试（配置错或已放弃） */
  nextRetryDelay(msg) {
    if (!this.settings.autoRetry) return 0;
    const m = /HTTP (\d{3})/.exec(msg);
    if (m && Number(m[1]) < 500) return 0;
    if (this.failCount >= 8) return 0;
    const delay = Math.min(3e4, 3e3 * Math.pow(2, this.failCount));
    this.failCount++;
    this.clearRetry();
    this.setStatus(`\u4E91\u540C\u6B65 \xB7 ${Math.round(delay / 1e3)} \u79D2\u540E\u91CD\u8BD5`);
    this.retryTimer = globalThis.setTimeout(() => {
      this.retryTimer = null;
      void this.sync(false);
    }, delay);
    return delay;
  }
  /** 从后台回来时，判断上次是不是“假死”，是就强行解锁 */
  resumeFromBackground() {
    if (this.syncing && Date.now() - this.lastTick > 9e4) {
      this.syncing = false;
      this.setStatus("\u4E91\u540C\u6B65 \xB7 \u8FDE\u63A5\u5DF2\u65AD\u5F00\uFF0C\u51C6\u5907\u7EED\u4F20");
    }
    if (this.retryTimer !== null) {
      this.clearRetry();
      if (!this.syncing) void this.sync(false);
      return;
    }
    if (this.settings.syncOnFocus && !this.syncing) void this.sync(false);
  }
  /** 当前真正生效的版本（磁盘比内存新就用磁盘的） */
  currentVersion() {
    return this.diskVersion && isNewerVersion(this.diskVersion, this.manifest.version) ? this.diskVersion : this.manifest.version;
  }
  /** 插件自己所在的目录。manifest.dir 可能是空的，这时按 configDir 推一个，绝不写到别处 */
  pluginDir() {
    const cfg = this.app.vault.configDir || ".obsidian";
    const id = this.manifest.id;
    const own = (this.manifest.dir || "").replace(/\/+$/, "");
    if (own && own.endsWith(`/plugins/${id}`)) return own;
    return `${cfg}/plugins/${id}`;
  }
  /** 热更新会改写 manifest.json，但 Obsidian 不会刷新内存里的 manifest，这里补一刀 */
  async readDiskVersion() {
    var _a;
    try {
      const raw = await this.app.vault.adapter.read(`${this.pluginDir()}/manifest.json`);
      const v = (_a = JSON.parse(raw)) == null ? void 0 : _a.version;
      if (typeof v === "string" && v) this.diskVersion = v;
    } catch (e) {
    }
    return this.currentVersion();
  }
  /**
   * 反复自动重载会在插件目录里留下同名副本，Obsidian 会把它们当成多个插件列出来。
   * 把多余副本的 manifest.json 改名停用（可逆，文件不动），返回处理了几个。
   * manifest.dir 在移动端可能是空的，这时按 configDir 推 plugins 目录，仍然能扫。
   */
  async disableDuplicateInstalls() {
    const own = (this.manifest.dir || "").replace(/\/+$/, "");
    if (!own) return 0;
    const adapter = this.app.vault.adapter;
    let n = 0;
    for (const d of await this.scanDuplicates()) {
      if (!d.sameId || d.self || d.disabled) continue;
      try {
        await adapter.rename(`${d.dir}/manifest.json`, `${d.dir}/manifest.json.disabled`);
        n++;
      } catch (e) {
      }
    }
    return n;
  }
  /** 插件目录的父目录 .../plugins */
  pluginsRoot() {
    const own = (this.manifest.dir || "").replace(/\/+$/, "");
    const m = own.match(/\/plugins\/[^/]+$/);
    if (m) return own.slice(0, own.length - m[0].length) + "/plugins";
    const cfg = this.app.vault.configDir || ".obsidian";
    return `${cfg}/plugins`;
  }
  /** 扫出插件目录里所有同名或同 id 的安装（含已停用、含自己） */
  async scanDuplicates() {
    var _a, _b, _c, _d;
    const adapter = this.app.vault.adapter;
    let folders = [];
    try {
      folders = (_a = (await adapter.list(this.pluginsRoot())).folders) != null ? _a : [];
    } catch (e) {
      return [];
    }
    const self = this.pluginDir();
    const out = [];
    for (const f of folders) {
      const dir = f.replace(/\/+$/, "");
      let raw = null;
      let disabled = false;
      try {
        raw = await adapter.read(`${dir}/manifest.json`);
      } catch (e) {
        try {
          raw = await adapter.read(`${dir}/manifest.json.disabled`);
          disabled = true;
        } catch (e2) {
          continue;
        }
      }
      let man = null;
      try {
        man = JSON.parse(raw != null ? raw : "");
      } catch (e) {
        continue;
      }
      const id = String((_b = man == null ? void 0 : man.id) != null ? _b : "");
      const sameId = id === this.manifest.id;
      const sameName = String((_c = man == null ? void 0 : man.name) != null ? _c : "") === this.manifest.name;
      if (!sameId && !sameName) continue;
      out.push({
        dir,
        id,
        version: String((_d = man == null ? void 0 : man.version) != null ? _d : "?"),
        disabled,
        self: dir === self,
        sameId
      });
    }
    return out;
  }
  /** 删掉一个副本目录（当前正在跑的那份不给删） */
  async removeDuplicateDir(dir) {
    if (dir === this.pluginDir() || !dir.startsWith(this.pluginsRoot() + "/")) return false;
    try {
      await this.app.vault.adapter.rmdir(dir, true);
      return true;
    } catch (e) {
      return false;
    }
  }
  async openDuplicateCleanup() {
    const dups = await this.scanDuplicates();
    new DuplicateModal(this, dups).open();
  }
  /** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
  updateMode() {
    if (this.settings.updateMode === "auto" || this.settings.updateMode === "notify" || this.settings.updateMode === "off") {
      return this.settings.updateMode;
    }
    return this.settings.autoUpdate === false ? "off" : "auto";
  }
  /** 从自己的服务器拿新版本，不依赖 GitHub（国内直连经常不通） */
  async checkUpdate(silent) {
    var _a, _b, _c, _d;
    if (this.updateMode() === "off" || this.updateBusy || !this.settings.serverUrl) return;
    if (silent && Date.now() - this.lastCheckAt < 6e4) return;
    this.lastCheckAt = Date.now();
    if (this.syncing) {
      globalThis.setTimeout(() => void this.checkUpdate(silent), 6e4);
      return;
    }
    this.updateBusy = true;
    try {
      const info = await this.getJson("/v1/plugin/latest");
      const remote = String((_a = info == null ? void 0 : info.version) != null ? _a : "");
      if (remote) {
        this.latestRemote = { version: remote, checkedAt: Date.now() };
        this.remoteNotes = Array.isArray(info == null ? void 0 : info.notes) ? info.notes.map((x) => String(x)) : [];
      }
      const cur = await this.readDiskVersion();
      const done = (_b = this.settings.installedVersion) != null ? _b : "";
      const baseline = isNewerVersion(done, cur) ? done : cur;
      if (!remote || !isNewerVersion(remote, baseline)) {
        if (!silent) new import_obsidian.Notice(`\u5DF2\u662F\u6700\u65B0\u7248\u672C ${cur}`);
        return;
      }
      if (this.updateMode() === "notify") {
        new import_obsidian.Notice(`\u53D1\u73B0\u65B0\u7248\u672C ${remote}\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u624B\u52A8\u66F4\u65B0`, 8e3);
        return;
      }
      const n = new import_obsidian.Notice(`\u6B63\u5728\u66F4\u65B0\u5230 ${remote}\u2026`, 0);
      const buf = await this.getBin("/v1/plugin/main.js", 18e4);
      const dir = this.pluginDir();
      const adapter = this.app.vault.adapter;
      await adapter.writeBinary(`${dir}/main.js`, buf);
      await adapter.write(
        `${dir}/manifest.json`,
        JSON.stringify((_c = info.manifest) != null ? _c : { ...this.manifest, version: remote }, null, "	")
      );
      try {
        const css = await this.getText("/v1/plugin/styles.css");
        if (css.trim()) await adapter.write(`${dir}/styles.css`, css);
      } catch (e) {
      }
      this.settings.installedVersion = remote;
      this.diskVersion = remote;
      await this.persist();
      n.hide();
      new import_obsidian.Notice(`\u63D2\u4EF6\u5DF2\u66F4\u65B0\u5230 ${remote}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548`, 1e4);
    } catch (e) {
      if (!silent) new import_obsidian.Notice("\u68C0\u67E5\u66F4\u65B0\u5931\u8D25\uFF1A" + ((_d = e == null ? void 0 : e.message) != null ? _d : e), 6e3);
    } finally {
      this.updateBusy = false;
    }
  }
  /** 合并内置说明与服务器给的最新说明 */
  changelogEntries() {
    const list = CHANGELOG.map((e) => ({ ...e, items: [...e.items] }));
    const remoteVer = this.latestRemote.version;
    if (remoteVer && this.remoteNotes.length) {
      const hit = list.find((e) => e.version === remoteVer);
      if (hit) hit.items = [...this.remoteNotes];
      else list.unshift({ version: remoteVer, date: "", items: [...this.remoteNotes] });
    }
    return list;
  }
  recordLog(ok, msg) {
    const s = this.stats;
    this.logs.unshift({
      ts: Date.now(),
      push: s.push,
      pull: s.pull,
      del: s.del,
      conflict: s.conflict,
      rev: this.settings.lastRev,
      ok,
      msg
    });
    if (this.logs.length > 50) this.logs.length = 50;
  }
  getExcludeList() {
    return this.settings.excluded.split(",").map((s) => s.trim()).filter(Boolean);
  }
  async setExcludeList(list) {
    const uniq = Array.from(
      new Set(list.map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
    );
    this.settings.excluded = uniq.join(", ");
    this.settings.lastRev = 0;
    await this.persist();
  }
  isExcluded(p) {
    return this.getExcludeList().some((x) => p === x || p.startsWith(x + "/"));
  }
  async mtimeOf(path) {
    const st = await this.app.vault.adapter.stat(path);
    return st ? st.mtime : Date.now();
  }
  /* ---------- 上传：只送改动，服务端负责合并 ---------- */
  /* ---------- 大文件分块上传 ---------- */
  async uploadChunked(f, rec, buf) {
    var _a, _b;
    const size = buf.byteLength;
    const init = await this.post("/v1/upload/init", {
      vault: this.settings.vaultId,
      path: f.path,
      device: this.settings.deviceName,
      base: rec ? rec.hash : "",
      size,
      mtime: Math.round(f.stat.mtime)
    });
    const id = init.upload_id;
    let offset = init.offset || 0;
    if (init.resumed && offset > 0) {
      this.setStatus(`\u4E91\u540C\u6B65 \xB7 \u7EED\u4F20 ${f.name} ${Math.floor(offset / size * 100)}%`);
    }
    while (offset < size) {
      const end = Math.min(offset + CHUNK_SIZE, size);
      const slice = buf.slice(offset, end);
      let attempt = 0;
      for (; ; ) {
        const res = await (0, import_obsidian.requestUrl)({
          url: this.url(
            `/v1/upload/chunk?vault=${encodeURIComponent(this.settings.vaultId)}&id=${id}&offset=${offset}`
          ),
          method: "POST",
          headers: this.headers(),
          contentType: "application/octet-stream",
          body: slice,
          throw: false
        });
        if (res.status === 409) {
          offset = Number((_b = (_a = res.json) == null ? void 0 : _a.offset) != null ? _b : offset);
          break;
        }
        if (res.status < 400) {
          offset = Number(res.json.offset);
          break;
        }
        if (++attempt >= 3) {
          throw new Error(`\u5206\u5757\u4E0A\u4F20\u5931\u8D25\uFF08HTTP ${res.status}\uFF09\uFF0C\u5DF2\u4F20 ${offset}/${size}\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20`);
        }
        await sleep(1e3 * attempt);
      }
      this.setStatus(`\u4E91\u540C\u6B65 \xB7 ${f.name} ${Math.floor(offset / size * 100)}%`);
    }
    return await this.post("/v1/upload/finish", { vault: this.settings.vaultId, id });
  }
  async applyPushResult(f, res) {
    var _a, _b, _c;
    this.stats.push++;
    if (res.status === "moved" && res.moved_from) {
      this.stats.moved++;
    }
    if (res.conflict_path) {
      this.stats.conflict++;
      new import_obsidian.Notice(`\u300C${f.path}\u300D\u4E24\u8FB9\u90FD\u6539\u4E86\uFF0C\u5DF2\u4FDD\u7559\u526F\u672C\uFF1A${res.conflict_path}`, 1e4);
      if (res.ours_hash) {
        this.conflicts = this.conflicts.filter((c) => c.path !== f.path);
        this.conflicts.push({
          path: f.path,
          oursHash: res.ours_hash,
          theirsHash: (_a = res.theirs_hash) != null ? _a : "",
          ts: Date.now(),
          conflictPath: res.conflict_path
        });
        if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
      }
    }
    let mtime = (_c = (_b = f.stat) == null ? void 0 : _b.mtime) != null ? _c : Date.now();
    if (res.content_b64) {
      await this.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
      mtime = await this.mtimeOf(f.path);
    }
    this.files[f.path] = { hash: res.hash, mtime };
  }
  async pushChanges() {
    var _a, _b;
    const token = this.runToken;
    const all = this.app.vault.getFiles();
    const seen = /* @__PURE__ */ new Set();
    const todo = [];
    for (const f of all) {
      if (this.isExcluded(f.path)) continue;
      seen.add(f.path);
      const rec = this.files[f.path];
      if (rec && Math.abs(f.stat.mtime - rec.mtime) < 1) continue;
      todo.push(f);
    }
    const deletes = Object.keys(this.files).filter((p) => !seen.has(p) && !this.isExcluded(p));
    this.progress = {
      phase: "push",
      done: 0,
      total: todo.length + deletes.length,
      bytesDone: 0,
      bytesTotal: todo.reduce((a, f) => {
        var _a2, _b2;
        return a + ((_b2 = (_a2 = f.stat) == null ? void 0 : _a2.size) != null ? _b2 : 0);
      }, 0)
    };
    this.paint(true);
    for (const f of todo) {
      if (token !== this.runToken) throw new Error(SUPERSEDED);
      const rec = this.files[f.path];
      const size = (_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0;
      const buf = await this.app.vault.readBinary(f);
      const res = buf.byteLength >= BIG_THRESHOLD ? await this.uploadChunked(f, rec, buf) : await this.post("/v1/file", {
        vault: this.settings.vaultId,
        path: f.path,
        device: this.settings.deviceName,
        base: rec ? rec.hash : "",
        content_b64: abToB64(buf),
        mtime: Math.round(f.stat.mtime)
      });
      await this.applyPushResult(f, res);
      this.progress.done++;
      this.progress.bytesDone += size;
      this.paint();
      if (this.progress.done % 50 === 0) await this.persist();
    }
    for (const p of deletes) {
      if (token !== this.runToken) throw new Error(SUPERSEDED);
      const rec = this.files[p];
      const res = await this.post("/v1/delete", {
        vault: this.settings.vaultId,
        path: p,
        device: this.settings.deviceName,
        base: rec.hash
      });
      if (res.status === "conflict") {
        new import_obsidian.Notice(`\u300C${p}\u300D\u5728\u522B\u5904\u88AB\u4FEE\u6539\u8FC7\uFF0C\u672C\u6B21\u4E0D\u5220\u9664`, 8e3);
        this.progress.done++;
        this.paint();
        continue;
      }
      delete this.files[p];
      this.stats.del++;
      this.progress.done++;
      this.paint();
    }
  }
  async pullChanges() {
    const token = this.runToken;
    const q = `/v1/manifest?vault=${encodeURIComponent(this.settings.vaultId)}&since=${this.settings.lastRev}`;
    const man = await this.getJson(q);
    const entries = man.entries.filter((e) => !this.isExcluded(e.path));
    const live = entries.filter((e) => !e.deleted);
    this.progress = {
      phase: "pull",
      done: 0,
      total: entries.length,
      bytesDone: 0,
      bytesTotal: live.reduce((a, e) => {
        var _a;
        return a + ((_a = e.size) != null ? _a : 0);
      }, 0)
    };
    this.paint(true);
    if (this.settings.lastRev === 0) {
      const small = entries.filter((e) => {
        var _a;
        return !e.deleted && ((_a = e.size) != null ? _a : 0) <= _CloudMergeSync.SMALL_FILE;
      });
      const rest = entries.filter((e) => {
        var _a;
        return e.deleted || ((_a = e.size) != null ? _a : 0) > _CloudMergeSync.SMALL_FILE;
      });
      await this.pullBatch(small, 4);
      await this.pullBatch(rest, 1);
    } else {
      await this.pullBatch(entries, 1);
    }
    this.settings.lastRev = man.rev;
  }
  /** 小批量并发拉取；大文件列表传 1，保持串行 */
  async pullBatch(list, concurrency) {
    const token = this.runToken;
    let idx = 0;
    let sincePersist = 0;
    const worker = async () => {
      var _a;
      for (; ; ) {
        if (token !== this.runToken) throw new Error(SUPERSEDED);
        const i = idx++;
        if (i >= list.length) return;
        const e = list[i];
        await this.pullOne(e);
        this.progress.done++;
        this.progress.bytesDone += (_a = e.size) != null ? _a : 0;
        this.paint();
        if (++sincePersist % 50 === 0) await this.persist();
      }
    };
    const n = Math.max(1, Math.min(concurrency, list.length));
    if (!list.length) return;
    await Promise.all(Array.from({ length: n }, () => worker()));
  }
  async pullOne(e) {
    if (e.deleted) {
      const af2 = this.app.vault.getAbstractFileByPath(e.path);
      if (af2) {
        await this.app.vault.trash(af2, true);
        this.stats.del++;
      }
      delete this.files[e.path];
      return;
    }
    const rec = this.files[e.path];
    if (rec && rec.hash === e.hash && this.app.vault.getAbstractFileByPath(e.path)) return;
    const af = this.app.vault.getAbstractFileByPath(e.path);
    if (af && rec) {
      const cur = await this.mtimeOf(e.path);
      if (Math.abs(cur - rec.mtime) > 1) return;
    }
    const buf = await this.getBin(
      `/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
    );
    await this.writeBinary(e.path, buf);
    this.files[e.path] = { hash: e.hash, mtime: await this.mtimeOf(e.path) };
    this.stats.pull++;
  }
  async ensureFolder(path) {
    const parts = path.split("/").slice(0, -1);
    if (!parts.length) return;
    let cur = "";
    for (const seg of parts) {
      cur = cur ? cur + "/" + seg : seg;
      if (!this.app.vault.getAbstractFileByPath(cur)) {
        try {
          await this.app.vault.createFolder(cur);
        } catch (e) {
        }
      }
    }
  }
  async writeBinary(path, buf) {
    await this.ensureFolder(path);
    const af = this.app.vault.getAbstractFileByPath(path);
    if (af instanceof import_obsidian.TFile) {
      await this.app.vault.modifyBinary(af, buf);
    } else {
      await this.app.vault.createBinary(path, buf);
    }
  }
  async persist() {
    const snapshot = { settings: this.settings, files: this.files, conflicts: this.conflicts };
    const prev = this.persistChain.catch(() => void 0);
    this.persistChain = prev.then(() => this.saveData(snapshot));
    return this.persistChain;
  }
  /* ------------------------ 版本历史 ------------------------ */
  async showHistory(file) {
    var _a;
    try {
      const q = `/v1/versions?vault=${encodeURIComponent(this.settings.vaultId)}&path=${encodeURIComponent(file.path)}`;
      const data = await this.getJson(q);
      new HistoryModal(this, file.path, data).open();
    } catch (e) {
      new import_obsidian.Notice("\u53D6\u5386\u53F2\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e), 6e3);
    }
  }
  async loadDiff(fromHash, toHash) {
    var _a;
    const q = `/v1/diff?vault=${encodeURIComponent(this.settings.vaultId)}&from=${encodeURIComponent(fromHash)}&to=${encodeURIComponent(toHash)}`;
    const d = await this.getJson(q);
    return (_a = d.diff) != null ? _a : "";
  }
  async restoreVersion(path, hash) {
    await this.post("/v1/restore", {
      vault: this.settings.vaultId,
      path,
      device: this.settings.deviceName,
      hash
    });
    this.conflicts = this.conflicts.filter((c) => c.path !== path);
    await this.persist();
    new import_obsidian.Notice("\u5DF2\u6062\u590D\uFF0C\u6B63\u5728\u62C9\u53D6\u5230\u672C\u5730\u2026");
    await this.sync(true);
  }
  showConflicts() {
    new ConflictListModal(this).open();
  }
  async fetchBlob(hash) {
    return await this.getBin(
      `/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
    );
  }
  showLog() {
    new LogModal(this).open();
  }
  /* ------------------------ 设备令牌 ------------------------ */
  async listTokens() {
    var _a;
    const d = await this.getJson("/v1/tokens");
    return (_a = d.tokens) != null ? _a : [];
  }
  async createToken(name) {
    const d = await this.post("/v1/tokens", { name });
    return d.token;
  }
  async revokeToken(name) {
    await this.post("/v1/tokens", { revoke: name });
  }
  showTokens() {
    new DeviceTokenModal(this).open();
  }
  // 设置页里的"测试连接"用
  async ping() {
    var _a;
    if (!this.settings.serverUrl) return "\u5148\u586B\u670D\u52A1\u5668\u5730\u5740";
    try {
      const res = await (0, import_obsidian.requestUrl)({
        url: this.url("/v1/health"),
        method: "GET",
        headers: this.headers(),
        throw: false
      });
      if (res.status === 200) return "\u8FDE\u63A5\u6B63\u5E38";
      if (res.status === 401) return "\u901A\u4E86\uFF0C\u4F46\u4EE4\u724C\u4E0D\u5BF9\uFF08401\uFF09";
      return `\u670D\u52A1\u5668\u8FD4\u56DE HTTP ${res.status}`;
    } catch (e) {
      return "\u8FDE\u4E0D\u4E0A\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e);
    }
  }
};
/* ---------- 下载：服务端为准 ---------- */
/** 首次同步"先小后大"的分界线：小于这个的先拉，用户能马上开始看笔记 */
__publicField(_CloudMergeSync, "SMALL_FILE", 256 * 1024);
var CloudMergeSync = _CloudMergeSync;
var HistoryModal = class extends import_obsidian.Modal {
  constructor(plugin, path, data) {
    super(plugin.app);
    __publicField(this, "plugin");
    __publicField(this, "path");
    __publicField(this, "data");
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
        text: `${when}\u3000${v.op}\u3000${v.device}\u3000${v.size}B`
      });
      label.style.flex = "1";
      label.style.fontSize = "12px";
      const diffBtn = row.createEl("button", { text: "\u770B\u5DEE\u5F02" });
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
      if (head && v.hash === head.hash) {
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
          new import_obsidian.Notice("\u6062\u590D\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
          restoreBtn.setText("\u6062\u590D");
        }
      };
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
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
var ConflictListModal = class extends import_obsidian.Modal {
  constructor(plugin) {
    super(plugin.app);
    __publicField(this, "plugin");
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u672A\u5904\u7406\u7684\u51B2\u7A81" });
    const list = this.plugin.conflicts;
    if (!list.length) {
      el.createEl("p", { text: "\u6CA1\u6709\u672A\u5904\u7406\u7684\u51B2\u7A81\u3002\u540C\u6B65\u65F6\u4E24\u8FB9\u6539\u540C\u4E00\u884C\u624D\u4F1A\u4EA7\u751F\u51B2\u7A81\u3002" });
      return;
    }
    el.createEl("p", {
      text: "\u8FD9\u4E9B\u6587\u4EF6\u4E24\u8FB9\u90FD\u6539\u8FC7\u540C\u4E00\u5904\uFF0C\u5408\u5E76\u7ED3\u679C\u91CC\u5E26 <<<<<<< \u6807\u8BB0\u3002\u70B9\u300C\u5E76\u6392\u5BF9\u6BD4\u300D\u770B\u4E24\u4EFD\u539F\u6587\uFF0C\u518D\u51B3\u5B9A\u7528\u54EA\u4EFD\u3002"
    });
    const box = el.createDiv();
    list.forEach((rec) => {
      const row = box.createDiv();
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      row.style.padding = "6px 0";
      row.style.borderBottom = "1px solid var(--background-modifier-border)";
      const name = row.createEl("span", { text: rec.path });
      name.style.flex = "1";
      name.style.fontSize = "13px";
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
    });
    const clear = el.createEl("button", { text: "\u6E05\u9664\u5168\u90E8\u51B2\u7A81\u8BB0\u5F55" });
    clear.style.marginTop = "12px";
    clear.onclick = async () => {
      this.plugin.conflicts = [];
      await this.plugin.persist();
      this.close();
    };
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ConflictCompareModal = class extends import_obsidian.Modal {
  constructor(plugin, rec) {
    super(plugin.app);
    __publicField(this, "plugin");
    __publicField(this, "rec");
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
          text: `\u4E8C\u8FDB\u5236\u6587\u4EF6\uFF0C\u6CA1\u6CD5\u9010\u884C\u5BF9\u6BD4\u3002\u670D\u52A1\u5668\u90A3\u7248 ${oursBuf.byteLength} \u5B57\u8282\uFF0C\u6211\u63A8\u4E0A\u53BB\u7684 ${theirsBuf.byteLength} \u5B57\u8282\u3002`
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
    const useMine = bar.createEl("button", { text: "\u6574\u4EFD\u7528\u6211\u8FD9\u7248" });
    useMine.onclick = () => this.take("mine");
    const edit = bar.createEl("button", { text: "\u4FDD\u7559\u5408\u5E76\u7ED3\u679C\uFF0C\u6211\u53BB\u624B\u6539" });
    edit.onclick = async () => {
      const f = this.plugin.app.vault.getAbstractFileByPath(this.rec.path);
      const ws = this.plugin.app.workspace;
      if (f) await ws.getLeaf(false).openFile(f);
      this.close();
    };
  }
  async take(side) {
    var _a;
    const hash = side === "server" ? this.rec.oursHash : this.rec.theirsHash;
    if (!hash) {
      new import_obsidian.Notice("\u6CA1\u6709\u8FD9\u4E00\u7248\u7684\u5185\u5BB9");
      return;
    }
    try {
      await this.plugin.restoreVersion(this.rec.path, hash);
      this.close();
    } catch (e) {
      new import_obsidian.Notice("\u64CD\u4F5C\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e), 8e3);
    }
  }
  renderSideBySide(el, serverText, myText) {
    const a = serverText.split("\n");
    const b = myText.split("\n");
    const head = el.createDiv();
    head.style.display = "grid";
    head.style.gridTemplateColumns = "1fr 1fr";
    head.style.gap = "8px";
    head.style.fontSize = "12px";
    head.style.fontWeight = "600";
    head.createEl("div", { text: `\u670D\u52A1\u5668\u90A3\u7248\uFF08${a.length} \u884C\uFF09` });
    head.createEl("div", { text: `\u6211\u63A8\u4E0A\u53BB\u7684\uFF08${b.length} \u884C\uFF09` });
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
      text: diffCount ? `\u6709 ${diffCount} \u884C\u4E0D\u4E00\u6837\uFF08\u5DE6\u8FB9\u7EA2\uFF1D\u53EA\u6709\u670D\u52A1\u5668\u6709\uFF0C\u53F3\u8FB9\u7EFF\uFF1D\u53EA\u6709\u6211\u6709\uFF09` : "\u4E24\u8FB9\u5185\u5BB9\u4E00\u6837"
    });
    info.style.fontSize = "12px";
    info.style.color = "var(--text-muted)";
    const grid = el.createDiv();
    grid.style.display = "grid";
    grid.style.gridTemplateColumns = "1fr 1fr";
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
var LogModal = class extends import_obsidian.Modal {
  constructor(plugin) {
    super(plugin.app);
    __publicField(this, "plugin");
    this.plugin = plugin;
  }
  onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u6700\u8FD1\u540C\u6B65\u8BB0\u5F55" });
    if (!this.plugin.logs.length) {
      el.createEl("p", { text: "\u8FD8\u6CA1\u6709\u8BB0\u5F55\u3002" });
      return;
    }
    const lines = this.plugin.logs.map((l) => {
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
var DeviceTokenModal = class extends import_obsidian.Modal {
  constructor(plugin) {
    super(plugin.app);
    __publicField(this, "plugin");
    __publicField(this, "freshToken", "");
    this.plugin = plugin;
  }
  async onOpen() {
    var _a, _b;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    const el = this.contentEl;
    el.empty();
    el.createEl("h3", { text: "\u8BBE\u5907\u4EE4\u724C" });
    el.createEl("p", {
      text: "\u6BCF\u53F0\u8BBE\u5907\u7528\u4E00\u4E2A\u72EC\u7ACB\u4EE4\u724C\uFF1A\u624B\u673A\u4E22\u4E86\u5C31\u540A\u9500\u90A3\u4E00\u53F0\uFF0C\u5176\u4ED6\u8BBE\u5907\u7167\u5E38\u7528\u3002\u53EA\u6709\u4E3B\u4EE4\u724C\u80FD\u5728\u8FD9\u91CC\u5EFA\u548C\u540A\u9500\u3002"
    });
    const box = el.createDiv();
    box.setText("\u8BFB\u53D6\u4E2D\u2026");
    const refresh = async () => {
      var _a2;
      box.setText("\u8BFB\u53D6\u4E2D\u2026");
      try {
        const list = await this.plugin.listTokens();
        box.empty();
        if (!list.length) {
          box.createEl("p", { text: "\u8FD8\u6CA1\u6709\u8BBE\u5907\u4EE4\u724C\u3002" });
          return;
        }
        list.forEach((t) => {
          const row = box.createDiv();
          row.style.display = "flex";
          row.style.alignItems = "center";
          row.style.gap = "8px";
          row.style.padding = "4px 0";
          row.style.borderBottom = "1px solid var(--background-modifier-border)";
          const label = row.createEl("span", {
            text: `${t.name}\u3000${t.masked}\u3000${new Date(t.created * 1e3).toLocaleDateString()}`
          });
          label.style.flex = "1";
          label.style.fontSize = "12px";
          if (t.revoked) {
            const tag = row.createEl("span", { text: "\u5DF2\u540A\u9500" });
            tag.style.fontSize = "11px";
            tag.style.color = "var(--text-muted)";
            return;
          }
          const btn = row.createEl("button", { text: "\u540A\u9500" });
          btn.onclick = async () => {
            var _a3;
            btn.setText("\u540A\u9500\u4E2D\u2026");
            try {
              await this.plugin.revokeToken(t.name);
              new import_obsidian.Notice(`\u5DF2\u540A\u9500\u300C${t.name}\u300D`);
              await refresh();
            } catch (e) {
              new import_obsidian.Notice("\u540A\u9500\u5931\u8D25\uFF1A" + ((_a3 = e == null ? void 0 : e.message) != null ? _a3 : e), 8e3);
              btn.setText("\u540A\u9500");
            }
          };
        });
      } catch (e) {
        box.setText("\u8BFB\u4E0D\u5230\u4EE4\u724C\u5217\u8868\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e) + "\uFF08\u5F53\u524D\u8BBE\u5907\u7528\u7684\u662F\u8BBE\u5907\u4EE4\u724C\uFF1F\u7BA1\u7406\u8981\u7528\u4E3B\u4EE4\u724C\uFF09");
      }
    };
    await refresh();
    const bar = el.createDiv();
    bar.style.display = "flex";
    bar.style.gap = "8px";
    bar.style.marginTop = "14px";
    const input = bar.createEl("input", { type: "text" });
    input.placeholder = "\u8BBE\u5907\u540D\uFF0C\u4F8B\u5982 iphone / ipad";
    input.style.flex = "1";
    const create = bar.createEl("button", { text: "\u521B\u5EFA" });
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
        new import_obsidian.Notice("\u521B\u5EFA\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
      }
      create.setText("\u521B\u5EFA");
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
          new import_obsidian.Notice("\u590D\u5236\u5931\u8D25\uFF0C\u624B\u52A8\u9009\u4E2D\u5427");
        }
      };
    };
    showFresh();
  }
  onClose() {
    this.contentEl.empty();
  }
};
var SyncSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    __publicField(this, "plugin");
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("cms-settings");
    new import_obsidian.Setting(containerEl).setName("\u4E00\u952E\u914D\u5BF9").setDesc("\u7C98\u8D34\u670D\u52A1\u5668\u7ED9\u7684\u914D\u5BF9\u4E32\uFF0C\u683C\u5F0F \u5730\u5740#\u4EE4\u724C\u3002\u7C98\u5B8C\u81EA\u52A8\u586B\u597D\u4E0B\u9762\u4E24\u9879").addText(
      (t) => t.setPlaceholder("http://47.111.150.105/obsync#\u4EE4\u724C").onChange(async (v) => {
        const s = v.trim();
        const i = s.indexOf("#");
        if (i <= 0) return;
        this.plugin.settings.serverUrl = s.slice(0, i).replace(/\/+$/, "");
        this.plugin.settings.token = s.slice(i + 1).trim();
        await this.plugin.persist();
        new import_obsidian.Notice("\u914D\u5BF9\u4FE1\u606F\u5DF2\u586B\u5165\uFF0C\u70B9\u4E0B\u9762\u7684\u300C\u6D4B\u8BD5\u8FDE\u63A5\u300D\u9A8C\u8BC1");
        this.display();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u670D\u52A1\u5668\u5730\u5740").setDesc("\u4F8B\u5982 https://sync.example.com \uFF0C\u4E0D\u5E26\u7ED3\u5C3E\u659C\u6760").addText(
      (t) => t.setValue(this.plugin.settings.serverUrl).onChange(async (v) => {
        this.plugin.settings.serverUrl = v.trim();
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u8BBF\u95EE\u4EE4\u724C").setDesc("\u4E0E\u670D\u52A1\u7AEF -token \u53C2\u6570\u4E00\u81F4\uFF1B\u7559\u7A7A\u8868\u793A\u670D\u52A1\u7AEF\u672A\u5F00\u542F\u6821\u9A8C").addText(
      (t) => t.setValue(this.plugin.settings.token).onChange(async (v) => {
        this.plugin.settings.token = v.trim();
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u4ED3\u5E93 ID").setDesc("\u540C\u4E00\u4E2A vault \u7684\u6240\u6709\u8BBE\u5907\u5FC5\u987B\u586B\u4E00\u6837\u7684\u503C").addText(
      (t) => t.setValue(this.plugin.settings.vaultId).onChange(async (v) => {
        this.plugin.settings.vaultId = v.trim() || "main";
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u8BBE\u5907\u540D").setDesc("\u51B2\u7A81\u526F\u672C\u4F1A\u5E26\u4E0A\u8FD9\u4E2A\u540D\u5B57\uFF0C\u65B9\u4FBF\u8BA4\u9886").addText(
      (t) => t.setValue(this.plugin.settings.deviceName).onChange(async (v) => {
        this.plugin.settings.deviceName = v.trim() || "device";
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u81EA\u52A8\u540C\u6B65\u95F4\u9694").setDesc("0 \u8868\u793A\u53EA\u5728\u542F\u52A8\u65F6\u548C\u624B\u52A8\u89E6\u53D1\uFF1BiOS \u4E0A\u7CFB\u7EDF\u4F1A\u6302\u8D77\u5B9A\u65F6\u5668\uFF0C\u5EFA\u8BAE\u9760\u624B\u52A8\u6216\u6253\u5F00 App \u65F6\u540C\u6B65").addButton((b) => {
      const label = () => this.plugin.settings.autoSyncMinutes > 0 ? `${this.plugin.settings.autoSyncMinutes} \u5206\u949F` : "\u53EA\u5728\u542F\u52A8\u548C\u624B\u52A8";
      b.setButtonText(label()).onClick(() => {
        new IntervalModal(this.plugin, this.plugin.settings.autoSyncMinutes, async (n) => {
          this.plugin.settings.autoSyncMinutes = n;
          await this.plugin.persist();
          this.plugin.restartTimer();
          b.setButtonText(label());
        }).open();
      });
    });
    new import_obsidian.Setting(containerEl).setName("\u5207\u56DE\u7A97\u53E3\u5C31\u540C\u6B65").setDesc("\u6253\u5F00 Obsidian \u6216\u5207\u56DE\u524D\u53F0\u65F6\u7ACB\u523B\u540C\u6B65\u4E00\u6B21\uFF0C\u89C2\u611F\u63A5\u8FD1\u5B9E\u65F6").addToggle(
      (t) => t.setValue(this.plugin.settings.syncOnFocus).onChange(async (v) => {
        this.plugin.settings.syncOnFocus = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u65AD\u7EBF\u81EA\u52A8\u7EED\u4F20").setDesc("\u7F51\u7EDC\u4E2D\u65AD\u540E\u81EA\u52A8\u91CD\u8BD5\u5E76\u63A5\u7740\u4F20\uFF0C\u5DF2\u5B8C\u6210\u7684\u6587\u4EF6\u4E0D\u4F1A\u91CD\u4F20\uFF08\u6700\u591A\u91CD\u8BD5 8 \u6B21\uFF09").addToggle(
      (t) => t.setValue(this.plugin.settings.autoRetry).onChange(async (v) => {
        this.plugin.settings.autoRetry = v;
        await this.plugin.persist();
      })
    );
    let modeDrop = null;
    new import_obsidian.Setting(containerEl).setName("\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0").setDesc("\u542F\u52A8\u540E\u67E5\u4E00\u6B21\uFF0C\u4E4B\u540E\u6BCF 6 \u5C0F\u65F6\u67E5\u4E00\u6B21\uFF1B\u5173\u6389\u5C31\u5B8C\u5168\u4E0D\u8054\u7F51\u95EE\u7248\u672C").addToggle(
      (t) => t.setValue(this.plugin.updateMode() !== "off").onChange(async (v) => {
        var _a;
        const cur2 = this.plugin.updateMode();
        this.plugin.settings.updateMode = v ? cur2 === "notify" ? "notify" : "auto" : "off";
        this.plugin.settings.autoUpdate = v;
        await this.plugin.persist();
        (_a = modeDrop == null ? void 0 : modeDrop.setDisabled) == null ? void 0 : _a.call(modeDrop, !v);
        if (v) void this.plugin.checkUpdate(true);
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u53D1\u73B0\u65B0\u7248\u672C\u540E").setDesc("\u81EA\u52A8\u4E0B\u8F7D\u53EA\u5199\u6587\u4EF6\uFF0C\u4E0D\u4F1A\u91CD\u8F7D\u63D2\u4EF6\uFF1B\u4E0B\u5B8C\u91CD\u542F Obsidian \u751F\u6548").addDropdown((d) => {
      modeDrop = d;
      d.addOption("auto", "\u81EA\u52A8\u4E0B\u8F7D").addOption("notify", "\u53EA\u63D0\u793A\uFF0C\u4E0D\u4E0B\u8F7D").setValue(this.plugin.updateMode() === "notify" ? "notify" : "auto").setDisabled(this.plugin.updateMode() === "off").onChange(async (v) => {
        this.plugin.settings.updateMode = v;
        this.plugin.settings.autoUpdate = true;
        await this.plugin.persist();
      });
    });
    new import_obsidian.Setting(containerEl).setName("\u4E0D\u540C\u6B65\u7684\u76EE\u5F55 / \u6587\u4EF6").setDesc("\u76EE\u5F55\u5199\u300C\u9644\u4EF6/\u5F85\u6574\u7406\u300D\uFF0C\u6574\u68F5\u5B50\u6811\u90FD\u4E0D\u4F20\uFF1B\u5355\u4E2A\u6587\u4EF6\u5199\u300C\u65E5\u8BB0/2026-12-02.md\u300D\u3002\u4E5F\u53EF\u4EE5\u53F3\u952E\u6587\u4EF6\u9009\u300C\u4E91\u540C\u6B65\uFF1A\u4E0D\u540C\u6B65\u8FD9\u4E2A\u300D");
    const helpBox = containerEl.createEl("details", { cls: "cms-exclude-help" });
    helpBox.createEl("summary", { text: "\u9ED8\u8BA4\u8FD9\u4E09\u9879\u662F\u4EC0\u4E48\u610F\u601D\uFF1F" });
    const helpList = helpBox.createEl("ul");
    helpList.createEl("li", {
      text: ".obsidian\uFF1AObsidian \u81EA\u5DF1\u7684\u914D\u7F6E\u76EE\u5F55\uFF0C\u88C5\u7740\u63D2\u4EF6\u3001\u4E3B\u9898\u3001\u5FEB\u6377\u952E\u3001\u7A97\u53E3\u5E03\u5C40\u3002\u540C\u6B65\u5B83\u4F1A\u8BA9\u4E24\u53F0\u8BBE\u5907\u4E92\u76F8\u8986\u76D6\u914D\u7F6E\uFF0C\u63D2\u4EF6\u81EA\u6211\u66F4\u65B0\u65F6\u4E5F\u4F1A\u81EA\u5DF1\u8DDF\u81EA\u5DF1\u6253\u67B6\uFF0C\u6240\u4EE5\u9ED8\u8BA4\u4E0D\u4F20\u3002"
    });
    helpList.createEl("li", { text: ".trash\uFF1A\u5220\u9664\u6587\u4EF6\u540E\u7684\u56DE\u6536\u7AD9\uFF0C\u662F\u672C\u673A\u5783\u573E\uFF0C\u6CA1\u6709\u540C\u6B65\u4EF7\u503C\u3002" });
    helpList.createEl("li", {
      text: "node_modules\uFF1A\u4EE3\u7801\u4ED3\u5E93\u7684\u4F9D\u8D56\u76EE\u5F55\uFF0C\u52A8\u8F84\u51E0\u5341\u4E07\u4E2A\u5C0F\u6587\u4EF6\uFF0C\u540C\u6B65\u4F1A\u957F\u65F6\u95F4\u5361\u5728\u626B\u6E05\u5355\u4E0A\u3002"
    });
    helpBox.createEl("p", {
      cls: "cms-exclude-help-tip",
      text: "\u8DEF\u5F84\u90FD\u76F8\u5BF9\u4ED3\u5E93\u6839\u76EE\u5F55\uFF0C\u4E0D\u7528\u5199\u5F00\u5934\u7684\u659C\u6760\u3002\u5339\u914D\u6309\u6574\u68F5\u5B50\u6811\u7B97\uFF1A\u586B\u300C\u9644\u4EF6\u300D\u4F1A\u8FDE\u540C\u300C\u9644\u4EF6/2026/\u300D\u4E00\u8D77\u8DF3\u8FC7\u3002"
    });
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
    new import_obsidian.Setting(containerEl).setName("\u91CD\u590D\u5B89\u88C5\u7684\u63D2\u4EF6\u526F\u672C").setDesc("\u4E4B\u524D\u53CD\u590D\u91CD\u8F7D\u53EF\u80FD\u7559\u4E0B\u591A\u4EFD\u540C\u540D\u63D2\u4EF6\u3002\u626B\u63CF\u540E\u53EF\u4EE5\u5220\u6389\u591A\u4F59\u7684\u90A3\u51E0\u4E2A\u6587\u4EF6\u5939\uFF0C\u53EA\u7559\u5F53\u524D\u8FD9\u4EFD").addButton(
      (b) => b.setButtonText("\u626B\u63CF\u5E76\u6E05\u7406").onClick(async () => {
        const dups = await this.plugin.scanDuplicates();
        if (dups.length <= 1) {
          new import_obsidian.Notice("\u6CA1\u6709\u53D1\u73B0\u91CD\u590D\u5B89\u88C5\uFF0C\u63D2\u4EF6\u76EE\u5F55\u91CC\u53EA\u6709\u5F53\u524D\u8FD9\u4E00\u4EFD");
          return;
        }
        new DuplicateModal(this.plugin, dups).open();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u8BBE\u5907\u4EE4\u724C").setDesc("\u6BCF\u53F0\u8BBE\u5907\u5355\u72EC\u4E00\u4E2A\u4EE4\u724C\uFF1A\u4E22\u4E86\u54EA\u53F0\u5C31\u540A\u9500\u54EA\u4E2A\uFF0C\u4E0D\u7528\u5168\u5BB6\u6362\u4EE4\u724C\uFF08\u7BA1\u7406\u9700\u8981\u4E3B\u4EE4\u724C\uFF09").addButton((b) => b.setButtonText("\u7BA1\u7406").onClick(() => this.plugin.showTokens()));
    new import_obsidian.Setting(containerEl).setName("\u8FDE\u63A5\u81EA\u68C0").setDesc("\u5148\u5728\u6BCF\u53F0\u8BBE\u5907\u4E0A\u70B9\u4E00\u6B21\uFF0C\u786E\u8BA4\u80FD\u8FDE\u4E0A\u518D\u5F00\u540C\u6B65").addButton(
      (b) => b.setButtonText("\u6D4B\u8BD5\u8FDE\u63A5").onClick(async () => {
        const msg = await this.plugin.ping();
        new import_obsidian.Notice(msg, 6e3);
        b.setButtonText(msg === "\u8FDE\u63A5\u6B63\u5E38" ? "\u6B63\u5E38" : "\u91CD\u8BD5");
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u624B\u52A8\u540C\u6B65").setDesc("\u7ACB\u5373\u6267\u884C\u4E00\u6B21\uFF1A\u5148\u63A8\u672C\u5730\u6539\u52A8\uFF0C\u518D\u62C9\u670D\u52A1\u7AEF\u6539\u52A8").addButton((b) => b.setButtonText("\u7ACB\u5373\u540C\u6B65").setCta().onClick(() => this.plugin.sync(true)));
    const cur = this.plugin.currentVersion();
    const rem = this.plugin.latestRemote;
    new import_obsidian.Setting(containerEl).setName(`\u7248\u672C v${cur}`).setDesc(
      rem.version ? `\u670D\u52A1\u5668\u6700\u65B0 v${rem.version}` + (rem.checkedAt ? `\uFF08${new Date(rem.checkedAt).toLocaleTimeString()} \u68C0\u67E5\uFF09` : "") + (isNewerVersion(rem.version, cur) ? "\uFF0C\u6709\u65B0\u7248\u672C\u53EF\u4EE5\u66F4\u65B0" : "\uFF0C\u5DF2\u662F\u6700\u65B0") : "\u8FD8\u6CA1\u68C0\u67E5\u8FC7\u670D\u52A1\u5668\u7248\u672C"
    ).addButton(
      (b) => b.setButtonText("\u68C0\u67E5\u66F4\u65B0").onClick(async () => {
        b.setButtonText("\u68C0\u67E5\u4E2D\u2026");
        await this.plugin.checkUpdate(false);
        this.display();
      })
    ).addButton((b) => b.setButtonText("\u66F4\u65B0\u65E5\u5FD7").onClick(() => new ChangelogModal(this.plugin).open()));
  }
};
var IntervalModal = class extends import_obsidian.Modal {
  constructor(plugin, value, pick) {
    super(plugin.app);
    __publicField(this, "plugin");
    __publicField(this, "value");
    __publicField(this, "pick");
    this.plugin = plugin;
    this.value = value;
    this.pick = pick;
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-modal-interval");
    const el = this.contentEl;
    el.empty();
    el.addClass("cms-interval");
    el.createEl("h3", { text: "\u81EA\u52A8\u540C\u6B65\u95F4\u9694" });
    el.createEl("p", {
      cls: "cms-interval-desc",
      text: "\u9009\u4E00\u4E2A\u5206\u949F\u6570\uFF1B0 \u8868\u793A\u4E0D\u6309\u65F6\u95F4\u8DD1\uFF0C\u53EA\u5728\u542F\u52A8\u3001\u5207\u56DE\u524D\u53F0\u548C\u624B\u52A8\u89E6\u53D1\u65F6\u540C\u6B65\u3002"
    });
    const list = el.createDiv({ cls: "cms-interval-list" });
    const opts = Array.from(/* @__PURE__ */ new Set([0, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, this.value])).sort(
      (a, b) => a - b
    );
    for (const n of opts) {
      const row = list.createDiv({ cls: "cms-interval-row" + (n === this.value ? " is-active" : "") });
      row.createSpan({ cls: "cms-interval-num", text: n === 0 ? "\u53EA\u5728\u542F\u52A8\u548C\u624B\u52A8" : `${n} \u5206\u949F` });
      if (n === this.value) row.createSpan({ cls: "cms-interval-check", text: "\u2713" });
      row.addEventListener("click", () => {
        this.pick(n);
        this.close();
      });
    }
    globalThis.setTimeout(() => {
      var _a2;
      const cur = Array.from(list.children).find((c) => (c.className || "").includes("is-active"));
      (_a2 = cur == null ? void 0 : cur.scrollIntoView) == null ? void 0 : _a2.call(cur, { block: "center" });
    }, 0);
  }
  onClose() {
    this.contentEl.empty();
  }
};
var DuplicateModal = class extends import_obsidian.Modal {
  constructor(plugin, dups) {
    super(plugin.app);
    __publicField(this, "plugin");
    __publicField(this, "dups");
    this.plugin = plugin;
    this.dups = dups;
  }
  onOpen() {
    var _a, _b, _c, _d;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-modal-dup");
    const el = this.contentEl;
    el.empty();
    el.addClass("cms-dup");
    el.createEl("h3", { text: "\u91CD\u590D\u5B89\u88C5\u7684\u63D2\u4EF6\u526F\u672C" });
    const others = this.dups.filter((d) => !d.self);
    const desc = el.createEl("p", { cls: "cms-dup-desc" });
    desc.setText(
      this.dups.length > 1 ? `\u63D2\u4EF6\u76EE\u5F55\u91CC\u4E00\u5171\u6709 ${this.dups.length} \u4EFD Cloud Merge Sync\uFF0C\u5176\u4E2D ${this.dups.length - 1} \u4EFD\u662F\u591A\u4F59\u7684\u3002\u5220\u6389\u5B83\u4EEC\uFF0C\u53EA\u7559\u5F53\u524D\u8FD9\u4EFD\u3002` : "\u63D2\u4EF6\u76EE\u5F55\u91CC\u53EA\u6709\u5F53\u524D\u8FD9\u4E00\u4EFD\uFF0C\u6CA1\u6709\u91CD\u590D\u5B89\u88C5\u3002"
    );
    const list = el.createDiv({ cls: "cms-dup-list" });
    for (const d of this.dups) {
      const row = list.createDiv({ cls: "cms-dup-row" + (d.self ? " is-self" : "") });
      const info = row.createDiv({ cls: "cms-dup-info" });
      info.createDiv({ cls: "cms-dup-name", text: d.dir.split("/").pop() || d.dir });
      info.createDiv({ cls: "cms-dup-path", text: d.dir });
      const right = row.createDiv({ cls: "cms-dup-right" });
      right.createSpan({
        cls: "cms-dup-tag" + (d.self ? " is-self" : d.disabled ? "" : " is-dup"),
        text: d.self ? "\u5F53\u524D" : d.disabled ? "\u5DF2\u505C\u7528" : "\u591A\u4F59"
      });
      right.createSpan({ cls: "cms-dup-ver", text: "v" + d.version });
      if (!d.self) {
        const btn = right.createEl("button", { cls: "cms-dup-del", text: "\u5220\u9664" });
        btn.addEventListener("click", async () => {
          btn.setText("\u5220\u9664\u4E2D\u2026");
          const ok = await this.plugin.removeDuplicateDir(d.dir);
          if (ok) {
            row.remove();
            new import_obsidian.Notice(`\u5DF2\u5220\u9664 ${d.dir.split("/").pop()}`);
          } else {
            btn.setText("\u5220\u9664");
            new import_obsidian.Notice("\u5220\u9664\u5931\u8D25\uFF0C\u76EE\u5F55\u53EF\u80FD\u88AB\u7CFB\u7EDF\u5360\u7528");
          }
        });
      }
    }
    if (others.length) {
      const foot = el.createDiv({ cls: "cms-dup-foot" });
      const all = foot.createEl("button", { cls: "cms-dup-delall", text: `\u5168\u90E8\u5220\u9664\uFF08${others.length} \u4E2A\uFF09` });
      let armed = false;
      all.addEventListener("click", async () => {
        if (!armed) {
          armed = true;
          all.setText(`\u518D\u70B9\u4E00\u6B21\uFF0C\u786E\u8BA4\u5220\u9664 ${others.length} \u4E2A`);
          return;
        }
        all.disabled = true;
        let n = 0;
        for (const d of others) if (await this.plugin.removeDuplicateDir(d.dir)) n++;
        new import_obsidian.Notice(`\u5DF2\u5220\u9664 ${n} \u4E2A\u526F\u672C\uFF0C\u91CD\u542F Obsidian \u540E\u63D2\u4EF6\u5217\u8868\u624D\u4F1A\u53D8\u77ED`, 1e4);
        this.close();
      });
    }
    const tip = el.createEl("p", { cls: "cms-dup-tip" });
    tip.setText("\u53EA\u5220\u63D2\u4EF6\u76EE\u5F55\u91CC\u7684\u591A\u4F59\u6587\u4EF6\u5939\uFF0C\u4E0D\u52A8\u7B14\u8BB0\u3002\u5220\u5B8C\u8981\u91CD\u542F Obsidian\uFF0C\u91CD\u590D\u6761\u76EE\u624D\u4F1A\u4ECE\u5217\u8868\u91CC\u6D88\u5931\u3002");
  }
  onClose() {
    this.contentEl.empty();
  }
};
var ChangelogModal = class extends import_obsidian.Modal {
  constructor(plugin) {
    super(plugin.app);
    __publicField(this, "plugin");
    this.plugin = plugin;
  }
  async onOpen() {
    var _a, _b, _c, _d, _e;
    (_b = (_a = this.modalEl) == null ? void 0 : _a.addClass) == null ? void 0 : _b.call(_a, "cms-modal");
    (_d = (_c = this.modalEl) == null ? void 0 : _c.addClass) == null ? void 0 : _d.call(_c, "cms-modal-log");
    if (typeof document !== "undefined") document.body.addClass("cms-log-open");
    const el = this.contentEl;
    el.empty();
    el.addClass("cms-log");
    const cur = this.plugin.currentVersion();
    const rem = this.plugin.latestRemote;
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
    const closeBtn = head.createEl("button", { cls: "cms-log-close" });
    (_e = closeBtn.setAttribute) == null ? void 0 : _e.call(closeBtn, "aria-label", "\u5173\u95ED");
    closeBtn.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    closeBtn.addEventListener("click", () => this.close());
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
    if (typeof document !== "undefined") document.body.removeClass("cms-log-open");
    this.contentEl.empty();
  }
};
