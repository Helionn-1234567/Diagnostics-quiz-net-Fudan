# -*- coding: utf-8 -*-
"""保存版本：把当前改动提交到本地 git，若有远程仓库则顺带推送。

用法（一般由 保存版本.bat 调用）：
    python _build/save_version.py "改了 c07q031 的选项 B"
"""
import os
import subprocess
import sys
import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_MB = 60  # 单次提交体积上限，防手滑把备份目录传上去


def console_out():
    """让本脚本的输出跟随 cmd 的代码页，避免中文在窗口里变乱码。"""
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
        sys.stderr.reconfigure(encoding=enc, errors="replace")
    except Exception:
        pass


def git(*args, check=False):
    p = subprocess.run(
        ["git"] + list(args), cwd=ROOT,
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if check and p.returncode != 0:
        raise RuntimeError((p.stdout + p.stderr).strip())
    return p


def say(msg=""):
    print(msg)


def main():
    console_out()

    note = (sys.argv[1] if len(sys.argv) > 1 else "").strip()
    if not note:
        note = "日常更新"

    # 1. 没仓库就建一个
    if not os.path.isdir(os.path.join(ROOT, ".git")):
        say("首次使用，正在建立本地版本库…")
        git("init", "-q")
        git("config", "user.name", "DSX")
        git("config", "user.email", "dsx@localhost")
        git("config", "core.quotepath", "false")  # 中文文件名不转义

    # 2. 有没有改动
    st = git("status", "--porcelain").stdout.strip()
    if not st:
        say("没有检测到改动，不用存档。")
        return 0

    changed = []
    for line in st.splitlines():
        if len(line) < 4:
            continue
        p = line[2:].strip()
        if " -> " in p:          # 重命名：R  old -> new
            p = p.split(" -> ")[-1]
        changed.append(p.strip('"'))
    say("检测到 %d 处改动：" % len(changed))
    for f in changed[:12]:
        say("  · " + f)
    if len(changed) > 12:
        say("  … 另有 %d 项" % (len(changed) - 12))

    # 3. 体积护栏
    git("add", "-A")
    staged = git("diff", "--cached", "--name-only").stdout.splitlines()
    total = 0
    for f in staged:
        p = os.path.join(ROOT, f)
        if os.path.isfile(p):
            total += os.path.getsize(p)
    mb = total / 1048576.0
    if mb > MAX_MB:
        git("reset", "-q")
        say("")
        say("这次要提交 %.1f MB，超过 %d MB 上限，已取消。" % (mb, MAX_MB))
        say("多半是 _build\\backups 或临时文件没被忽略，把上面这份清单发我看看。")
        return 1
    say("待提交体积：%.1f MB" % mb)

    # 4. 提交
    now = datetime.datetime.now()
    msg = "%s · %s" % (now.strftime("%Y-%m-%d %H:%M"), note)
    p = git("commit", "-q", "-m", msg)
    if p.returncode != 0:
        say("提交失败：" + (p.stdout + p.stderr).strip())
        return 1
    say("")
    say("已存档：" + msg)

    # 5. 有远程就推送
    remote = git("remote").stdout.strip()
    if not remote:
        say("（还没有远程仓库，只存了本机；以后想传到 GitHub/Gitee 见 README 第十一节）")
    else:
        say("正在推送到远程…")
        p = git("push", "-q")
        if p.returncode == 0:
            say("推送成功。")
        else:
            say("推送失败（本地已存好，不影响）：" + (p.stdout + p.stderr).strip()[:300])

    # 6. 最近几条
    say("")
    say("最近的存档：")
    log = git("log", "--oneline", "-6").stdout
    for line in log.splitlines():
        say("  " + line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
