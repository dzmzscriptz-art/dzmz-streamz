' Starts DZMZ STREAMZ without showing a console window.
' The status window opens right away, at the same time as the launcher.
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
Set shell = CreateObject("WScript.Shell")
statusFile = shell.ExpandEnvironmentStrings("%TEMP%") & "\dzmz-streamz-splash.txt"

' a loading box already up (clicked again while starting/updating): leave its text alone
splashRunning = False
On Error Resume Next
If fso.FileExists(statusFile & ".pid") Then
    Set pf = fso.OpenTextFile(statusFile & ".pid", 1)
    splashPid = Trim(pf.ReadLine)
    pf.Close
    If IsNumeric(splashPid) Then
        Set found = GetObject("winmgmts:").ExecQuery("select ProcessId from Win32_Process where Name='powershell.exe' and ProcessId=" & CLng(splashPid))
        If found.Count > 0 Then splashRunning = True
    End If
End If
If Not splashRunning Then
    Set f = fso.CreateTextFile(statusFile, True)
    f.WriteLine "Starting..."
    f.Close
End If
On Error GoTo 0
If Not splashRunning And fso.FileExists(here & "\splash.ps1") Then
    shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File """ & here & "\splash.ps1"" -StatusFile """ & statusFile & """", 0, False
End If
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\start.ps1""", 0, False
