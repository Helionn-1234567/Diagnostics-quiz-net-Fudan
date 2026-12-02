#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""从网页导出的校正补丁生成「最小侵入」补丁：只保留与当前题库不同的字段。

目的：网页补丁是整题快照（连没改的字段也存了一份）。直接合并会把新版已修好的
字段一起退回旧文字。这里逐字段比对，只留下真正需要改的，其余不写。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "诊断学校正_2026-12-02.json"
OUT = ROOT / "_build" / "merge_patch_2026-12-02.slim.json"
# 用户导出补丁时所用题库的基线（11-30 备份 ≈ 2026-11-29 版）
OLD = ROOT / "_build" / "backups" / "bank.js.bak-20261130191126"


def load(path):
    s = path.read_text(encoding="utf-8")
    i, j = s.index("["), s.rindex("]")
    return {q["id"]: q for q in json.loads(s[i:j + 1])}


def optstr(opts):
    return " / ".join(o["k"] + "." + o["t"] for o in (opts or []))


new = load(ROOT / "data" / "bank.js")
old = load(OLD)
patch = json.loads(SRC.read_text(encoding="utf-8"))
fixes = patch["fixes"]

slim, dropped = {}, []
for qid, f in fixes.items():
    q = new.get(qid)
    o = old.get(qid)
    if q is None or o is None:
        dropped.append((qid, "题库里没有"))
        continue
    keep = {}
    for k in ("stem", "groupStem", "ans", "answerText", "aiExplain", "bookExplain"):
        if k not in f or f[k] is None:
            continue
        # 空字符串视同 None，避免把字段清空
        if f[k] == "" and not q.get(k):
            continue
        # 关键：只保留「用户相对旧库改过」且「与当前新版仍不同」的字段。
        # 用户没动、但新版改过的字段（如 c15q122 的 窭房→窦房）不能写入，否则会退回旧文字。
        if f[k] != (o.get(k) or "") and f[k] != (q.get(k) or ""):
            keep[k] = f[k]
    if f.get("opts"):
        fs, os_, ns = optstr(f["opts"]), optstr(o.get("opts")), optstr(q.get("opts"))
        if fs != os_ and fs != ns:
            keep["opts"] = f["opts"]
    if keep:
        slim[qid] = keep
    else:
        dropped.append((qid, "用户未实际改动（或新版已采用），无需合并"))

out = {
    "app": "diagnostics-quiz",
    "type": "corrections",
    "source": SRC.name,
    "note": "由 make_slim_patch.py 生成：仅保留与当前 bank.js 不同的字段",
    "exportedAt": patch.get("exportedAt"),
    "count": len(slim),
    "fixes": slim,
}
OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

print("原始 %d 条 → 需合并 %d 条" % (len(fixes), len(slim)))
for qid, why in dropped:
    print("  跳过 %s：%s" % (qid, why))
print("输出：%s" % OUT.relative_to(ROOT))
for qid, keep in slim.items():
    print("  %s ← %s" % (qid, "、".join(keep.keys())))
