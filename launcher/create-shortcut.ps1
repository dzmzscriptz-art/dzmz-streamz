# Puts a DZMZ STREAMZ shortcut on the desktop and in the Start menu.
$LauncherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Vbs = Join-Path $LauncherDir 'DZMZ STREAMZ.vbs'
$Icon = Join-Path $LauncherDir 'DZMZ-STREAMZ.ico'
$Shell = New-Object -ComObject WScript.Shell
$Targets = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'DZMZ STREAMZ.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'DZMZ STREAMZ.lnk')
)
foreach ($target in $Targets) {
    $link = $Shell.CreateShortcut($target)
    $link.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    $link.Arguments = "`"$Vbs`""
    $link.WorkingDirectory = $LauncherDir
    $link.IconLocation = "$Icon,0"
    $link.Description = 'DZMZ STREAMZ'
    $link.Save()
}
Write-Host '[ok] Shortcut added to your desktop and Start menu'
