# DZMZ STREAMZ - small "starting / updating" window shown while the launcher works.
# The launcher writes the text to show into the status file; "CLOSE" (or the launcher
# going away) closes this window.
param(
    [Parameter(Mandatory = $true)][string]$StatusFile,
    [int]$ParentPid = 0
)

# only one status window at a time (double-clicks, or the launcher asking again)
$PidFile = "$StatusFile.pid"
try {
    if (Test-Path $PidFile) {
        $other = [int](Get-Content $PidFile -Raw).Trim()
        if ($other -ne $PID -and (Get-Process -Id $other -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'powershell*' })) { exit 0 }
    }
    Set-Content -Path $PidFile -Value $PID -Encoding ASCII
} catch { }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$accent = [System.Drawing.Color]::FromArgb(255, 0, 229, 255)
$pink = [System.Drawing.Color]::FromArgb(255, 255, 43, 214)

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = 'None'
$form.StartPosition = 'CenterScreen'
$form.Size = New-Object System.Drawing.Size(440, 150)
$form.BackColor = [System.Drawing.Color]::FromArgb(255, 12, 10, 24)
$form.TopMost = $true
# invisible until it has drawn itself (no white flash)
$form.Opacity = 0
$form.ShowInTaskbar = $true
$form.Text = 'DZMZ STREAMZ'
$iconPath = Join-Path $PSScriptRoot 'DZMZ-STREAMZ.ico'
if (Test-Path $iconPath) {
    try { $form.Icon = New-Object System.Drawing.Icon($iconPath) } catch { }
}

# thin neon frame
$form.Add_Paint({
    param($sender, $e)
    if ($script:covering) { return }
    $pen = New-Object System.Drawing.Pen($accent, 2)
    $e.Graphics.DrawRectangle($pen, 1, 1, $sender.Width - 3, $sender.Height - 3)
    $pen.Dispose()
})

$title = New-Object System.Windows.Forms.Label
$title.Text = 'DZMZ STREAMZ'
$title.Font = New-Object System.Drawing.Font('Segoe UI', 20, [System.Drawing.FontStyle]::Bold)
$title.ForeColor = $pink
$title.AutoSize = $false
$title.TextAlign = 'MiddleCenter'
$title.SetBounds(0, 18, 440, 42)
$form.Controls.Add($title)

$status = New-Object System.Windows.Forms.Label
$status.Text = 'Starting...'
$status.Font = New-Object System.Drawing.Font('Segoe UI', 11)
$status.ForeColor = [System.Drawing.Color]::FromArgb(255, 225, 225, 240)
$status.AutoSize = $false
$status.TextAlign = 'MiddleCenter'
$status.SetBounds(10, 66, 420, 28)
$form.Controls.Add($status)

# progress bar that really fills: each step has a range, and long steps (install, build)
# fill over the time they took last time on this PC, slowing down near the end of the range
$bar = New-Object System.Windows.Forms.PictureBox
$bar.SetBounds(40, 106, 360, 10)
$bar.BackColor = [System.Drawing.Color]::FromArgb(255, 30, 26, 52)
$form.Controls.Add($bar)
$script:shown = 0.0     # what the bar shows now (0-100)
$script:target = 0.0    # where it is heading
$script:stepKey = ''
$script:stepStart = Get-Date
$script:closing = $false
$bar.Add_Paint({
    param($s, $e)
    $w = [int]([Math]::Round($s.Width * $script:shown / 100.0))
    if ($w -gt 0) {
        $rect = New-Object System.Drawing.Rectangle(0, 0, $s.Width, $s.Height)
        $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $pink, $accent, 0.0)
        $e.Graphics.FillRectangle($brush, 0, 0, $w, $s.Height)
        $brush.Dispose()
    }
})

$stepTimes = @{ 'pnpm install' = 60; 'pnpm build' = 240 }
try {
    Get-Content (Join-Path $PSScriptRoot '.step-times') -ErrorAction Stop | ForEach-Object {
        $kv = $_ -split '=', 2
        if ($kv.Count -eq 2 -and [int]$kv[1] -gt 5) { $stepTimes[$kv[0]] = [int]$kv[1] }
    }
} catch { }

# step -> start %, end %, seconds it usually takes (0 = jump straight to the end %)
function Get-Step($text) {
    if (-not $text) { return $null }
    if ($text.StartsWith('Checking')) { return @('check', 4, 10, 4) }
    if ($text.StartsWith('Downloading')) { return @('download', 10, 20, 15) }
    if ($text.StartsWith('Copying')) { return @('copy', 20, 25, 5) }
    if ($text.StartsWith('Installing')) { return @('install', 25, 45, $stepTimes['pnpm install']) }
    if ($text.StartsWith('Building')) { return @('build', 45, 97, $stepTimes['pnpm build']) }
    if ($text.StartsWith('Opening')) { return @('open', 97, 100, 0) }
    if ($text.StartsWith('Starting')) { return @('start', 2, 30, 6) }
    return $null
}

function Update-Target($text) {
    $step = Get-Step $text
    if (-not $step) { return }
    if ($step[0] -ne $script:stepKey) { $script:stepKey = $step[0]; $script:stepStart = Get-Date }
    $from = [double]$step[1]; $to = [double]$step[2]; $secs = [double]$step[3]
    if ($secs -le 0) { $value = $to }
    else {
        $t = ((Get-Date) - $script:stepStart).TotalSeconds
        # reaches ~90% of the range at the usual time, then creeps on, never past the end
        $value = $from + ($to - $from) * (1 - [Math]::Exp(-2.3 * $t / $secs))
    }
    # never goes backwards
    if ($value -gt $script:target) { $script:target = $value }
}

$anim = New-Object System.Windows.Forms.Timer
$anim.Interval = 30
$anim.Add_Tick({
    $diff = $script:target - $script:shown
    if ([Math]::Abs($diff) -gt 0.05) {
        $script:shown += $diff * 0.18
        $bar.Invalidate()
    }
    if ($script:closing -and $script:shown -ge 99.5) {
        $anim.Stop()
        $form.Close()
    }
})
$anim.Start()

# error mode: message, "Copy log" and "Close" (shown instead of any console window)
$red = [System.Drawing.Color]::FromArgb(255, 255, 90, 110)
$script:errorMode = $false
$script:logPaths = @((Join-Path $PSScriptRoot 'launcher.log'), (Join-Path $PSScriptRoot 'build.log'))
$buildLogPath = Join-Path $PSScriptRoot 'build.log'
$script:updateMode = $false

function New-Button($text, $x) {
    $b = New-Object System.Windows.Forms.Button
    $b.Text = $text
    $b.FlatStyle = 'Flat'
    $b.FlatAppearance.BorderColor = $accent
    $b.ForeColor = [System.Drawing.Color]::White
    $b.BackColor = [System.Drawing.Color]::FromArgb(255, 24, 20, 44)
    $b.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
    $b.SetBounds($x, 172, 150, 34)
    $b.Visible = $false
    $form.Controls.Add($b)
    return $b
}
$copyButton = New-Button 'Copy log' 60
$closeButton = New-Button 'Close' 230
$closeButton.Add_Click({ $form.Close() })
function Copy-Log {
    $parts = @("DZMZ STREAMZ log - $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')", "Problem: $($status.Text)", '')
    foreach ($path in $script:logPaths) {
        if ($path -and (Test-Path $path)) {
            $parts += "===== $(Split-Path -Leaf $path) (last lines) ====="
            try { $parts += (Get-Content $path -Tail 150 -ErrorAction Stop) } catch { $parts += "(could not read: $_)" }
            $parts += ''
        }
    }
    try {
        [System.Windows.Forms.Clipboard]::SetText(($parts -join "`r`n"))
        return $true
    } catch {
        return $false
    }
}
$copyButton.Add_Click({ if (Copy-Log) { $copyButton.Text = 'Copied!' } else { $copyButton.Text = 'Copy failed' } })

# while an update installs/builds: the newest output line, small, at the bottom, plus "Copy log"
$codeLine = New-Object System.Windows.Forms.Label
$codeLine.Font = New-Object System.Drawing.Font('Consolas', 8)
$codeLine.ForeColor = [System.Drawing.Color]::FromArgb(255, 120, 200, 220)
$codeLine.BackColor = [System.Drawing.Color]::FromArgb(255, 6, 5, 14)
$codeLine.AutoSize = $false
$codeLine.AutoEllipsis = $true
$codeLine.SetBounds(12, 128, 416, 18)
$codeLine.Visible = $false
$form.Controls.Add($codeLine)

$copyLink = New-Object System.Windows.Forms.LinkLabel
$copyLink.Text = 'Copy log'
$copyLink.Font = New-Object System.Drawing.Font('Segoe UI', 8)
$copyLink.LinkColor = $accent
$copyLink.ActiveLinkColor = $pink
$copyLink.AutoSize = $false
$copyLink.TextAlign = 'MiddleRight'
$copyLink.SetBounds(320, 150, 108, 18)
$copyLink.Visible = $false
$copyLink.Add_LinkClicked({ if (Copy-Log) { $copyLink.Text = 'Copied!' } else { $copyLink.Text = 'Copy failed' } })
$form.Controls.Add($copyLink)

function Set-UpdateMode($on) {
    if ($script:updateMode -eq $on) { return }
    $script:updateMode = $on
    $codeLine.Visible = $on
    $copyLink.Visible = $on
    $copyLink.Text = 'Copy log'
    if ($on) { $form.Height = 176 } else { $form.Height = 150 }
    $form.Invalidate()
}

function Get-LastOutputLine {
    try {
        $fs = [System.IO.File]::Open($buildLogPath, 'Open', 'Read', 'ReadWrite')
        try {
            $len = $fs.Length
            $fs.Position = [Math]::Max(0, $len - 4096)
            $reader = New-Object System.IO.StreamReader($fs)
            $tail = $reader.ReadToEnd()
        } finally { $fs.Dispose() }
        # strip colour codes; webpack rewrites its progress line with carriage returns
        $tail = [regex]::Replace($tail, "\x1B\[[0-9;?]*[A-Za-z]", '')
        $lines = $tail -split "[\r\n]+" | ForEach-Object { $_.Trim() } | Where-Object { $_ }
        if ($lines) { return @($lines)[-1] }
    } catch { }
    return ''
}

function Enter-ErrorMode($lines) {
    $script:errorMode = $true
    $script:logPaths = @($lines | Select-Object -Skip 2)
    $form.TopMost = $false
    $form.Size = New-Object System.Drawing.Size(440, 230)
    $bar.Visible = $false
    $status.ForeColor = $red
    $status.Font = New-Object System.Drawing.Font('Segoe UI', 10)
    $status.SetBounds(20, 66, 400, 96)
    $status.Text = $lines[1]
    $copyButton.Visible = $true
    $closeButton.Visible = $true
    $form.Invalidate()
    $form.Activate()
}

# the app was opened again while the error box was up: back to the normal status box
function Exit-ErrorMode {
    $script:errorMode = $false
    $form.TopMost = $true
    $form.Size = New-Object System.Drawing.Size(440, 150)
    $copyButton.Visible = $false
    $copyButton.Text = 'Copy log'
    $closeButton.Visible = $false
    $status.ForeColor = [System.Drawing.Color]::FromArgb(255, 225, 225, 240)
    $status.Font = New-Object System.Drawing.Font('Segoe UI', 11)
    $status.SetBounds(10, 66, 420, 28)
    $bar.Visible = $true
    $form.Invalidate()
}

# drag to move
$script:drag = $null
$form.Add_MouseDown({ param($s, $e) $script:drag = $e.Location })
$form.Add_MouseUp({ $script:drag = $null })
$form.Add_MouseMove({
    param($s, $e)
    if ($script:drag) { $form.Location = New-Object System.Drawing.Point(($form.Left + $e.X - $script:drag.X), ($form.Top + $e.Y - $script:drag.Y)) }
})

# --- hand-off to the app ---
# COVER: grow into a full loading screen over the spot where the app window opens
# (99% opaque, so the window underneath still draws itself), then REVEAL: fade away.
$script:covering = $false
function Enter-Cover($rectText) {
    $p = @($rectText -split ',' | ForEach-Object { [int]$_ })
    if ($p.Count -ne 4) { return }
    $script:covering = $true
    Set-UpdateMode $false
    $anim.Stop()
    # the small box fades into a full DZMZ STREAMZ splash screen where the window opens
    # (like Discord/Spotify), so the moment the app needs to draw itself is never a black screen
    $form.Opacity = 0
    $form.BackColor = [System.Drawing.Color]::FromArgb(255, 10, 10, 20)
    $form.SetBounds($p[0], $p[1], $p[2], $p[3])
    $cx = [int]($p[2] / 2); $cy = [int]($p[3] / 2)
    $title.Font = New-Object System.Drawing.Font('Segoe UI', 40, [System.Drawing.FontStyle]::Bold)
    $title.SetBounds(0, $cy - 80, $p[2], 80)
    $status.Text = 'Opening...'
    $status.SetBounds(0, $cy + 6, $p[2], 28)
    $bar.SetBounds($cx - 200, $cy + 44, 400, 6)
    $script:target = 100
    $anim.Start()
    $form.Update()
    $fadeIn.Start()
}

$fadeIn = New-Object System.Windows.Forms.Timer
$fadeIn.Interval = 15
$fadeIn.Add_Tick({
    $next = $form.Opacity + 0.11
    if ($next -ge 0.99) { $next = 0.99; $fadeIn.Stop() }
    $form.Opacity = $next
})

$fade = New-Object System.Windows.Forms.Timer
$fade.Interval = 15
$fade.Add_Tick({
    $next = $form.Opacity - 0.09
    if ($next -le 0.02) { $fade.Stop(); $form.Close(); return }
    $form.Opacity = $next
})
function Start-Reveal {
    $timer.Stop()
    $anim.Stop()
    $fadeIn.Stop()
    $fade.Start()
}

$started = Get-Date
$lastChange = Get-Date
$lastText = ''
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
    $text = $null
    try { if (Test-Path $StatusFile) { $text = (Get-Content $StatusFile -Raw -ErrorAction Stop).Trim() } } catch { }
    if ($text -ne $script:lastText) { $script:lastText = $text; $script:lastChange = Get-Date }
    if ($text -and $text.StartsWith('COVER')) {
        if (-not $script:covering) { Enter-Cover ((($text -split "`n") | Select-Object -Skip 1 -First 1).Trim()) }
        return
    }
    if ($text -eq 'REVEAL') { Start-Reveal; return }
    if ($text -and $text.StartsWith('CENTER')) {
        # sit in the middle of the app window while it loads
        $r = @(((($text -split "`n") | Select-Object -Skip 1 -First 1).Trim() -split ',') | ForEach-Object { [int]$_ })
        if ($r.Count -eq 4) {
            # a bigger card, so it also covers Stremio's own logo in the middle of the window
            if (-not $script:centered) {
                $script:centered = $true
                $form.Size = New-Object System.Drawing.Size(520, 320)
                $title.SetBounds(0, 104, 520, 42)
                $status.SetBounds(0, 152, 520, 28)
                $bar.SetBounds(80, 196, 360, 10)
                Set-UpdateMode $false
                $form.Invalidate()
            }
            $form.Location = New-Object System.Drawing.Point(($r[0] + [int](($r[2] - $form.Width) / 2)), ($r[1] + [int](($r[3] - $form.Height) / 2)))
            $script:target = 100
        }
        return
    }
    if ($text -and $text.StartsWith('ERROR')) {
        # stays open until Close is pressed
        if (-not $script:errorMode) { Set-UpdateMode $false; Enter-ErrorMode (($text -split "`n") | ForEach-Object { $_.Trim() }) }
        return
    }
    if ($script:errorMode) {
        if (-not $text -or $text -eq 'CLOSE') { return }
        Exit-ErrorMode
    }
    $parentGone = $ParentPid -gt 0 -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)
    # safety: never stay up forever if the launcher stopped without saying so
    $stale = ((Get-Date) - $script:lastChange).TotalMinutes -gt 30
    if ($text -eq 'CLOSE' -and -not $parentGone -and $script:shown -lt 99.5 -and $script:shown -gt 1) {
        # the app is opening: fill the bar the last bit, then close
        $timer.Stop()
        $script:target = 100
        $script:closing = $true
        return
    }
    if ($text -eq 'CLOSE' -or $parentGone -or $stale -or ((Get-Date) - $started).TotalMinutes -gt 45) {
        $timer.Stop()
        $form.Close()
        return
    }
    Update-Target $text
    if ($text -and $status.Text -ne $text) { $status.Text = $text }
    $updating = [bool]($text -and ($text.StartsWith('Installing') -or $text.StartsWith('Building')))
    $inUpdate = [bool]($text -and ($updating -or $text.StartsWith('Downloading') -or $text.StartsWith('Copying')))
    Set-UpdateMode $updating
    if ($updating) {
        $line = Get-LastOutputLine
        if ($line -and $codeLine.Text -ne $line) { $codeLine.Text = $line }
    }
    # during an update: show how far along it is
    if ($inUpdate) {
        $status.Text = "$text  $([int][Math]::Floor($script:target))%"
    }
})
$timer.Start()

$form.Add_Shown({
    $form.Refresh()
    # 99%, not 100%: a fully solid window on top would make the app underneath stop drawing
    $form.Opacity = 0.99
})

[void]$form.ShowDialog()
try { if ((Get-Content $PidFile -Raw).Trim() -eq "$PID") { Remove-Item $PidFile -Force } } catch { }
