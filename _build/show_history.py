# -*- coding: utf-8 -*-
"""查看历史：列出最近的存档记录（供 查看历史.bat 调用）。"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def console_out():
    enc = "utf-8"
    try:
        import ctypes
        cp = ctypes.windll.kernel32.GetConsoleOutputCP()
        if cp and cp != 65001:
            enc = "cp%d" % cp
    except Exception:
        pass
    try:
        sys.stdout.reconfigure(encoding=enc, errors="replace")
    except Exception:
        pass


def main():
    console_out()

    if not os.path.isdir(os.path.join(ROOT, ".git")):
        print("还没有存档记录。先双击「保存版本.bat」存一次，之后每次改动都会留一条。")
        return 1

    p = subprocess.run(
        ["git", "log", "-20", "--pretty=format:%h   %s"], cwd=ROOT,
        capture_output=True, encoding="utf-8", errors="replace",
    )
    if p.returncode != 0:
        print("读取失败：" + (p.stdout + p.stderr).strip())
        return 1

    lines = p.stdout.splitlines()
    print("")
    print("最近 %d 次存档（新的在上）：" % len(lines))
    print("")
    for line in lines:
        print("  " + line)
    print("")
    print("想知道某次具体改了什么，把上面任一行发我即可（提交号或说明都行）。")
    print("逐版说明见 CHANGELOG.md，可用记事本打开。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
