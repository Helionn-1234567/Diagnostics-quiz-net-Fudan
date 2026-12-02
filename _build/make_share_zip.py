# -*- coding: utf-8 -*-
"""打分享包：把「别人做题需要的文件」压成一个 zip。

产出两个文件（内容相同，只是文件名不同）：
  D:\\DsWork\\诊断学习题_分享版.zip   中文名，发微信/网盘用
  D:\\DsWork\\diagnostics-quiz.zip     英文名，作为 GitHub Release 附件用（链接不会变）
"""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.dirname(ROOT)

FILES = [
    "README.md",
    "CHANGELOG.md",
    "GitHub怎么看.md",
    "更新说明.txt",
    "启动网页.bat",
    "保存版本.bat",
    "查看历史.bat",
    "打包分享包.bat",
    "复旦版习题集网页练习.html",
    "assets/app.css",
    "assets/app.js",
    "data/meta.js",
    "data/bank.js",
    "docs/screenshot-question.png",
    "docs/screenshot-search.png",
    "_build/save_version.py",
    "_build/show_history.py",
    "_build/make_share_zip.py",
]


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


def version():
    try:
        s = open(os.path.join(ROOT, "data", "meta.js"), encoding="utf-8").read()
        i, j = s.index("{"), s.rindex("}")
        m = json.loads(s[i:j + 1])
        return m.get("ver", "?"), m.get("builtAt", "?"), m.get("total", "?")
    except Exception:
        return "?", "?", "?"


def build(target, ver):
    missing = [f for f in FILES if not os.path.isfile(os.path.join(ROOT, f))]
    if missing:
        print("缺少文件，已中止：")
        for f in missing:
            print("  · " + f)
        return None
    if os.path.exists(target):
        os.remove(target)
    z = zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9)
    for f in FILES:
        z.write(os.path.join(ROOT, f), "诊断学_习题练习/" + f)
    z.close()
    bad = zipfile.ZipFile(target).testzip()
    if bad:
        print("压缩包损坏：" + bad)
        return None
    return os.path.getsize(target) / 1048576.0


def main():
    console_out()
    ver, built, total = version()
    print("")
    print("正在打包（版本 %s，题库 %s，%s 题）…" % (ver, built, total))
    print("")

    ok = []
    for name in ("诊断学习题_分享版.zip", "diagnostics-quiz.zip"):
        p = os.path.join(OUT_DIR, name)
        mb = build(p, ver)
        if mb is None:
            return 1
        ok.append((p, mb))
        print("  · %s（%.2f MB）" % (name, mb))

    print("")
    print("共 %d 个文件，%s 题，题库版本 %s。" % (len(FILES), total, built))
    print("")
    print("— 发给别人时可以直接复制这段话 —")
    print("")
    print("《诊断学习题》网页练习 %s" % ver)
    print("用法：解压后双击「复旦版习题集网页练习.html」即可做题。")
    print("（进度存在你自己的浏览器里，换设备请用网页右上角的导出 / 导入迁移）")
    print("")
    print("— GitHub 链接模板（把 用户名/仓库名 换成你自己的）—")
    print("")
    print("  仓库页面   https://github.com/用户名/仓库名")
    print("  最新代码   https://github.com/用户名/仓库名/archive/refs/heads/main.zip")
    print("  固定直链   https://github.com/用户名/仓库名/releases/latest/download/diagnostics-quiz.zip")
    print("")
    print("  第三条需要在 Releases 里发一版、把 diagnostics-quiz.zip 传成附件；")
    print("  附件名不变，这条链接就永远指向最新版，可以写死在群公告里。")
    print("  注意：仓库若是 private，别人打开是 404，只有被邀请的账号能访问。")
    print("")
    return 0


if __name__ == "__main__":
    sys.exit(main())
