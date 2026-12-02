# -*- coding: utf-8 -*-
"""Retrieve textbook passages for each question (bigram + IDF over the textbook)."""
import json, io, os, re, math, collections

BUILD = os.path.dirname(os.path.abspath(__file__))
CH_RANGE = {
    1: (31, 92), 2: (114, 140), 3: (141, 188), 4: (141, 188), 5: (189, 220),
    6: (221, 240), 7: (256, 295), 8: (296, 312), 9: (313, 353), 10: (354, 363),
    11: (364, 377), 12: (378, 412), 13: (413, 448), 14: (449, 470), 15: (471, 528),
    16: (529, 543), 17: (544, 556),
}

def norm(s):
    return re.sub(r"[^0-9A-Za-z\u4e00-\u9fa5]", "", s or "")

def bigrams(s):
    s = norm(s)
    out = set()
    for i in range(len(s) - 1):
        out.add(s[i:i + 2])
    return out

def main():
    idx = json.load(io.open(os.path.join(BUILD, "tb_index.json"), encoding="utf-8"))
    chunks = idx["chunks"]
    bank = json.load(io.open(os.path.join(BUILD, "bank.json"), encoding="utf-8"))

    cgrams = [bigrams(c["text"]) for c in chunks]
    df = collections.Counter()
    for g in cgrams:
        for b in g:
            df[b] += 1
    N = len(chunks)
    idf = {b: math.log(1 + N / (1 + n)) for b, n in df.items()}

    out = {}
    for q in bank:
        qtext = q["stem"] + " " + " ".join(o["t"] for o in q["opts"]) + " " + (q.get("groupStem") or "")
        qg = bigrams(qtext)
        lo, hi = CH_RANGE.get(q["ch"], (0, 10000))
        best, bestscore = None, 0.0
        for i, c in enumerate(chunks):
            if not (lo <= c["pdf"] <= hi):
                continue
            inter = qg & cgrams[i]
            if not inter:
                continue
            score = sum(idf.get(b, 1.0) for b in inter) / (1 + 0.02 * abs(len(c["text"]) - 400) ** 0.5)
            if score > bestscore:
                best, bestscore = i, score
        if best is None:
            out[q["id"]] = None
            continue
        c = chunks[best]
        out[q["id"]] = {
            "pdf": c["pdf"], "pp": c["pp"], "part": c["part"], "chap": c["chap"], "sec": c["sec"],
            "text": c["text"][:700], "score": round(bestscore, 2),
        }
    json.dump(out, io.open(os.path.join(BUILD, "evidence.json"), "w", encoding="utf-8"), ensure_ascii=False)
    miss = sum(1 for v in out.values() if not v)
    print("questions", len(bank), "no-evidence", miss)
    scores = sorted(v["score"] for v in out.values() if v)
    print("score p10/p50/p90", scores[len(scores)//10], scores[len(scores)//2], scores[int(len(scores)*0.9)])

if __name__ == "__main__":
    main()
