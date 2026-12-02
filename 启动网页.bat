@echo off
setlocal
cd /d "%~dp0"
title Diagnostics Quiz - local server

rem ---- locate the page file (no hard dependency on its name) ----
set "PAGE=¸´µ©°æÏ°Ìâ¼¯ÍøÒ³Á·Ï°.html"
if not exist "%PAGE%" set "PAGE="
if not defined PAGE for %%F in ("*.html") do if not defined PAGE set "PAGE=%%~nxF"
if not defined PAGE goto nopage

where python >nul 2>&1
if errorlevel 1 goto fallback

set PORT=8347
:findport
python -c "import socket,sys; s=socket.socket(); s.settimeout(0.2); sys.exit(s.connect_ex(('127.0.0.1',%PORT%)))" >nul 2>&1
if errorlevel 1 goto run
set /a PORT=%PORT%+1
if %PORT% GTR 8420 goto fallback
goto findport

:run
echo Serving  http://127.0.0.1:%PORT%/%PAGE%
echo Keep this window open while studying. Close it to stop the server.
start "" "http://127.0.0.1:%PORT%/%PAGE%"
echo If the browser did not open the page, visit http://127.0.0.1:%PORT%/ and click the html file.
python -m http.server %PORT% --bind 127.0.0.1
goto :eof

:fallback
echo Python not found - opening the page directly (offline mode).
start "" "%PAGE%"
goto :eof

:nopage
echo Cannot find the html file in this folder.
pause
goto :eof
