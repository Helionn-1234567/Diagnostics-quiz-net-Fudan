#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""合并后校验：题数/顺序、改动范围、新版既有修正是否仍生效"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(path):
    s = Path(path).read_text(encoding="utf-8")
    i, j = s.index("["), s.rindex("]")
    return json.loads(s[i:j + 1])


cur = load(ROOT / "data" / "bank.js")
old = load(ROOT / "_build" / "backups" / "bank.js.bak-20261202103149")

print("题数:", len(cur), "旧:", len(old))
print("ID 顺序一致:", [q["id"] for q in cur] == [q["id"] for q in old])

changed = []
for a, b in zip(old, cur):
    for k in ("stem", "groupStem", "ans", "answerText", "aiExplain", "bookExplain"):
        if a.get(k) != b.get(k):
            changed.append((b["id"], k))
    if json.dumps(a.get("opts"), ensure_ascii=False) != json.dumps(b.get("opts"), ensure_ascii=False):
        changed.append((b["id"], "opts"))
ids = sorted({c[0] for c in changed})
print("改动题数:", len(ids), ids)
print("改动字段:", changed)

by = {q["id"]: q for q in cur}
print("\n--- 合并结果抽查 ---")
print("c01q148:", by["c01q148"]["stem"])
print("c08q071:", by["c08q071"]["stem"])
print("c07q253:", by["c07q253"]["stem"])
print("c07q029:", [o["t"] for o in by["c07q029"]["opts"]])
print("c09q023 A:", by["c09q023"]["opts"][0]["t"])
print("c16q067:", by["c16q067"]["stem"][:70])

print("\n--- 既有修正是否保留 ---")
print("c15q040 答案:", by["c15q040"]["ans"], "（应为 E）")
print("c15q082 选项数:", len(by["c15q082"]["opts"]), "（应为 5）")
print("c15q082 D:", by["c15q082"]["opts"][3]["t"])
print("c15q081 C:", by["c15q081"]["opts"][2]["t"])
print("c15q122 bookExplain:", by["c15q122"].get("bookExplain", "")[:40], "（应为 窦房结…最具）")
print("c15q041 选项A:", by["c15q041"]["opts"][0]["t"])

print("\n--- 残留 OCR 疑点（供人工确认）---")
for qid in ("c10q032", "c04q098", "c07q079", "c07q080", "c10q057"):
    q = by[qid]
    print(qid, "|", q["stem"][:50])
    for o in q.get("opts") or []:
        print("    ", o["k"], o["t"])
