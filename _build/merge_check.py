#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""三方比较：旧题库(浏览器校正时的基线) / 当前新版 / 用户校正补丁"""
import json, re, sys, difflib

BASE = "_build/backups/bank.js.bak-20261130191126"  # 11-30，最接近用户校正时的题库
NEW = "data/bank.js"
PATCH = "诊断学校正_2026-12-02.json"


def load_js(path):
    s = open(path, encoding="utf-8").read()
    i = s.index("[")
    j = s.rindex("]")
    arr = json.loads(s[i:j + 1])
    return {q["id"]: q for q in arr}


def load_new(path):
    s = open(path, encoding="utf-8").read()
    i = s.index("[")
    j = s.rindex("]")
    return {q["id"]: q for q in json.loads(s[i:j + 1])}


old = load_js(BASE)
new = load_new(NEW)
patch = json.load(open(PATCH, encoding="utf-8"))["fixes"]


def optstr(q):
    return " / ".join(o["k"] + "." + o["t"] for o in (q.get("opts") or []))


def snap(q):
    return {
        "stem": q.get("stem", ""),
        "groupStem": q.get("groupStem") or "",
        "opts": optstr(q),
        "ans": q.get("ans", ""),
        "aiExplain": q.get("aiExplain", ""),
        "bookExplain": q.get("bookExplain", ""),
        "answerText": q.get("answerText", ""),
    }


def short(s, n=70):
    s = re.sub(r"\s+", " ", s or "")
    return s if len(s) <= n else s[:n] + "…"


print("补丁题数 %d ; 旧库 %d ; 新库 %d\n" % (len(patch), len(old), len(new)))
conflict, safe, missing = [], [], []
for qid, f in patch.items():
    if qid not in new:
        missing.append(qid)
        continue
    o, n = snap(old[qid]), snap(new[qid])
    u = {k: f[k] for k in f if k != "t"}
    if "opts" in u:
        u["opts"] = " / ".join(x["k"] + "." + x["t"] for x in u["opts"])
    # 用户实际改了什么（相对旧库）
    ukeys = [k for k in u if k in n and u[k] != o.get(k)]
    # 新版改了什么（相对旧库）
    nkeys = [k for k in n if n[k] != o.get(k)]
    # 合并后会变什么（相对新版）
    ckeys = [k for k in u if k in n and u[k] != n[k]]
    tag = "CONFLICT" if (set(ukeys) & set(nkeys)) else ("SAFE" if ukeys else "NOOP")
    (conflict if tag == "CONFLICT" else safe).append(qid)
    print("=" * 90)
    print("[%s] %s  %s  用户改:%s | 新版改:%s | 合并后变化:%s" % (
        tag, qid, old[qid].get("ch"), ukeys or "无", nkeys or "无", ckeys or "无"))
    for k in sorted(set(nkeys) | set(ukeys)):
        if k not in n:
            continue
        same_new_old = n[k] == o.get(k)
        print("  - %s" % k)
        if not same_new_old:
            print("      旧: " + short(o.get(k)))
            print("      新: " + short(n[k]))
        print("      补: " + short(u.get(k, o.get(k))))
        if k in ("aiExplain", "bookExplain") and u.get(k) and n[k] and u.get(k) != n[k]:
            sm = difflib.SequenceMatcher(None, n[k], u.get(k))
            print("      相似度: %.2f (长度 新%d / 补%d)" % (sm.ratio(), len(n[k]), len(u.get(k))))

print("\n" + "=" * 90)
print("汇总：冲突 %d 条 %s" % (len(conflict), conflict))
print("      无冲突 %d 条 %s" % (len(safe), safe))
if missing:
    print("      题库缺失 %s" % missing)
