# -*- coding: utf-8 -*-
"""Split choice questions + evidence into batches for explanation generation."""
import json, io, os

BUILD = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BUILD, "explain")
os.makedirs(os.path.join(OUT, "in"), exist_ok=True)
os.makedirs(os.path.join(OUT, "out"), exist_ok=True)

def main():
    bank = json.load(io.open(os.path.join(BUILD, "bank.json"), encoding="utf-8"))
    ev = json.load(io.open(os.path.join(BUILD, "evidence.json"), encoding="utf-8"))
    chaps = json.load(io.open(os.path.join(BUILD, "chapters.json"), encoding="utf-8")) if os.path.exists(os.path.join(BUILD, "chapters.json")) else {}
    items = []
    for q in bank:
        if q["type"] not in ("single", "match", "multi"):
            continue
        e = ev.get(q["id"]) or {}
        items.append({
            "id": q["id"], "ch": q["ch"],
            "stem": q["stem"],
            "groupStem": q.get("groupStem", ""),
            "opts": [o["k"] + "." + o["t"] for o in q["opts"]],
            "ans": q["ans"],
            "bookExplain": q.get("bookExplain", "")[:400],
            "ref": {"sec": e.get("sec", ""), "chap": e.get("chap", ""), "part": e.get("part", ""),
                    "pdf": e.get("pdf"), "text": (e.get("text") or "")[:420]},
        })
    B = 30
    n = 0
    for i in range(0, len(items), B):
        n += 1
        batch = items[i:i + B]
        p = os.path.join(OUT, "in", "batch_%02d.json" % n)
        json.dump(batch, io.open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("batches", n, "items", len(items))

if __name__ == "__main__":
    main()

