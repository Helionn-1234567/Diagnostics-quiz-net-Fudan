@echo off
chcp 936 >nul
cd /d "%~dp0"
title 打包分享包 - 诊断学习题

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY where py >nul 2>nul && set "PY=py"

if not defined PY (
  echo.
  echo 这台电脑没找到 Python，无法打包。
  echo 装一个 Python 3 即可，安装时记得勾选 Add Python to PATH。
  echo.
  pause
  exit /b 1
)

"%PY%" "%~dp0_build\make_share_zip.py"
echo.
pause
