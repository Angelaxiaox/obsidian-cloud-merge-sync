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
  ChangelogModal: () => ChangelogModal,
  ConflictCompareModal: () => ConflictCompareModal,
  ConflictListModal: () => ConflictListModal,
  ConflictResolveModal: () => ConflictResolveModal,
  DeletedModal: () => DeletedModal,
  DeviceTokenModal: () => DeviceTokenModal,
  default: () => CloudMergeSync,
  parseConflictHunks: () => parseConflictHunks
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/changelog.ts
var CHANGELOG = [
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

// src/main.ts
var DEFAULTS = {
  serverUrl: "",
  token: "",
  vaultId: "main",
  deviceName: "device",
  deviceId: "",
  autoSyncMinutes: 5,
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
  excluded: ".git, .obsidian, .trash, node_modules",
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
var _CloudMergeSync = class _CloudMergeSync extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULTS };
    this.files = {};
    this.conflicts = [];
    this.syncing = false;
    /** 每次同步自增；老的一轮发现变了就自己退出，避免两轮同时改文件 */
    this.runToken = 0;
    /** 服务器上的最新版本，设置页和更新日志用 */
    this.latestRemote = { version: "", checkedAt: 0 };
    /** 服务器给的新版本说明，用于本地还没有这版时显示改了什么 */
    this.remoteNotes = [];
    this.statusEl = null;
    this.ribbonEl = null;
    this.logs = [];
    this.folders = {};
    /** 编辑后待推送的路径；增量同步只处理它们 */
    this.dirty = /* @__PURE__ */ new Set();
    this.dirtyDeleted = /* @__PURE__ */ new Set();
    this.renames = [];
    this.editTimer = null;
    /** 同步中又被要求同步一次：结束后自动再跑一轮 */
    this.pendingSync = false;
    /** 排队的那一轮是否是手动同步；手动排队要跑全量，不能降级成增量 */
    this.pendingManual = false;
    /** 本轮拉取里因本地脏/读不到而跳过的文件数；有跳过就不前移 lastRev */
    this.pullSkipped = 0;
    /** 补跑那一轮的 600ms 定时器，卸载时要能清掉 */
    this.pendingSyncTimer = null;
    /** 排除项改了要重扫一遍：pull since=0 + 全量 push；不碰 lastRev，避免误走“首次同步”把本地删掉的文件拉回来 */
    this.fullRescan = false;
    /** 本会话里反复失败的文件；换服务器/令牌后清空，别一直躲着它们 */
    this.failedPaths = /* @__PURE__ */ new Set();
    /** 收到 409 need-children 的目录：同一轮只提示一次，避免刷屏 */
    this.folderNeedChildrenNotified = /* @__PURE__ */ new Set();
    /** 正在把远端内容写回本地时，忽略自己触发的事件 */
    this.suppressEventsUntil = 0;
    /** 按路径的写盘抑制：大文件写盘可能超过全局窗口，不能让它变成“用户编辑” */
    this.remoteWriteUntil = /* @__PURE__ */ new Map();
    /** 本轮因本地脏/读不到而跳过的 manifest 项；下一轮只重放这些，不再重放整段 */
    this.deferred = /* @__PURE__ */ new Map();
    this.skippedEntries = [];
    /** 本轮问题计数：冲突/备份/拒绝删除/超限，结束时合并成一条提示 */
    this.runIssues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] };
    this.persistTimer = null;
    this.conflictNoticeAt = {};
    this.watchStopped = true;
    this.watchGen = 0;
    this.watchTimer = null;
    /* -------------------------- 定时器 -------------------------- */
    this.timer = null;
    /** 最近一次有网络活动的时刻：判活用，iOS 挂起后靠它识别“假死” */
    this.lastTick = Date.now();
    /* --------------------------- 同步 --------------------------- */
    this.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0 };
    /** 当前同步进度：阶段、已完成/总数、已完成字节/总字节 */
    this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
    this.lastPaint = 0;
    this.progressNotice = null;
    /* ---------------------- 断线自动续传 ---------------------- */
    this.retryTimer = null;
    this.failCount = 0;
    /* ------------------------ 自动热更新 ------------------------ */
    this.updateBusy = false;
    this.updateQueued = false;
    this.lastCheckAt = 0;
    /** 磁盘上 manifest.json 的版本。热更新后就地重载时，内存里的 manifest 还是旧的，只能自己读盘 */
    this.diskVersion = "";
    this.dirDeletes = /* @__PURE__ */ new Set();
    this.persistChain = Promise.resolve();
  }
  async onload() {
    var _a, _b, _c, _d, _e, _f, _g;
    const data = (_a = await this.loadData()) != null ? _a : {};
    this.settings = { ...DEFAULTS, ...(_b = data.settings) != null ? _b : {} };
    if (!this.settings.deviceId) {
      this.settings.deviceId = makeDeviceId();
      void this.persist();
    }
    this.files = (_c = data.files) != null ? _c : {};
    this.conflicts = (_d = data.conflicts) != null ? _d : [];
    this.logs = (_e = data.logs) != null ? _e : [];
    this.folders = (_f = data.folders) != null ? _f : {};
    this.dirtyDeleted = new Set((_g = data.dirtyDeleted) != null ? _g : []);
    this.renames = Array.isArray(data.renames) ? data.renames : [];
    this.deferred = new Map(
      (Array.isArray(data.pendingPull) ? data.pendingPull : []).map((e) => [e.path, e])
    );
    void this.readDiskVersion();
    this.statusEl = this.addStatusBarItem();
    this.setStatus(this.settings.paused ? "\u4E91\u540C\u6B65 \xB7 \u5DF2\u6682\u505C" : "\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
    this.ribbonEl = this.addRibbonIcon("refresh-cw", "\u4E91\u540C\u6B65\uFF1A\u7ACB\u5373\u540C\u6B65", () => this.sync(true));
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
        new import_obsidian.Notice(this.settings.paused ? "\u5DF2\u6682\u505C\u81EA\u52A8\u540C\u6B65\uFF1B\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528" : "\u5DF2\u6062\u590D\u81EA\u52A8\u540C\u6B65");
        this.startWatch();
        this.restartTimer();
      }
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
      callback: () => void this.checkUpdate(false, true)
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
    this.registerVaultEvents();
    try {
      this.registerEvent(
        this.app.workspace.on("file-open", (f) => {
          if (f instanceof import_obsidian.TFile) void this.checkOpenFileConflict(f);
        })
      );
    } catch (e) {
    }
    this.app.workspace.onLayoutReady(() => {
      if (this.settings.serverUrl) void this.sync(false);
      this.restartTimer();
      this.startWatch();
      globalThis.setTimeout(() => void this.checkUpdate(true), 1e4);
      this.registerInterval(globalThis.setInterval(() => void this.checkUpdate(true), 6 * 3600 * 1e3));
    });
  }
  async onunload() {
    var _a, _b;
    try {
      if (typeof document !== "undefined") document.body.classList.remove("cms-settings-open");
    } catch (e) {
    }
    this.stopTimer();
    this.stopWatch();
    this.clearRetry();
    if (this.editTimer !== null) {
      globalThis.clearTimeout(this.editTimer);
      this.editTimer = null;
    }
    if (this.pendingSyncTimer !== null) {
      globalThis.clearTimeout(this.pendingSyncTimer);
      this.pendingSyncTimer = null;
    }
    if (this.persistTimer !== null) {
      globalThis.clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    try {
      (_b = (_a = this.progressNotice) == null ? void 0 : _a.hide) == null ? void 0 : _b.call(_a);
    } catch (e) {
    }
    this.progressNotice = null;
    try {
      await this.persist();
    } catch (e) {
    }
  }
  /** 监听仓库改动：停笔 4 秒后只把改动过的文件推上去 */
  registerVaultEvents() {
    const vault = this.app.vault;
    const watch = (evt, fn) => {
      try {
        this.registerEvent(vault.on(evt, fn));
      } catch (e) {
      }
    };
    watch("modify", (f) => {
      if (f instanceof import_obsidian.TFile) this.noteChange(f.path);
    });
    watch("create", (f) => {
      if (f instanceof import_obsidian.TFile) this.noteChange(f.path);
    });
    watch("delete", (f) => {
      if (f == null ? void 0 : f.path) this.noteDeleted(f.path);
    });
    watch("rename", (f, oldPath) => {
      var _a, _b;
      if (f instanceof import_obsidian.TFolder || Array.isArray(f == null ? void 0 : f.children)) this.noteFolderRename(String((_a = f == null ? void 0 : f.path) != null ? _a : ""), oldPath);
      else if (f instanceof import_obsidian.TFile || typeof (f == null ? void 0 : f.extension) === "string") this.noteRename(String((_b = f == null ? void 0 : f.path) != null ? _b : ""), oldPath);
    });
  }
  isSelfEvent(path) {
    if (Date.now() < this.suppressEventsUntil) return true;
    if (!path) return false;
    const until = this.remoteWriteUntil.get(path);
    if (!until) return false;
    if (Date.now() < until) return true;
    this.remoteWriteUntil.delete(path);
    return false;
  }
  /** 远端写盘会触发 modify/create，别把它当成用户编辑；path 精确到文件，避免大文件写盘超时后自激 */
  beginRemoteWrite(path) {
    this.suppressEventsUntil = Date.now() + 1500;
    if (path) this.remoteWriteUntil.set(path, Date.now() + 5e3);
    if (this.remoteWriteUntil.size > 512) {
      const now = Date.now();
      for (const [p, t] of this.remoteWriteUntil) {
        if (t <= now) this.remoteWriteUntil.delete(p);
      }
    }
  }
  noteChange(path) {
    if (this.isSelfEvent(path) || this.isExcluded(path)) return;
    let cancelled = this.dirtyDeleted.delete(path);
    let i = path.indexOf("/");
    while (i > 0) {
      if (this.dirtyDeleted.delete(path.slice(0, i))) cancelled = true;
      i = path.indexOf("/", i + 1);
    }
    this.dirty.add(path);
    this.scheduleEditSync();
    if (cancelled) this.schedulePersist();
  }
  noteDeleted(path) {
    if (this.isSelfEvent(path) || this.isExcluded(path)) return;
    this.dirtyDeleted.add(path);
    this.dirty.delete(path);
    this.scheduleEditSync();
    this.schedulePersist();
  }
  noteRename(to, from) {
    if (this.isSelfEvent(to) || this.isSelfEvent(from) || !to || !from) return;
    if (this.isExcluded(to) || this.isExcluded(from)) return;
    this.renames.push({ from, to });
    this.dirty.add(to);
    this.dirtyDeleted.add(from);
    this.scheduleEditSync();
    this.schedulePersist();
  }
  /** 目录改名：复用 /v1/rename，服务端会递归迁移子路径和历史；文件/目录前缀的记录由 pushRenames 搬 */
  noteFolderRename(to, from) {
    if (this.isSelfEvent(to) || this.isSelfEvent(from) || !to || !from) return;
    if (this.isExcluded(to) || this.isExcluded(from)) return;
    this.renames.push({ from, to });
    this.dirtyDeleted.add(from);
    this.scheduleEditSync();
    this.schedulePersist();
  }
  scheduleEditSync() {
    if (!this.settings.syncOnEdit || !this.settings.serverUrl) return;
    if (this.editTimer !== null) globalThis.clearTimeout(this.editTimer);
    this.editTimer = globalThis.setTimeout(() => {
      this.editTimer = null;
      void this.sync(false, true);
    }, 4e3);
  }
  restartTimer() {
    this.stopTimer();
    if (this.settings.paused) return;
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
  /**
   * 长轮询监听：服务端最多挂 25 秒，有变化立刻返回。
   * 比 WebSocket 简单，requestUrl 和手机端都能用；失败就退回定时同步。
   */
  startWatch() {
    this.stopWatch();
    if (!this.settings.realtime || !this.settings.serverUrl || this.settings.paused) return;
    this.watchStopped = false;
    const gen = ++this.watchGen;
    void this.watchLoop(gen);
  }
  stopWatch() {
    this.watchStopped = true;
    this.watchGen++;
    if (this.watchTimer !== null) {
      globalThis.clearTimeout(this.watchTimer);
      this.watchTimer = null;
    }
  }
  async watchLoop(gen) {
    var _a;
    const alive = () => !this.watchStopped && gen === this.watchGen;
    while (alive()) {
      let changed = false;
      try {
        const res = await this.req(
          {
            url: this.url(
              `/v1/watch?vault=${encodeURIComponent(this.settings.vaultId)}&since=${this.settings.lastRev}&timeout=25`
            ),
            method: "GET",
            headers: this.headers(),
            throw: false
          },
          35e3
        );
        if (!alive()) return;
        if (res.status === 200 && ((_a = res.json) == null ? void 0 : _a.changed)) {
          changed = true;
          if (this.syncing) this.pendingSync = true;
          else await this.sync(false);
        } else if (res.status === 401 || res.status === 403) {
          this.stopWatch();
          return;
        } else if (res.status >= 400) {
          await sleep(1e4);
          continue;
        }
      } catch (e) {
        if (!alive()) return;
        await sleep(1e4);
        continue;
      }
      if (!alive()) return;
      await sleep(changed ? this.failCount > 0 ? 15e3 : 3e3 : 1200);
    }
  }
  /* --------------------------- 请求 --------------------------- */
  url(p) {
    if (/^https?:\/\//i.test(p)) return p;
    return this.settings.serverUrl.replace(/\/+$/, "") + p;
  }
  headers() {
    const h = {};
    if (this.settings.token) h["X-Sync-Token"] = this.settings.token;
    if (this.settings.deviceId) h["X-Device-Id"] = this.settings.deviceId;
    if (this.settings.deviceName) h["X-Device-Name"] = this.settings.deviceName;
    const platform = this.platformName();
    if (platform) h["X-Device-Platform"] = platform;
    return h;
  }
  /** 服务器用来显示“什么设备”，不追求精确 */
  platformName() {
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
  /** 绝对地址（GitHub）不带同步令牌，避免把令牌发给第三方 */
  headersFor(p) {
    if (/^https?:\/\//i.test(p)) return {};
    return this.headers();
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
  /** 网络抖动重试 3 次；4xx 是逻辑错误，重试没意义，直接抛。429 例外：它是限流，等一会儿再来。 */
  async withRetry(fn) {
    var _a, _b, _c, _d;
    let last = null;
    for (let i = 0; i < 3; i++) {
      try {
        return await fn();
      } catch (e) {
        last = e;
        const m = /HTTP (\d{3})/.exec(String((_a = e == null ? void 0 : e.message) != null ? _a : e));
        const code = m ? Number(m[1]) : 0;
        if (code === 429) {
          const h = (_b = e == null ? void 0 : e.headers) != null ? _b : {};
          const ra = Number((_d = (_c = h["retry-after"]) != null ? _c : h["Retry-After"]) != null ? _d : 0);
          if (i < 2) {
            await sleep(Math.min(3e4, ra > 0 ? ra * 1e3 : 5e3 * (i + 1)));
            continue;
          }
        }
        if (code && code < 500 && code !== 429) throw e;
        if (i < 2) await sleep(500 * (i + 1));
      }
    }
    throw last;
  }
  async post(p, payload, timeoutMs = 12e4, extraHeaders = {}) {
    return this.withRetry(async () => {
      var _a, _b;
      const res = await this.req(
        {
          url: this.url(p),
          method: "POST",
          headers: { ...this.headers(), ...extraHeaders },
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
  /** 不重试的一次性 GET；更新检查用，失败就失败，不能拖住一轮 */
  async getJsonOnce(p, timeoutMs) {
    try {
      const res = await this.req(
        { url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false },
        timeoutMs
      );
      if (res.status >= 400) return null;
      return res.json;
    } catch (e) {
      return null;
    }
  }
  async getJson(p, timeoutMs = 3e4) {
    return this.withRetry(async () => {
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
      return res.json;
    });
  }
  async getBin(p, timeoutMs = 12e4) {
    return this.withRetry(async () => {
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
      if (res.status >= 400) throw new Error(`${p} -> HTTP ${res.status}`);
      return res.arrayBuffer;
    });
  }
  async getText(p, timeoutMs = 6e4) {
    return this.withRetry(async () => {
      var _a;
      const res = await this.req({ url: this.url(p), method: "GET", headers: this.headersFor(p), throw: false }, timeoutMs);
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
    var _a, _b, _c, _d, _e, _f, _g, _h, _i;
    try {
      (_a = this.statusEl) == null ? void 0 : _a.setText(text);
    } catch (e) {
    }
    try {
      (_c = (_b = this.ribbonEl) == null ? void 0 : _b.setAttribute) == null ? void 0 : _c.call(_b, "aria-label", text);
      (_e = (_d = this.ribbonEl) == null ? void 0 : _d.setAttribute) == null ? void 0 : _e.call(_d, "title", text);
      if (text.includes("\u540C\u6B65\u4E2D")) (_g = (_f = this.ribbonEl) == null ? void 0 : _f.addClass) == null ? void 0 : _g.call(_f, "cms-ribbon-busy");
      else (_i = (_h = this.ribbonEl) == null ? void 0 : _h.removeClass) == null ? void 0 : _i.call(_h, "cms-ribbon-busy");
    } catch (e) {
    }
  }
  async sync(manual, incremental = false) {
    var _a, _b, _c;
    if (this.settings.paused && !manual) return;
    if (this.syncing) {
      this.pendingSync = true;
      this.pendingManual = this.pendingManual || manual;
      if (manual) new import_obsidian.Notice("\u6B63\u5728\u540C\u6B65\u4E2D\uFF0C\u5B8C\u6210\u540E\u518D\u8DD1\u4E00\u8F6E");
      return;
    }
    if (!this.settings.serverUrl) {
      if (manual) new import_obsidian.Notice("\u5148\u5230\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u586B\u670D\u52A1\u5668\u5730\u5740");
      return;
    }
    this.syncing = true;
    this.lastTick = Date.now();
    this.clearRetry();
    const token = ++this.runToken;
    this.stats = { push: 0, pull: 0, del: 0, conflict: 0, moved: 0, dirs: 0, failed: 0, skipped: 0, kept: 0 };
    this.runIssues = { conflict: 0, backup: 0, deleteRefused: 0, oversize: 0, sample: [] };
    this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
    this.setStatus("\u4E91\u540C\u6B65 \xB7 \u540C\u6B65\u4E2D\u2026");
    try {
      (_b = (_a = this.progressNotice) == null ? void 0 : _a.hide) == null ? void 0 : _b.call(_a);
    } catch (e) {
    }
    this.progressNotice = null;
    const notice = manual ? new import_obsidian.Notice("\u4E91\u540C\u6B65\u4E2D\u2026", 0) : null;
    this.progressNotice = manual ? notice : null;
    let ok = false;
    try {
      if (this.settings.lastRev === 0 || this.fullRescan) {
        const first = this.settings.lastRev === 0;
        const pulled = await this.pullChanges(this.fullRescan);
        if (!pulled) {
          throw new Error(
            `${first ? "\u9996\u6B21\u540C\u6B65" : "\u5168\u91CF\u91CD\u626B"}\u62C9\u53D6\u672A\u5B8C\u6210\uFF0C\u5DF2\u4E2D\u6B62\u4E0A\u4F20\uFF0C\u907F\u514D\u628A\u4E91\u7AEF\u6587\u4EF6\u8BEF\u5224\u4E3A\u672C\u5730\u5220\u9664\uFF1B\u7A0D\u540E\u4F1A\u81EA\u52A8\u91CD\u8BD5`
          );
        }
        await this.pushChanges(false);
        await this.pullChanges();
        this.fullRescan = false;
      } else {
        const pulled = await this.pullChanges();
        if (!pulled) {
          throw new Error("\u62C9\u53D6\u672A\u5B8C\u6210\uFF0C\u5DF2\u4E2D\u6B62\u4E0A\u4F20\uFF0C\u907F\u514D\u5728\u65E7 base \u4E0A\u76F2\u76EE\u5408\u5E76\uFF1B\u7A0D\u540E\u4F1A\u81EA\u52A8\u91CD\u8BD5");
        }
        await this.pushChanges(incremental);
        await this.pullChanges();
      }
      this.settings.lastSync = Date.now();
      await this.persist();
      this.failCount = 0;
      ok = true;
      const s = this.stats;
      const issues = this.issueSummary();
      let msg = `\u4E0A\u4F20 ${s.push}\uFF5C\u4E0B\u8F7D ${s.pull}\uFF5C\u5220\u9664 ${s.del}` + (s.dirs ? `\uFF5C\u76EE\u5F55 ${s.dirs}` : "") + (s.conflict ? `\uFF5C\u51B2\u7A81 ${s.conflict}` : "") + (s.moved ? `\uFF5C\u91CD\u547D\u540D ${s.moved}` : "") + (s.skipped ? `\uFF5C\u8DF3\u8FC7 ${s.skipped}` : "") + (s.kept ? `\uFF5C\u4FDD\u7559\u672C\u5730 ${s.kept}` : "") + (s.failed ? `\uFF5C\u5931\u8D25 ${s.failed}` : "");
      if (issues) msg += `\uFF5C${issues}`;
      this.recordLog(s.failed === 0, msg);
      this.progress = { phase: "", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
      this.setStatus(
        s.failed ? `\u4E91\u540C\u6B65 \xB7 \u90E8\u5206\u5B8C\u6210\uFF0C${s.failed} \u4E2A\u5931\u8D25` : s.conflict ? `\u4E91\u540C\u6B65 \xB7 \u51B2\u7A81 ${s.conflict}` : `\u4E91\u540C\u6B65 \xB7 ${(/* @__PURE__ */ new Date()).toLocaleTimeString().slice(0, 5)}`
      );
      if (manual || s.conflict || s.failed || issues || s.push + s.pull + s.del + s.dirs > 0) {
        if (s.failed) msg += "\uFF1B\u5931\u8D25\u7684\u6587\u4EF6\u4E0B\u6B21\u540C\u6B65\u4F1A\u81EA\u52A8\u91CD\u8BD5";
        new import_obsidian.Notice(msg, s.conflict || s.failed || issues ? 8e3 : 4e3);
      }
    } catch (e) {
      const msg = String((_c = e == null ? void 0 : e.message) != null ? _c : e);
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
      try {
        notice == null ? void 0 : notice.hide();
      } catch (e) {
      }
      if (this.progressNotice === notice) this.progressNotice = null;
      if (token === this.runToken) {
        this.syncing = false;
        this.kickQueuedUpdate();
        if (this.pendingSync || ok && this.stats.failed === 0 && (this.dirty.size || this.dirtyDeleted.size || this.renames.length)) {
          const runManual = this.pendingManual;
          this.pendingSync = false;
          this.pendingManual = false;
          if (this.pendingSyncTimer !== null) globalThis.clearTimeout(this.pendingSyncTimer);
          this.pendingSyncTimer = globalThis.setTimeout(() => {
            this.pendingSyncTimer = null;
            void this.sync(runManual, !runManual);
          }, 1500);
        }
      }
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
    if (msg.includes("\u5B89\u5168\u68C0\u67E5\uFF1A")) return 0;
    const m = /HTTP (\d{3})/.exec(msg);
    if (m && Number(m[1]) === 429) {
      if (this.failCount >= 8) return 0;
      this.failCount++;
      this.clearRetry();
      const delay2 = Math.min(6e4, 1e4 * this.failCount);
      this.setStatus(`\u4E91\u540C\u6B65 \xB7 \u88AB\u9650\u6D41\uFF0C${Math.round(delay2 / 1e3)} \u79D2\u540E\u91CD\u8BD5`);
      this.retryTimer = globalThis.setTimeout(() => {
        this.retryTimer = null;
        void this.sync(false);
      }, delay2);
      return delay2;
    }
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
      this.runToken++;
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
  /** 正在跑的代码版本（热更新写盘后重启前，这个版本不会变） */
  runningVersion() {
    return this.manifest.version;
  }
  /** 磁盘上已安装的版本：热更新后会比 runningVersion 新，提示“重启生效” */
  installedVersion() {
    return this.diskVersion && isNewerVersion(this.diskVersion, this.manifest.version) ? this.diskVersion : this.manifest.version;
  }
  /** 兼容旧调用：更新基线看的是磁盘版本，不是正在跑的版本 */
  currentVersion() {
    return this.installedVersion();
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
  /** auto=自动装、notify=只提示、off=不检查；老配置里的 autoUpdate 布尔值照样认 */
  updateMode() {
    if (this.settings.updateMode === "auto" || this.settings.updateMode === "notify" || this.settings.updateMode === "off") {
      return this.settings.updateMode;
    }
    return this.settings.autoUpdate === false ? "off" : "auto";
  }
  /** 从 GitHub Release 取最新版本；只走 github.com 的 release 直链，不依赖 api.github.com */
  async githubRelease() {
    var _a;
    const manifestUrl = `${GITHUB_DL_LATEST}/manifest.json`;
    try {
      const man = await this.getJsonOnce(manifestUrl, 6e3);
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
  /** 把排队的手动检查放出去；同步和更新检查共用 */
  kickQueuedUpdate() {
    if (!this.updateQueued) return;
    if (this.syncing) return;
    this.updateQueued = false;
    globalThis.setTimeout(() => void this.checkUpdate(false, true), 100);
  }
  /** 从服务器或 GitHub 拿新版本。manual=true 表示用户主动点了「检查更新」 */
  async checkUpdate(silent, manual = false) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l;
    if (this.updateBusy) {
      if (manual) {
        this.updateQueued = true;
        new import_obsidian.Notice("\u6B63\u5728\u68C0\u67E5\u66F4\u65B0\uFF0C\u5B8C\u6210\u540E\u518D\u8DD1\u4E00\u8F6E", 4e3);
      }
      return;
    }
    if (!manual && this.updateMode() === "off") return;
    if (silent && Date.now() - this.lastCheckAt < 6e4) return;
    this.lastCheckAt = Date.now();
    if (this.syncing) {
      if (manual) {
        this.updateQueued = true;
        new import_obsidian.Notice("\u6B63\u5728\u540C\u6B65\uFF0C\u7ED3\u675F\u540E\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0", 5e3);
      } else {
        globalThis.setTimeout(() => void this.checkUpdate(silent, manual), 6e4);
      }
      return;
    }
    this.updateBusy = true;
    try {
      const [info, gh] = await Promise.all([
        this.getJsonOnce("/v1/plugin/latest", 6e3),
        this.githubRelease()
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
        this.latestRemote = { version: remote, checkedAt: Date.now() };
        this.remoteNotes = (pack == null ? void 0 : pack.source) === "server" && Array.isArray(info == null ? void 0 : info.notes) ? info.notes.map((x) => String(x)) : [];
      }
      if (!remote) {
        if (!silent) new import_obsidian.Notice("\u68C0\u67E5\u66F4\u65B0\u5931\u8D25\uFF1A\u670D\u52A1\u5668\u548C GitHub \u90FD\u8FDE\u4E0D\u4E0A", 6e3);
        return;
      }
      const cur = await this.readDiskVersion();
      const done = (_f = this.settings.installedVersion) != null ? _f : "";
      const baseline = isNewerVersion(done, cur) ? done : cur;
      if (!remote || !isNewerVersion(remote, baseline)) {
        if (!silent) new import_obsidian.Notice(`\u5DF2\u662F\u6700\u65B0\u7248\u672C ${cur}`);
        return;
      }
      if (this.updateMode() === "notify" && !manual) {
        new import_obsidian.Notice(`\u53D1\u73B0\u65B0\u7248\u672C ${remote}\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u624B\u52A8\u66F4\u65B0`, 8e3);
        return;
      }
      const needApp = String((_h = (_g = pack == null ? void 0 : pack.manifest) == null ? void 0 : _g.minAppVersion) != null ? _h : "");
      const haveApp = String((_i = this.app.appVersion) != null ? _i : "");
      if (needApp && haveApp && isNewerVersion(needApp, haveApp)) {
        new import_obsidian.Notice(`\u65B0\u7248\u672C\u9700\u8981 Obsidian ${needApp}\uFF0C\u5F53\u524D\u662F ${haveApp}\uFF0C\u5DF2\u8DF3\u8FC7`, 1e4);
        return;
      }
      const n = new import_obsidian.Notice(`\u6B63\u5728\u66F4\u65B0\u5230 ${remote}\u2026`, 0);
      const expected = String((_j = pack == null ? void 0 : pack.sha256) != null ? _j : "");
      const expectSize = Number((_k = pack == null ? void 0 : pack.size) != null ? _k : 0);
      const buf = await this.getBin(pack.mainUrl, 18e4);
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
      const dir = this.pluginDir();
      const adapter = this.app.vault.adapter;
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
      const manOk = (pack == null ? void 0 : pack.manifest) && pack.manifest.id === this.manifest.id ? pack.manifest : null;
      await adapter.write(
        `${dir}/manifest.json`,
        JSON.stringify(manOk != null ? manOk : { ...this.manifest, version: remote }, null, "	")
      );
      try {
        const css = await this.getText(pack.stylesUrl);
        if (css.trim()) await adapter.write(`${dir}/styles.css`, css);
      } catch (e) {
      }
      this.settings.installedVersion = remote;
      this.diskVersion = remote;
      await this.persist();
      n.hide();
      if (!silent) {
        try {
          new UpdateReadyModal(this, remote).open();
        } catch (e) {
          new import_obsidian.Notice(`\u63D2\u4EF6\u5DF2\u66F4\u65B0\u5230 ${remote}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548`, 1e4);
        }
      } else {
        new import_obsidian.Notice(`\u63D2\u4EF6\u5DF2\u66F4\u65B0\u5230 ${remote}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548`, 1e4);
      }
    } catch (e) {
      if (!silent) {
        new import_obsidian.Notice(`\u66F4\u65B0\u5931\u8D25\uFF1A${(_l = e == null ? void 0 : e.message) != null ? _l : e}\uFF1B\u53EF\u4EE5\u5728 BRAT \u91CC\u70B9 Check for updates \u66F4\u65B0`, 12e3);
      }
    } finally {
      this.updateBusy = false;
      this.kickQueuedUpdate();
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
    void this.persist();
  }
  getExcludeList() {
    return this.settings.excluded.split(",").map((s) => s.trim()).filter(Boolean);
  }
  async setExcludeList(list) {
    const uniq = Array.from(
      new Set(list.map((s) => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
    );
    this.settings.excluded = uniq.join(", ");
    this.fullRescan = true;
    await this.persist();
  }
  isExcluded(p) {
    const segs = p.split("/");
    if (segs.includes(".git") || segs.includes(".obsidian") || segs.includes(".trash")) return true;
    return this.getExcludeList().some((x) => p === x || p.startsWith(x + "/"));
  }
  async mtimeOf(path) {
    var _a;
    try {
      const st = await this.app.vault.adapter.stat(path);
      return st ? Number((_a = st.mtime) != null ? _a : 0) : 0;
    } catch (e) {
      return 0;
    }
  }
  /** 索引里看不到不代表文件没了：删除前直接问文件系统 */
  async pathExists(p) {
    if (this.app.vault.getAbstractFileByPath(p)) return true;
    try {
      const st = await this.app.vault.adapter.stat(p);
      if (st) return true;
    } catch (e) {
    }
    try {
      const listed = await this.app.vault.adapter.list(p);
      return !!listed;
    } catch (e) {
      return false;
    }
  }
  /* ---------- 上传：只送改动，服务端负责合并 ---------- */
  /* ---------- 大文件分块上传 ---------- */
  async uploadChunked(f, rec, size, readChunk, sha256 = "") {
    var _a;
    const init = await this.post("/v1/upload/init", {
      vault: this.settings.vaultId,
      path: f.path,
      device: this.settings.deviceName,
      base: rec ? rec.hash : "",
      size,
      mtime: Math.round(f.stat.mtime),
      // 整个文件的 sha256；服务端 finish 时会拿它校验拼接结果，旧服务端会忽略
      sha256: sha256 || void 0
    });
    const id = init.upload_id;
    let offset = init.offset || 0;
    if (init.resumed && offset > 0) {
      this.setStatus(`\u4E91\u540C\u6B65 \xB7 \u7EED\u4F20 ${f.name} ${Math.floor(offset / size * 100)}%`);
    }
    while (offset < size) {
      const end = Math.min(offset + CHUNK_SIZE, size);
      const slice = await readChunk(offset, end);
      let attempt = 0;
      for (; ; ) {
        let res;
        try {
          res = await this.req(
            {
              url: this.url(
                `/v1/upload/chunk?vault=${encodeURIComponent(this.settings.vaultId)}&id=${id}&offset=${offset}`
              ),
              method: "POST",
              headers: this.headers(),
              contentType: "application/octet-stream",
              body: slice,
              throw: false
            },
            12e4
          );
        } catch (e) {
          if (++attempt >= 3) throw e;
          await sleep(1e3 * attempt);
          continue;
        }
        if (res.status === 409) {
          const n = Number((_a = res.json) == null ? void 0 : _a.offset);
          if (!Number.isFinite(n) || n < 0) {
            throw new Error("\u5206\u5757\u4E0A\u4F20\u5BF9\u4E0D\u4E0A\u504F\u79FB\uFF08HTTP 409 \u4E14\u6CA1\u6709 offset\uFF09\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20");
          }
          if (n === offset && ++attempt >= 3) {
            throw new Error(`\u5206\u5757\u4E0A\u4F20\u504F\u79FB\u65E0\u6CD5\u5BF9\u9F50\uFF08${offset}/${size}\uFF09\uFF0C\u4E0B\u6B21\u540C\u6B65\u4F1A\u7EED\u4F20`);
          }
          offset = n;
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
  /**
   * 桌面端直接按偏移读磁盘，避免为了分块上传先把整个大文件 readBinary 进内存。
   * 手机端没有 Node fs，返回 null，调用方退回原来的整份读取（受 maxFileMB 保护）。
   */
  desktopReader(path) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    try {
      const g = globalThis;
      const req = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
      if (!req) return null;
      const fs = req("fs");
      const base = (_d = (_c = this.app.vault.adapter) == null ? void 0 : _c.getBasePath) == null ? void 0 : _d.call(_c);
      if (!fs || !base) return null;
      const full = String(base).replace(/[\\/]+$/, "") + "/" + path;
      if (!fs.existsSync(full)) return null;
      const fd = fs.openSync(full, "r");
      const B = (_h = (_f = g.Buffer) != null ? _f : (_e = g.window) == null ? void 0 : _e.Buffer) != null ? _h : (_g = req("buffer")) == null ? void 0 : _g.Buffer;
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
  /** 流式算整个文件的 sha256：桌面端有 Node crypto；算不出来就返回空串，不带字段 */
  async hashReader(reader, size) {
    var _a, _b;
    try {
      const g = globalThis;
      const req = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
      const crypto = req == null ? void 0 : req("crypto");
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
  /** 当前本地状态；读不到返回 null（按“已变化”处理，宁可下轮重推也不覆盖新编辑） */
  async currentStat(path) {
    var _a, _b;
    try {
      const st = await this.app.vault.adapter.stat(path);
      return st ? { mtime: Number((_a = st.mtime) != null ? _a : 0), size: Number((_b = st.size) != null ? _b : 0) } : null;
    } catch (e) {
      return null;
    }
  }
  /**
   * 应用上传结果。beforeMtime/beforeSize 是上传前记下的本地状态：
   * 上传期间用户又改了文件时不要覆写本地，也不要清 dirty，下一轮重新推送。
   * 返回 true 表示结果已应用到本地；false 表示本地在传输期间又变了。
   */
  async applyPushResult(f, res, beforeMtime, beforeSize) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    this.stats.push++;
    if (res.status === "moved" && res.moved_from) {
      this.stats.moved++;
    }
    const start = await this.currentStat(f.path);
    const raced = beforeMtime !== void 0 && (!start || Math.abs(start.mtime - beforeMtime) > 1 || start.size !== beforeSize);
    if (res.status === "deleted-remotely") {
      if (raced) {
        this.dirty.add(f.path);
        return false;
      }
      await this.handleDeletedRemotely(f, res);
      return true;
    }
    if (res.conflict_path) {
      this.stats.conflict++;
      const policy = (_a = this.settings.conflictPolicy) != null ? _a : "manual";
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
              remoteBuf = await this.fetchBlob(chosen);
            }
            await this.post("/v1/resolve", {
              vault: this.settings.vaultId,
              path: f.path,
              device: this.settings.deviceName,
              hash: chosen,
              conflict_path: res.conflict_path
            });
            if (remoteBuf) {
              this.beginRemoteWrite(f.path);
              await this.app.vault.modifyBinary(f, remoteBuf);
            }
            const now2 = raced ? start : await this.currentStat(f.path);
            this.files[f.path] = {
              hash: chosen,
              mtime: now2 ? now2.mtime : Date.now(),
              size: now2 ? now2.size : Number((_f = (_e = f.stat) == null ? void 0 : _e.size) != null ? _f : 0)
            };
            this.noteIssue("conflict", f.path);
            return !raced;
          } catch (e) {
            console.warn("\u4E91\u540C\u6B65\uFF1A\u81EA\u52A8\u89E3\u51B3\u51B2\u7A81\u5931\u8D25", e);
          }
        }
      }
      this.noteIssue("conflict", f.path);
      if (res.ours_hash) {
        this.conflicts = this.conflicts.filter((c) => c.path !== f.path);
        this.conflicts.push({
          path: f.path,
          oursHash: res.ours_hash,
          theirsHash: (_g = res.theirs_hash) != null ? _g : "",
          ts: Date.now(),
          conflictPath: res.conflict_path
        });
        if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
      }
    }
    if (res.content_b64 && !raced) {
      this.beginRemoteWrite(f.path);
      await this.app.vault.modifyBinary(f, b64ToAb(res.content_b64));
    }
    const now = raced ? start : await this.currentStat(f.path);
    this.files[f.path] = {
      hash: res.hash,
      mtime: now ? now.mtime : (_i = (_h = f.stat) == null ? void 0 : _h.mtime) != null ? _i : Date.now(),
      size: now ? now.size : Number((_k = (_j = f.stat) == null ? void 0 : _j.size) != null ? _k : 0)
    };
    return !raced;
  }
  /** 服务端返回 deleted-remotely：不复活墓碑；本地没改就删，改过就留本地副本 */
  async handleDeletedRemotely(f, res) {
    const rec = this.files[f.path];
    let same = false;
    try {
      const buf = await this.app.vault.readBinary(f);
      const h = await hashForCompare(f.path, buf);
      same = !!h && (h === res.hash || !!rec && h === rec.hash);
    } catch (e) {
      same = false;
    }
    if (same) {
      this.beginRemoteWrite(f.path);
      try {
        await this.app.vault.trash(f, true);
        this.stats.del++;
      } catch (e) {
      }
      delete this.files[f.path];
      this.dirty.delete(f.path);
      this.deferred.delete(f.path);
      return;
    }
    const copy = await this.preserveLocalCopy(f.path, f);
    if (!copy) {
      this.noteIssue("backup", f.path);
      this.dirty.add(f.path);
      return;
    }
    this.stats.kept++;
    this.noteIssue("backup", f.path);
    delete this.files[f.path];
    this.dirty.delete(f.path);
    this.deferred.delete(f.path);
  }
  /** 只有网络/超时、鉴权失败和 5xx 才值得中断整轮；4xx 和本地写盘错误都只影响单个文件 */
  isFatal(e) {
    var _a;
    const raw = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
    if (this.isMissingFileError(e)) return false;
    if (this.isLocalError(e)) return false;
    const m = /HTTP (\d{3})/.exec(raw);
    if (!m) return true;
    const code = Number(m[1]);
    if (code === 401 || code === 403) return true;
    if (code >= 500) return true;
    return false;
  }
  /** 本地磁盘/文件名/文件提供者错误：只跳过这个文件，不要中断整轮 */
  isLocalError(e) {
    var _a;
    const raw = String((_a = e == null ? void 0 : e.message) != null ? _a : e);
    if (/已超时|网络超时|net::|timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|EPIPE|socket hang up|fetch failed/i.test(raw)) {
      return false;
    }
    return /ENOSPC|EACCES|EPERM|EROFS|EBUSY|EINVAL|ENAMETOOLONG|EILSEQ|ENOTDIR|EISDIR|EEXIST|invalid (?:file|path|name)|filename|文件名|非法|路径不合法|file provider|NSFileProvider|iCloud|文件提供者/i.test(
      raw
    );
  }
  /** Obsidian/iOS 在文件被回收、iCloud 未下载完时抛出的“不存在”类错误 */
  isMissingFileError(e) {
    var _a;
    return /doesn'?t exist|does not exist|not found|ENOENT|no such file|不存在|未能打开文件/i.test(
      String((_a = e == null ? void 0 : e.message) != null ? _a : e)
    );
  }
  noteFailure(path, e) {
    this.stats.failed++;
    this.failedPaths.add(path);
    console.warn("[cloud-merge-sync] \u5355\u6587\u4EF6\u5931\u8D25:", path, e);
  }
  /** 逐文件的问题只计数，结束时合并成一条提示，避免一轮弹十几个窗 */
  noteIssue(kind, path) {
    this.runIssues[kind]++;
    if (this.runIssues.sample.length < 3 && !this.runIssues.sample.includes(path)) {
      this.runIssues.sample.push(path);
    }
  }
  issueSummary() {
    const r = this.runIssues;
    const parts = [];
    if (r.backup) parts.push(`\u5907\u4EFD ${r.backup}`);
    if (r.deleteRefused) parts.push(`\u62D2\u7EDD\u5220\u9664 ${r.deleteRefused}`);
    if (r.oversize) parts.push(`\u8D85\u9650 ${r.oversize}`);
    if (!parts.length) return "";
    const sample = r.sample.length ? `\uFF08${r.sample.slice(0, 2).join("\u3001")}${r.sample.length > 2 ? " \u7B49" : ""}\uFF09` : "";
    return parts.join("\uFF5C") + sample;
  }
  bulkDeleteHeaders() {
    return this.settings.allowBulkDelete ? { "X-Bulk-Delete-Confirm": "1" } : {};
  }
  /** 服务端批量删除保护：收到就中止本轮剩余 delete，展示服务端原文 */
  isBulkDeleteBlocked(e) {
    var _a, _b, _c, _d;
    return Number(e == null ? void 0 : e.status) === 409 && /批量删除保护/.test(String((_d = (_c = (_b = (_a = e == null ? void 0 : e.json) == null ? void 0 : _a.error) != null ? _b : e == null ? void 0 : e.text) != null ? _c : e == null ? void 0 : e.message) != null ? _d : ""));
  }
  /** 尽量取服务端 JSON 里的 error 文案，取不到再退回整条消息 */
  serverErrorText(e) {
    var _a, _b, _c;
    const j = e == null ? void 0 : e.json;
    if (j && typeof j === "object") return String((_b = (_a = j.error) != null ? _a : j.message) != null ? _b : JSON.stringify(j));
    if (e == null ? void 0 : e.text) return String(e.text);
    return String((_c = e == null ? void 0 : e.message) != null ? _c : e);
  }
  /**
   * 批量删除保护。手机端 Obsidian 刚更新/刚启动时，vault 的文件索引可能还没加载完，
   * 这时全量扫描会看到“0 个或明显变少的文件”，旧逻辑会把它们当成用户删除并推到云端。
   * 这里在发出任何 delete 之前做一次比例检查；文件和目录合并计算，分母是跟踪文件数 + 目录数。
   * 确认要批量删除的人可以临时打开设置里的开关。
   */
  assertDeleteSafety(localFiles, localEntries, fileDeletes, folderDeletes = []) {
    if (this.settings.allowBulkDelete) return;
    const trackedFiles = Object.keys(this.files).length;
    const trackedFolders = Object.keys(this.folders).length;
    const tracked = trackedFiles + trackedFolders;
    const totalDeletes = fileDeletes.length + folderDeletes.length;
    const fail = (detail) => {
      throw new Error(
        `\u5B89\u5168\u68C0\u67E5\uFF1A${detail}\uFF0C\u5DF2\u4E2D\u6B62\u672C\u8F6E\u540C\u6B65\uFF0C\u672A\u5220\u9664\u4EFB\u4F55\u4E91\u7AEF\u6587\u4EF6\u3002\u8BF7\u786E\u8BA4 Obsidian \u5DF2\u5B8C\u6210\u52A0\u8F7D\uFF1B\u5982\u786E\u5B9E\u8981\u6279\u91CF\u5220\u9664\uFF0C\u8BF7\u5728\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u4E34\u65F6\u6253\u5F00\u300C\u5141\u8BB8\u6279\u91CF\u5220\u9664\uFF08\u5371\u9669\uFF09\u300D\u3002`
      );
    };
    if (this.settings.lastRev > 0 && tracked > 0 && localEntries === 0) {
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
  /** 本地目录树：目录集合 + getAllLoadedFiles 数量，供建目录和删除闸门共用 */
  localFolders() {
    var _a;
    const vault = this.app.vault;
    const all = typeof vault.getAllLoadedFiles === "function" ? vault.getAllLoadedFiles() : [];
    const dirs = /* @__PURE__ */ new Set();
    for (const f of all) {
      if (!(f instanceof import_obsidian.TFolder) && !Array.isArray(f.children)) continue;
      const p = String((_a = f.path) != null ? _a : "");
      if (!p || p === "/" || this.isExcluded(p)) continue;
      dirs.add(p);
    }
    return { dirs, loaded: all.length };
  }
  /** 同步空目录：服务端只存文件时，新建仓库后空文件夹会消失 */
  async pushFolders(incremental, dirs) {
    if (incremental) return;
    for (const p of dirs) {
      if (this.folders[p]) continue;
      try {
        await this.post("/v1/folder", {
          vault: this.settings.vaultId,
          path: p,
          device: this.settings.deviceName
        });
        this.folders[p] = true;
        this.stats.dirs++;
      } catch (e) {
        if (this.isFatal(e)) throw e;
        this.noteFailure(p, e);
      }
    }
  }
  /**
   * 删除本地已不存在的目录：必须放在文件删除之后，且先子后父。
   * 目录下还有跟踪文件（删除失败、被改动、冲突）时保留目录，下一轮再试；
   * 服务端返回 409 need-children 说明里面还有存活子项，同样保留、不要循环重试。
   */
  async pushFolderDeletes(folderDeletes) {
    var _a, _b, _c, _d;
    let aborted = false;
    for (const p of folderDeletes) {
      if (aborted) break;
      if (!this.folders[p]) continue;
      if (this.app.vault.getAbstractFileByPath(p)) continue;
      const prefix = p + "/";
      if (Object.keys(this.files).some((f) => f === p || f.startsWith(prefix))) continue;
      try {
        await this.post(
          "/v1/delete",
          {
            vault: this.settings.vaultId,
            path: p,
            device: this.settings.deviceName,
            base: ""
          },
          12e4,
          this.bulkDeleteHeaders()
        );
        delete this.folders[p];
        this.dirtyDeleted.delete(p);
        for (const k of Array.from(this.deferred.keys())) {
          if (k === p || k.startsWith(p + "/")) this.deferred.delete(k);
        }
        this.folderNeedChildrenNotified.delete(p);
        this.stats.dirs++;
      } catch (e) {
        if (this.isBulkDeleteBlocked(e)) {
          this.stats.failed++;
          new import_obsidian.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${this.serverErrorText(e)}`, 1e4);
          aborted = true;
          break;
        }
        if (Number(e == null ? void 0 : e.status) === 409 && ((_a = e == null ? void 0 : e.json) == null ? void 0 : _a.status) === "need-children") {
          this.dirtyDeleted.delete(p);
          const info = (_b = e.json) != null ? _b : {};
          const children = Array.isArray(info.children) ? info.children.map((x) => String(x)) : [];
          const childCount = Number((_c = info.child_count) != null ? _c : children.length);
          console.warn("[cloud-merge-sync] \u76EE\u5F55\u5DF2\u4FDD\u7559\uFF08need-children\uFF09:", p, {
            child_count: childCount,
            children
          });
          if (!this.folderNeedChildrenNotified.has(p)) {
            this.folderNeedChildrenNotified.add(p);
            const err = String(
              (_d = info.error) != null ? _d : "\u76EE\u5F55\u91CC\u8FD8\u6709\u672A\u540C\u6B65\u6216\u5DF2\u88AB\u6539\u52A8\u7684\u6587\u4EF6\uFF0C\u5DF2\u4FDD\u7559\uFF1B\u8BF7\u5148\u5904\u7406\u8FD9\u4E9B\u6587\u4EF6"
            );
            new import_obsidian.Notice(`\u300C${p}\u300D${err}${childCount > 0 ? `\uFF08\u670D\u52A1\u7AEF\u8FD8\u6709 ${childCount} \u4E2A\u5B58\u6D3B\u5B50\u9879\uFF09` : ""}`, 1e4);
          }
          continue;
        }
        if (this.isFatal(e)) throw e;
        this.noteFailure(p, e);
      }
    }
  }
  /** 先把改名前后的对应关系告诉服务端，历史才不会在新路径上从零开始 */
  async pushRenames() {
    if (!this.renames.length) return;
    const list = this.renames;
    this.renames = [];
    for (const r of list) {
      if (this.isExcluded(r.from) || this.isExcluded(r.to)) continue;
      try {
        const res = await this.post("/v1/rename", {
          vault: this.settings.vaultId,
          from: r.from,
          to: r.to,
          device: this.settings.deviceName
        });
        if ((res == null ? void 0 : res.status) === "moved" || (res == null ? void 0 : res.status) === "kept") {
          const fromPrefix = r.from + "/";
          for (const p of Object.keys(this.files)) {
            if (p === r.from || p.startsWith(fromPrefix)) {
              const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
              this.files[np] = this.files[p];
              delete this.files[p];
              this.dirty.delete(np);
              this.dirtyDeleted.delete(p);
            }
          }
          for (const p of Object.keys(this.folders)) {
            if (p === r.from || p.startsWith(fromPrefix)) {
              const np = p === r.from ? r.to : r.to + p.slice(r.from.length);
              this.folders[np] = true;
              delete this.folders[p];
            }
          }
          if (this.folders[r.from]) {
            delete this.folders[r.from];
            this.folders[r.to] = true;
          }
          this.dirty.delete(r.to);
          this.dirtyDeleted.delete(r.from);
          this.stats.moved++;
        } else {
          console.warn("[cloud-merge-sync] \u670D\u52A1\u7AEF\u6CA1\u6709\u65E7\u8DEF\u5F84\uFF0C\u6539\u540D\u6309\u65B0\u5EFA+\u5220\u9664\u5904\u7406:", r.from, "\u2192", r.to);
        }
      } catch (e) {
        if (this.isFatal(e)) throw e;
        console.warn("[cloud-merge-sync] \u6539\u540D\u5931\u8D25\uFF0C\u6309\u65B0\u5EFA+\u5220\u9664\u5904\u7406:", r.from, "\u2192", r.to, e);
      }
    }
  }
  /** 全量轮里识别外部改名：旧路径已消失、新路径内容哈希相同，就走服务端 rename 迁移历史。 */
  async detectExternalMoves(all, deletes) {
    var _a, _b;
    const out = { deletes: /* @__PURE__ */ new Set(), news: /* @__PURE__ */ new Set() };
    const candidates = Array.from(new Set(deletes));
    for (const f of all) {
      if (this.files[f.path] || this.isExcluded(f.path)) continue;
      const size = Number((_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0);
      if (!size) continue;
      const sameSize = candidates.filter((p) => {
        const rec = this.files[p];
        return rec && (!rec.size || rec.size === size);
      });
      if (!sameSize.length) continue;
      const h = await this.hashForMove(f.path, size);
      if (!h) continue;
      const old = sameSize.find((p) => {
        var _a2;
        return ((_a2 = this.files[p]) == null ? void 0 : _a2.hash) === h;
      });
      if (!old) continue;
      try {
        const res = await this.post("/v1/rename", {
          vault: this.settings.vaultId,
          from: old,
          to: f.path,
          device: this.settings.deviceName
        });
        if ((res == null ? void 0 : res.status) === "moved" || (res == null ? void 0 : res.status) === "kept") {
          this.files[f.path] = { ...this.files[old], size };
          delete this.files[old];
          this.dirty.delete(f.path);
          this.dirtyDeleted.delete(old);
          out.deletes.add(old);
          out.news.add(f.path);
          this.stats.moved++;
        }
      } catch (e) {
        if (this.isFatal(e)) throw e;
      }
    }
    return out;
  }
  /** 只用于改名识别：桌面端流式算，手机端小文件退回内存。 */
  async hashForMove(path, size) {
    var _a, _b;
    try {
      const reader = this.desktopReader(path);
      if (reader) {
        try {
          const g = globalThis;
          const req = (_b = g.require) != null ? _b : (_a = g.window) == null ? void 0 : _a.require;
          const crypto = req == null ? void 0 : req("crypto");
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
        const f = this.app.vault.getAbstractFileByPath(path);
        if (f) return await sha256Hex(await this.app.vault.readBinary(f));
      }
    } catch (e) {
    }
    return "";
  }
  async pushChanges(incremental) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i;
    const token = this.runToken;
    await this.pushRenames();
    const tree = this.localFolders();
    await this.pushFolders(incremental, tree.dirs);
    const all = this.app.vault.getFiles();
    const seen = /* @__PURE__ */ new Set();
    const maxBytes = Math.max(0, Number((_a = this.settings.maxFileMB) != null ? _a : 0)) * 1024 * 1024;
    let todo = [];
    for (const f of all) {
      if (this.isExcluded(f.path)) continue;
      seen.add(f.path);
      if (incremental && !this.dirty.has(f.path)) continue;
      const rec = this.files[f.path];
      const size = (_c = (_b = f.stat) == null ? void 0 : _b.size) != null ? _c : 0;
      if (rec && !this.dirty.has(f.path)) {
        if (typeof rec.size === "number" && Math.abs(f.stat.mtime - rec.mtime) < 1 && rec.size === f.stat.size) {
          continue;
        }
        if (size <= BIG_THRESHOLD) {
          try {
            const buf = await this.app.vault.readBinary(f);
            const h = await hashForCompare(f.path, buf);
            if (h && h === rec.hash) {
              rec.mtime = f.stat.mtime;
              rec.size = f.stat.size;
              continue;
            }
          } catch (e) {
          }
        }
      } else if (rec && this.dirty.has(f.path) && size <= BIG_THRESHOLD) {
        try {
          const buf = await this.app.vault.readBinary(f);
          const h = await hashForCompare(f.path, buf);
          if (h && h === rec.hash) {
            rec.mtime = f.stat.mtime;
            rec.size = f.stat.size;
            this.dirty.delete(f.path);
            continue;
          }
        } catch (e) {
        }
      }
      todo.push(f);
    }
    const explicitDeletes = Array.from(this.dirtyDeleted).filter(
      (p) => !this.isExcluded(p) && !this.folders[p]
    );
    const inferredDeletes = incremental ? [] : Object.keys(this.files).filter((p) => !seen.has(p) && !this.isExcluded(p));
    let deletes = Array.from(/* @__PURE__ */ new Set([...explicitDeletes, ...inferredDeletes]));
    if (!incremental && this.settings.lastRev > 0 && deletes.length && deletes.length <= 100) {
      const moved = await this.detectExternalMoves(all, deletes);
      if (moved.deletes.size) {
        deletes = deletes.filter((p) => !moved.deletes.has(p));
        todo = todo.filter((f) => !moved.news.has(f.path));
      }
    }
    const rescued = [];
    if (deletes.length) {
      const gone = [];
      for (const p of deletes) {
        if (!await this.pathExists(p)) {
          gone.push(p);
          continue;
        }
        const rec = this.files[p];
        const explicit = this.dirtyDeleted.has(p);
        let same = false;
        if (explicit && rec) {
          const af = this.app.vault.getAbstractFileByPath(p);
          if (af instanceof import_obsidian.TFile) {
            try {
              same = await this.localMatchesRecord(af, p, rec);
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
          this.dirtyDeleted.delete(p);
          this.stats.kept++;
          continue;
        }
        if (explicit && !rec) {
          this.dirtyDeleted.delete(p);
          this.stats.kept++;
          continue;
        }
        seen.add(p);
        rescued.push(p);
      }
      deletes = gone;
    }
    let folderDeletes = incremental ? [] : Object.keys(this.folders).filter((p) => !tree.dirs.has(p) && !this.isExcluded(p)).sort((a, b) => pathDepth(b) - pathDepth(a));
    if (folderDeletes.length) {
      const goneFolders = [];
      for (const p of folderDeletes) {
        if (!await this.pathExists(p)) {
          goneFolders.push(p);
          continue;
        }
        const af = this.app.vault.getAbstractFileByPath(p);
        const empty = af && Array.isArray(af.children) ? af.children.length === 0 : false;
        if (this.dirtyDeleted.has(p) && empty) {
          try {
            this.beginRemoteWrite(p);
            await this.app.vault.adapter.rmdir(p, false);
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
      this.stats.kept += rescued.length;
      console.warn(`[cloud-merge-sync] \u7D22\u5F15\u6CA1\u52A0\u8F7D\u5168\uFF0C\u5DF2\u8DF3\u8FC7 ${rescued.length} \u4E2A\u5220\u9664`, rescued.slice(0, 5));
    }
    this.assertDeleteSafety(
      all.length,
      tree.loaded,
      deletes.filter((p) => !this.dirtyDeleted.has(p)),
      folderDeletes.filter((p) => !this.dirtyDeleted.has(p))
    );
    this.progress = {
      phase: "push",
      done: 0,
      total: todo.length + deletes.length + folderDeletes.length,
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
      const size = (_e = (_d = f.stat) == null ? void 0 : _d.size) != null ? _e : 0;
      if (!this.app.vault.getAbstractFileByPath(f.path)) {
        this.dirty.delete(f.path);
        this.progress.done++;
        this.progress.bytesDone += size;
        this.paint();
        continue;
      }
      if (maxBytes > 0 && size > maxBytes) {
        this.stats.skipped++;
        this.noteIssue("oversize", f.path);
        this.dirty.delete(f.path);
        this.progress.done++;
        this.progress.bytesDone += size;
        this.paint();
        continue;
      }
      try {
        let res;
        const beforeMtime = Number((_g = (_f = f.stat) == null ? void 0 : _f.mtime) != null ? _g : 0);
        const beforeSize = Number((_i = (_h = f.stat) == null ? void 0 : _h.size) != null ? _i : 0);
        if (size >= BIG_THRESHOLD) {
          const reader = this.desktopReader(f.path);
          if (reader) {
            try {
              const sha = await this.hashReader(reader, size);
              res = await this.uploadChunked(f, rec, size, reader.read, sha);
            } finally {
              reader.close();
            }
          } else {
            const buf = await this.app.vault.readBinary(f);
            res = await this.uploadChunked(f, rec, size, async (s, e) => buf.slice(s, e), await sha256Hex(buf));
          }
        } else {
          const buf = await this.app.vault.readBinary(f);
          res = await this.post("/v1/file", {
            vault: this.settings.vaultId,
            path: f.path,
            device: this.settings.deviceName,
            base: rec ? rec.hash : "",
            content_b64: abToB64(buf),
            mtime: Math.round(f.stat.mtime)
          });
        }
        const applied = await this.applyPushResult(f, res, beforeMtime, beforeSize);
        if (applied) {
          this.dirty.delete(f.path);
        } else {
          this.dirty.add(f.path);
          console.warn("[cloud-merge-sync] \u4E0A\u4F20\u671F\u95F4\u6587\u4EF6\u53C8\u88AB\u4FEE\u6539\uFF0C\u5DF2\u4FDD\u7559\u672C\u5730\u65B0\u5185\u5BB9:", f.path);
        }
      } catch (e) {
        if (this.isMissingFileError(e)) {
          this.dirty.delete(f.path);
        } else if (this.isFatal(e)) {
          throw e;
        } else {
          this.noteFailure(f.path, e);
        }
      }
      this.progress.done++;
      this.progress.bytesDone += size;
      this.paint();
      if (this.progress.done % 50 === 0) await this.persist();
    }
    let deleteAborted = false;
    for (const p of deletes) {
      if (token !== this.runToken) throw new Error(SUPERSEDED);
      const rec = this.files[p];
      if (!rec) {
        this.dirtyDeleted.delete(p);
        this.deferred.delete(p);
        this.progress.done++;
        this.paint();
        continue;
      }
      try {
        const res = await this.post(
          "/v1/delete",
          {
            vault: this.settings.vaultId,
            path: p,
            device: this.settings.deviceName,
            base: rec.hash
          },
          12e4,
          this.bulkDeleteHeaders()
        );
        if (res.status === "conflict") {
          this.noteIssue("deleteRefused", p);
          this.dirtyDeleted.delete(p);
          this.deferred.delete(p);
          try {
            await this.pullOne({
              path: p,
              hash: res.hash,
              mtime: res.mtime,
              deleted: false
            });
          } catch (e) {
            this.noteFailure(p, e);
          }
        } else {
          delete this.files[p];
          this.dirtyDeleted.delete(p);
          this.deferred.delete(p);
          this.stats.del++;
        }
      } catch (e) {
        if (this.isBulkDeleteBlocked(e)) {
          this.stats.failed++;
          new import_obsidian.Notice(`\u670D\u52A1\u7AEF\u62D2\u7EDD\u6279\u91CF\u5220\u9664\uFF1A${this.serverErrorText(e)}`, 1e4);
          deleteAborted = true;
          break;
        }
        if (this.isFatal(e)) throw e;
        this.noteFailure(p, e);
      }
      this.progress.done++;
      this.paint();
    }
    if (!deleteAborted) {
      await this.pushFolderDeletes(folderDeletes);
      this.progress.done += folderDeletes.length;
      this.paint();
    }
    for (const p of Array.from(this.dirtyDeleted)) {
      if (this.isExcluded(p)) this.dirtyDeleted.delete(p);
    }
    if (incremental) await this.persist();
  }
  async pullChanges(forceFull = false) {
    const token = this.runToken;
    const since = forceFull ? 0 : this.settings.lastRev;
    const q = `/v1/manifest?vault=${encodeURIComponent(this.settings.vaultId)}&since=${since}`;
    const man = await this.getJson(q);
    const fresh = /* @__PURE__ */ new Map();
    for (const e of man.entries) {
      if (!this.isExcluded(e.path)) fresh.set(e.path, e);
    }
    for (const [p, e] of this.deferred) {
      if (this.isExcluded(p)) continue;
      if (!fresh.has(p)) fresh.set(p, e);
    }
    const entries = Array.from(fresh.values());
    const live = entries.filter((e) => !e.deleted && !e.dir);
    const failedBefore = this.stats.failed;
    this.pullSkipped = 0;
    this.skippedEntries = [];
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
        return !e.deleted && !e.dir && ((_a = e.size) != null ? _a : 0) <= _CloudMergeSync.SMALL_FILE;
      });
      const rest = entries.filter((e) => {
        var _a;
        return e.deleted || e.dir || ((_a = e.size) != null ? _a : 0) > _CloudMergeSync.SMALL_FILE;
      });
      await this.pullBatch(small, 4);
      await this.pullBatch(rest, 1);
    } else {
      await this.pullBatch(entries, 1);
    }
    await this.cleanupDeletedDirs();
    this.deferred = new Map(this.skippedEntries.map((e) => [e.path, e]));
    if (this.stats.failed === failedBefore) {
      this.settings.lastRev = man.rev;
      return true;
    }
    return false;
  }
  /** 小批量并发拉取；大文件列表传 1，保持串行 */
  async pullBatch(list, concurrency) {
    const token = this.runToken;
    let idx = 0;
    let sincePersist = 0;
    let fatal = null;
    const worker = async () => {
      var _a;
      for (; ; ) {
        if (fatal) return;
        if (token !== this.runToken) throw new Error(SUPERSEDED);
        const i = idx++;
        if (i >= list.length) return;
        const e = list[i];
        try {
          const r = await this.pullOne(e);
          if (r === "skipped") this.pullSkipped++;
        } catch (err) {
          if (this.isFatal(err)) {
            fatal = err;
            return;
          }
          this.noteFailure(e.path, err);
        }
        this.progress.done++;
        this.progress.bytesDone += (_a = e.size) != null ? _a : 0;
        this.paint();
        if (++sincePersist % 50 === 0) await this.persist();
      }
    };
    const n = Math.max(1, Math.min(concurrency, list.length));
    if (!list.length) return;
    await Promise.all(Array.from({ length: n }, () => worker()));
    if (fatal) throw fatal;
  }
  async cleanupDeletedDirs() {
    for (const p of Array.from(this.dirDeletes)) {
      const af = this.app.vault.getAbstractFileByPath(p);
      if (!af || !(af instanceof import_obsidian.TFolder) && !Array.isArray(af.children)) {
        this.dirDeletes.delete(p);
        continue;
      }
      if (af.children && af.children.length > 0) {
        this.dirDeletes.delete(p);
        continue;
      }
      try {
        this.beginRemoteWrite(p);
        await this.app.vault.adapter.rmdir(p, false);
        this.dirDeletes.delete(p);
        this.stats.del++;
      } catch (e) {
        console.warn("\u4E91\u540C\u6B65\uFF1A\u5220\u9664\u7A7A\u76EE\u5F55\u5931\u8D25", p, e);
      }
    }
  }
  /** 从 `note (conflict iphone 20261206-221256).md` 反推主文件路径；不是冲突副本返回空串 */
  conflictMainPath(copyPath) {
    var _a;
    const slash = copyPath.lastIndexOf("/");
    const dir = slash >= 0 ? copyPath.slice(0, slash + 1) : "";
    const name = slash >= 0 ? copyPath.slice(slash + 1) : copyPath;
    const m = /^(.*) \(conflict [^/]+ \d{8}-\d{6}(?:-\d+)?\)(\.[^.]+)?$/.exec(name);
    if (!m) return "";
    return dir + m[1] + ((_a = m[2]) != null ? _a : "");
  }
  /** 拉到冲突副本时补一条冲突记录，保证另一台设备也能在「未处理的冲突」里看到 */
  notePulledConflict(copyPath, copyHash) {
    var _a, _b;
    const mainPath = this.conflictMainPath(copyPath);
    if (!mainPath) return;
    if (this.conflicts.some((c) => c.conflictPath === copyPath)) return;
    const mainRec = this.files[mainPath];
    const existing = this.conflicts.find((c) => c.path === mainPath);
    if (existing) {
      existing.conflictPath = copyPath;
      existing.theirsHash = copyHash;
      existing.oursHash = (_a = mainRec == null ? void 0 : mainRec.hash) != null ? _a : existing.oursHash;
      existing.ts = Date.now();
      return;
    }
    this.conflicts.push({
      path: mainPath,
      oursHash: (_b = mainRec == null ? void 0 : mainRec.hash) != null ? _b : "",
      theirsHash: copyHash,
      ts: Date.now(),
      conflictPath: copyPath
    });
    if (this.conflicts.length > 200) this.conflicts.splice(0, this.conflicts.length - 200);
  }
  /** 主文件后到/后更新时，把冲突记录里的服务端版本补齐，避免对比弹窗取不到 ours */
  refreshConflictOursHash(path, hash) {
    for (const c of this.conflicts) {
      if (c.path === path && !c.oursHash) c.oursHash = hash;
    }
  }
  /** 同目录备份名：名称 (local 设备 yyyyMMdd-HHmmss).扩展名 */
  backupPathFor(path) {
    const slash = path.lastIndexOf("/");
    const dir = slash >= 0 ? path.slice(0, slash) : "";
    const name = slash >= 0 ? path.slice(slash + 1) : path;
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    const dev = String(this.settings.deviceName || "device").replace(/[\\/:*?"<>|\s]+/g, "_") || "device";
    const d = /* @__PURE__ */ new Date();
    const p2 = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    const prefix = dir ? dir + "/" : "";
    let target = `${prefix}${base} (local ${dev} ${stamp})${ext}`;
    for (let i = 2; this.app.vault.getAbstractFileByPath(target); i++) {
      target = `${prefix}${base} (local ${dev} ${stamp}-${i})${ext}`;
    }
    return target;
  }
  /** 首拉遇到同名本地文件：复制成同目录副本；没有 vault.copy 就 readBinary + createBinary */
  async backupLocalFile(path, af) {
    const target = this.backupPathFor(path);
    const vault = this.app.vault;
    this.beginRemoteWrite(target);
    if (typeof vault.copy === "function") {
      await vault.copy(af, target);
      return target;
    }
    const buf = await vault.readBinary(af);
    await this.writeBinary(target, buf);
    return target;
  }
  /** 本地内容是否和服务端一致：文本走归一化哈希；读不到时退回 mtime，宁可少覆盖 */
  async localMatchesRecord(af, path, rec) {
    var _a, _b;
    if (!af || !rec) return false;
    const size = Number((_b = (_a = af.stat) == null ? void 0 : _a.size) != null ? _b : 0);
    if (size <= BIG_THRESHOLD) {
      try {
        const buf = await this.app.vault.readBinary(af);
        const h = await hashForCompare(path, buf);
        if (h) return h === rec.hash;
      } catch (e) {
      }
    }
    const cur = await this.mtimeOf(path);
    return Math.abs(cur - rec.mtime) <= 1;
  }
  /** 本地内容是否和服务端下发的这一版一致：文本走归一化哈希；任何一步读不到都算“不一致”（会备份） */
  async localMatchesRemote(af, path, buf) {
    try {
      const lh = await hashForCompare(path, await this.app.vault.readBinary(af));
      if (!lh) return false;
      const rh = await hashForCompare(path, buf);
      return !!rh && lh === rh;
    } catch (e) {
      return false;
    }
  }
  hasPendingDeleteAncestor(p) {
    let i = p.indexOf("/");
    while (i > 0) {
      if (this.dirtyDeleted.has(p.slice(0, i))) return true;
      i = p.indexOf("/", i + 1);
    }
    return false;
  }
  skipEntry(e) {
    this.skippedEntries.push(e);
    return "skipped";
  }
  /** 把本地文件复制成同目录副本，再把主路径删掉；失败返回空串，调用方必须 skip，不能继续删 */
  async preserveLocalCopy(path, af) {
    try {
      this.beginRemoteWrite(path);
      const backup = await this.backupLocalFile(path, af);
      this.beginRemoteWrite(path);
      await this.app.vault.trash(af, true);
      this.stats.del++;
      return backup;
    } catch (e) {
      console.warn("[cloud-merge-sync] \u4FDD\u7559\u672C\u5730\u526F\u672C\u5931\u8D25\uFF0C\u6682\u4E0D\u5904\u7406\u8FD9\u6761\u5220\u9664:", path, e);
      return "";
    }
  }
  async pullOne(e) {
    var _a, _b, _c;
    if (this.dirtyDeleted.has(e.path) || this.hasPendingDeleteAncestor(e.path)) {
      return this.skipEntry(e);
    }
    if (e.dir) {
      if (e.deleted) {
        for (const k of Array.from(this.deferred.keys())) {
          if (k === e.path || k.startsWith(e.path + "/")) this.deferred.delete(k);
        }
        this.dirDeletes.add(e.path);
        delete this.folders[e.path];
        return "applied";
      }
      await this.ensureFolderPath(e.path);
      this.folders[e.path] = true;
      this.stats.dirs++;
      return "applied";
    }
    if (e.deleted) {
      this.deferred.delete(e.path);
      this.conflicts = this.conflicts.filter((c) => c.path !== e.path);
      const af2 = this.app.vault.getAbstractFileByPath(e.path);
      const rec2 = this.files[e.path];
      let localChanged = false;
      if (af2 && rec2) {
        localChanged = !await this.localMatchesRecord(af2, e.path, rec2);
      }
      if (af2 && rec2 && localChanged) {
        const backup = await this.preserveLocalCopy(e.path, af2);
        if (!backup) return this.skipEntry(e);
        this.stats.kept++;
        this.noteIssue("backup", e.path);
        delete this.files[e.path];
        this.dirty.delete(e.path);
        return "applied";
      }
      if (af2 && !rec2) {
        if (!(af2 instanceof import_obsidian.TFile)) return this.skipEntry(e);
        let rebuilt = false;
        if (af2 instanceof import_obsidian.TFile) {
          try {
            const cur = await this.mtimeOf(e.path);
            rebuilt = cur > Number((_a = e.mtime) != null ? _a : 0) + 5e3;
          } catch (e2) {
            rebuilt = false;
          }
        }
        if (rebuilt) {
          this.dirty.add(e.path);
          return "applied";
        }
        const backup = await this.preserveLocalCopy(e.path, af2);
        if (!backup) return this.skipEntry(e);
        this.stats.kept++;
        this.noteIssue("backup", e.path);
        delete this.files[e.path];
        this.dirty.delete(e.path);
        return "applied";
      }
      if (af2 instanceof import_obsidian.TFile) {
        this.beginRemoteWrite(e.path);
        await this.app.vault.trash(af2, true);
        this.stats.del++;
      }
      delete this.files[e.path];
      this.dirty.delete(e.path);
      return "applied";
    }
    const rec = this.files[e.path];
    const af = this.app.vault.getAbstractFileByPath(e.path);
    if (rec && rec.hash === e.hash && af) return "noop";
    if (af && rec && !await this.localMatchesRecord(af, e.path, rec)) {
      this.dirty.add(e.path);
      return this.skipEntry(e);
    }
    let buf = await this.getBin(
      `/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
    );
    const wantHash = /^[0-9a-f]{64}$/i.test(e.hash) ? e.hash.toLowerCase() : "";
    if (wantHash) {
      let got = await sha256Hex(buf);
      if (got && got !== wantHash) {
        buf = await this.getBin(
          `/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${e.hash}`
        );
        got = await sha256Hex(buf);
        if (got && got !== wantHash) {
          throw new Error(`\u6587\u4EF6\u6821\u9A8C\u5931\u8D25\uFF1A${e.path}\uFF08\u54C8\u5E0C\u4E0D\u4E00\u81F4\uFF0C\u5DF2\u91CD\u8BD5\u4E00\u6B21\uFF09`);
        }
      }
    }
    const localAf = this.app.vault.getAbstractFileByPath(e.path);
    if (localAf && rec && !await this.localMatchesRecord(localAf, e.path, rec)) {
      this.dirty.add(e.path);
      return this.skipEntry(e);
    }
    if (localAf && !rec) {
      if (await this.localMatchesRemote(localAf, e.path, buf)) {
        const st2 = await this.currentStat(e.path);
        this.files[e.path] = {
          hash: e.hash,
          mtime: st2 ? st2.mtime : Date.now(),
          size: st2 ? st2.size : buf.byteLength
        };
        this.stats.pull++;
        this.notePulledConflict(e.path, e.hash);
        this.refreshConflictOursHash(e.path, e.hash);
        return "applied";
      }
      let backup = "";
      try {
        this.beginRemoteWrite(e.path);
        backup = await this.backupLocalFile(e.path, localAf);
      } catch (err) {
        throw new Error(`\u672C\u5730\u540C\u540D\u6587\u4EF6\u5907\u4EFD\u5931\u8D25\uFF0C\u5DF2\u8DF3\u8FC7\u8986\u76D6\uFF1A${(_b = err == null ? void 0 : err.message) != null ? _b : err}`);
      }
      this.noteIssue("backup", e.path);
    }
    this.beginRemoteWrite();
    await this.writeBinary(e.path, buf);
    const st = await this.currentStat(e.path);
    this.files[e.path] = {
      hash: e.hash,
      mtime: st ? st.mtime : await this.mtimeOf(e.path),
      size: st ? st.size : Number((_c = e.size) != null ? _c : buf.byteLength)
    };
    this.stats.pull++;
    this.notePulledConflict(e.path, e.hash);
    this.refreshConflictOursHash(e.path, e.hash);
    return "applied";
  }
  async ensureFolderPath(path) {
    const parts = path.split("/").filter(Boolean);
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
  async ensureFolder(path) {
    const parts = path.split("/").slice(0, -1);
    if (!parts.length) return;
    await this.ensureFolderPath(parts.join("/"));
  }
  async writeBinary(path, buf) {
    await this.ensureFolder(path);
    this.beginRemoteWrite(path);
    const af = this.app.vault.getAbstractFileByPath(path);
    if (af instanceof import_obsidian.TFile) {
      await this.app.vault.modifyBinary(af, buf);
    } else {
      await this.app.vault.createBinary(path, buf);
    }
  }
  /** 队列变化 500ms 后落盘；只用于待删/待改名这类“丢了会出错”的状态 */
  schedulePersist() {
    if (this.persistTimer !== null) return;
    this.persistTimer = globalThis.setTimeout(() => {
      this.persistTimer = null;
      void this.persist();
    }, 500);
  }
  async persist() {
    const snapshot = {
      settings: this.settings,
      files: this.files,
      conflicts: this.conflicts,
      logs: this.logs,
      folders: this.folders,
      dirtyDeleted: Array.from(this.dirtyDeleted),
      renames: this.renames,
      pendingPull: Array.from(this.deferred.values())
    };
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
  async restoreFolder(path) {
    await this.post("/v1/restore", {
      vault: this.settings.vaultId,
      path,
      device: this.settings.deviceName,
      dir: true
    });
    await this.persist();
    new import_obsidian.Notice("\u5DF2\u6062\u590D\u6574\u76EE\u5F55\uFF0C\u6B63\u5728\u62C9\u53D6\u5230\u672C\u5730\u2026");
    await this.sync(true);
  }
  showConflicts() {
    new ConflictListModal(this).open();
  }
  /** 把磁盘上遗留的冲突副本移进回收站，保留可恢复性，不让正文旁边越堆越多 */
  /**
   * 只归档“内容和主文件完全相同”的冲突副本。
   * 旧实现见到 (conflict …) 就删，内容不同的副本也会被丢；这里必须先比哈希。
   */
  async archiveConflictCopies() {
    var _a, _b, _c, _d, _e;
    const copies = this.app.vault.getFiles().filter((f) => !!this.conflictMainPath(f.path));
    let removed = 0;
    let kept = 0;
    for (const f of copies) {
      const mainPath = this.conflictMainPath(f.path);
      const main = this.app.vault.getAbstractFileByPath(mainPath);
      if (!(main instanceof import_obsidian.TFile)) {
        kept++;
        continue;
      }
      if (((_b = (_a = f.stat) == null ? void 0 : _a.size) != null ? _b : 0) > BIG_THRESHOLD || ((_d = (_c = main.stat) == null ? void 0 : _c.size) != null ? _d : 0) > BIG_THRESHOLD) {
        kept++;
        continue;
      }
      let copyHash = "";
      try {
        copyHash = await hashForCompare(f.path, await this.app.vault.readBinary(f));
        const mainHash = await hashForCompare(mainPath, await this.app.vault.readBinary(main));
        if (!copyHash || !mainHash || copyHash !== mainHash) {
          kept++;
          continue;
        }
      } catch (e) {
        kept++;
        continue;
      }
      const rec = this.files[f.path];
      try {
        const res = await this.post(
          "/v1/delete",
          {
            vault: this.settings.vaultId,
            path: f.path,
            device: this.settings.deviceName,
            base: (_e = rec == null ? void 0 : rec.hash) != null ? _e : copyHash
          },
          12e4,
          this.bulkDeleteHeaders()
        );
        if (res.status === "conflict") {
          kept++;
          continue;
        }
      } catch (e) {
        if (this.isBulkDeleteBlocked(e)) {
          kept += copies.length - removed - kept;
          break;
        }
        kept++;
        continue;
      }
      try {
        this.beginRemoteWrite(f.path);
        await this.app.vault.trash(f, true);
      } catch (e) {
        removed++;
        continue;
      }
      delete this.files[f.path];
      this.dirty.delete(f.path);
      this.deferred.delete(f.path);
      this.conflicts = this.conflicts.filter((c) => c.conflictPath !== f.path);
      removed++;
    }
    if (removed) await this.persist();
    return { removed, kept };
  }
  async fetchBlob(hash) {
    return await this.getBin(
      `/v1/blob?vault=${encodeURIComponent(this.settings.vaultId)}&hash=${encodeURIComponent(hash)}`
    );
  }
  showLog() {
    new LogModal(this).open();
  }
  async listDeleted() {
    var _a;
    const d = await this.getJson(`/v1/deleted?vault=${encodeURIComponent(this.settings.vaultId)}`);
    return (_a = d.entries) != null ? _a : [];
  }
  async showDeleted() {
    var _a;
    try {
      const list = await this.listDeleted();
      new DeletedModal(this, list).open();
    } catch (e) {
      new import_obsidian.Notice("\u53D6\u6700\u8FD1\u5220\u9664\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e), 6e3);
    }
  }
  async openConflictResolver(file) {
    var _a;
    let text = "";
    try {
      text = await this.app.vault.read(file);
    } catch (e) {
      new import_obsidian.Notice("\u8BFB\u53D6\u6587\u4EF6\u5931\u8D25\uFF1A" + ((_a = e == null ? void 0 : e.message) != null ? _a : e));
      return;
    }
    const hunks = parseConflictHunks(text);
    if (!hunks.length) {
      new import_obsidian.Notice("\u8FD9\u4E2A\u6587\u4EF6\u6CA1\u6709\u51B2\u7A81\u6807\u8BB0");
      return;
    }
    new ConflictResolveModal(this, file, text, hunks).open();
  }
  /** 打开含冲突标记的文件时提醒一次，免得用户对着 <<<<<<< 发呆 */
  async checkOpenFileConflict(file) {
    var _a;
    const now = Date.now();
    if (now - ((_a = this.conflictNoticeAt[file.path]) != null ? _a : 0) < 10 * 60 * 1e3) return;
    try {
      const text = await this.app.vault.cachedRead ? await this.app.vault.cachedRead(file) : await this.app.vault.read(file);
      if (!text.includes("<<<<<<<") || !text.includes(">>>>>>>")) return;
      this.conflictNoticeAt[file.path] = now;
      new import_obsidian.Notice(`\u300C${file.path}\u300D\u6709\u672A\u89E3\u51B3\u7684\u51B2\u7A81\uFF0C\u8FD0\u884C\u547D\u4EE4\u9762\u677F\u91CC\u7684\u300C\u89E3\u51B3\u5F53\u524D\u6587\u4EF6\u7684\u51B2\u7A81\u300D`, 1e4);
    } catch (e) {
    }
  }
  /* ------------------------ 设备令牌 ------------------------ */
  async listDevices() {
    var _a, _b, _c, _d;
    const d = await this.getJson("/v1/tokens");
    let serverVersion = String((_a = d.server_version) != null ? _a : "");
    if (!serverVersion) {
      try {
        const h = await this.getJson("/v1/health", 6e3);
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
  async listTokens() {
    return (await this.listDevices()).tokens;
  }
  async createToken(name) {
    const d = await this.post("/v1/tokens", { name });
    return d.token;
  }
  /** 新服务端按短 ID 精确吊销；只传名字时退回按名字（兼容旧调用） */
  async revokeToken(idOrName, name) {
    const id = name !== void 0 ? idOrName : "";
    const nm = name !== void 0 ? name : idOrName;
    if (id) await this.post("/v1/tokens", { revoke_id: id });
    else await this.post("/v1/tokens", { revoke: nm });
  }
  showTokens() {
    new DeviceTokenModal(this).open();
  }
  /** 设置页「测试连接」：直接打 /v1/health，返回一句人话 */
  async testConnection() {
    var _a, _b, _c;
    if (!this.settings.serverUrl) return "\u5148\u586B\u670D\u52A1\u5668\u5730\u5740";
    try {
      const res = await this.req(
        { url: this.url("/v1/health"), method: "GET", headers: this.headers(), throw: false },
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
  /** 服务器地址 / 令牌改了：清掉失败缓存和停止状态，重启长轮询 */
  refreshConnectionSettings() {
    this.failedPaths.clear();
    this.clearRetry();
    this.stopWatch();
    this.startWatch();
    if (!this.syncing) this.setStatus(this.settings.paused ? "\u4E91\u540C\u6B65 \xB7 \u5DF2\u6682\u505C" : "\u4E91\u540C\u6B65 \xB7 \u5F85\u547D");
  }
};
/* ---------- 下载：服务端为准 ---------- */
/** 首次同步"先小后大"的分界线：小于这个的先拉，用户能马上开始看笔记 */
_CloudMergeSync.SMALL_FILE = 256 * 1024;
var CloudMergeSync = _CloudMergeSync;
var HistoryModal = class extends import_obsidian.Modal {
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
      if (v.missing) {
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
      text: "\u8FD9\u4E9B\u6587\u4EF6\u4E24\u8FB9\u90FD\u6539\u8FC7\u540C\u4E00\u5904\u3002\u4E3B\u6587\u4EF6\u4FDD\u7559\u670D\u52A1\u7AEF\u5E72\u51C0\u7248\uFF0C\u672C\u5730\u6539\u52A8\u5728 (conflict \u2026) \u526F\u672C\u91CC\uFF1B\u70B9\u300C\u5E76\u6392\u5BF9\u6BD4\u300D\u770B\u4E24\u4EFD\u539F\u6587\uFF0C\u518D\u51B3\u5B9A\u7528\u54EA\u4EFD\u3002"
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
      const af = this.plugin.app.vault.getAbstractFileByPath(rec.path);
      if (af instanceof import_obsidian.TFile || typeof (af == null ? void 0 : af.extension) === "string") {
        const fix = row.createEl("button", { text: "\u5C31\u5730\u89E3\u51B3" });
        fix.onclick = () => {
          this.close();
          void this.plugin.openConflictResolver(af);
        };
      }
    });
    const clear = el.createEl("button", { text: "\u6E05\u9664\u5168\u90E8\u51B2\u7A81\u8BB0\u5F55" });
    clear.style.marginTop = "12px";
    clear.onclick = async () => {
      this.plugin.conflicts = [];
      await this.plugin.persist();
      this.close();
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
      const r = await this.plugin.archiveConflictCopies();
      new import_obsidian.Notice(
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
var ConflictCompareModal = class extends import_obsidian.Modal {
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
var ConflictResolveModal = class extends import_obsidian.Modal {
  constructor(plugin, file, text, hunks) {
    super(plugin.app);
    this.plugin = plugin;
    this.file = file;
    this.text = text;
    this.hunks = hunks;
    this.choices = hunks.map(() => "both");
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
        const paint = () => {
          var _a3, _b2;
          (_a3 = btns.querySelectorAll) == null ? void 0 : _a3.call(btns, "button").forEach((x) => {
            var _a4;
            return (_a4 = x.removeClass) == null ? void 0 : _a4.call(x, "is-on");
          });
          (_b2 = b.addClass) == null ? void 0 : _b2.call(b, "is-on");
        };
        b.onclick = () => {
          this.choices[i] = key;
          paint();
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
        const lines = this.text.split("\n");
        for (let i = this.hunks.length - 1; i >= 0; i--) {
          const h = this.hunks[i];
          const pick = this.choices[i];
          const repl = pick === "ours" ? h.ours : pick === "theirs" ? h.theirs : [...h.ours, ...h.theirs];
          lines.splice(h.start, h.end - h.start + 1, ...repl);
        }
        await this.plugin.app.vault.modify(this.file, lines.join("\n"));
        this.plugin.conflicts = this.plugin.conflicts.filter((c) => c.path !== this.file.path);
        await this.plugin.persist();
        new import_obsidian.Notice("\u51B2\u7A81\u5DF2\u89E3\u51B3\uFF0C\u8BB0\u5F97\u7B49\u4E0B\u4E00\u6B21\u540C\u6B65\u628A\u7ED3\u679C\u63A8\u4E0A\u53BB");
        this.close();
      } catch (e) {
        new import_obsidian.Notice("\u5E94\u7528\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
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
var DeletedModal = class extends import_obsidian.Modal {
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
    el.createEl("p", { text: "\u6062\u590D\u4F1A\u628A\u670D\u52A1\u7AEF\u4E0A\u7684\u65E7\u7248\u672C\u91CD\u65B0\u8BBE\u4E3A\u5F53\u524D\u7248\u672C\uFF0C\u7136\u540E\u540C\u6B65\u5230\u5404\u8BBE\u5907\uFF1B\u76EE\u5F55\u4F1A\u8FDE\u540C\u91CC\u9762\u7684\u6587\u4EF6\u4E00\u8D77\u6062\u590D\u3002" });
    const box = el.createDiv();
    files.forEach((e) => {
      const row = box.createDiv();
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      row.style.padding = "6px 0";
      row.style.borderBottom = "1px solid var(--background-modifier-border)";
      const name = row.createEl("span", { text: e.path + (e.dir ? "\uFF08\u76EE\u5F55\uFF09" : "") });
      name.style.flex = "1";
      name.style.fontSize = "13px";
      const meta = row.createEl("span", {
        text: `${new Date((e.updated || 0) * 1e3).toLocaleString()}\u3000${e.device || ""}`
      });
      meta.style.fontSize = "11px";
      meta.style.color = "var(--text-muted)";
      const btn = row.createEl("button", { text: e.dir ? "\u6062\u590D\u76EE\u5F55" : "\u6062\u590D" });
      btn.onclick = async () => {
        var _a2;
        btn.setText("\u6062\u590D\u4E2D\u2026");
        try {
          if (e.dir) await this.plugin.restoreFolder(e.path);
          else await this.plugin.restoreVersion(e.path, e.hash);
          this.close();
        } catch (err) {
          new import_obsidian.Notice("\u6062\u590D\u5931\u8D25\uFF1A" + ((_a2 = err == null ? void 0 : err.message) != null ? _a2 : err), 8e3);
          btn.setText(e.dir ? "\u6062\u590D\u76EE\u5F55" : "\u6062\u590D");
        }
      };
    });
  }
  onClose() {
    this.contentEl.empty();
  }
};
var LogModal = class extends import_obsidian.Modal {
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
          btn.onclick = async () => {
            var _a3;
            btn.setText("\u5904\u7406\u4E2D\u2026");
            try {
              await this.plugin.revokeToken(id, name);
              new import_obsidian.Notice(`\u5DF2\u89E3\u9664\u300C${name}\u300D\u7684\u6388\u6743`);
              await refresh();
            } catch (e) {
              new import_obsidian.Notice("\u89E3\u9664\u6388\u6743\u5931\u8D25\uFF1A" + ((_a3 = e == null ? void 0 : e.message) != null ? _a3 : e), 8e3);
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
        new import_obsidian.Notice("\u521B\u5EFA\u5931\u8D25\uFF1A" + ((_a2 = e == null ? void 0 : e.message) != null ? _a2 : e), 8e3);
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
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("cms-settings");
    document.body.classList.add("cms-settings-open");
    let serverInput = null;
    let tokenInput = null;
    new import_obsidian.Setting(containerEl).setName("\u4E00\u952E\u914D\u5BF9").setDesc("\u7C98\u8D34\u670D\u52A1\u5668\u7ED9\u7684\u914D\u5BF9\u4E32\uFF0C\u683C\u5F0F \u5730\u5740#\u4EE4\u724C\u3002\u7C98\u5B8C\u81EA\u52A8\u586B\u597D\u4E0B\u9762\u4E24\u9879").addText(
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
        new import_obsidian.Notice("\u914D\u5BF9\u4FE1\u606F\u5DF2\u586B\u5165\uFF0C\u70B9\u300C\u7ACB\u5373\u540C\u6B65\u300D\u5F00\u59CB\u540C\u6B65");
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u670D\u52A1\u5668\u5730\u5740").setDesc("\u4F8B\u5982 https://sync.example.com \uFF0C\u4E0D\u5E26\u7ED3\u5C3E\u659C\u6760").addText((t) => {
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
        new import_obsidian.Notice(msg, 6e3);
        b.setButtonText("\u6D4B\u8BD5\u8FDE\u63A5");
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u8BBF\u95EE\u4EE4\u724C").setDesc("\u4E0E\u670D\u52A1\u7AEF -token \u53C2\u6570\u4E00\u81F4\uFF1B\u7559\u7A7A\u8868\u793A\u670D\u52A1\u7AEF\u672A\u5F00\u542F\u6821\u9A8C").addText((t) => {
      tokenInput = t;
      t.setValue(this.plugin.settings.token).onChange(async (v) => {
        this.plugin.settings.token = v.trim();
        await this.plugin.persist();
        this.plugin.refreshConnectionSettings();
      });
    });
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
    new import_obsidian.Setting(containerEl).setName("\u81EA\u52A8\u540C\u6B65\u95F4\u9694").setDesc("0 \u8868\u793A\u53EA\u5728\u542F\u52A8\u65F6\u548C\u624B\u52A8\u89E6\u53D1\uFF1BiOS \u4E0A\u7CFB\u7EDF\u4F1A\u6302\u8D77\u5B9A\u65F6\u5668\uFF0C\u5EFA\u8BAE\u9760\u624B\u52A8\u6216\u6253\u5F00 App \u65F6\u540C\u6B65").addDropdown((d) => {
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
    new import_obsidian.Setting(containerEl).setName("\u5207\u56DE\u7A97\u53E3\u5C31\u540C\u6B65").setDesc("\u6253\u5F00 Obsidian \u6216\u5207\u56DE\u524D\u53F0\u65F6\u7ACB\u523B\u540C\u6B65\u4E00\u6B21\uFF0C\u89C2\u611F\u63A5\u8FD1\u5B9E\u65F6").addToggle(
      (t) => t.setValue(this.plugin.settings.syncOnFocus).onChange(async (v) => {
        this.plugin.settings.syncOnFocus = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u7F16\u8F91\u540E\u81EA\u52A8\u540C\u6B65").setDesc("\u505C\u7B14 4 \u79D2\u540E\u53EA\u628A\u6539\u8FC7\u7684\u6587\u4EF6\u63A8\u4E0A\u53BB\uFF1B\u4E0D\u626B\u5168\u5E93\uFF0C\u624B\u673A\u4E0A\u4E5F\u8F7B").addToggle(
      (t) => t.setValue(this.plugin.settings.syncOnEdit).onChange(async (v) => {
        this.plugin.settings.syncOnEdit = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u8FD1\u5B9E\u65F6\u76D1\u542C").setDesc("\u7528 25 \u79D2\u957F\u8F6E\u8BE2\u76EF\u7740\u670D\u52A1\u7AEF rev\uFF0C\u522B\u7684\u8BBE\u5907\u4E00\u6539\u5C31\u5C3D\u5FEB\u62C9\uFF1B\u5173\u6389\u5C31\u53EA\u9760\u5B9A\u65F6\u540C\u6B65").addToggle(
      (t) => t.setValue(this.plugin.settings.realtime).onChange(async (v) => {
        this.plugin.settings.realtime = v;
        await this.plugin.persist();
        this.plugin.startWatch();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u51B2\u7A81\u9ED8\u8BA4\u5904\u7406").setDesc(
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
    new import_obsidian.Setting(containerEl).setName("\u6682\u505C\u81EA\u52A8\u540C\u6B65").setDesc("\u6682\u505C\u540E\u5B9A\u65F6\u540C\u6B65\u548C\u5B9E\u65F6\u76D1\u542C\u90FD\u505C\uFF0C\u624B\u52A8\u300C\u7ACB\u5373\u540C\u6B65\u300D\u4ECD\u7136\u53EF\u7528").addToggle(
      (t) => t.setValue(this.plugin.settings.paused).onChange(async (v) => {
        this.plugin.settings.paused = v;
        await this.plugin.persist();
        this.plugin.startWatch();
        this.plugin.restartTimer();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u5355\u6587\u4EF6\u4E0A\u9650\uFF08MB\uFF09").setDesc("\u8D85\u8FC7\u5C31\u8DF3\u8FC7\u5E76\u63D0\u793A\uFF0C\u907F\u514D\u624B\u673A\u5185\u5B58\u88AB\u5927\u9644\u4EF6\u6253\u7206\uFF1B0 \u8868\u793A\u4E0D\u9650\u5236").addText(
      (t) => {
        var _a;
        return t.setValue(String((_a = this.plugin.settings.maxFileMB) != null ? _a : 50)).onChange(async (v) => {
          const n = Number(v);
          this.plugin.settings.maxFileMB = Number.isFinite(n) && n >= 0 ? n : 50;
          await this.plugin.persist();
        });
      }
    );
    new import_obsidian.Setting(containerEl).setName("\u65AD\u7EBF\u81EA\u52A8\u7EED\u4F20").setDesc("\u7F51\u7EDC\u4E2D\u65AD\u540E\u81EA\u52A8\u91CD\u8BD5\u5E76\u63A5\u7740\u4F20\uFF0C\u5DF2\u5B8C\u6210\u7684\u6587\u4EF6\u4E0D\u4F1A\u91CD\u4F20\uFF08\u6700\u591A\u91CD\u8BD5 8 \u6B21\uFF09").addToggle(
      (t) => t.setValue(this.plugin.settings.autoRetry).onChange(async (v) => {
        this.plugin.settings.autoRetry = v;
        await this.plugin.persist();
      })
    );
    new import_obsidian.Setting(containerEl).setName("\u5141\u8BB8\u6279\u91CF\u5220\u9664\uFF08\u5371\u9669\uFF09").setDesc(
      "\u9ED8\u8BA4\u5173\u95ED\u3002\u5173\u95ED\u65F6\uFF0C\u5982\u679C\u672C\u5730\u626B\u63CF\u5230\u7684\u6587\u4EF6\u6570\u9AA4\u964D\u3001\u4E00\u6B21\u8981\u5220\u5927\u91CF\u4E91\u7AEF\u6587\u4EF6\u6216\u76EE\u5F55\uFF0C\u63D2\u4EF6\u4F1A\u4E2D\u6B62\u5E76\u63D0\u793A\uFF1B\u53EA\u6709\u786E\u8BA4\u8981\u5728\u4E91\u7AEF\u6279\u91CF\u5220\u9664\u65F6\u624D\u4E34\u65F6\u6253\u5F00\u3002"
    ).addToggle(
      (t) => t.setValue(Boolean(this.plugin.settings.allowBulkDelete)).onChange(async (v) => {
        this.plugin.settings.allowBulkDelete = v;
        await this.plugin.persist();
      })
    );
    let modeDrop = null;
    new import_obsidian.Setting(containerEl).setName("\u81EA\u52A8\u68C0\u67E5\u66F4\u65B0").setDesc("\u542F\u52A8\u540E\u67E5\u4E00\u6B21\uFF0C\u4E4B\u540E\u6BCF 6 \u5C0F\u65F6\u67E5\u4E00\u6B21\uFF1B\u5173\u6389\u5C31\u5B8C\u5168\u4E0D\u8054\u7F51\u95EE\u7248\u672C").addToggle(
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
    new import_obsidian.Setting(containerEl).setName("\u53D1\u73B0\u65B0\u7248\u672C\u540E").setDesc("\u81EA\u52A8\u4E0B\u8F7D\u53EA\u5199\u6587\u4EF6\uFF0C\u4E0D\u4F1A\u91CD\u8F7D\u63D2\u4EF6\uFF1B\u4E0B\u5B8C\u91CD\u542F Obsidian \u751F\u6548").addDropdown((d) => {
      modeDrop = d;
      d.addOption("auto", "\u81EA\u52A8\u4E0B\u8F7D").addOption("notify", "\u53EA\u63D0\u793A\uFF0C\u4E0D\u4E0B\u8F7D").setValue(this.plugin.updateMode() === "notify" ? "notify" : "auto").setDisabled(this.plugin.updateMode() === "off").onChange(async (v) => {
        this.plugin.settings.updateMode = v;
        this.plugin.settings.autoUpdate = true;
        await this.plugin.persist();
      });
    });
    new import_obsidian.Setting(containerEl).setName("\u4E0D\u540C\u6B65\u7684\u76EE\u5F55 / \u6587\u4EF6").setDesc("\u8FD9\u4E9B\u5185\u5BB9\u4E0D\u4F1A\u4E0A\u4F20\u4E5F\u4E0D\u4F1A\u4E0B\u8F7D\u3002\u586B\u76EE\u5F55\u4F1A\u8DF3\u8FC7\u6574\u68F5\u5B50\u6811\uFF0C\u4E5F\u53EF\u4EE5\u53F3\u952E\u6587\u4EF6\u9009\u300C\u4E91\u540C\u6B65\uFF1A\u4E0D\u540C\u6B65\u8FD9\u4E2A\u300D");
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
    new import_obsidian.Setting(containerEl).setName("\u8BBE\u5907\u4EE4\u724C").setDesc("\u6BCF\u53F0\u8BBE\u5907\u5355\u72EC\u4E00\u4E2A\u4EE4\u724C\uFF1A\u4E22\u4E86\u54EA\u53F0\u5C31\u540A\u9500\u54EA\u4E2A\uFF0C\u4E0D\u7528\u5168\u5BB6\u6362\u4EE4\u724C\uFF08\u7BA1\u7406\u9700\u8981\u4E3B\u4EE4\u724C\uFF09").addButton((b) => b.setButtonText("\u7BA1\u7406").onClick(() => this.plugin.showTokens()));
    new import_obsidian.Setting(containerEl).setName("\u624B\u52A8\u540C\u6B65").setDesc("\u7ACB\u5373\u6267\u884C\u4E00\u6B21\uFF1A\u5148\u63A8\u672C\u5730\u6539\u52A8\uFF0C\u518D\u62C9\u670D\u52A1\u7AEF\u6539\u52A8").addButton((b) => b.setButtonText("\u7ACB\u5373\u540C\u6B65").setCta().onClick(() => this.plugin.sync(true)));
    const run = this.plugin.runningVersion();
    const pendingRestart = this.plugin.installedVersion() !== run;
    const versionSetting = new import_obsidian.Setting(containerEl).setName(`\u8FD0\u884C\u7248\u672C v${run}`).setDesc(this.versionDescription(run)).addButton(
      (b) => b.setButtonText(pendingRestart ? "\u91CD\u542F\u540E\u751F\u6548" : "\u68C0\u67E5\u66F4\u65B0").onClick(async () => {
        const pending = this.plugin.installedVersion();
        if (pending !== this.plugin.runningVersion()) {
          new UpdateReadyModal(this.plugin, pending).open();
          return;
        }
        b.setButtonText("\u68C0\u67E5\u4E2D\u2026");
        const loading = new import_obsidian.Notice("\u6B63\u5728\u68C0\u67E5\u66F4\u65B0\u2026", 0);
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
    new import_obsidian.Setting(containerEl).setName("\u5173\u4E8E").setDesc("\u9879\u76EE\u4ECB\u7ECD\u3001\u7248\u672C\u548C GitHub").addButton((b) => b.setButtonText("\u67E5\u770B").onClick(() => new AboutModal(this.plugin).open()));
  }
  hide() {
    document.body.classList.remove("cms-settings-open");
    super.hide();
  }
  /** 设置页里的版本文案；检查更新后只刷新这一行，不重建整页 */
  versionDescription(run) {
    const inst = this.plugin.installedVersion();
    const rem = this.plugin.latestRemote;
    return (inst !== run ? `\u5DF2\u5B89\u88C5 v${inst}\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548\uFF1B` : "") + (rem.version ? isNewerVersion(rem.version, inst) ? `\u53D1\u73B0\u65B0\u7248\u672C v${rem.version}\uFF0C\u53EF\u4EE5\u66F4\u65B0` + (rem.checkedAt ? `\uFF08${new Date(rem.checkedAt).toLocaleTimeString()} \u68C0\u67E5\uFF09` : "") : "\u5DF2\u662F\u6700\u65B0" : "\u8FD8\u6CA1\u68C0\u67E5\u8FC7\u66F4\u65B0");
  }
};
var UpdateReadyModal = class extends import_obsidian.Modal {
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
    el.createEl("h3", { text: "\u66F4\u65B0\u5DF2\u4E0B\u8F7D" });
    el.createEl("p", { text: `Cloud Merge Sync ${this.version} \u5DF2\u7ECF\u5199\u597D\u4E86\uFF0C\u91CD\u542F Obsidian \u540E\u751F\u6548\u3002` });
    el.createEl("p", {
      cls: "cms-update-hint",
      text: "\u91CD\u542F\u65B9\u6CD5\uFF1A\u5B8C\u5168\u9000\u51FA Obsidian\uFF08iPad / iPhone \u4ECE\u540E\u53F0\u5212\u6389\uFF09\uFF0C\u518D\u91CD\u65B0\u6253\u5F00\u3002"
    });
    const foot = el.createDiv({ cls: "cms-update-foot" });
    const ok = foot.createEl("button", { text: "\u77E5\u9053\u4E86", cls: "mod-cta" });
    ok.onclick = () => this.close();
  }
  onClose() {
    this.contentEl.empty();
  }
};
var AboutModal = class extends import_obsidian.Modal {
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
      "\u51B2\u7A81\u4E24\u4EFD\u90FD\u7559\uFF1A\u6587\u4EF6\u91CC\u5E26\u6807\u8BB0 + \u72EC\u7ACB\u526F\u672C",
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
var ChangelogModal = class extends import_obsidian.Modal {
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
