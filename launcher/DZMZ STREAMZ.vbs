' Starts DZMZ STREAMZ without showing a console window.
' The status window opens right away, at the same time as the launcher.
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
Set shell = CreateObject("WScript.Shell")
statusFile = shell.ExpandEnvironmentStrings("%TEMP%") & "\dzmz-streamz-splash.txt"
On Error Resume Next
Set f = fso.CreateTextFile(statusFile, True)
f.WriteLine "Starting..."
f.Close
On Error GoTo 0
If fso.FileExists(here & "\splash.ps1") Then
    shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File """ & here & "\splash.ps1"" -StatusFile """ & statusFile & """", 0, False
End If
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\start.ps1""", 0, False
