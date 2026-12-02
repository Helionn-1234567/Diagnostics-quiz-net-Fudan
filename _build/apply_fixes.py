"""把网页里导出的「校正补丁」合并回 data/bank.js —— 让纠错永久生效（不依赖浏览器存储）。

为什么需要它：
  网页上的「✎ 纠错」把改动存在浏览器 localStorage 里，换浏览器、清缓存、换设备就没了。
  在「统计 → 题目校正 → 导出校正补丁」得到一个 JSON，用它跑一遍本脚本，改动就写进题库本身。

用法：
  python _build/apply_fixes.py 诊断学校正_2026-11-30.json
  python _build/apply_fixes.py 诊断学校正_2026-11-30.json --dry-run
  python _build/apply_fixes.py 补丁.json --bank 其它/bank.js

说明：
  - 会自动备份原文件到 _build/backups/bank.js.bak-YYYYmmddHHMMSS（不放在 data/ 里，
    免得整个 data 目录被打包分享时被几份 4MB 的旧题库撑大）
  - 只覆盖补丁里出现的字段（stem/opts/ans/answerText/aiExplain/bookExplain/groupStem）
  - 合并后建议在网页里按 Ctrl+F5 强刷，确认改动生效
"""

import json
import shutil
import sys
import time
from pathlib import Path

PREFIX = "window.DSBANK="
FIELDS = ("stem", "groupStem", "ans", "answerText", "aiExplain", "bookExplain")
ROOT = Path(__file__).resolve().parent.parent
BACKUP_DIR = ROOT / "_build" / "backups"


def load_bank(path):
    raw = path.read_text(encoding="utf-8")
    if not raw.startswith(PREFIX):
        sys.exit("bank.js 不是预期的格式（应以 window.DSBANK= 开头）")
    body = raw[len(PREFIX):]
    end = body.rindex("]")
    return json.loads(body[: end + 1])


def main():
    argv = sys.argv[1:]
    dry = "--dry-run" in argv
    bank_path = ROOT / "data" / "bank.js"
    if "--bank" in argv:
        bank_path = Path(argv[argv.index("--bank") + 1])
    files = [a for i, a in enumerate(argv)
             if not a.startswith("--") and (i == 0 or argv[i - 1] != "--bank")]
    if not files:
        print(__doc__)
        return 1

    patch = json.loads(Path(files[0]).read_text(encoding="utf-8"))
    fixes = patch.get("fixes") if isinstance(patch, dict) and "fixes" in patch else patch
    if not isinstance(fixes, dict) or not fixes:
        sys.exit("补丁里没有 fixes 内容")

    bank = load_bank(bank_path)
    by_id = {q.get("id"): q for q in bank}
    done, missing = [], []
    for qid, f in fixes.items():
        q = by_id.get(qid)
        if q is None:
            missing.append(qid)
            continue
        for k in FIELDS:
            if f.get(k) is not None:
                q[k] = f[k]
        if f.get("opts"):
            q["opts"] = [{"k": o.get("k"), "t": o.get("t")} for o in f["opts"]]
        done.append(qid)

    print("补丁：%s" % files[0])
    print("题库：%s（共 %d 题）" % (bank_path, len(bank)))
    print("将合并 %d 题：%s" % (len(done), "、".join(done[:12]) + ("…" if len(done) > 12 else "")))
    if missing:
        print("跳过 %d 个找不到的题号：%s" % (len(missing), "、".join(missing[:12])))
    if dry:
        print("（--dry-run：只检查，不写文件）")
        return 0

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup = BACKUP_DIR / (bank_path.name + time.strftime(".bak-%Y%m%d%H%M%S"))
    n = 2
    while backup.exists():
        backup = BACKUP_DIR / (bank_path.name + time.strftime(".bak-%Y%m%d%H%M%S") + "-%d" % n)
        n += 1
    shutil.copy2(bank_path, backup)
    with open(bank_path, "w", encoding="utf-8", newline="\r\n") as fh:
        fh.write(PREFIX + json.dumps(bank, ensure_ascii=False, separators=(",", ":")) + ";\r\n")
    try:
        shown = backup.relative_to(ROOT)
    except ValueError:
        shown = backup
    print("已写入。备份：%s" % shown)
    print("提示：浏览器里按 Ctrl+F5 强刷即可看到新文字；网页本地保存的旧校正可到「统计」页清空。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
