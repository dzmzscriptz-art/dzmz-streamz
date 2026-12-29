@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Install DZMZ STREAMZ
color 0D
cd /d "%~dp0"

rem GitHub repository the app is installed and updated from (owner/repo). Leave empty to use local zips.
set "REPO=dzmzscriptz-art/dzmz-streamz"

echo.
echo   ==============================================
echo        D Z M Z   S T R E A M Z   -   setup
echo   ==============================================
echo.
echo   Run this once to install the app. You can also run it again any
echo   time something seems broken - it repairs and rebuilds everything.
echo.

rem ---------- 1. Node.js ----------
where node >nul 2>&1
if errorlevel 1 (
    echo Node.js is not installed. Trying to install it with winget...
    where winget >nul 2>&1
    if errorlevel 1 goto :nonode
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    echo.
    echo Node.js was installed. Close this window and run this file again.
    pause
    exit /b 0
)
for /f "tokens=1 delims=." %%v in ('node -v') do set "NODEVER=%%v"
set "NODEVER=!NODEVER:v=!"
if !NODEVER! LSS 22 (
    echo Your Node.js is too old ^(version !NODEVER!^). Version 22 or newer is needed.
    goto :nonode
)
echo [ok] Node.js v!NODEVER!

rem ---------- 2. pnpm ----------
set "PATH=%APPDATA%\npm;%PATH%"
where pnpm >nul 2>&1
if errorlevel 1 (
    echo Installing pnpm...
    call npm install -g pnpm@11
    if errorlevel 1 (
        echo Could not install pnpm.
        pause
        exit /b 1
    )
)
echo [ok] pnpm

rem ---------- 2b. Microsoft WebView2 (draws the app window; part of Windows 11 and most Windows 10) ----------
rem The DZMZ STREAMZ program itself is downloaded the first time you open the app - Stremio is not needed.
set "WV2="
for %%k in ("HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "HKCU\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}") do (
    reg query %%k /v pv >nul 2>&1 && set "WV2=1"
)
if defined WV2 (
    echo [ok] Microsoft WebView2
) else (
    echo Installing Microsoft WebView2...
    where winget >nul 2>&1
    if errorlevel 1 (
        echo Could not install it automatically. The download page will open - install the
        echo "Evergreen Bootstrapper", then run this file again.
        start "" https://developer.microsoft.com/microsoft-edge/webview2/
        pause
        exit /b 1
    )
    winget install -e --id Microsoft.EdgeWebView2Runtime --accept-package-agreements --accept-source-agreements
    echo [ok] Microsoft WebView2 installed
)

rem ---------- 3. Project files ----------
set "PROJECT=%~dp0stremio-web-development"
if not exist "%PROJECT%\package.json" (
    set "ZIP="
    for %%z in ("%~dp0stremio-web-custom*.zip") do if not defined ZIP set "ZIP=%%~fz"
    if not defined ZIP if defined REPO (
        echo Downloading DZMZ STREAMZ from GitHub ^(!REPO!^) ...
        powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $h=@{'User-Agent'='DZMZ-STREAMZ'}; $sha=(Invoke-RestMethod -Uri 'https://api.github.com/repos/!REPO!/commits/main' -Headers $h).sha; $t=Join-Path $env:TEMP ('dzmz-'+[guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $t | Out-Null; Invoke-WebRequest -Uri ('https://codeload.github.com/!REPO!/zip/'+$sha) -OutFile (Join-Path $t 'a.zip') -Headers $h -UseBasicParsing; Expand-Archive (Join-Path $t 'a.zip') (Join-Path $t 'x') -Force; $top=(Get-ChildItem (Join-Path $t 'x') -Directory | Select-Object -First 1).FullName; if (-not (Test-Path (Join-Path $top 'package.json'))) { $top=Join-Path $top 'stremio-web-development' }; Move-Item $top '%PROJECT%'; Set-Content '%PROJECT%\launcher\.github-version' $sha; Set-Content '%PROJECT%\launcher\update-source.txt' '!REPO!'; Remove-Item $t -Recurse -Force"
        if errorlevel 1 (
            echo Could not download from GitHub. Check your internet and try again.
            pause
            exit /b 1
        )
    )
    if not exist "%PROJECT%\package.json" if not defined ZIP (
        echo Could not find the stremio-web-development folder or stremio-web-custom.zip.
        echo Put this file in the same folder as them and try again.
        pause
        exit /b 1
    )
    if defined ZIP echo Extracting !ZIP! ...
    if defined ZIP powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '!ZIP!' -DestinationPath '%~dp0.' -Force"
)
for %%u in ("%~dp0stremio-update*.zip") do (
    echo Applying update %%~nxu ...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '%%~fu' -DestinationPath '%~dp0.' -Force"
    if errorlevel 1 (
        echo Could not apply %%~nxu
    ) else (
        move /y "%%~fu" "%%~fu.applied" >nul
    )
)
if not exist "%PROJECT%\launcher\start.ps1" (
    echo The launcher files are missing. Make sure the latest stremio-update zip is in this folder.
    pause
    exit /b 1
)
echo [ok] Project files

rem ---------- 4. Stop the old developer-mode window if it is still running ----------
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force } }"

rem ---------- 5. Install packages and build ----------
cd /d "%PROJECT%"
echo.
echo Installing packages...
call pnpm install
if errorlevel 1 goto :failed
echo.
echo Building the app. This takes a few minutes...
set "NODE_OPTIONS=--max-old-space-size=4096"
call pnpm build
if errorlevel 1 goto :failed
if not exist "%PROJECT%\build\index.html" goto :failed
echo done> "%PROJECT%\launcher\.build-stamp"
echo [ok] App built

rem ---------- 6. Certificate, so there is no "not private" warning ----------
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%PROJECT%\launcher\setup-cert.ps1"

rem ---------- 7. Shortcuts ----------
powershell -NoProfile -ExecutionPolicy Bypass -File "%PROJECT%\launcher\create-shortcut.ps1"
if exist "%PROJECT%\launcher\Uninstall DZMZ STREAMZ.bat" copy /y "%PROJECT%\launcher\Uninstall DZMZ STREAMZ.bat" "%~dp0" >nul

echo.
echo   ==============================================
echo     All set! Opening DZMZ STREAMZ...
echo     From now on just use the DZMZ STREAMZ icon
echo     on your desktop.
echo   ==============================================
echo.
start "" wscript.exe "%PROJECT%\launcher\DZMZ STREAMZ.vbs"
timeout /t 8 >nul
exit /b 0

:failed
echo.
echo Something went wrong. Copy the text above and send it to Claude.
pause
exit /b 1

:nonode
echo.
echo Please install Node.js LTS from https://nodejs.org ^(use the default options^),
echo then run this file again.
start "" https://nodejs.org
pause
exit /b 1
