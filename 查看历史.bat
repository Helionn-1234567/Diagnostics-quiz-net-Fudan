@echo off
chcp 936 >nul
cd /d "%~dp0"
title 查看历史 - 诊断学习题

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY where py >nul 2>nul && set "PY=py"

if not defined PY (
  echo.
  echo 没找到 Python，改用 git 直接显示（中文可能显示为乱码）：
  echo.
  git --no-pager log -20 --pretty=format:"%%h   %%s"
  echo.
  echo.
  pause
  exit /b
)

"%PY%" "%~dp0_build\show_history.py"
echo.
pause
