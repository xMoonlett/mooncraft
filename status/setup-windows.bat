@echo off
rem Double-click to start the MoonCraft status logger now and at every sign-in.
rem To undo: delete MoonCraftStatus.bat from the Startup folder (Win+R, shell:startup).
setlocal DisableDelayedExpansion
set "LOGGER=%~dp0mc_status_logger.py"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MoonCraftStatus.bat"

set "PYW="
for /f "delims=" %%P in ('py -3 -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))" 2^>nul') do set "PYW=%%P"
if not defined PYW for /f "delims=" %%P in ('python -c "import sys,os;print(os.path.join(os.path.dirname(sys.executable),'pythonw.exe'))" 2^>nul') do set "PYW=%%P"
if not defined PYW goto nopython

set "SERVER="
set /p "SERVER=Paste your Minecraft server folder path and press Enter: "
if not defined SERVER goto noserver
set "SERVER=%SERVER:"=%"
if not defined SERVER goto noserver
if "%SERVER:~-1%"=="\" set "SERVER=%SERVER:~0,-1%"
if not exist "%SERVER%\server.properties" goto noserver

echo.
echo Checking the server once...
"%PYW:pythonw.exe=python.exe%" "%LOGGER%" --server-dir "%SERVER%" --once
if errorlevel 1 goto failed

>"%STARTUP%" echo @start "" "%PYW%" "%LOGGER%" --server-dir "%SERVER%"
if errorlevel 1 goto failed
start "" "%PYW%" "%LOGGER%" --server-dir "%SERVER%"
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
