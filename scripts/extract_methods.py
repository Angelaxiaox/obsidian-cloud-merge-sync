#!/usr/bin/env python3
"""Extract CloudMergeSync methods into plugin modules with thin wrappers. Only-move."""
from __future__ import annotations
from pathlib import Path
import re
import sys

CMS = Path("src/cloud-merge-sync.ts")

def find_method(lines, name: str) -> int | None:
    pat = re.compile(rf"^\t(async\s+)?{re.escape(name)}(?:<[^>]+>)?\s*\(")
    for i, l in enumerate(lines):
        if pat.match(l):
            return i
    return None

def method_span(lines, start: int) -> tuple[int, int, str]:
    window = "".join(lines[start:start + 800])
    # find first ( of signature
    lp = window.find("(")
    if lp < 0:
        raise RuntimeError(f"no ( at {start+1}")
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
        raise RuntimeError(f"no signature ) at {start+1}")

    i = rp + 1
    while i < len(window) and window[i] in " \t\r\n":
        i += 1

    if i < len(window) and window[i] == ":":
        i += 1
        while i < len(window) and window[i] in " \t\r\n":
            i += 1
        angle = paren = brace = bracket = 0
        started = False
        while i < len(window):
            ch = window[i]
            if not started and ch in " \t\r\n":
                i += 1
                continue
            started = True
            if ch == "<":
                angle += 1
            elif ch == "=" and i + 1 < len(window) and window[i + 1] == ">":
                i += 1
            elif ch == ">":
                angle -= 1
            elif ch == "(":
                paren += 1
            elif ch == ")":
                paren -= 1
            elif ch == "[":
                bracket += 1
            elif ch == "]":
                bracket -= 1
            elif ch == "{":
                brace += 1
            elif ch == "}":
                brace -= 1
            i += 1
            if started and angle == 0 and paren == 0 and brace == 0 and bracket == 0:
                j = i
                while j < len(window) and window[j] in " \t\r\n":
                    j += 1
                if j >= len(window):
                    break
                nxt = window[j]
                if nxt in "|&":
                    i = j + 1
                    continue
                # generics / arrays / callable / qualified names continue the type
                if nxt in "<[(" or nxt.isalnum() or nxt in "_.":
                    continue
                if nxt == "{":
                    # body starts here (object return types already opened brace>0 above)
                    i = j
                    break
                k = window.find("{", i)
                if k < 0:
                    raise RuntimeError(f"no body after return type at {start+1}")
                i = k
                break

    while i < len(window) and window[i] in " \t\r\n":
        i += 1
    if i >= len(window) or window[i] != "{":
        raise RuntimeError(f"body {{ not found at {start+1}: {window[rp:rp+120]!r}")

    brace = 0
    end = None
    for j, ch in enumerate(window[i:], i):
        if ch == "{":
            brace += 1
        elif ch == "}":
            brace -= 1
            if brace == 0:
                end = j + 1
                break
    if end is None:
        raise RuntimeError(f"unclosed body at {start+1}")

    consumed = 0
    for j in range(start, start + 800):
        consumed += len(lines[j])
        if consumed >= end:
            return start, j + 1, window[:end]
    raise RuntimeError("line map failed")

def parse_param_names(params: str) -> list[str]:
    if not params.strip():
        return []
    depth = 0
    cur = ""
    parts = []
    i = 0
    while i < len(params):
        ch = params[i]
        if ch == "=" and i + 1 < len(params) and params[i + 1] == ">":
            cur += "=>"
            i += 2
            continue
        if ch in "<([{":
            depth += 1
        elif ch in ">)]}":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
        i += 1
    if cur.strip():
        parts.append(cur.strip())
    names = []
    for p in parts:
        m = re.match(r"(\.\.\.)?([a-zA-Z_][a-zA-Z0-9_]*)", p.strip())
        if not m:
            raise RuntimeError(f"bad param {p!r}")
        names.append(("..." if m.group(1) else "") + m.group(2))
    return names

def extract_one(lines, name: str):
    s0 = find_method(lines, name)
    if s0 is None:
        raise RuntimeError(f"missing method {name}")
    s, e, block = method_span(lines, s0)
    is_async = bool(re.match(r"^\tasync\s+", block))
    # generics on method name?
    gen = ""
    gm = re.match(r"^\t(?:async\s+)?[a-zA-Z_][a-zA-Z0-9_]*(<[^>]+>)?\s*\(", block)
    if gm and gm.group(1):
        gen = gm.group(1)
    lp = block.find("(")
    depth = 0
    rp = None
    for i, ch in enumerate(block[lp:], lp):
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                rp = i
                break
    params = block[lp + 1 : rp]
    brace = None
    # find body { using same logic on block
    i = rp + 1
    while i < len(block) and block[i] in " \t\r\n":
        i += 1
    if i < len(block) and block[i] == ":":
        i += 1
        angle = paren = brace_d = bracket = 0
        started = False
        while i < len(block):
            ch = block[i]
            if not started and ch in " \t\r\n":
                i += 1
                continue
            started = True
            if ch == "<":
                angle += 1
            elif ch == "=" and i + 1 < len(block) and block[i + 1] == ">":
                i += 1
            elif ch == ">":
                angle -= 1
            elif ch == "(":
                paren += 1
            elif ch == ")":
                paren -= 1
            elif ch == "[":
                bracket += 1
            elif ch == "]":
                bracket -= 1
            elif ch == "{":
                brace_d += 1
            elif ch == "}":
                brace_d -= 1
            i += 1
            if started and angle == 0 and paren == 0 and brace_d == 0 and bracket == 0:
                j = i
                while j < len(block) and block[j] in " \t\r\n":
                    j += 1
                if j >= len(block):
                    break
                nxt = block[j]
                if nxt in "|&":
                    i = j + 1
                    continue
                if nxt in "<[(" or nxt.isalnum() or nxt in "_.":
                    continue
                if nxt == "{":
                    brace = j
                    break
                k = block.find("{", i)
                brace = k
                break
    if brace is None:
        while i < len(block) and block[i] in " \t\r\n":
            i += 1
        brace = i
    ret = block[rp + 1 : brace].strip()
    body = block[brace:]
    body2 = "".join((il[1:] if il.startswith("\t") else il) for il in body.splitlines(True))
    body2 = body2.replace("this.", "plugin.")
    sig = f"export {'async ' if is_async else ''}function {name}{gen}(plugin: CloudMergeSync"
    if params.strip():
        sig += ", " + params
    sig += ")"
    if ret:
        sig += " " + ret
    fn = sig + " " + body2
    call = ", ".join(["this"] + parse_param_names(params))
    # keep original signature for wrapper (including generics/multiline params)
    # rebuild wrapper from original header through )
    header = block[:brace].rstrip()
    # header is "\tasync name...): ret" without {
    # make wrapper body
    # Convert header to keep as method, add body calling module
    wrapper = header + " {\n"
    wrapper += f"\t\treturn __MOD__.{name}({call});\n"
    wrapper += "\t}\n"
    return s, e, fn, wrapper

def collect_imports(blob: str) -> str:
    header = ['import type CloudMergeSync from "../cloud-merge-sync";']
    obs = []
    for sym in ["requestUrl", "Notice", "TFile", "TFolder", "Modal", "Plugin", "Setting", "PluginSettingTab"]:
        if re.search(rf"\b{sym}\b", blob):
            obs.append(sym)
    # TFile etc often needed
    if obs:
        header.append("import { " + ", ".join(obs) + ' } from "obsidian";')
    sl = []
    for sym in [
        "EMPTY_QUEUED_SYNC","applyBaselineDecisionState","candidateInferredDeletes","collectBaselineOrphans",
        "folderDirtyAfterDelete","PATH_STATUS_BATCH","PATH_STATUS_ENDPOINT","QUEUE_BAK_SUFFIX","QUEUE_TMP_SUFFIX",
        "atomicWriteText","chunkPaths","chooseQueueFile","isDestExistsError","folderShouldSkipDelete",
        "isLightSyncTrigger","isPathStatusUnsupported","isSoftWatchError","isSoftWatchHttpStatus",
        "mergeInferredDeletes","nextFullBackoffMs","parsePathStatusResponse","parseQueueSnapshot",
        "pathStatusFromManifest","pathStatusesReadyForPull","queueSyncRequest","queuedRerunArgs",
        "remoteLiveFromPathStatus","shouldIgnoreNoteEvent","shouldRunFull","formatProgressStatus",
        "compactProgressParts","renderExplorerStatusContent","computeSpeedBps","pushSpeedSample",
        "shortFailReason","findExplorerCountHost","ensureExplorerSyncStatusEl","EXPLORER_SYNC_STATUS_CLASS",
    ]:
        if re.search(rf"\b{sym}\b", blob):
            sl.append(sym)
    for sym in ["BaselineDecision","QueuedSync","QueueCandidate","RemotePathInfo","SpeedSample","CompactProgressPart"]:
        if re.search(rf"\b{sym}\b", blob):
            sl.append(f"type {sym}")
    if sl:
        # dedupe
        seen=set(); sl2=[]
        for x in sl:
            if x not in seen:
                seen.add(x); sl2.append(x)
        header.append("import {\n\t" + ",\n\t".join(sl2) + ',\n} from "../sync-logic";')
    ty_vals=[]; ty_types=[]
    for sym in ["DEFAULTS","abToB64","b64ToAb","sha256Hex","hashForCompare","parseConflictHunks",
                "BIG_THRESHOLD","CHUNK_SIZE","SUPERSEDED","GITHUB_REPO","GITHUB_DL_LATEST",
                "sleep","makeDeviceId","pathDepth","isNewerVersion"]:
        if re.search(rf"\b{sym}\b", blob):
            ty_vals.append(sym)
    for sym in ["SyncSettings","UpdateMode","ConflictPolicy","FileRec","ConflictRec","ConflictHunk",
                "SyncLogEntry","SyncQueue","Persisted","PendingDelete"]:
        if re.search(rf"\b{sym}\b", blob):
            ty_types.append(sym)
    if ty_vals or ty_types:
        parts = ty_vals + [f"type {t}" for t in ty_types]
        header.append("import { " + ", ".join(parts) + ' } from "../types";')
    # UI imports
    ui_map = {
        "BulkDeleteConfirmModal":"bulk-delete-confirm-modal",
        "BaselineOrphanModal":"baseline-orphan-modal",
        "NoteSearchModal":"note-search-modal",
        "HistoryModal":"history-modal",
        "ConflictListModal":"conflict-list-modal",
        "ConflictCompareModal":"conflict-compare-modal",
        "ConflictResolveModal":"conflict-resolve-modal",
        "DeletedModal":"deleted-modal",
        "FailedPathsModal":"failed-paths-modal",
        "LogModal":"log-modal",
        "DeviceTokenModal":"device-token-modal",
        "SyncSettingTab":"settings-tab",
        "UpdateReadyModal":"update-ready-modal",
        "AboutModal":"about-modal",
        "ChangelogModal":"changelog-modal",
    }
    for name, fname in ui_map.items():
        if re.search(rf"\b{name}\b", blob):
            header.append(f'import {{ {name} }} from "../ui/{fname}";')
    if re.search(r"\bCHANGELOG\b", blob) or re.search(r"\bChangelogEntry\b", blob):
        header.append('import { CHANGELOG, type ChangelogEntry } from "../changelog";')
    return "\n".join(header) + "\n\n"

def extract_group(module: str, names: list[str], alias: str | None = None):
    alias = alias or module
    text = CMS.read_text()
    lines = text.splitlines(True)
    items = []
    for n in names:
        s, e, fn, wrapper = extract_one(lines, n)
        items.append((s, e, fn, wrapper, n))
        print(f"  ok {n} {s+1}-{e}")
    # write module (merge with existing if present)
    out_path = Path(f"src/plugin/{module}.ts")
    fns = [fn for s,e,fn,w,n in items]
    blob = "\n\n".join(fns)
    existing = out_path.read_text() if out_path.exists() else ""
    # if existing, append new functions that aren't already exported
    if existing:
        keep = existing.rstrip() + "\n\n"
        for fn, n in [(fn,n) for s,e,fn,w,n in items]:
            if re.search(rf"export (async )?function {n}\b", existing):
                print(f"  skip write existing {n}")
                continue
            keep += fn + "\n\n"
        # rebuild header from full blob of functions only - simpler: rewrite whole file from all exports
        # Re-read all function bodies from items + parse existing exports? For simplicity rewrite from items only if module is new group.
        # Better: if file exists and we're adding, strip old header and re-collect.
        body_fns = []
        # extract existing export functions roughly
        for m in re.finditer(r"^export (async )?function (\w+)", existing, re.M):
            name = m.group(2)
            if name in names:
                continue  # will use new
            # keep old function text - find span in existing file as lines
        # Simplest path: always rewrite module from ONLY the names passed in this call if replacing whole group.
        content = collect_imports(blob) + blob + "\n"
        # If existing has other functions not in names, preserve them
        old_names = re.findall(r"^export (?:async )?function (\w+)", existing, re.M)
        preserved = [n for n in old_names if n not in names]
        if preserved:
            # parse old file functions
            old_lines = existing.splitlines(True)
            # find import end
            i = 0
            while i < len(old_lines) and (old_lines[i].startswith("import ") or old_lines[i].strip()==""):
                i += 1
            old_body = "".join(old_lines[i:])
            for pn in preserved:
                # crude: keep blocks starting with export function pn
                m = re.search(rf"^export (?:async )?function {pn}\b", old_body, re.M)
                if not m:
                    continue
                # find next export function or end
                rest = old_body[m.start():]
                m2 = re.search(r"\nexport (?:async )?function ", rest[1:])
                chunk = rest if not m2 else rest[: m2.start()+1]
                body_fns.append(chunk.strip())
            all_blob = "\n\n".join(body_fns + fns)
            content = collect_imports(all_blob) + all_blob + "\n"
        out_path.write_text(content)
    else:
        out_path.write_text(collect_imports(blob) + blob + "\n")
    print(f"wrote {out_path} ({out_path.read_text().count(chr(10))+1} lines)")

    # replace methods bottom-up
    items.sort(key=lambda x: x[0], reverse=True)
    for s, e, fn, wrapper, n in items:
        w = wrapper.replace("__MOD__", alias)
        repl = [ln if ln.endswith("\n") else ln + "\n" for ln in w.splitlines(True)]
        lines[s:e] = repl

    out = "".join(lines)
    # ensure import * as alias
    imp = f'import * as {alias} from "./plugin/{module}";\n'
    if imp not in out:
        m = re.search(r'from "\./ui";\n', out)
        if not m:
            # after last import
            m = re.search(r'(import .+\n)+', out)
            idx = m.end() if m else 0
            out = out[:idx] + imp + out[idx:]
        else:
            out = out[: m.end()] + imp + out[m.end() :]
    CMS.write_text(out)
    print(f"cms now {len(out.splitlines())} lines")

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("usage: extract_methods.py <module[:alias]> <name> [name...]")
        sys.exit(2)
    mod = sys.argv[1]
    alias = None
    if ":" in mod:
        mod, alias = mod.split(":", 1)
    extract_group(mod, sys.argv[2:], alias=alias)
