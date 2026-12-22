@echo off
setlocal
pushd "%~dp0" || exit /b 1
echo === AUTO CRASH ===
where.exe node.exe >nul 2>&1 || goto node_missing
where.exe npm.cmd >nul 2>&1 || goto node_missing
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_missing
where.exe uv.exe >nul 2>&1 || echo [Optional] uv missing. Voice tools unavailable. Racing is ready to use without uv.

if not exist "node_modules\.bin\vite.cmd" goto install
fc.exe /b package-lock.json node_modules\.auto-crash-lock >nul 2>&1
if not errorlevel 1 goto play

:install
echo Installing game dependencies...
call npm.cmd ci --include=dev
if errorlevel 1 goto failed
copy /y package-lock.json node_modules\.auto-crash-lock >nul || goto failed

:play
echo Opening the game in your browser. Keep this window open while playing.
call npm.cmd run dev -- --open
if errorlevel 1 goto failed
popd
exit /b 0

:node_missing
echo Install Node.js 24 or newer with npm, then reopen start.bat.
echo https://nodejs.org/
echo Or run: winget install --id OpenJS.NodeJS.LTS -e
goto stop

:failed
echo Startup failed. Check the error above. To reinstall dependencies, run npm ci.
:stop
popd
pause
exit /b 1
