# LHI Agent installer for Windows - no admin required.
# Usage (PowerShell):  powershell -ExecutionPolicy Bypass -File .\install.ps1
$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "lhi_agent.py"
$destDir = Join-Path $env:LOCALAPPDATA "LHI"
New-Item -ItemType Directory -Force -Path $destDir | Out-Null
Copy-Item $src (Join-Path $destDir "lhi_agent.py") -Force
# Desktop shortcut that starts the local dashboard
try {
  $shell = New-Object -ComObject WScript.Shell
  $lnk = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "LHI Agent Dashboard.lnk"))
  $lnk.TargetPath = "python"
  $lnk.Arguments = "`"$destDir\lhi_agent.py`" --serve 8765"
  $lnk.WorkingDirectory = $destDir
  $lnk.Save()
  Write-Host "Desktop shortcut created: LHI Agent Dashboard"
} catch { Write-Host "Shortcut skipped: $_" }
Write-Host "Installed to $destDir\lhi_agent.py"
Write-Host ""
Write-Host "Try it:"
Write-Host "  python `"$destDir\lhi_agent.py`"              # one JSON snapshot"
Write-Host "  python `"$destDir\lhi_agent.py`" --serve 8765 # dashboard http://127.0.0.1:8765"
Write-Host "Python 3 required - install from https://www.python.org/downloads/ (tick 'Add python.exe to PATH')."
