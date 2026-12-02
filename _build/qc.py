# -*- coding: utf-8 -*-
"""Produce a QC report for the question bank and web data."""
import json, io, os, collections, random

BUILD = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BUILD)

def main():
    bank = json.load(io.open(os.path.join(BUILD, "bank.json"), encoding="utf-8"))
    ev = json.load(io.open(os.path.join(BUILD, "evidence.json"), encoding="utf-8"))
    data = json.load(io.open(os.path.join(BUILD, "explain", "out", "batch_01.json"), encoding="utf-8")) if False else None

    ai = {}
    import glob
    for p in glob.glob(os.path.join(BUILD, "explain", "out", "batch_*.json")):
        try:
            for it in json.load(io.open(p, encoding="utf-8")):
                ai[it["id"]] = it.get("explain", "")
        except Exception:
            pass

    lines = ["# QC report", ""]
    lines.append("题目总数: %d" % len(bank))
    lines.append("题型: %s" % dict(collections.Counter(q["type"] for q in bank)))
    lines.append("有解析: %d (%.1f%%)" % (sum(1 for q in bank if ai.get(q["id"])),
                                        100.0 * sum(1 for q in bank if ai.get(q["id"])) / len(bank)))
    lines.append("有书上题解: %d" % sum(1 for q in bank if q.get("bookExplain")))
    lines.append("有教材引用: %d" % sum(1 for q in bank if q["id"] in ev and ev[q["id"]]))
    lines.append("选择题选项数分布: %s" % dict(collections.Counter(len(q["opts"]) for q in bank if q["opts"])))
    lines.append("")
    lines.append("## 每章")
    for c in sorted(set(q["ch"] for q in bank)):
        qs = [q for q in bank if q["ch"] == c]
        a = sum(1 for q in qs if ai.get(q["id"]))
        lines.append("- 第%d章: %d 题, 解析 %d, 题解 %d" % (c, len(qs), a, sum(1 for q in qs if q.get("bookExplain"))))
    lines.append("")
    lines.append("## 随机抽检 10 题")
    random.seed(2026)
    for q in random.sample(bank, 10):
        lines.append("### %s [%s] ans=%s" % (q["id"], q["type"], q["ans"]))
        lines.append("Q: %s" % q["stem"][:120])
        for o in q["opts"][:6]:
            lines.append("   %s. %s" % (o["k"], o["t"][:60]))
        if q.get("answerText"):
            lines.append("A: %s" % q["answerText"][:100])
        if ai.get(q["id"]):
            lines.append("解析: %s" % ai[q["id"]][:160])
        lines.append("")
    io.open(os.path.join(BUILD, "QC.md"), "w", encoding="utf-8").write("\n".join(lines))
    print("\n".join(lines[:14]))

if __name__ == "__main__":
    main()
