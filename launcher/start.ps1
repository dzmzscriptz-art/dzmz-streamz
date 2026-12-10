# DZMZ STREAMZ launcher (runs hidden, started by "DZMZ STREAMZ.vbs").
#  1. pulls the newest version from GitHub (launcher\update-source.txt), then
#     applies any stremio-update*.zip found next to the project folder
#  2. installs packages and rebuilds the app when something changed
#  3. starts the local app server (https://localhost:8080)
#  4. opens the app: inside Stremio 5 if installed, otherwise as a Chrome/Edge app window

$ErrorActionPreference = 'Stop'

$LauncherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $LauncherDir
$RootDir = Split-Path -Parent $ProjectDir
$AppUrl = 'https://localhost:8080/'
$AppPort = 8080
$StreamingPort = 11470
$LogFile = Join-Path $LauncherDir 'launcher.log'
$BuildStamp = Join-Path $LauncherDir '.build-stamp'
$UpdateSource = Join-Path $LauncherDir 'update-source.txt'
$GithubStamp = Join-Path $LauncherDir '.github-version'
$BuildLog = Join-Path $LauncherDir 'build.log'

$env:PATH = "$env:APPDATA\npm;$env:ProgramFiles\nodejs;$env:PATH"
# PowerShell 5's download/unzip progress bars make them many times slower
$ProgressPreference = 'SilentlyContinue'
$SplashFile = Join-Path $env:TEMP 'dzmz-streamz-splash.txt'
$script:SplashOn = $false

# Stremio's streaming server only answers web pages from Stremio's own web
# addresses. NO_CORS is the server's own switch to answer any page, so it also
# talks to DZMZ STREAMZ (https://localhost:8080). Stremio passes this setting
# on to its server because the launcher starts Stremio.
$env:NO_CORS = '1'

function Log($message) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $message"
    try { Add-Content -Path $LogFile -Value $line } catch { }
}

# small status window, so a click on the icon always shows something right away
# the desktop icon already opened the status window; this keeps its text current
function Test-Splash {
    try {
        $splashPid = [int](Get-Content "$SplashFile.pid" -Raw -ErrorAction Stop).Trim()
        return [bool](Get-Process -Id $splashPid -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'powershell*' })
    } catch {
        return $false
    }
}

function Show-Splash($text) {
    try {
        Set-Content -Path $SplashFile -Value $text -Encoding ASCII
        # the desktop icon opens the box itself; give it a moment to appear before opening another
        if (-not $script:SplashOn -and -not (Test-Splash)) {
            for ($i = 0; $i -lt 15 -and -not (Test-Splash); $i++) { Start-Sleep -Milliseconds 100 }
        }
        if (-not $script:SplashOn -and -not (Test-Splash)) {
            Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', "`"$(Join-Path $LauncherDir 'splash.ps1')`"", '-StatusFile', "`"$SplashFile`"")
        }
        $script:SplashOn = $true
    } catch {
        Log "Splash failed: $_"
    }
}

function Close-Splash {
    try { Set-Content -Path $SplashFile -Value 'CLOSE' -Encoding ASCII } catch { }
    $script:SplashOn = $false
}

# a problem: the status box turns into an error box with "Copy log" (no console windows)
function Show-Error($message) {
    Log "ERROR shown: $message"
    $script:ErrorShown = $true
    $text = "ERROR`n$message`n$LogFile`n$BuildLog"
    try {
        Set-Content -Path $SplashFile -Value $text -Encoding UTF8
        if (-not (Test-Splash)) {
            Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', "`"$(Join-Path $LauncherDir 'splash.ps1')`"", '-StatusFile', "`"$SplashFile`"")
        }
    } catch {
        $shell = New-Object -ComObject WScript.Shell
        [void]$shell.Popup($message, 0, 'DZMZ STREAMZ', 48)
    }
}

# the loading screen fades away (the app is already drawn underneath it)
function Reveal-Splash {
    try { Set-Content -Path $SplashFile -Value 'REVEAL' -Encoding ASCII } catch { }
    $script:SplashOn = $false
}

function Popup($message, $icon = 48) {
    Close-Splash
    $shell = New-Object -ComObject WScript.Shell
    [void]$shell.Popup($message, 0, 'DZMZ STREAMZ', $icon)
}

function Test-Port($port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $result = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        $ok = $result.AsyncWaitHandle.WaitOne(300) -and $client.Connected
        return $ok
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Stop-AppServer {
    try {
        $owners = Get-NetTCPConnection -LocalPort $AppPort -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($owner in $owners) {
            $process = Get-Process -Id $owner -ErrorAction SilentlyContinue
            if ($process -and $process.ProcessName -eq 'node') {
                Log "Stopping old app server (pid $owner)"
                Stop-Process -Id $owner -Force
            }
        }
    } catch {
        Log "Could not stop old server: $_"
    }
}

# update-source.txt: first line "owner/repo" (optionally "owner/repo@branch"); lines starting with # are ignored
function Update-FromGithub {
    if (-not (Test-Path $UpdateSource)) { return $false }
    $line = Get-Content $UpdateSource | Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') } | Select-Object -First 1
    if (-not $line) { return $false }
    $line = $line.Trim() -replace '^https?://github\.com/', '' -replace '\.git$', '' -replace '/$', ''
    $branch = 'main'
    if ($line -match '^(.+)@(.+)$') { $line = $Matches[1]; $branch = $Matches[2] }
    if ($line -notmatch '^[\w.-]+/[\w.-]+$') {
        Log "update-source.txt is not owner/repo: $line"
        return $false
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $headers = @{ 'User-Agent' = 'DZMZ-STREAMZ'; 'Accept' = 'application/vnd.github+json' }
    try {
        $commit = Invoke-RestMethod -Uri "https://api.github.com/repos/$line/commits/$branch" -Headers $headers -TimeoutSec 8
    } catch {
        Log "GitHub check skipped: $($_.Exception.Message)"
        return $false
    }
    $sha = [string]$commit.sha
    $current = if (Test-Path $GithubStamp) { (Get-Content $GithubStamp -Raw).Trim() } else { '' }
    if (-not $sha -or $sha -eq $current) {
        Log "GitHub: up to date ($($sha.Substring(0, [Math]::Min(7, $sha.Length))))"
        return $false
    }
    Log "GitHub: downloading $line@$branch ($($sha.Substring(0, 7)))"
    Show-Splash 'Downloading update...'
    $temp = Join-Path $env:TEMP "dzmz-update-$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Path $temp | Out-Null
    try {
        $zip = Join-Path $temp 'update.zip'
        Invoke-WebRequest -Uri "https://codeload.github.com/$line/zip/$sha" -OutFile $zip -Headers @{ 'User-Agent' = 'DZMZ-STREAMZ' } -UseBasicParsing -TimeoutSec 300
        Show-Splash 'Copying update...'
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $temp 'x'))
        $top = Get-ChildItem (Join-Path $temp 'x') -Directory | Select-Object -First 1
        if (-not $top) { throw 'the download was empty' }
        # the repo may hold the app at its root or inside stremio-web-development\
        $source = $top.FullName
        if (-not (Test-Path (Join-Path $source 'package.json')) -and (Test-Path (Join-Path $source 'stremio-web-development\package.json'))) {
            $source = Join-Path $source 'stremio-web-development'
        }
        if (-not (Test-Path (Join-Path $source 'package.json'))) { throw 'no app found in the repository' }
        # copy over the app; never touch installed packages, the build, certificates or local settings
        & robocopy $source $ProjectDir /E /NFL /NDL /NJH /NJS /NP /R:2 /W:1 /XD node_modules build .git certs /XF launcher.log .build-stamp .github-version update-source.txt | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "copying the update failed (robocopy $LASTEXITCODE)" }
        Set-Content -Path $GithubStamp -Value $sha
        Log 'GitHub: update copied'
        return $true
    } catch {
        Log "GitHub update failed: $($_.Exception.Message)"
        return $false
    } finally {
        Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Get-NewestSourceTime {
    $paths = @('src', 'assets', 'webpack.config.js', 'package.json', 'pnpm-lock.yaml', 'manifest.json') | ForEach-Object { Join-Path $ProjectDir $_ }
    $newest = [datetime]::MinValue
    foreach ($path in $paths) {
        if (Test-Path $path) {
            $item = Get-Item $path
            if ($item.PSIsContainer) {
                $latest = Get-ChildItem $path -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
                if ($latest -and $latest.LastWriteTime -gt $newest) { $newest = $latest.LastWriteTime }
            } elseif ($item.LastWriteTime -gt $newest) {
                $newest = $item.LastWriteTime
            }
        }
    }
    return $newest
}

try {
    Log '--- launch ---'

    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Show-Error "Node.js is not installed. Run 'Install DZMZ STREAMZ.bat' in your MOVIES folder first."
        exit 1
    }

    # ---------- 1. updates ----------
    $needsBuild = $false
    Show-Splash 'Checking for updates...'
    if (Update-FromGithub) { $needsBuild = $true }
    Show-Splash 'Starting...'
    # oldest download first, so the newest update always wins
    $updates = Get-ChildItem -Path $RootDir -Filter 'stremio-update*.zip' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime
    foreach ($update in $updates) {
        Log "Applying $($update.Name)"
        Expand-Archive -LiteralPath $update.FullName -DestinationPath $RootDir -Force
        Move-Item -LiteralPath $update.FullName -Destination "$($update.FullName).applied" -Force
        $needsBuild = $true
    }

    # ---------- 2. install + build ----------
    $needsInstall = -not (Test-Path (Join-Path $ProjectDir 'node_modules'))
    if (-not (Test-Path $BuildStamp) -or -not (Test-Path (Join-Path $ProjectDir 'build\index.html'))) {
        $needsBuild = $true
    } elseif ((Get-NewestSourceTime) -gt (Get-Item $BuildStamp).LastWriteTime) {
        $needsBuild = $true
    }

    if ($needsBuild -or $needsInstall) {
        Stop-AppServer
        # restart Stremio after an update so it picks up the new settings
        Get-Process -Name 'stremio-shell-ng', 'stremio-runtime' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Log 'Building app'
        # runs hidden; its output goes to build.log, the status box shows what is happening
        $env:NODE_OPTIONS = '--max-old-space-size=4096'
        Set-Content -Path $BuildLog -Value "--- update $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ---" -Encoding UTF8
        $buildSteps = @(
            @{ Text = 'Installing the update...'; Cmd = 'pnpm install' },
            @{ Text = 'Building the update...'; Cmd = 'pnpm build' }
        )
        # how long each step took last time, so the status box can fill its bar at the right speed
        $stepTimesFile = Join-Path $LauncherDir '.step-times'
        foreach ($step in $buildSteps) {
            Show-Splash $step.Text
            $command = "cd /d `"$ProjectDir`" && call $($step.Cmd) >> `"$BuildLog`" 2>&1"
            $watch = [System.Diagnostics.Stopwatch]::StartNew()
            $build = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $command -WindowStyle Hidden -Wait -PassThru
            if ($build.ExitCode -eq 0) {
                try {
                    $times = @{}
                    if (Test-Path $stepTimesFile) {
                        Get-Content $stepTimesFile | ForEach-Object { $kv = $_ -split '=', 2; if ($kv.Count -eq 2) { $times[$kv[0]] = $kv[1] } }
                    }
                    $times[$step.Cmd] = [int]$watch.Elapsed.TotalSeconds
                    Set-Content -Path $stepTimesFile -Value ($times.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -Encoding ASCII
                } catch { }
            }
            if ($build.ExitCode -ne 0) {
                Log "$($step.Cmd) failed with exit code $($build.ExitCode)"
                Show-Error "The update failed ($($step.Cmd)). Press Copy log and send it to Claude."
                exit 1
            }
        }
        if (-not (Test-Path (Join-Path $ProjectDir 'build\index.html'))) {
            Log 'Build finished without build\index.html'
            Show-Error 'The update failed to build. Press Copy log and send it to Claude.'
            exit 1
        }
        Set-Content -Path $BuildStamp -Value (Get-Date -Format o)
        Log 'Build finished'
        Show-Splash 'Opening DZMZ STREAMZ...'
    }

    # ---------- 3. app server ----------
    if (-not (Test-Port $AppPort)) {
        Log 'Starting app server'
        Start-Process -FilePath 'node' -ArgumentList "`"$(Join-Path $ProjectDir 'app_server.js')`"" -WorkingDirectory $ProjectDir -WindowStyle Hidden
        $deadline = (Get-Date).AddSeconds(20)
        while (-not (Test-Port $AppPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 250 }
        if (-not (Test-Port $AppPort)) {
            Show-Error 'The DZMZ STREAMZ server did not start. Try again, or press Copy log and send it to Claude.'
            exit 1
        }
    }

    # ---------- 4. open the app ----------
    $forceBrowser = Test-Path (Join-Path $LauncherDir 'use-browser.txt')
    $shellPaths = @(
        "$env:LOCALAPPDATA\Programs\Stremio\stremio-shell-ng.exe",
        "$env:ProgramFiles\Stremio\stremio-shell-ng.exe",
        "${env:ProgramFiles(x86)}\Stremio\stremio-shell-ng.exe"
    )
    # also ask Windows where Stremio was installed
    $uninstallKeys = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    foreach ($key in $uninstallKeys) {
        Get-ItemProperty $key -ErrorAction SilentlyContinue |
            Where-Object { $_.DisplayName -like 'Stremio*' -and $_.InstallLocation } |
            ForEach-Object { $shellPaths += (Join-Path $_.InstallLocation 'stremio-shell-ng.exe') }
    }
    $running5 = Get-Process -Name 'stremio-shell-ng' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($running5 -and $running5.Path) { $shellPaths += $running5.Path }
    $stremio5 = $shellPaths | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    Log "Stremio 5: $stremio5"

    if ($stremio5 -and -not $forceBrowser) {
        # A Stremio window already showing the normal interface must be closed,
        # otherwise Windows just brings that one forward.
        $running = Get-CimInstance Win32_Process -Filter "Name='stremio-shell-ng.exe'" -ErrorAction SilentlyContinue
        $ours = $running | Where-Object { $_.CommandLine -like "*localhost:$AppPort*" }
        if ($running -and -not $ours) {
            Log 'Closing normal Stremio window'
            $running | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
            Get-Process -Name 'stremio-runtime' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 2
        }
        $appArgs = @("--webui-url=$AppUrl", '--no-splash')
        if ($ours) {
            # still running in the background from last time (closing the window does not quit it).
            # Bringing that old window back shows an empty box for a moment, so close it and
            # start fresh, the same clean start an update uses.
            Log 'Stremio was still running in the background - starting it fresh'
            Get-Process -Name 'stremio-shell-ng', 'stremio-runtime' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            $deadline = (Get-Date).AddSeconds(5)
            while ((Get-Process -Name 'stremio-shell-ng', 'stremio-runtime' -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 150 }
            Start-Sleep -Milliseconds 400
            $ours = $null
        }

        # Compile the window helper first, then start Stremio hidden, rename it and
        # swap the icon while nobody can see it, and only then show the window.
        # This script stays running hidden while the window is open, because
        # the icon only lives as long as the process that loaded it.
        $branding = $false
        try {
            Add-Type -TypeDefinition (Get-Content (Join-Path $LauncherDir 'brand-window.cs') -Raw) -Language CSharp
            $branding = $true
        } catch {
            Log "Window helper failed to compile: $_"
        }

        if (-not $branding) {
            Log "Opening in Stremio 5 (no branding): $stremio5"
            Start-Process -FilePath $stremio5 -ArgumentList $appArgs
            exit 0
        }

        Log "Opening in Stremio 5: $stremio5"
        # the window starts dark instead of white, and is only shown once the page has drawn
        $env:WEBVIEW2_DEFAULT_BACKGROUND_COLOR = 'FF0A0A14'
        $ReadyFile = Join-Path $env:TEMP 'dzmz-streamz-ready.txt'
        $ShownFile = Join-Path $env:TEMP 'dzmz-streamz-shown.txt'
        Remove-Item $ReadyFile, $ShownFile -Force -ErrorAction SilentlyContinue
        Start-Process -FilePath $stremio5 -ArgumentList ($appArgs + '--start-hidden')
        $icon = Join-Path $LauncherDir 'DZMZ-STREAMZ.ico'
        $relaunch = "`"$env:WINDIR\System32\wscript.exe`" `"$(Join-Path $LauncherDir 'DZMZ STREAMZ.vbs')`""
        $branded = $false
        $shown = $false
        $seen = $false
        $showAttempts = 0
        $firstSeen = $null
        $nextShowAttempt = Get-Date
        $deadline = (Get-Date).AddSeconds(30)
        while ($true) {
            $processes = @(Get-Process -Name 'stremio-shell-ng' -ErrorAction SilentlyContinue)
            if ($processes.Count -gt 0) {
                $seen = $true
                if ($null -eq $firstSeen) { $firstSeen = Get-Date }
                $ids = [int[]]($processes | ForEach-Object { $_.Id })
                try {
                    if ([DzmzWindow]::Apply($ids, 'DZMZ STREAMZ', $icon, 'DZMZ.STREAMZ', $relaunch) -gt 0) { $branded = $true }
                } catch {
                    Log "Branding failed: $_"
                }

                # Show the window once it's branded (or after 4 s regardless), and keep
                # trying until it is really on screen - Stremio sometimes ignores the
                # first request while it is still starting up.
                $readyAge = if (Test-Path $ReadyFile) { ((Get-Date) - (Get-Item $ReadyFile).LastWriteTime).TotalMilliseconds } else { -1 }
                $pageReady = $readyAge -ge 600 -or (Get-Date) -gt $firstSeen.AddSeconds(15)
                if (-not $shown -and $pageReady -and ($branded -or (Get-Date) -gt $firstSeen.AddSeconds(4)) -and (Get-Date) -ge $nextShowAttempt) {
                    if ($showAttempts -eq 0) {
                        Show-Splash 'Opening DZMZ STREAMZ...'
                        # the loading screen grows over the exact spot where the window will
                        # appear, so the window opens underneath it, out of sight
                        $covered = $false
                        try {
                            $rect = [DzmzWindow]::CoverRect($ids, 'DZMZ STREAMZ')
                            if ($rect -and (Test-Splash)) {
                                Set-Content -Path $SplashFile -Value "COVER`n$rect" -Encoding ASCII
                                $covered = $true
                                Start-Sleep -Milliseconds 450
                            }
                        } catch { Log "Cover failed: $_" }
                        Log "Loading screen covers the window: $covered"
                    }
                    $showAttempts++
                    try { [void][DzmzWindow]::Show($ids, 'DZMZ STREAMZ') } catch { Log "Show failed: $_" }
                    # only if our own way did not work: ask Stremio itself (starting it a second time
                    # brings its window forward, but that briefly opens a second window - a flash)
                    if ($showAttempts -ge 4 -and $showAttempts % 3 -eq 1) {
                        Start-Process -FilePath $stremio5 -ArgumentList $appArgs
                    }
                    Start-Sleep -Milliseconds 400
                    if ([DzmzWindow]::IsShown($ids, 'DZMZ STREAMZ')) {
                        $shown = $true
                        # let it draw under the loading screen, then start the intro and fade the
                        # loading screen away - the intro is already playing when it is seen
                        if ($covered) { Start-Sleep -Milliseconds 900 }
                        Set-Content -Path $ShownFile -Value (Get-Date -Format o) -ErrorAction SilentlyContinue
                        Start-Sleep -Milliseconds 120
                        Reveal-Splash
                        Log "Window shown (attempt $showAttempts)"
                    } else {
                        $nextShowAttempt = (Get-Date).AddMilliseconds(700)
                        if ($showAttempts -ge 25) {
                            $shown = $true
                            Set-Content -Path $ShownFile -Value (Get-Date -Format o) -ErrorAction SilentlyContinue
                            Reveal-Splash
                            Log 'Window did not report as visible after 25 attempts'
                        }
                    }
                }
            } elseif ($seen -or (Get-Date) -gt $deadline) {
                break
            }
            if ($shown) { Start-Sleep -Milliseconds 1500 } else { Start-Sleep -Milliseconds 100 }
        }
        exit 0
    }

    if (-not $forceBrowser) {
        $warned = Join-Path $LauncherDir '.browser-mode-warned'
        if (-not (Test-Path $warned)) {
            Set-Content -Path $warned -Value (Get-Date -Format o)
            Popup "Stremio 5 was not found on this PC, so DZMZ STREAMZ will open in a browser window.`n`nIn browser mode some videos can't play and you'll be asked to use an external player.`n`nFor the built-in player: install the latest Stremio from stremio.com, then open DZMZ STREAMZ again." 64
        }
    }

    # Browser mode: Stremio (4 or 5) must run in the background for playback.
    if (-not (Test-Port $StreamingPort)) {
        $stremioPaths = @(
            "$env:LOCALAPPDATA\Programs\LNV\Stremio-4\stremio.exe",
            "$env:ProgramFiles\LNV\Stremio-4\stremio.exe",
            "$env:LOCALAPPDATA\Programs\Stremio\stremio-shell-ng.exe"
        )
        $stremio = $stremioPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($stremio) {
            Log "Starting Stremio for playback: $stremio"
            Start-Process -FilePath $stremio -WindowStyle Minimized
        } else {
            Log 'No Stremio install found for playback'
        }
    }

    $browsers = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    )
    $browser = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if ($browser) {
        Log "Opening app window: $browser"
        Start-Process -FilePath $browser -ArgumentList "--app=$AppUrl"
    } else {
        Start-Process $AppUrl
    }
} catch {
    Log "ERROR: $_"
    Show-Error "Something went wrong starting DZMZ STREAMZ: $_"
    exit 1
} finally {
    if (-not $script:ErrorShown -and ($script:SplashOn -or (Test-Splash))) { Close-Splash }
}
