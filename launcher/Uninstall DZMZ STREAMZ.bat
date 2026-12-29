@echo off
setlocal EnableExtensions
title Uninstall DZMZ STREAMZ
color 0D

rem This file lives in ...\stremio-web-development\launcher (the installer also puts a copy
rem next to "Install DZMZ STREAMZ.bat"). Find the app folder either way.
set "PROJECT="
if exist "%~dp0..\launcher\start.ps1" for %%p in ("%~dp0..") do set "PROJECT=%%~fp"
if not defined PROJECT if exist "%~dp0stremio-web-development\launcher\start.ps1" set "PROJECT=%~dp0stremio-web-development"

echo.
echo   ==============================================
echo      D Z M Z   S T R E A M Z   -   uninstall
echo   ==============================================
echo.
echo   This removes DZMZ STREAMZ from this PC:
echo     - the app files and its desktop / Start menu shortcuts
echo     - the DZMZ STREAMZ program and its saved login / settings on this PC
echo     - its local certificate and temporary files
echo   Then it asks about your saved pictures, Stremio and Node.js.
echo.
echo   Your Stremio account, library and add-ons are saved online
echo   and are NOT deleted - you can log in again any time.
echo.
set "GO="
set /p "GO=  Type Y and press Enter to uninstall: "
if /i not "%GO%"=="Y" (
    echo.
    echo   Nothing was removed.
    pause
    exit /b 0
)

set "DEL_PICS=N"
set "DEL_STREMIO=N"
set "DEL_NODE=N"
echo.
echo   Delete your saved screenshots, GIFs and posters (Pictures\DZMZ STREAMZ)?
set /p "DEL_PICS=  Y = delete them, N = keep them: "
echo.
echo   Also remove Stremio itself and all of its data on this PC?
echo   (Choose N if you still want to use plain Stremio.)
set /p "DEL_STREMIO=  Y = remove Stremio, N = keep it: "
echo.
echo   Also remove Node.js and pnpm? They were installed for DZMZ STREAMZ.
echo   (Choose N if you use Node.js for anything else.)
set /p "DEL_NODE=  Y = remove them, N = keep them: "
echo.

rem ---------- 1. close everything ----------
echo Closing DZMZ STREAMZ and Stremio...
taskkill /f /im "DZMZ STREAMZ.exe" >nul 2>&1
taskkill /f /im stremio-shell-ng.exe >nul 2>&1
taskkill /f /im stremio-runtime.exe >nul 2>&1
taskkill /f /im stremio.exe >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force } }; Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*splash.ps1*' -or $_.CommandLine -like '*launcher\start.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo [ok] Closed

rem ---------- 2. shortcuts ----------
powershell -NoProfile -ExecutionPolicy Bypass -Command "foreach ($f in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) { Remove-Item (Join-Path $f 'DZMZ STREAMZ.lnk') -Force -ErrorAction SilentlyContinue }"
echo [ok] Shortcuts removed

rem ---------- 3. certificate (Windows may ask you to confirm - click Yes) ----------
powershell -NoProfile -ExecutionPolicy Bypass -Command "$thumbs = @(); $tf = '%PROJECT%\launcher\certs\thumbprint.txt'; if ('%PROJECT%' -and (Test-Path $tf)) { $thumbs += (Get-Content $tf -Raw).Trim() }; $thumbs += @(Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.FriendlyName -eq 'DZMZ STREAMZ local' } | ForEach-Object { $_.Thumbprint }); foreach ($store in 'My', 'Root') { Get-ChildItem \"Cert:\CurrentUser\$store\" | Where-Object { $thumbs -contains $_.Thumbprint } | ForEach-Object { try { Remove-Item $_.PSPath -Force } catch { } } }"
echo [ok] Certificate removed

rem ---------- 4. temporary files ----------
del /q "%TEMP%\dzmz-streamz-*" >nul 2>&1
rmdir /s /q "%TEMP%\dzmz-streamz-shots" >nul 2>&1
for /d %%d in ("%TEMP%\dzmz-update-*") do rmdir /s /q "%%d" >nul 2>&1
for /d %%d in ("%TEMP%\dzmz-shell-*") do rmdir /s /q "%%d" >nul 2>&1
echo [ok] Temporary files removed

rem ---------- 4b. the DZMZ STREAMZ program, its window settings and its data (login, settings...) ----------
for %%d in ("%LOCALAPPDATA%\DZMZ STREAMZ" "%APPDATA%\DZMZ STREAMZ") do (
    if exist "%%~d" rmdir /s /q "%%~d" >nul 2>&1
)
echo [ok] DZMZ STREAMZ program removed

rem ---------- 5. saved pictures ----------
if /i "%DEL_PICS%"=="Y" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$h = [Environment]::GetFolderPath('UserProfile'); foreach ($d in @((Join-Path $h 'OneDrive\Pictures\DZMZ STREAMZ'), (Join-Path $h 'Pictures\DZMZ STREAMZ'), (Join-Path $h 'DZMZ STREAMZ'))) { if (Test-Path $d) { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue } }"
    echo [ok] Saved pictures deleted
) else (
    echo [ok] Saved pictures kept
)

rem ---------- 6. Stremio ----------
if /i "%DEL_STREMIO%"=="Y" (
    echo Removing Stremio...
    where winget >nul 2>&1 && winget uninstall -e --id Stremio.Stremio.Beta --silent --accept-source-agreements >nul 2>&1
    where winget >nul 2>&1 && winget uninstall -e --id Stremio.Stremio --silent --accept-source-agreements >nul 2>&1
    taskkill /f /im stremio-shell-ng.exe >nul 2>&1
    taskkill /f /im stremio-runtime.exe >nul 2>&1
    rem anything the uninstaller left behind: the program, its settings, cache and web view data
    for %%d in ("%LOCALAPPDATA%\Programs\Stremio" "%LOCALAPPDATA%\Programs\LNV\Stremio-5" "%APPDATA%\stremio" "%LOCALAPPDATA%\stremio" "%LOCALAPPDATA%\Stremio" "%APPDATA%\Stremio") do (
        if exist "%%~d" rmdir /s /q "%%~d" >nul 2>&1
    )
    echo [ok] Stremio removed
) else (
    echo [ok] Stremio kept
)

rem ---------- 7. Node.js and pnpm ----------
if /i "%DEL_NODE%"=="Y" (
    echo Removing pnpm and Node.js...
    set "PATH=%APPDATA%\npm;%PATH%"
    call npm uninstall -g pnpm >nul 2>&1
    where winget >nul 2>&1 && winget uninstall -e --id OpenJS.NodeJS.LTS --silent --accept-source-agreements >nul 2>&1
    if exist "%LOCALAPPDATA%\pnpm" rmdir /s /q "%LOCALAPPDATA%\pnpm" >nul 2>&1
    echo [ok] Node.js and pnpm removed
) else (
    echo [ok] Node.js and pnpm kept
)

rem ---------- 8. the app folder (last: this file may be inside it) ----------
if not defined PROJECT (
    echo.
    echo   The DZMZ STREAMZ app folder was not found next to this file - skipped.
    echo.
    echo   Done.
    pause
    exit /b 0
)
echo.
echo   ==============================================
echo     DZMZ STREAMZ is uninstalled.
echo     The app folder is deleted when you press a key.
echo     (Install DZMZ STREAMZ.bat is kept, in case you
echo     ever want it back - delete it if you like.)
echo   ==============================================
echo.
pause
cd /d "%TEMP%"
rem deletes the folder after this file stops running (it may be inside that folder)
(goto) 2>nul & rmdir /s /q "%PROJECT%" & del /q "%~f0" >nul 2>&1
