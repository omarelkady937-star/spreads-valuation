# Installs Spreads & Valuation for the current user:
#   files     -> %LOCALAPPDATA%\Programs\SpreadsValuation
#   shortcuts -> Start menu + Desktop, opening the app in its own Microsoft Edge app window (no server needed).
# Re-run to update. Run uninstall.ps1 (copied into the install folder) to remove.
$ErrorActionPreference = 'Stop'
$src  = $PSScriptRoot
$dest = Join-Path $env:LOCALAPPDATA 'Programs\SpreadsValuation'

$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
          "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge was not found.' }

New-Item -ItemType Directory -Force $dest | Out-Null
foreach ($item in 'index.html', 'app.html', 'css', 'js', 'assets', 'tests', 'README.md', 'uninstall.ps1', 'manifest.webmanifest', 'sw.js') {
  Copy-Item (Join-Path $src $item) $dest -Recurse -Force
}

$url = ([System.Uri](Join-Path $dest 'app.html')).AbsoluteUri
$shell = New-Object -ComObject WScript.Shell
$links = @(
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Spreads & Valuation.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop'))  'Spreads & Valuation.lnk')
)
foreach ($lnk in $links) {
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = $edge
  $s.Arguments = "--app=`"$url`" --window-size=1500,950"
  $s.IconLocation = (Join-Path $dest 'assets\icon.ico') + ',0'
  $s.WorkingDirectory = $dest
  $s.Description = 'Spreads & Valuation - financial spreading, projections and DCF'
  $s.Save()
}
"Installed to $dest"
$links | ForEach-Object { "Shortcut: $_" }
