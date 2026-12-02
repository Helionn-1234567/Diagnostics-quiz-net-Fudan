# -*- coding: utf-8 -*-
"""Turn parsed_raw.json into a clean question bank + textbook index."""
import json, io, os, re, sys, collections

BUILD = os.path.dirname(os.path.abspath(__file__))

CN_FIX = [
    ("转氨醉", "转氨酶"), ("磷酸醉", "磷酸酶"), ("凝血醉", "凝血酶"), ("同工醉", "同工酶"),
    ("醉原", "酶原"), ("酸醉", "酸酶"), ("氨醉", "氨酶"),
    ("哮嘴", "哮喘"), ("红绍胞", "红细胞"), ("助软骨", "肋软骨"),
    ("倒量", "倒置"), ("8VR", "aVR"), ("8VL", "aVL"), ("8VF", "aVF"),
    ("房颠波", "房颤波"), ("室间膈", "室间隔"), ("心包磨擦音", "心包摩擦音"),
    ("杂音", "杂音"), ("湿罗音", "湿啰音"), ("干罗音", "干啰音"),
    ("杵状指", "杵状指"), ("黄疸", "黄疸"),
]

def clean(s):
    if not s:
        return ""
    s = s.replace("\u3000", " ")
    s = re.sub(r"[\x00-\x08\x0b-\x1f]", "", s)
    for a, b in CN_FIX:
        s = s.replace(a, b)
    s = re.sub(r"(?<=[\u4e00-\u9fa5])·(?=[\u4e00-\u9fa5])", "", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"[\"'‘’“”]+$", "", s)
    return s.strip(" ，,;；")

def classify(stem, opts, ans, is_match):
    if not opts:
        if re.match(r"^[A-Za-z][A-Za-z0-9 ,/'\-()\.]*$", stem) and len(stem) < 60:
            return "term"
        return "essay"
    if is_match:
        return "match"
    if len(ans) > 1:
        return "multi"
    return "single"

ESSAY_START = re.compile(r"^(试述|简述|叙述|描述|比较|如何|请|列举|说明|何谓|什么是|哪些|怎样)")
CHOICE_HINT = re.compile(r"(下列|哪一|最可能|属于|应选|见于下列|哪项)")

def main():
    raw = json.load(io.open(os.path.join(BUILD, "parsed_raw.json"), encoding="utf-8"))
    out = []
    stats = collections.Counter()
    for ch in raw:
        cno = ch["num"]
        title = clean(ch["title"])
        for q in ch["items"]:
            stem = clean(q["stem"])
            opts = [(k, clean(v)) for k, v in q["options"]]
            ans = (q["answer"] or "").strip()
            typ = classify(stem, opts, ans, q["is_match"])
            if not stem and not opts:
                continue
            if not opts:
                atxt = clean(q["answer"] or "")
                # no options + no book answer => a choice question whose options were lost
                if len(atxt) < 40:
                    continue
                if CHOICE_HINT.search(stem) and not ESSAY_START.match(stem):
                    continue
            item = {
                "id": "c%02dq%03d" % (cno, q["num"]),
                "ch": cno, "no": q["num"], "type": typ,
                "stem": stem,
                "opts": [{"k": k, "t": v} for k, v in opts],
                "ans": ans,
                "bookExplain": clean(q["book_explain"]) if typ in ("single", "match", "multi") else "",
            }
            if typ in ("term", "essay"):
                item["answerText"] = clean(q["answer"])
                item["ans"] = ""
            if q.get("group_stem"):
                item["groupStem"] = clean(q["group_stem"])
                item["groupId"] = q["group_id"]
            if not opts and typ in ("single", "multi"):
                continue
            out.append(item)
            stats[typ] += 1
    # sanity filters
    # repair match items whose option set got truncated: borrow from a sibling in the group
    groups = collections.defaultdict(list)
    for it in out:
        if it["type"] == "match" and it.get("groupId"):
            groups[(it["ch"], it["groupId"])].append(it)
    for key, members in groups.items():
        sets = collections.Counter(tuple(o["k"] for o in m["opts"]) for m in members)
        if not sets:
            continue
        best_keys, freq = sets.most_common(1)[0]
        if len(best_keys) < 4:
            continue
        ref = next(m for m in members if tuple(o["k"] for o in m["opts"]) == best_keys)
        for m in members:
            if any(ch not in [o["k"] for o in m["opts"]] for ch in m["ans"]) or len(m["opts"]) < 4:
                m["opts"] = [dict(o) for o in ref["opts"]]
    bad = [it for it in out if it["type"] in ("single", "match", "multi") and (not it["opts"] or not it["ans"])]
    out = [it for it in out if it not in bad]
    # drop questions whose options were destroyed by the OCR of tables
    broken = []
    keep = []
    for it in out:
        if it["type"] in ("single", "match", "multi"):
            if len(it["opts"]) < 4:
                broken.append(it["id"])
                continue
            if any((not o["t"].strip()) for o in it["opts"]) or \
               any(ch not in [o["k"] for o in it["opts"]] for ch in it["ans"]):
                broken.append(it["id"])
                continue
        keep.append(it)
    out = keep
    print("dropped broken:", len(broken))
    io.open(os.path.join(BUILD, "dropped.txt"), "w", encoding="utf-8").write("\n".join(broken))
    # unique ids
    seen = collections.Counter()
    for it in out:
        seen[it["id"]] += 1
        if seen[it["id"]] > 1:
            it["id"] = "%s_%d" % (it["id"], seen[it["id"]])
    print("kept", len(out), dict(stats), "dropped", len(bad))
    ids = set()
    for it in out:
        if it["id"] in ids:
            print("DUP ID", it["id"])
        ids.add(it["id"])
    json.dump(out, io.open(os.path.join(BUILD, "bank.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    # chapter stats
    per = collections.Counter(it["ch"] for it in out)
    for c in sorted(per):
        print(c, per[c])

if __name__ == "__main__":
    main()
