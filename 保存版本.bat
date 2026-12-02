@echo off
chcp 936 >nul
cd /d "%~dp0"
title 保存版本 - 诊断学习题

if not exist "_build\save_version.py" (
  echo.
  echo 找不到 _build\save_version.py
  echo 请确认整个文件夹是完整的，别只复制了 html。
  echo.
  pause
  exit /b 1
)

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY where py >nul 2>nul && set "PY=py"

if not defined PY (
  echo.
  echo 这台电脑没找到 Python，无法存档。
  echo 装一个 Python 3 即可，安装时记得勾选 Add Python to PATH。
  echo.
  pause
  exit /b 1
)

set "NOTE=%~1"
if not defined NOTE set /p "NOTE=用一句话记下这次改了什么（直接回车也行）："

echo.
"%PY%" "%~dp0_build\save_version.py" "%NOTE%"
echo.
pause
