# -*- coding: utf-8 -*-
"""Export the browser data files (data/meta.js, data/bank.js)."""
import json, io, os, glob, collections

BUILD = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BUILD)
DATA = os.path.join(ROOT, "data")
os.makedirs(DATA, exist_ok=True)

CHAPTER_TITLES = {
    1: "常见症状", 2: "一般检查、头颈部检查", 3: "胸部、肺检查", 4: "心脏、血管检查",
    5: "腹部、肛门、直肠、生殖器检查", 6: "脊柱、四肢、神经检查",
    7: "临床血液学检查", 8: "血栓与止血检查", 9: "体液、分泌物、排泄物检查",
    10: "常用肾脏功能检查", 11: "常用肝脏功能检查", 12: "临床常用生物化学检查",
    13: "临床常用免疫学检查", 14: "临床病原学检查",
    15: "心电图与其他常用心电学检查", 16: "肺功能检查", 17: "内镜检查",
}
CHAPTER_TB = {
    1: "第1篇 常见症状", 2: "第3篇 第2–4章（一般检查、头部、颈部）",
    3: "第3篇 第5章（胸廓与肺）", 4: "第3篇 第5章（心脏与血管）",
    5: "第3篇 第6–7章（腹部、生殖器肛门直肠）", 6: "第3篇 第8–9章（脊柱四肢、神经系统）",
    7: "第4篇 第2章 临床血液学检测", 8: "第4篇 第3章 血栓与止血检测",
    9: "第4篇 第4章 排泄物、分泌物及体液检测", 10: "第4篇 第5章 常用肾脏功能实验室检测",
    11: "第4篇 第6章 常用肝脏功能实验室检测", 12: "第4篇 第7章 临床常用生物化学检测",
    13: "第4篇 第8章 临床常用免疫学检测", 14: "第4篇 第9章 临床常见病原体检测",
    15: "第5篇 第1–2章（心电图、其他心电学检查）", 16: "第5篇 第3章 肺功能检查",
    17: "第5篇 第4章 内镜检查",
}

def main():
    bank = json.load(io.open(os.path.join(BUILD, "bank.json"), encoding="utf-8"))
    ev = json.load(io.open(os.path.join(BUILD, "evidence.json"), encoding="utf-8"))

    ai = {}
    for p in sorted(glob.glob(os.path.join(BUILD, "explain", "out", "batch_*.json"))):
        try:
            arr = json.load(io.open(p, encoding="utf-8"))
        except Exception as e:
            print("bad json", os.path.basename(p), e)
            continue
        for it in arr:
            if isinstance(it, dict) and it.get("id") and it.get("explain"):
                ai[it["id"]] = it["explain"].strip()

    out = []
    for q in bank:
        e = ev.get(q["id"]) or {}
        ref = {}
        if e:
            ref = {"part": e.get("part", ""), "chap": e.get("chap", ""), "sec": e.get("sec", ""),
                   "pdf": e.get("pdf"), "score": e.get("score"),
                   "text": (e.get("text") or "")[:420]}
        item = {
            "id": q["id"], "ch": q["ch"], "no": q["no"], "type": q["type"],
            "stem": q["stem"], "opts": q["opts"], "ans": q["ans"],
        }
        if q.get("answerText"):
            at = q["answerText"]
            st = q["stem"].strip()
            if st and at.lower().startswith(st.lower()):
                at = at[len(st):].lstrip(" :：、,，")
            item["answerText"] = at
        if q.get("groupStem"):
            item["groupStem"] = q["groupStem"]
        if q.get("bookExplain"):
            item["bookExplain"] = q["bookExplain"]
        if ai.get(q["id"]):
            item["aiExplain"] = ai[q["id"]]
        if ref:
            item["ref"] = ref
        out.append(item)

    chapters = []
    for n in sorted(set(q["ch"] for q in out)):
        chapters.append({"n": n, "title": "第%d章 %s" % (n, CHAPTER_TITLES.get(n, "")),
                         "tb": CHAPTER_TB.get(n, ""),
                         "count": sum(1 for q in out if q["ch"] == n)})
    meta = {"builtAt": __import__("datetime").date.today().isoformat(), "total": len(out),
            "chapters": chapters, "withAi": sum(1 for q in out if q.get("aiExplain"))}

    with io.open(os.path.join(DATA, "meta.js"), "w", encoding="utf-8") as f:
        f.write("window.DSMETA=" + json.dumps(meta, ensure_ascii=False) + ";\n")
    with io.open(os.path.join(DATA, "bank.js"), "w", encoding="utf-8") as f:
        f.write("window.DSBANK=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print("questions", len(out), "with ai explain", len(ai), "types",
          dict(collections.Counter(q["type"] for q in out)))
    for p in ("meta.js", "bank.js"):
        print(p, round(os.path.getsize(os.path.join(DATA, p)) / 1024, 1), "KB")

if __name__ == "__main__":
    main()
