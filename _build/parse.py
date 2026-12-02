# -*- coding: utf-8 -*-
"""Parse the OCR'd exercise book (医学诊断学 复旦版习题集) into structured questions."""
import json, io, re, os, sys

BUILD = os.path.dirname(os.path.abspath(__file__))
pages = json.load(io.open(os.path.join(BUILD, "exbook_pages.json"), encoding="utf-8"))
TEXT = {p["page"]: p["text"] for p in pages}
NPAGES = max(TEXT)

CN_NUM = "一二三四五六七八九十"

def cn_to_int(s):
    if s == "十":
        return 10
    if s.startswith("十"):
        return 10 + CN_NUM.index(s[1]) + 1
    if s.endswith("十"):
        return (CN_NUM.index(s[0]) + 1) * 10
    if "十" in s:
        a, b = s.split("十")
        return (CN_NUM.index(a) + 1) * 10 + (CN_NUM.index(b) + 1)
    return CN_NUM.index(s) + 1

RE_CHAPTER = re.compile(r"^第([一二三四五六七八九十]+)\s*章\s*(.*)$")
RE_PAGENUM = re.compile(r"^[\s·•\.\*\+\-–—]*\d{1,3}[\s·•\.\*\+\-–—]*$")
RE_ITEM = re.compile(r"^(\d{1,3})\s*[\.、,，。](?!\d)\s*(.*)$")
RE_OPT = re.compile(r"^([A-Ia-i])\s*[\.、,，]\s*(.*)$")
LEAD = re.compile(r"^[\s\u3000“”\"'‘’\*★·•※■□#]+")

def is_header(line):
    s = line.strip()
    if not s:
        return False
    if "⋯" in s or "…" in s:
        return True
    if len(s) <= 12 and re.match(r"^[\.·\s]*诊", s):
        return True
    if len(s) <= 12 and s.count(".") >= 2:
        return True
    return False

def is_footer(line):
    s = line.strip()
    return bool(s) and bool(RE_PAGENUM.match(s))

def is_section_line(s):
    s = LEAD.sub("", s).strip()
    if not s:
        return True
    if re.search(r"(单项选择题|多项选择题|名词解释|问答题|配伍题|【题解】|^答案|^题解)", s) and len(s) <= 34:
        return True
    if re.match(r"^[^\s0-9\(（\[［]{1,9}[\(（]\s*\d+\s*[~～\-]\s*\d+\s*[\)）]?$", s) and not re.search(r"(问题|共同题干|问\s*[\(（])", s):
        return True
    return False

def clean_page(page):
    raw = TEXT[page].splitlines()
    n = 0
    while raw and n < 2 and is_header(raw[0]):
        raw.pop(0); n += 1
    while raw and is_footer(raw[-1]):
        raw.pop()
    out = []
    for l in raw:
        s = l.strip()
        s = LEAD.sub("", s)
        if not s:
            continue
        if re.match(r"^·\s*\d+\s*·?$", s):
            continue
        out.append(s)
    return out

page_lines = {p: clean_page(p) for p in range(1, NPAGES + 1)}

# ---- chapters ----
chapter_starts = []
for p in range(1, NPAGES + 1):
    ls = page_lines[p]
    if not ls:
        continue
    m = RE_CHAPTER.match(ls[0])
    if not m:
        continue
    num = cn_to_int(m.group(1))
    title = m.group(2).strip()
    if num != len(chapter_starts) + 1:
        continue
    if "⋯" in title or "…" in title:
        continue
    if len(ls[0]) < 6 and title:
        continue
    if not title or title.endswith(("、", ",", "，")):
        parts = [title]
        i = 1
        while i < len(ls) and len(parts) < 3:
            s = ls[i]
            if RE_ITEM.match(s) or RE_OPT.match(s) or s.startswith("("):
                break
            parts.append(s)
            i += 1
        title = "".join(parts)
    chapter_starts.append((p, num, title))

APPENDIX_START = None
for p in range(1, NPAGES + 1):
    ls = page_lines[p]
    if ls and re.match(r"^[\.\.,·]?附录", ls[0]):
        APPENDIX_START = p
        break

bounds = []
for idx, (p, n, t) in enumerate(chapter_starts):
    end = chapter_starts[idx + 1][0] - 1 if idx + 1 < len(chapter_starts) else NPAGES
    bounds.append((n, t, p, end))

def split_option_line(s):
    if not RE_OPT.match(s):
        return [s]
    parts = re.split(r"(?:^|\s{2,}|[；;])\s*(?=[A-Ia-i]\s*[\.、,，]\s*[^\d\s])", s)
    parts = [x.strip() for x in parts if x and x.strip()]
    return parts if len(parts) > 1 else [s]

TOK = re.compile(r"(\d{1,3})\s*[\.、,，。\|]?\s*([A-I](?:\s*[、,，]\s*[A-I])*)(?![A-Za-z])")
SEP = set(" \u3000\t,，、;；|/")
def norm_digits(s):
    """Repair OCR digit confusions that sit in front of an option letter."""
    s = re.sub(r"(?<=[\dA-Za-z])[Ss](?=[\.、,，]\s*[A-H]\b)", "5", s)
    s = re.sub(r"(?<=[\dA-Za-z])[Il](?=[\.、,，]\s*[A-H]\b)", "1", s)
    s = re.sub(r"(?<=\d)[Oo](?=[\.、,，]\s*[A-H]\b)", "0", s)
    s = re.sub(r"(^|[\s,，、;；])[Ss](?=[\.、,，]\s*[A-H]\b)", r"\g<1>5", s)
    s = re.sub(r"(^|[\s,，、;；])[Il](?=[\.、,，]\s*[A-H]\b)", r"\g<1>1", s)
    s = re.sub(r"(^|[\s,，、;；])[Oo](?=[\.、,，]\s*[A-H]\b)", r"\g<1>0", s)
    s = re.sub(r"J(?=\d)", "1", s)
    s = re.sub(r"(?<=\d)[Zz](?=[\.、,，]\s*[A-H]\b)", "2", s)
    return s

def parse_answer_line(s):
    """Tolerant parse: return [(num, letters)] if the line is basically only answer tokens."""
    t = norm_digits(s.strip())
    if not re.search(r"\d", t) or not re.search(r"[A-I]", t):
        return None
    out = []
    covered = 0
    for m in TOK.finditer(t):
        num = int(m.group(1))
        letters = re.sub(r"[^A-I]", "", m.group(2))
        if not (1 <= num <= 400) or not letters:
            continue
        out.append((num, letters))
        covered += m.end() - m.start()
    if not out:
        return None
    alnum = len(re.sub(r"[\s\u3000\t,，、;；|/]", "", t))
    if alnum - covered > 6:   # leftover meaningful characters -> not a pure answer line
        return None
    return out

def build_events(lines):
    ev = []
    for l in lines:
        if is_section_line(l):
            continue
        m = RE_ITEM.match(l)
        if m:
            ev.append(("ITEM", int(m.group(1)), m.group(2)))
            continue
        opts = split_option_line(l)
        if len(opts) > 1 and RE_OPT.match(opts[0]):
            for o in opts:
                mo = RE_OPT.match(o)
                if mo:
                    ev.append(("OPT", mo.group(1).upper(), mo.group(2)))
            continue
        m = RE_OPT.match(l)
        if m:
            ev.append(("OPT", m.group(1).upper(), m.group(2)))
        else:
            ev.append(("TXT", l))
    return ev

def join_text(parts):
    out = ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if not out:
            out = p
        else:
            a, b = out[-1], p[0]
            if re.match(r"[A-Za-z0-9\)\]\.\,\;:\?%]", a) and re.match(r"[A-Za-z0-9\(\[]", b):
                out += " " + p
            else:
                out += p
    return re.sub(r"\s{2,}", " ", out).strip()

def marker_range(txt):
    """Last (range, labeled) pair in a preamble text."""
    labs = RE_GLABEL.findall(txt)
    if labs:
        return (int(labs[-1][0]), int(labs[-1][1])), True
    rs = RE_GRANGE.findall(txt)
    if rs:
        return (int(rs[-1][0]), int(rs[-1][1])), False
    return None, False

def is_cont(chunk, nxt_key):
    """Is a block of plain text a continuation of the previous option?"""
    s = join_text(chunk)
    if not s:
        return True
    if s[0] in "(（[［【" or s[0].isdigit():
        return False
    if re.match(r"^问\s*[\(（\[［]", s) or re.match(r"^(问题|共同题干|共用题干)", s):
        return False
    if re.search(r"(下列|上述|以下|问题|共同题干|共用题干|答案|属于上述|哪一种基本)", s):
        return False
    if nxt_key and nxt_key != "A":
        return True
    if len(s) <= 14 and not s.endswith(("。", "？", "！", "：", ".")):
        return True
    return False

def parse_front(front):
    ev = build_events(front)
    items = []
    i, n = 0, len(ev)
    while i < n:
        if ev[i][0] != "ITEM":
            i += 1
            continue
        num = ev[i][1]
        pre = [ev[i][2]] if ev[i][2].strip() else []
        optruns, after = [], []
        cur = None
        j = i + 1
        while j < n and ev[j][0] != "ITEM":
            t = ev[j]
            if t[0] == "OPT":
                if cur is None:
                    cur = []
                    optruns.append(cur)
                cur.append((t[1], t[2]))
                j += 1
                continue
            chunk = []
            while j < n and ev[j][0] == "TXT":
                chunk.append(ev[j][1])
                j += 1
            nxt_key = ev[j][1] if j < n and ev[j][0] == "OPT" else None
            if cur is not None and is_cont(chunk, nxt_key):
                cur[-1] = (cur[-1][0], join_text([cur[-1][1]] + chunk))
            else:
                if cur is not None:
                    cur = None
                (after if optruns else pre).extend(chunk)
        items.append({"num": num, "pre": pre, "runs": optruns, "after": after})
        i = j
    classify_runs(items)
    return items

INSTR = re.compile(r"(下列|以下|上述|问题|属于|表示|提示|最可能|特征为|常见于|见于|代表)")

def renumber(items):
    """Repair isolated OCR errors in question numbers (e.g. 299 instead of 209)."""
    nums = [it["num"] for it in items]
    for i in range(1, len(items) - 1):
        prev, cur, nxt = nums[i - 1], nums[i], nums[i + 1]
        if cur != prev + 1 and nxt == prev + 2:
            items[i]["num"] = prev + 1
            nums[i] = prev + 1
        elif cur == prev and nxt == prev + 2:
            items[i]["num"] = prev + 1
            nums[i] = prev + 1

def classify_runs(items):
    """Decide whether an option run belongs to its own item or to the following match group."""
    for idx, it in enumerate(items):
        runs, after = it["runs"], it["after"]
        after_txt = join_text(after)
        mrange, labeled = marker_range(after_txt)
        case_marker = bool(re.search(r"(共同题干|共用题干)", after_txt))
        marker_group = (mrange is not None and labeled and not case_marker)
        nxt = items[idx + 1] if idx + 1 < len(items) else None
        lookahead_group = bool(nxt) and not nxt["runs"] and bool(INSTR.search(after_txt))
        own, extras = None, []
        if not runs:
            pass
        elif len(runs) >= 2:
            own = runs[0]
            extras = runs[1:]
        else:
            if marker_group or lookahead_group:
                extras = [runs[0]]
            elif len(runs[0]) >= 3:
                own = runs[0]
            else:
                extras = [runs[0]]
        it["own"], it["extras"] = own, extras

RE_GRANGE = re.compile(r"[\(（\[［]\s*(\d{1,3})\s*[~～\-]\s*(\d{1,3})\s*[\)）\]］]?")
RE_GLABEL = re.compile(r"(?:问\s*题|问|共同题干|共用题干)\s*[\(（\[［]?\s*(\d{1,3})\s*[~～\-]\s*(\d{1,3})")

def group_from(it):
    txt = " ".join(it["after"])
    rng = None
    labs = list(RE_GLABEL.finditer(txt))
    if labs:
        m = labs[-1]
        rng = (int(m.group(1)), int(m.group(2)))
    else:
        m = RE_GRANGE.findall(txt)
        if m:
            rng = (int(m[-1][0]), int(m[-1][1]))
    opts = it["extras"][-1] if it["extras"] else None
    if opts is None and rng is None:
        return None
    if opts is None and rng and (rng[1] - rng[0] > 8 or not re.search(r"(共同题干|共用题干)", txt)):
        return None
    stem_txt = [t for t in it["after"]
                if not RE_GRANGE.search(t) and not RE_GLABEL.search(t)]
    return {"range": rng, "opts": opts, "stem": join_text(stem_txt)}

def dedupe_opts(opts):
    seen, out = set(), []
    for k, v in opts:
        if k in seen:
            continue
        seen.add(k)
        out.append((k, v))
    out.sort(key=lambda x: x[0])
    return out

def assemble(items):
    out = []
    group = None
    for idx, it in enumerate(items):
        own = it["own"]
        q = {"num": it["num"], "stem": join_text(it["pre"]), "options": list(own or []),
             "group_id": None, "group_stem": "", "is_match": False}
        if group is not None:
            if group["range"] is not None:
                inr = group["range"][0] <= it["num"] <= group["range"][1]
            else:
                inr = own is None and it["num"] == group.get("last", -99) + 1
            if group["opts"] is not None and own is not None:
                inr = False          # a fresh own-option question closes a match group
            if inr:
                q["group_id"] = group["id"]
                q["group_stem"] = group["stem"]
                if group["opts"] is not None:
                    q["options"] = list(group["opts"])
                    q["is_match"] = True
                group["last"] = it["num"]
            if group["range"] is not None and it["num"] >= group["range"][1]:
                group = None
            elif group["opts"] is not None and own is not None:
                group = None
        g = group_from(it)
        if g is not None:
            g["id"] = "g%d_%d" % (it["num"], idx)
            g["last"] = it["num"]
            group = g
        q["options"] = dedupe_opts(q["options"])
        out.append(q)
    return out

def find_ans_start(lines):
    """Answer block starts at the first line that holds >=2 answer tokens."""
    toks = [parse_answer_line(l) for l in lines]
    for i, t in enumerate(toks):
        if t and len(t) >= 2:
            return i
    for i, t in enumerate(toks):
        if t and (i + 1 < len(toks) and toks[i + 1]):
            return i
    return None

def parse_chapter(start, end):
    lines = []
    for p in range(start, end + 1):
        if APPENDIX_START and p >= APPENDIX_START:
            break
        lines.extend(page_lines[p])
    toks_all, first_ans, first_exp, flags = [], None, None, []
    for i, l in enumerate(lines):
        t = parse_answer_line(l)
        flags.append(t)
        if t:
            m = re.match(r"^\s*([A-I])\s+(?=\d)", l)
            if m and t[0][0] > 1:
                toks_all.append((t[0][0] - 1, m.group(1)))
            toks_all.extend(t)
            if first_ans is None:
                first_ans = i
        if first_exp is None and re.match(r"^【?题解】?", l):
            first_exp = i
    cut = len(lines)
    if first_ans is not None:
        cut = min(cut, first_ans)
    if first_exp is not None:
        cut = min(cut, first_exp)
    front = [l for i, l in enumerate(lines[:cut]) if not flags[i]]
    back = lines[first_ans:] if first_ans is not None else lines[cut:]
    return front, back, toks_all

def parse_back(back, max_choice):
    answers, order, explains = {}, [], {}
    cur = None
    for l in back:
        s = l.strip()
        if re.match(r"^【?题解】?", s):
            cur = None
            continue
        toks = parse_answer_line(s)
        if toks:
            cur = None
            for num, letters in toks:
                if num not in answers:
                    answers[num] = letters
                    order.append((num, letters))
            continue
        m = RE_ITEM.match(s)
        if m:
            num = int(m.group(1))
            cur = [num, [m.group(2)]]
            explains.setdefault(num, [])
            if m.group(2):
                explains[num].append(m.group(2))
            continue
        if cur is not None:
            cur[1].append(s)
            explains.setdefault(cur[0], []).append(s)
    ex = {k: join_text(v) for k, v in explains.items()}
    return answers, order, ex

def align(answers, order, qnums):
    """Return {num: answer} aligned with questions numbering 1..M."""
    M = max(qnums) if qnums else 0
    qset = set(qnums)
    toks = [(n, l) for n, l in order if n in qset]
    out = {}
    if len(toks) == len(qnums):
        # order-based assignment (answers are printed in question order)
        for (n, l), q in zip(toks, sorted(qnums)):
            out[q] = l
        return out, "order"
    for n, l in toks:
        out[n] = l
    # repair truncated numbers: e.g. answer printed as "3.B" for question 30
    idx_toks = list(enumerate(order))
    taken = set()
    for q in sorted(qnums):
        if q in out:
            continue
        for i, (n, l) in idx_toks:
            if i in taken:
                continue
            if str(q).startswith(str(n)) and q != n:
                out[q] = l
                taken.add(i)
                break
    # interpolate gaps: numbers missing between two assigned tokens
    missing = sorted([q for q in qnums if q not in out])
    if missing:
        used = set(out.keys())
        extra = [(n, l) for n, l in order if n not in used and (n, l) not in toks]
        for q in missing:
            for n, l in extra:
                if abs(n - q) <= 3 and n not in used:
                    out[q] = l
                    used.add(n)
                    break
    return out, "number"

def repair_sequence(toks):
    """Fix numbers that break the ascending order (e.g. 115 for 15)."""
    out = list(toks)
    for i in range(len(out) - 1):
        n, l = out[i]
        nxt = out[i + 1][0]
        if n >= nxt and len(str(n)) >= 3:
            alt = int(str(n)[1:])
            if alt < nxt:
                out[i] = (alt, l)
    return out

FIX_ANSWERS = {
    # transcribed from the printed answer pages (OCR had dropped these)
    (2, 26): "C", (2, 96): "B", (2, 106): "C", (2, 118): "A",
    (5, 116): "E", (5, 117): "E", (5, 178): "I", (5, 182): "AB",
    (7, 50): "B", (7, 54): "E", (7, 60): "D", (7, 104): "D", (7, 151): "C", (7, 266): "B",
    (11, 1): "E", (11, 2): "C", (11, 8): "C",
    (13, 2): "D", (13, 12): "D",
    (16, 5): "D",
    (17, 1): "C", (17, 2): "D", (17, 19): "D", (17, 20): "B", (17, 30): "B", (17, 40): "E",
}

def main():
    all_q = []
    report = []
    for num, title, start, end in bounds:
        front, back, toks_all = parse_chapter(start, end)
        items = parse_front(front)
        renumber(items)
        qs = assemble(items)
        qs = [q for q in qs if q["stem"] or q["options"]]
        choice = [q for q in qs if q["options"]]
        qnums = [q["num"] for q in choice]
        M = max(qnums, default=0)
        _, _, ex = parse_back(back, M)
        toks_all = repair_sequence(toks_all)
        answers, order = {}, []
        for n, l in toks_all:
            if n not in answers:
                answers[n] = l
                order.append((n, l))
        amap, method = align(answers, order, qnums)
        for q in qs:
            if q["options"]:
                q["answer"] = amap.get(q["num"], "")
                q["book_explain"] = ex.get(q["num"], "")
            else:
                q["answer"] = ex.get(q["num"], "")
                q["book_explain"] = ""
            if (num, q["num"]) in FIX_ANSWERS:
                q["answer"] = FIX_ANSWERS[(num, q["num"])]
        miss = [q["num"] for q in choice if not q["answer"]]
        noopt = [q["num"] for q in qs if not q["options"] and q["num"] <= M and not q["answer"]]
        gaps = [n for n in range(1, M + 1) if n not in set(qnums)]
        report.append(
            "CH%d\t%s\titems=%d\tchoice=%d\tM=%d\ttokens=%d\texplains=%d\tmiss=%d\tmethod=%s\tmissnums=%s\tgaps=%s"
            % (num, title, len(qs), len(choice), M, len(order), len(ex), len(miss), method, miss[:15], gaps[:10]))
        all_q.append({"num": num, "title": title, "items": qs})
    io.open(os.path.join(BUILD, "report.txt"), "w", encoding="utf-8").write("\n".join(report))
    print("\n".join(report))
    json.dump(all_q, io.open(os.path.join(BUILD, "parsed_raw.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

if __name__ == "__main__":
    main()
