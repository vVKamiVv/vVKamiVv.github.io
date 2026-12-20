# Puts a "Hub Terminal Editor" shortcut on the desktop. Run it once:
#   powershell -ExecutionPolicy Bypass -File tools\terminal-editor\make-shortcut.ps1
# The shortcut starts the editor's server with no console window (conhost --headless).
$server = Join-Path $PSScriptRoot "server.mjs"
$node = (Get-Command node -ErrorAction Stop).Source
$lnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Hub Terminal Editor.lnk"
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot "System32\conhost.exe"
$s.Arguments = "--headless `"$node`" `"$server`""
$s.WorkingDirectory = Split-Path (Split-Path $PSScriptRoot)
$s.IconLocation = "$node,0"
$s.Description = "Edit the hub site's terminal secrets"
$s.Save()
"Made $lnk"
