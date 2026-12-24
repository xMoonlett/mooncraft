@echo off
rem Double-click to start the MoonCraft status logger now and at every sign-in.
rem To undo: delete MoonCraftStatus.bat from the Startup folder (Win+R, shell:startup).
setlocal DisableDelayedExpansion
set "LOGGER=%~dp0mc_status_logger.py"
set "KEYFILE=%LOCALAPPDATA%\MoonCraftStatus\upload-key.txt"
set "URL=https://mooncraft.pages.dev/api/status"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MoonCraftStatus.bat"

set "PYW="
for /f "delims=" %%P in ('py -3 -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))" 2^>nul') do set "PYW=%%P"
if not defined PYW for /f "delims=" %%P in ('python -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))" 2^>nul') do set "PYW=%%P"
if not defined PYW goto nopython

set "PY=%PYW:pythonw.exe=python.exe%"

set "SERVER="
set /p "SERVER=Paste your Minecraft server folder path and press Enter: "
if not defined SERVER goto noserver
set "SERVER=%SERVER:"=%"
if not defined SERVER goto noserver
if "%SERVER:~-1%"=="\" set "SERVER=%SERVER:~0,-1%"
if not exist "%SERVER%\server.properties" goto noserver

echo.
echo Checking the server once...
"%PY%" "%LOGGER%" --server-dir "%SERVER%" --once
if errorlevel 1 goto failed

echo.
echo Your upload key. Keep it private, and save it in Cloudflare as the secret STATUS_KEY:
echo.
"%PY%" "%LOGGER%" --init-key --key-file "%KEYFILE%"
if errorlevel 1 goto failed
echo.
echo After saving it, merge the pull request on GitHub so Cloudflare makes a new deployment.
echo If it is already merged, push any change to main instead.
echo Wait for that deployment to finish, then come back here.
pause

:tryupload
echo.
echo Sending a test to the website...
"%PY%" "%LOGGER%" --server-dir "%SERVER%" --upload "%URL%" --key-file "%KEYFILE%" --once
if not errorlevel 1 goto install
echo.
echo Fix the problem above, then press a key to try again. Close this window to stop.
pause >nul
goto tryupload

:install
rem Stop a logger left running by an earlier setup
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name LIKE 'pythonw%%'\" | Where-Object { $_.CommandLine -like '*mc_status_logger.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
>"%STARTUP%" echo @start "" "%PYW%" "%LOGGER%" --server-dir "%SERVER%" --upload "%URL%" --key-file "%KEYFILE%"
if not exist "%STARTUP%" goto failed
start "" "%PYW%" "%LOGGER%" --server-dir "%SERVER%" --upload "%URL%" --key-file "%KEYFILE%"
echo.
echo Done. The logger is running in the background and will start when you sign in.
pause
exit /b 0

:nopython
echo Python was not found. Install it from https://www.python.org/downloads/ and run this again.
pause
exit /b 1

:noserver
echo No server.properties found there. Check the folder path and run this again.
pause
exit /b 1

:failed
echo Something went wrong, see the message above.
pause
exit /b 1
