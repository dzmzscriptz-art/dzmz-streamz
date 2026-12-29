# DZMZ STREAMZ launcher (runs hidden, started by "DZMZ STREAMZ.vbs").
#  1. pulls the newest version from GitHub (launcher\update-source.txt), then
#     applies any stremio-update*.zip found next to the project folder
#  2. installs packages and rebuilds the app when something changed
#  3. starts the local app server (https://localhost:8080)
#  4. opens the app in the DZMZ STREAMZ program (our own window, downloaded from the repo's
#     "shell-latest" release); Stremio 5 only if that can't be installed; else a browser window
param(
    # set when the launcher restarts itself right after downloading an update
    [switch]$AfterUpdate
)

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
# written while this launcher only watches the open app (holds this launcher's process id)
$WatchingFile = Join-Path $LauncherDir '.watching'
# the DZMZ STREAMZ program (our own window, replaces Stremio 5) and its data (login, settings...)
$DzmzHome = Join-Path $env:LOCALAPPDATA 'DZMZ STREAMZ'
$ShellDir = Join-Path $DzmzHome 'shell'
$DzmzExe = Join-Path $ShellDir 'DZMZ STREAMZ.exe'
$DzmzData = Join-Path $DzmzHome 'WebView2'
# process names of the window program (ours, or Stremio 5 as a backup)
$ShellNames = @('DZMZ STREAMZ', 'stremio-shell-ng')
$ShellFilter = "Name='DZMZ STREAMZ.exe' OR Name='stremio-shell-ng.exe'"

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

# start the whole app again (used when it got stuck or its web view was closed);
# at most 3 times in 10 minutes, so a real problem can't loop forever
function Restart-App($why) {
    $marker = Join-Path $LauncherDir '.auto-restarts'
    $recent = @()
    try { $recent = @(Get-Content $marker -ErrorAction Stop | Where-Object { $_ } | ForEach-Object { [datetime]$_ } | Where-Object { $_ -gt (Get-Date).AddMinutes(-10) }) } catch { }
    Get-Process -Name ($ShellNames + 'stremio-runtime') -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    if ($recent.Count -ge 3) {
        Log "Not restarting again ($why) - already restarted 3 times in 10 minutes"
        Show-Error "DZMZ STREAMZ keeps stopping ($why). Press Copy log and send it to Claude."
        return
    }
    Log "Restarting the app: $why"
    $recent += Get-Date
    try { Set-Content -Path $marker -Value ($recent | ForEach-Object { $_.ToString('o') }) -Encoding ASCII } catch { }
    Start-Sleep -Milliseconds 800
    # let the new launcher in (only one may run at a time)
    try { if ($script:LauncherLock) { $script:LauncherLock.ReleaseMutex() } } catch { }
    Start-Process -FilePath "$env:WINDIR\System32\wscript.exe" -ArgumentList "`"$(Join-Path $LauncherDir 'DZMZ STREAMZ.vbs')`""
}

# brings an already-open DZMZ STREAMZ window to the front (never closes it); true if it did
function Focus-OpenApp {
    try {
        $open = @(Get-CimInstance Win32_Process -Filter $ShellFilter -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*localhost:$AppPort*" })
        if ($open.Count -eq 0) { return $false }
        $ids = [int[]]($open | ForEach-Object { [int]$_.ProcessId })
        if (-not ('DzmzWindow' -as [type])) {
            Add-Type -TypeDefinition (Get-Content (Join-Path $LauncherDir 'brand-window.cs') -Raw) -Language CSharp
        }
        if (-not [DzmzWindow]::IsShown($ids, 'DZMZ STREAMZ')) { return $false }
        [void][DzmzWindow]::Show($ids, 'DZMZ STREAMZ')
        return $true
    } catch {
        Log "Focusing the open window failed: $_"
        return $false
    }
}

# our Stremio's web view processes (it draws the page; if they are gone the window stays white)
function Get-WebViewCount($ids) {
    return @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction SilentlyContinue | Where-Object { $ids -contains [int]$_.ParentProcessId }).Count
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
    $sha = ''
    try {
        $commit = Invoke-RestMethod -Uri "https://api.github.com/repos/$line/commits/$branch" -Headers $headers -TimeoutSec 8
        $sha = [string]$commit.sha
    } catch {
        # GitHub's API allows 60 checks an hour; git's own address has no such limit
        try {
            $refs = Invoke-WebRequest -Uri "https://github.com/$line.git/info/refs?service=git-upload-pack" -Headers @{ 'User-Agent' = 'git/2.40' } -UseBasicParsing -TimeoutSec 8
            $text = if ($refs.Content -is [byte[]]) { [System.Text.Encoding]::ASCII.GetString($refs.Content) } else { [string]$refs.Content }
            $m = [regex]::Match($text, '([0-9a-f]{40}) refs/heads/' + [regex]::Escape($branch) + '\b')
            if ($m.Success) { $sha = $m.Groups[1].Value }
        } catch { }
        if (-not $sha) {
            Log "GitHub check skipped: $($_.Exception.Message)"
            return $false
        }
    }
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

# "owner/repo" from update-source.txt (or empty)
function Get-RepoName {
    if (-not (Test-Path $UpdateSource)) { return '' }
    $line = Get-Content $UpdateSource | Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') } | Select-Object -First 1
    if (-not $line) { return '' }
    $line = $line.Trim() -replace '^https?://github\.com/', '' -replace '\.git$', '' -replace '/$', '' -replace '@.*$', ''
    if ($line -notmatch '^[\w.-]+/[\w.-]+$') { return '' }
    return $line
}

# installs or updates the DZMZ STREAMZ program (the repo's "shell-latest" release);
# true when it is ready to open
function Install-DzmzShell {
    $repo = Get-RepoName
    $stampFile = Join-Path $ShellDir '.release'
    $installed = Test-Path $DzmzExe
    $current = if (Test-Path $stampFile) { (Get-Content $stampFile -Raw).Trim() } else { '' }
    if (-not $repo) { return $installed }
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $url = "https://github.com/$repo/releases/download/shell-latest/dzmz-shell.zip"
    $latest = ''
    try {
        $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/tags/shell-latest" -Headers @{ 'User-Agent' = 'DZMZ-STREAMZ'; 'Accept' = 'application/vnd.github+json' } -TimeoutSec 8
        $asset = @($release.assets) | Where-Object { $_.name -eq 'dzmz-shell.zip' } | Select-Object -First 1
        if ($asset) {
            $latest = "$($asset.id)"
            $url = [string]$asset.browser_download_url
        }
    } catch {
        Log "Program update check skipped: $($_.Exception.Message)"
        # can't check: use what is installed; nothing installed yet: try the download anyway
        if ($installed) { return $true }
    }
    if ($installed -and ($latest -eq '' -or $latest -eq $current)) { return $true }
    if ($installed -and (Get-Process -Name 'DZMZ STREAMZ' -ErrorAction SilentlyContinue)) {
        Log 'Program update waits until DZMZ STREAMZ is closed'
        return $true
    }
    Log "Installing the DZMZ STREAMZ program ($latest)"
    Show-Splash $(if ($installed) { 'Updating the DZMZ STREAMZ program...' } else { 'Installing the DZMZ STREAMZ program (one time)...' })
    $temp = Join-Path $env:TEMP "dzmz-shell-$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Path $temp | Out-Null
    try {
        $zip = Join-Path $temp 'dzmz-shell.zip'
        Invoke-WebRequest -Uri $url -OutFile $zip -Headers @{ 'User-Agent' = 'DZMZ-STREAMZ' } -UseBasicParsing -TimeoutSec 600
        $fresh = Join-Path $temp 'shell'
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $fresh)
        if (-not (Test-Path (Join-Path $fresh 'DZMZ STREAMZ.exe'))) { throw 'the download has no DZMZ STREAMZ.exe' }
        New-Item -ItemType Directory -Force -Path $DzmzHome | Out-Null
        if (Test-Path $ShellDir) { Remove-Item $ShellDir -Recurse -Force }
        Move-Item $fresh $ShellDir
        Set-Content -Path $stampFile -Value $latest
        Log 'DZMZ STREAMZ program installed'
        return $true
    } catch {
        Log "Installing the program failed: $($_.Exception.Message)"
        return (Test-Path $DzmzExe)
    } finally {
        Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# the first time: copies login, settings, favorites, stats... from Stremio 5's data folder
# (where the app lived until now) into the DZMZ STREAMZ program's own folder
function Copy-StremioData($stremioExe) {
    if (Test-Path (Join-Path $DzmzData 'EBWebView')) { return }
    $sources = @()
    if ($stremioExe) { $sources += "$stremioExe.WebView2" }
    $sources += "$env:LOCALAPPDATA\Programs\Stremio\stremio-shell-ng.exe.WebView2"
    $source = $sources | Where-Object { Test-Path (Join-Path $_ 'EBWebView') } | Select-Object -First 1
    if (-not $source) {
        Log 'No Stremio data to bring over (starting fresh)'
        return
    }
    Show-Splash 'Bringing over your login and settings (one time)...'
    Log "Copying app data from $source"
    # Stremio must be closed while its data is copied
    Get-Process -Name 'stremio-shell-ng', 'stremio-runtime' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 800
    New-Item -ItemType Directory -Force -Path $DzmzData | Out-Null
    & robocopy $source $DzmzData /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 /XD Cache 'Code Cache' GPUCache GrShaderCache ShaderCache Crashpad | Out-Null
    if ($LASTEXITCODE -ge 8) { Log "Copying app data had problems (robocopy $LASTEXITCODE)" } else { Log 'App data copied' }
}

# installs packages and builds the app, hidden (output goes to build.log); true when it worked
function Invoke-Build {
    $env:NODE_OPTIONS = '--max-old-space-size=4096'
    Add-Content -Path $BuildLog -Value "--- build $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ---" -Encoding UTF8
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
        if ($build.ExitCode -ne 0) {
            Log "$($step.Cmd) failed with exit code $($build.ExitCode)"
            return $false
        }
        try {
            $times = @{}
            if (Test-Path $stepTimesFile) {
                Get-Content $stepTimesFile | ForEach-Object { $kv = $_ -split '=', 2; if ($kv.Count -eq 2) { $times[$kv[0]] = $kv[1] } }
            }
            $times[$step.Cmd] = [int]$watch.Elapsed.TotalSeconds
            Set-Content -Path $stepTimesFile -Value ($times.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -Encoding ASCII
        } catch { }
    }
    if (-not (Test-Path (Join-Path $ProjectDir 'build\index.html'))) {
        Log 'Build finished without build\index.html'
        return $false
    }
    return $true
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

# Only one launcher at a time. A second click while it is updating/starting would otherwise
# start a second launcher, and the two would close each other's app window.
$script:LauncherLock = New-Object System.Threading.Mutex($false, 'Local\DZMZ-STREAMZ-launcher')
$haveLock = $false
try { $haveLock = $script:LauncherLock.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
if (-not $haveLock) {
    # already running: if the app is open, bring it to the front; otherwise the loading box
    # of the running launcher is already showing - nothing else to do
    if (Focus-OpenApp) {
        Log 'Icon clicked again - brought the open window to the front'
        exit 0
    }
    # the other launcher may just be finishing (window closed a moment ago): wait for it a little
    try { $haveLock = $script:LauncherLock.WaitOne(4000) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
    if (-not $haveLock) {
        # The running launcher may be stuck: it only watches an app whose window is gone or
        # broken (no window to bring forward), or it has not done anything for minutes.
        # Then this click takes over instead of doing nothing.
        $stuckPid = 0
        try {
            if (Test-Path $WatchingFile) {
                $watchPid = [int](Get-Content $WatchingFile -Raw).Trim()
                if ($watchPid -gt 0 -and $watchPid -ne $PID -and (Get-Process -Id $watchPid -ErrorAction SilentlyContinue)) { $stuckPid = $watchPid }
            }
        } catch { }
        $quietMinutes = 0
        try { $quietMinutes = ((Get-Date) - (Get-Item $LogFile).LastWriteTime).TotalMinutes } catch { }
        if ($stuckPid -eq 0 -and $quietMinutes -lt 5) {
            Log 'Icon clicked again while starting/updating - left the running launcher to it'
            exit 0
        }
        Log "Icon clicked again but the running launcher looks stuck (no app window) - taking over"
        try {
            Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                Where-Object { $_.ProcessId -ne $PID -and ($_.CommandLine -match 'start\.ps1' -or (($_.Name -eq 'stremio-shell-ng.exe' -or $_.Name -eq 'DZMZ STREAMZ.exe') -and $_.CommandLine -like "*localhost:$AppPort*")) } |
                ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        } catch { }
        try { $haveLock = $script:LauncherLock.WaitOne(8000) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
        if (-not $haveLock) {
            Log 'Could not take over from the running launcher'
            exit 0
        }
        try { Remove-Item $WatchingFile -Force -ErrorAction SilentlyContinue } catch { }
    }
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
    if ($AfterUpdate) {
        # this is the freshly downloaded launcher, started by the old one: build the update
        $needsBuild = $true
        Log 'Running the updated launcher'
    } elseif (Update-FromGithub) {
        # the rest of this launch (building, opening) must use the NEW launcher code, not the
        # old copy already running: start the new one and stop this one
        Log 'Restarting with the updated launcher'
        try { $script:LauncherLock.ReleaseMutex() } catch { }
        Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$(Join-Path $LauncherDir 'start.ps1')`"", '-AfterUpdate')
        $script:ErrorShown = $true   # keeps the loading box open for the new launcher
        exit 0
    }
    Show-Splash 'Starting...'
    # oldest download first, so the newest update always wins
    $updates = Get-ChildItem -Path $RootDir -Filter 'stremio-update*.zip' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime
    foreach ($update in $updates) {
        Log "Applying $($update.Name)"
        Expand-Archive -LiteralPath $update.FullName -DestinationPath $RootDir -Force
        Move-Item -LiteralPath $update.FullName -Destination "$($update.FullName).applied" -Force
        $needsBuild = $true
    }

    # the uninstaller sits next to "Install DZMZ STREAMZ.bat" too, where it is easy to find
    try {
        $uninstaller = Join-Path $LauncherDir 'Uninstall DZMZ STREAMZ.bat'
        $uninstallerCopy = Join-Path $RootDir 'Uninstall DZMZ STREAMZ.bat'
        if ((Test-Path $uninstaller) -and (-not (Test-Path $uninstallerCopy) -or (Get-FileHash $uninstaller).Hash -ne (Get-FileHash $uninstallerCopy).Hash)) {
            Copy-Item -LiteralPath $uninstaller -Destination $uninstallerCopy -Force
        }
    } catch { }

    # files kept by the removed "Title sources" feature
    try { Remove-Item (Join-Path $env:LOCALAPPDATA 'DZMZ STREAMZ\sources') -Recurse -Force -ErrorAction SilentlyContinue } catch { }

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
        Get-Process -Name ($ShellNames + 'stremio-runtime') -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Log 'Building app'
        # runs hidden; its output goes to build.log, the status box shows what is happening
        Set-Content -Path $BuildLog -Value "--- update $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ---" -Encoding UTF8
        $ok = Invoke-Build
        if (-not $ok) {
            # e.g. a power cut or a closed window halfway through left broken files:
            # wipe the packages and the build, download a clean copy and try once more
            Log 'Build failed - repairing (clean download and rebuild)'
            Show-Splash 'Repairing DZMZ STREAMZ...'
            foreach ($dir in @((Join-Path $ProjectDir 'node_modules'), (Join-Path $ProjectDir 'build'))) {
                if (Test-Path $dir) { & cmd.exe /c "rmdir /s /q `"$dir`"" | Out-Null }
            }
            Remove-Item $GithubStamp, $BuildStamp -Force -ErrorAction SilentlyContinue
            [void](Update-FromGithub)
            $ok = Invoke-Build
        }
        if (-not $ok) {
            Show-Error 'The update failed to build, even after a repair. Press Copy log and send it to Claude.'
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

    # our own DZMZ STREAMZ program first (installed/updated here); Stremio 5 only as a backup
    $appExe = $null
    $usingStremio = $false
    if (-not $forceBrowser) {
        if (Install-DzmzShell) {
            Copy-StremioData $stremio5
            $appExe = $DzmzExe
        } elseif ($stremio5) {
            $appExe = $stremio5
            $usingStremio = $true
        }
    }
    Log "Opening with: $appExe"

    if ($appExe -and -not $forceBrowser) {
        # (Stremio 5 only) a Stremio window already showing the normal interface must be
        # closed, otherwise Windows just brings that one forward
        $running = Get-CimInstance Win32_Process -Filter $ShellFilter -ErrorAction SilentlyContinue
        $ours = $running | Where-Object { $_.CommandLine -like "*localhost:$AppPort*" }
        $normalStremio = @($running | Where-Object { $_.Name -eq 'stremio-shell-ng.exe' -and $_.CommandLine -notlike "*localhost:$AppPort*" })
        if ($usingStremio -and $normalStremio.Count -gt 0 -and -not $ours) {
            Log 'Closing normal Stremio window'
            $normalStremio | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
            Get-Process -Name 'stremio-runtime' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 2
        }
        $appArgs = @("--webui-url=$AppUrl")
        if ($ours) {
            $ourIds = @($ours | ForEach-Object { [int]$_.ProcessId })
            if ((Get-WebViewCount $ourIds) -gt 0 -and (Focus-OpenApp)) {
                Log 'DZMZ STREAMZ is already open - brought it to the front'
                exit 0
            }
        }
        if ($ours) {
            # running but hidden, or its web view is gone (white window): start it fresh
            Log 'Stremio was running without a usable window - starting it fresh'
            Get-Process -Name ($ShellNames + 'stremio-runtime') -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            $deadline = (Get-Date).AddSeconds(5)
            while ((Get-Process -Name ($ShellNames + 'stremio-runtime') -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 150 }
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
            Log "Opening (no branding): $appExe"
            Start-Process -FilePath $appExe -ArgumentList $appArgs
            exit 0
        }

        Log "Opening: $appExe"
        # Stremio opens the normal way, with its own splash screen inside its window: the page
        # draws behind that splash and Stremio removes it once the page says it is ready, so
        # there is never an empty window (the same way plain Stremio opens without a flash)
        $env:WEBVIEW2_DEFAULT_BACKGROUND_COLOR = 'FF0A0A14'
        # keep drawing the page while Windows hides the window (normally the web view stops
        # drawing when it thinks nobody can see it - that is what made the empty flash)
        $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--disable-features=CalculateNativeWinOcclusion'
        $ReadyFile = Join-Path $env:TEMP 'dzmz-streamz-ready.txt'
        $ShownFile = Join-Path $env:TEMP 'dzmz-streamz-shown.txt'
        Remove-Item $ReadyFile, $ShownFile -Force -ErrorAction SilentlyContinue
        Show-Splash 'Opening DZMZ STREAMZ...'
        $stremioProcess = Start-Process -FilePath $appExe -ArgumentList $appArgs -PassThru
        try { [DzmzWindow]::StartWatch($stremioProcess.Id, 'DZMZ STREAMZ') } catch { Log "Window watcher failed: $_" }
        $icon = Join-Path $LauncherDir 'DZMZ-STREAMZ.ico'
        $relaunch = "`"$env:WINDIR\System32\wscript.exe`" `"$(Join-Path $LauncherDir 'DZMZ STREAMZ.vbs')`""
        $shown = $false
        $seen = $false
        $firstSeen = $null
        $deadline = (Get-Date).AddSeconds(30)
        $stuckRestarted = $false
        $hadView = $false
        $viewMissing = 0
        $loops = 0
        $boxClosed = $false
        $shownAt = $null
        $loggedChildren = $false
        $cloaked = $false
        $windowAt = $null
        while ($true) {
            $processes = @(Get-Process -Name $ShellNames -ErrorAction SilentlyContinue)
            if ($processes.Count -gt 0) {
                $seen = $true
                if ($null -eq $firstSeen) { $firstSeen = Get-Date }
                $ids = [int[]]($processes | ForEach-Object { $_.Id })
                # our name and icon on the window (kept up while it is open)
                try { [void][DzmzWindow]::Apply($ids, 'DZMZ STREAMZ', $icon, 'DZMZ.STREAMZ', $relaunch) } catch { Log "Branding failed: $_" }

                $readyAge = if (Test-Path $ReadyFile) { ((Get-Date) - (Get-Item $ReadyFile).LastWriteTime).TotalMilliseconds } else { -1 }
                # Stremio's own splash logo: hidden as soon as it appears (the DZMZ box shows instead)
                # (only once the page's dark drawing area is there - under the logo it is white before that)
                if (-not $boxClosed) {
                    try {
                        $hid = [DzmzWindow]::HideSplash($ids, 'DZMZ STREAMZ')
                        if ($hid -gt 0 -and -not $script:loggedHide) { $script:loggedHide = $true; Log "Stremio splash hidden after $([int]((Get-Date) - $firstSeen).TotalMilliseconds) ms" }
                    } catch { }
                }

                # the window is made invisible the moment it exists: it opens and loads out of
                # sight while the DZMZ box shows, and appears only once the page is ready
                # (moved off the screen - Windows does not let us hide another program's window)
                if (-not $boxClosed) {
                    try {
                        $away = [DzmzWindow]::MoveAway($ids, 'DZMZ STREAMZ')
                        if ($away -ne 0 -and -not $cloaked) {
                            $cloaked = $true
                            $windowAt = Get-Date
                            Log "Window moved out of sight while it loads: $away (after $([int]((Get-Date) - $firstSeen).TotalMilliseconds) ms, visible yet: $([DzmzWindow]::IsShown($ids, 'DZMZ STREAMZ')))"
                        }
                    } catch { Log "Moving the window away failed: $_" }
                }
                if (-not $shown -and [DzmzWindow]::IsShown($ids, 'DZMZ STREAMZ')) {
                    $shown = $true
                    $shownAt = Get-Date
                    if ($null -eq $windowAt) { $windowAt = $shownAt }
                }
                if ($shown -and -not $loggedChildren -and (Get-Date) -gt $shownAt.AddMilliseconds(500)) {
                    $loggedChildren = $true
                    try { Log "Window parts: $([DzmzWindow]::ChildClasses($ids, 'DZMZ STREAMZ'))" } catch { }
                }
                # the page is ready: the window appears (already drawn), the box goes and the intro
                # starts. If no ready signal comes, show it after 15 s anyway.
                if ($null -ne $windowAt -and -not $boxClosed -and ($readyAge -ge 0 -or (Get-Date) -gt $windowAt.AddSeconds(15))) {
                    $boxClosed = $true
                    if ($readyAge -ge 0) { Start-Sleep -Milliseconds 150 }
                    Set-Content -Path $ShownFile -Value (Get-Date -Format o) -ErrorAction SilentlyContinue
                    try {
                        $back = [DzmzWindow]::MoveBack($ids, 'DZMZ STREAMZ')
                        Log "Watcher: $([DzmzWindow]::WatchLog)"
                        Log "Window moved back: $back"
                    } catch { Log "Moving the window back failed: $_" }
                    Close-Splash
                    Log "Window shown ($([int]((Get-Date) - $firstSeen).TotalMilliseconds) ms after Stremio started; page ready: $($readyAge -ge 0))"
                    try { Set-Content -Path $WatchingFile -Value $PID -Encoding ASCII } catch { }
                }

                # the page never loaded (white/stuck): start Stremio again once
                if (-not $stuckRestarted -and $readyAge -lt 0 -and (Get-Date) -gt $firstSeen.AddSeconds(25)) {
                    Log 'The page did not load in 25 s - starting Stremio again'
                    $stuckRestarted = $true
                    Get-Process -Name ($ShellNames + 'stremio-runtime') -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
                    Start-Sleep -Seconds 1
                    Remove-Item $ReadyFile -Force -ErrorAction SilentlyContinue
                    $stremioProcess = Start-Process -FilePath $appExe -ArgumentList $appArgs -PassThru
                    try { [DzmzWindow]::StartWatch($stremioProcess.Id, 'DZMZ STREAMZ') } catch { }
                    $firstSeen = $null
                    $seen = $false
                    $shown = $false
                    $boxClosed = $false
                    $cloaked = $false
                    $windowAt = $null
                    $deadline = (Get-Date).AddSeconds(30)
                    Start-Sleep -Milliseconds 500
                    continue
                }

                # watchdog while the app is open: if its web view is closed (Task Manager,
                # a crash), the window would stay white - start the app again by itself
                $loops++
                if ($shown -and $readyAge -ge 0 -and $loops % 2 -eq 0) {
                    if ((Get-WebViewCount $ids) -gt 0) { $hadView = $true; $viewMissing = 0 }
                    # only while the window is still open: closing the app also ends the web view
                    elseif ($hadView -and [DzmzWindow]::IsShown($ids, 'DZMZ STREAMZ')) { $viewMissing++ }
                    else { $viewMissing = 0 }
                    if ($viewMissing -ge 2) {
                        Restart-App 'its web view was closed'
                        exit 0
                    }
                }
            } elseif ($seen -or (Get-Date) -gt $deadline) {
                if (-not $shown) { Close-Splash }
                break
            }
            # quick checks while it opens (catch Stremio's logo before it is seen), slow once open
            if ($boxClosed) { Start-Sleep -Milliseconds 1500 } else { Start-Sleep -Milliseconds 25 }
        }
        exit 0
    }

    if (-not $forceBrowser) {
        $warned = Join-Path $LauncherDir '.browser-mode-warned'
        if (-not (Test-Path $warned)) {
            Set-Content -Path $warned -Value (Get-Date -Format o)
            Popup "The DZMZ STREAMZ program couldn't be downloaded right now, so DZMZ STREAMZ will open in a browser window.`n`nIn browser mode some videos can't play and you'll be asked to use an external player.`n`nCheck your internet connection, then open DZMZ STREAMZ again to get the built-in player." 64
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
    try { if ((Test-Path $WatchingFile) -and ([int](Get-Content $WatchingFile -Raw).Trim()) -eq $PID) { Remove-Item $WatchingFile -Force -ErrorAction SilentlyContinue } } catch { }
    if (-not $script:ErrorShown -and ($script:SplashOn -or (Test-Splash))) { Close-Splash }
}
