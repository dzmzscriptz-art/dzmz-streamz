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

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Style = 'Marquee'
$bar.MarqueeAnimationSpeed = 25
$bar.SetBounds(40, 106, 360, 10)
$form.Controls.Add($bar)

# drag to move
$script:drag = $null
$form.Add_MouseDown({ param($s, $e) $script:drag = $e.Location })
$form.Add_MouseUp({ $script:drag = $null })
$form.Add_MouseMove({
    param($s, $e)
    if ($script:drag) { $form.Location = New-Object System.Drawing.Point(($form.Left + $e.X - $script:drag.X), ($form.Top + $e.Y - $script:drag.Y)) }
})

$started = Get-Date
$lastChange = Get-Date
$lastText = ''
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 250
$timer.Add_Tick({
    $text = $null
    try { if (Test-Path $StatusFile) { $text = (Get-Content $StatusFile -Raw -ErrorAction Stop).Trim() } } catch { }
    if ($text -ne $script:lastText) { $script:lastText = $text; $script:lastChange = Get-Date }
    $parentGone = $ParentPid -gt 0 -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)
    # safety: never stay up forever if the launcher stopped without saying so
    $stale = ((Get-Date) - $script:lastChange).TotalMinutes -gt 15
    if ($text -eq 'CLOSE' -or $parentGone -or $stale -or ((Get-Date) - $started).TotalMinutes -gt 45) {
        $timer.Stop()
        $form.Close()
        return
    }
    if ($text -and $status.Text -ne $text) { $status.Text = $text }
})
$timer.Start()

$form.Add_Shown({
    $form.Refresh()
    $form.Opacity = 1
})

[void]$form.ShowDialog()
try { if ((Get-Content $PidFile -Raw).Trim() -eq "$PID") { Remove-Item $PidFile -Force } } catch { }
