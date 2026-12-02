import json, io, glob, os, re
bank={q["id"] for q in json.load(io.open("bank.json",encoding="utf-8"))}
tot=0; bad=[]; lens=[]; unknown=0; dup=0; seen=set()
for f in sorted(glob.glob("explain/out/batch_*.json")):
    try:
        arr=json.load(io.open(f,encoding="utf-8"))
    except Exception as e:
        bad.append((os.path.basename(f),"json",str(e)[:60])); continue
    if not isinstance(arr,list): bad.append((os.path.basename(f),"not-list","")); continue
    for it in arr:
        if not isinstance(it,dict) or "id" not in it: bad.append((os.path.basename(f),"item","")); continue
        if it["id"] in seen: dup+=1
        seen.add(it["id"])
        if it["id"] not in bank: unknown+=1
        t=(it.get("explain") or "").strip()
        if len(t)<20: bad.append((it["id"],"short",str(len(t))))
        lens.append(len(t))
        if re.search(r"[*#`]|^\-", t): bad.append((it["id"],"markdown",t[:40]))
print("entries", len(lens), "unknown ids", unknown, "dups", dup, "bad", len(bad))
if lens:
    lens.sort(); print("len min/med/max", lens[0], lens[len(lens)//2], lens[-1])
for b in bad[:8]: print("  ", b)
