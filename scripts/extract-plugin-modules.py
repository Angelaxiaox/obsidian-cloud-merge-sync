#!/usr/bin/env python3
from pathlib import Path
import re
import sys

root = Path("src")
cms_path = root / "cloud-merge-sync.ts"
text = cms_path.read_text()
lines = text.splitlines(True)

GROUPS = {
    "network": ["url", "headers", "platformName", "headersFor", "req", "withRetry", "post", "getJsonOnce", "getJson", "getBin", "getText"],
    "status": [
        "showChunkStatus", "displaySpeedBps", "fmtBytes", "progressText", "noteTransferBytes",
        "syncResultStatus", "paint", "setStatus", "paintExplorerStatus", "applyExplorerStatusClasses",
        "writeExplorerStatus", "attachExplorerStatus", "ensureExplorerStatusObserver", "detachExplorerStatus",
    ],
    "persist": [
        "schedulePersist", "queuePath", "readQueueCandidate", "loadQueue", "persistQueue",
        "scheduleQueuePersist", "flushQueue", "dataPath", "readDataCandidate", "recoverDataJson", "persist",
    ],
}

def find_method(name):
    pat = re.compile(rf"^\t(async\s+)?{re.escape(name)}(?:<[^>]+>)?\s*\(")
    for i, l in enumerate(lines):
        if pat.match(l):
            return i
    return None

def method_span(start):
    # Join a generous window, find signature ')' then body '{'
    window = "".join(lines[start:start+400])
    lp = window.find("(")
    depth = 0
    rp = None
    for i, ch in enumerate(window[lp:], lp):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                rp = i
                break
    if rp is None:
        raise RuntimeError(f"no signature end at {start+1}")
    brace = window.find("{", rp)
    if brace < 0:
        raise RuntimeError(f"no body at {start+1}")
    depth = 0
    end_in_window = None
    for i, ch in enumerate(window[brace:], brace):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end_in_window = i + 1
                break
    if end_in_window is None:
        raise RuntimeError(f"no body end at {start+1}")
    # map end_in_window char offset back to line end
    consumed = 0
    for j in range(start, start+400):
        consumed += len(lines[j])
        if consumed >= end_in_window:
            return start, j + 1, window[:end_in_window]
    raise RuntimeError("line map failed")

def parse_params(params: str):
    if not params.strip():
        return []
    depth = 0
    cur = ""
    parts = []
    for ch in params:
        if ch in "<([{":
            depth += 1
        elif ch in ">)]}":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur.strip())
    names = []
    for p in parts:
        m = re.match(r"(\.\.\.)?([a-zA-Z_][a-zA-Z0-9_]*)", p.strip())
        if not m:
            raise RuntimeError(f"bad param {p!r}")
        names.append(("..." if m.group(1) else "") + m.group(2))
    return names

def extract_fn(name):
    s0 = find_method(name)
    if s0 is None:
        raise RuntimeError(f"missing method {name}")
    s, e, block = method_span(s0)
    is_async = bool(re.match(r"^\tasync\s+", block))
    lp = block.find("(")
    depth = 0
    rp = None
    for i, ch in enumerate(block[lp:], lp):
        if ch == "(": depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                rp = i; break
    params = block[lp+1:rp]
    brace = block.find("{", rp)
    ret = block[rp+1:brace].strip()
    body = block[brace:]
    body_lines = [(il[1:] if il.startswith("\t") else il) for il in body.splitlines(True)]
    body2 = "".join(body_lines).replace("this.", "plugin.")
    sig = f"export {'async ' if is_async else ''}function {name}(plugin: CloudMergeSync"
    if params.strip():
        sig += ", " + params
    sig += ")"
    if ret:
        sig += " " + ret
    fn = sig + " " + body2
    call = ", ".join(["this"] + parse_params(params))
    wrapper = f"\t{'async ' if is_async else ''}{name}({params})"
    if ret:
        wrapper += " " + ret
    wrapper += f" {{\n\t\treturn __MOD__.{name}({call});\n\t}}\n"
    return s, e, fn, wrapper, name

all_items = []
for g, names in GROUPS.items():
    for n in names:
        s, e, fn, wrapper, name = extract_fn(n)
        all_items.append((g, s, e, fn, wrapper, name))
        print(f"ok {g}.{n} lines {s+1}-{e}")

plugin_dir = root / "plugin"
plugin_dir.mkdir(exist_ok=True)

for g, names in GROUPS.items():
    fns = [fn for gg,s,e,fn,w,n in all_items if gg == g]
    blob = "\n\n".join(fns)
    header = ['import type CloudMergeSync from "../cloud-merge-sync";']
    obs = []
    if "requestUrl" in blob: obs.append("requestUrl")
    if re.search(r"\bNotice\b", blob): obs.append("Notice")
    if obs:
        header.append("import { " + ", ".join(obs) + ' } from "obsidian";')
    sl = []
    for sym in [
        "computeSpeedBps", "pushSpeedSample", "compactProgressParts", "formatProgressStatus",
        "renderExplorerStatusContent", "findExplorerCountHost", "ensureExplorerSyncStatusEl",
        "EXPLORER_SYNC_STATUS_CLASS", "shortFailReason", "atomicWriteText", "QUEUE_TMP_SUFFIX",
        "QUEUE_BAK_SUFFIX", "chooseQueueFile", "parseQueueSnapshot", "isDestExistsError",
        "EMPTY_QUEUED_SYNC",
    ]:
        if re.search(rf"\b{sym}\b", blob):
            sl.append(sym)
    for sym in ["SpeedSample", "CompactProgressPart"]:
        if re.search(rf"\b{sym}\b", blob):
            sl.append(f"type {sym}")
    if sl:
        header.append("import {\n\t" + ",\n\t".join(sl) + ',\n} from "../sync-logic";')
    ty_vals, ty_types = [], []
    for sym in ["abToB64", "b64ToAb", "Persisted", "SyncQueue", "FileRec", "ConflictRec", "SyncLogEntry", "PendingDelete", "sleep"]:
        if re.search(rf"\b{sym}\b", blob):
            if sym[0].islower():
                ty_vals.append(sym)
            else:
                ty_types.append(sym)
    if ty_vals or ty_types:
        parts = ty_vals + [f"type {t}" for t in ty_types]
        header.append("import { " + ", ".join(parts) + ' } from "../types";')
    content = "\n".join(header) + "\n\n" + "\n\n".join(fns) + "\n"
    (plugin_dir / f"{g}.ts").write_text(content)
    print("wrote", g, len(content.splitlines()))

all_items.sort(key=lambda x: x[1], reverse=True)
for g, s, e, fn, wrapper, name in all_items:
    lines[s:e] = [wrapper.replace("__MOD__", g)]

out = "".join(lines)
m = re.search(r'from "\./ui";\n', out)
if not m:
    sys.exit("ui import missing")
inject = (
    'import * as network from "./plugin/network";\n'
    'import * as status from "./plugin/status";\n'
    'import * as persist from "./plugin/persist";\n'
)
out = out[:m.end()] + inject + out[m.end():]
cms_path.write_text(out)
print("cms lines", len(out.splitlines()))
print("DONE")
