#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""逐字段对照：旧库 vs 用户补丁（只看真正不同的字段）"""
import json, re, difflib

BASE = "_build/backups/bank.js.bak-20261130191126"
PATCH = "诊断学校正_2026-12-02.json"


def load(path):
    s = open(path, encoding="utf-8").read()
    i, j = s.index("["), s.rindex("]")
    return {q["id"]: q for q in json.loads(s[i:j + 1])}


old = load(BASE)
patch = json.load(open(PATCH, encoding="utf-8"))["fixes"]


def optstr(opts):
    return " / ".join(o["k"] + "." + o["t"] for o in (opts or []))


for qid, f in patch.items():
    o = old[qid]
    print("=" * 92)
    print(qid, "| ch", o.get("ch"), "| type", o.get("type"), "| 保存时间", f.get("t"))
    if f.get("stem") != o.get("stem"):
        print("  题干\n    旧: %s\n    补: %s" % (o.get("stem"), f.get("stem")))
    if f.get("groupStem") != (o.get("groupStem") or ""):
        print("  共用题干\n    旧: %s\n    补: %s" % (o.get("groupStem"), f.get("groupStem")))
    if f.get("opts") and optstr(f["opts"]) != optstr(o.get("opts")):
        print("  选项")
        print("    旧: %s" % optstr(o.get("opts")))
        print("    补: %s" % optstr(f["opts"]))
    if f.get("ans") and f["ans"] != o.get("ans"):
        print("  答案  旧:%s → 补:%s" % (o.get("ans"), f["ans"]))
    for k, lab in (("aiExplain", "解析"), ("bookExplain", "书上题解"), ("answerText", "参考答案")):
        if f.get(k) is not None and f[k] != (o.get(k) or ""):
            a, b = (o.get(k) or ""), f[k]
            print("  %s  长度 %d→%d 相似%.2f" % (lab, len(a), len(b), difflib.SequenceMatcher(None, a, b).ratio()))
            for line in difflib.unified_diff(a.split("\n"), b.split("\n"), lineterm="", n=0):
                if line.startswith(("+", "-")) and not line.startswith(("+++", "---")):
                    print("      " + line[:150])
