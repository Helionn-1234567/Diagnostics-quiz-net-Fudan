# -*- coding: utf-8 -*-
"""Build a textbook index: TOC hierarchy + paragraph chunks with page numbers."""
import json, io, os, re, bisect

BUILD = os.path.dirname(os.path.abspath(__file__))
CN = "零一二三四五六七八九十百"

def cn2int(s):
    total = 0
    if "百" in s:
        a, _, b = s.partition("百")
        total += (CN.index(a)) * 100 if a else 100
        s = b
    if "十" in s:
        a, _, b = s.partition("十")
        total += (CN.index(a)) * 10 if a else 10
        s = b
    if s:
        total += CN.index(s[0])
    return total

def main():
    pages = json.load(io.open(os.path.join(BUILD, "textbook_pages.json"), encoding="utf-8"))
    TXT = {p["page"]: p["text"] for p in pages}

    # printed page -> pdf page (page number is on the 1st or 2nd line)
    pmap = {}
    for pg in range(31, 627):
        for line in TXT[pg].splitlines()[:3]:
            s = line.strip()
            if re.fullmatch(r"\d{1,3}", s):
                pmap.setdefault(int(s), pg)
                break

    # ---- TOC ----
    RE_PART = re.compile(r"^第([一二三四五六七八九十百]+)篇\s*$")
    RE_CS = re.compile(r"^第([一二三四五六七八九十百]+)([章节])\s*(.+?)[\s\.·．…]*?(\d{1,3})\s*$")
    entries = []   # (level, num, title, printed_page)
    cur_part = None
    for pg in range(16, 31):
        lines = [l.strip() for l in TXT[pg].splitlines() if l.strip()]
        i = 0
        while i < len(lines):
            s = lines[i]
            m = RE_PART.match(s)
            if m and i + 2 < len(lines):
                title = lines[i + 1].strip()
                pgn = lines[i + 2].strip()
                if re.fullmatch(r"\d{1,3}", pgn) and len(title) <= 20:
                    cur_part = (cn2int(m.group(1)), title, int(pgn))
                    entries.append(("篇", cur_part[0], title, int(pgn)))
                    i += 3
                    continue
            m = RE_CS.match(s)
            if m:
                n = cn2int(m.group(1))
                kind = m.group(2)
                title = re.sub(r"[\s\.·．…]+$", "", m.group(3)).strip()
                if kind == "章":
                    entries.append(("章", n, title, int(m.group(4))))
                else:
                    entries.append(("节", n, title, int(m.group(4))))
            i += 1

    # dedupe consecutive duplicates
    seen, ent = set(), []
    for e in entries:
        key = (e[0], e[1], e[2])
        if key in seen:
            continue
        seen.add(key)
        ent.append(e)
    print("toc entries", len(ent))
    for e in ent[:12]:
        print("  ", e)

    # ---- section ranges ----
    secs = []
    part = chap = ""
    for level, n, title, pp in ent:
        if level == "篇":
            part = "第%d篇 %s" % (n, title)
            chap = ""
            secs.append({"level": "篇", "part": part, "chap": "", "sec": "", "pp": pp, "title": title})
        elif level == "章":
            chap = "第%d章 %s" % (n, title)
            secs.append({"level": "章", "part": part, "chap": chap, "sec": "", "pp": pp, "title": title})
        else:
            secs.append({"level": "节", "part": part, "chap": chap, "sec": "第%d节 %s" % (n, title), "pp": pp, "title": title})
    secs.sort(key=lambda x: x["pp"])

    # pdf page for each section start
    for i, s in enumerate(secs):
        s["pdf"] = pmap.get(s["pp"])
    # parts without own page get the page of the following entry
    for i in range(len(secs) - 1, -1, -1):
        if secs[i]["pdf"] is None and i + 1 < len(secs):
            secs[i]["pdf"] = secs[i + 1]["pdf"]
    secs = [s for s in secs if s["pdf"]]

    # ---- chunks ----
    starts = [s["pp"] for s in secs]
    def locate(pp):
        i = bisect.bisect_right(starts, pp) - 1
        i = max(0, i)
        # prefer the most specific (节 then 章) near this page
        best = secs[i]
        for j in range(i, max(-1, i - 6), -1):
            s = secs[j]
            if s["pp"] <= pp and s["level"] == "节":
                return s
        for j in range(i, max(-1, i - 6), -1):
            s = secs[j]
            if s["pp"] <= pp and s["level"] == "章":
                return s
        return best

    chunks = []
    for pg in range(31, 627):
        text = TXT[pg]
        raw = [l.strip() for l in text.splitlines() if l.strip()]
        if not raw:
            continue
        pp, idx = None, 0
        if re.fullmatch(r"\d{1,3}", raw[0]):
            pp, idx = int(raw[0]), 1
        elif len(raw) > 1 and re.fullmatch(r"\d{1,3}", raw[1]):
            pp, idx = int(raw[1]), 2
        body = raw[idx:]
        buf = ""
        for l in body:
            if re.fullmatch(r"\d{1,3}", l):
                continue
            buf += l
            if len(buf) >= 400 or re.match(r"^【", l):
                if len(buf) > 40:
                    chunks.append({"pdf": pg, "pp": pp, "text": buf})
                buf = ""
        if len(buf) > 60:
            chunks.append({"pdf": pg, "pp": pp, "text": buf})
    print("chunks", len(chunks))

    # fill pp by interpolation
    last = None
    for c in chunks:
        if c["pp"] is None:
            c["pp"] = last
        else:
            last = c["pp"]
    for c in chunks:
        s = locate(c["pp"] or 0)
        c["part"], c["chap"], c["sec"] = s["part"], s["chap"], s["sec"]

    json.dump({"sections": secs, "pmap": pmap, "chunks": chunks},
              io.open(os.path.join(BUILD, "tb_index.json"), "w", encoding="utf-8"), ensure_ascii=False)

    # list chapters for mapping
    print("\n--- chapters ---")
    for s in secs:
        if s["level"] in ("篇", "章"):
            print("%4d %-4s %s (%s)" % (s["pp"], s["level"], (s["chap"] or s["part"]), s["pdf"]))

if __name__ == "__main__":
    main()
