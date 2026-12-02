# Removes Spreads & Valuation's shortcuts and install folder. Saved models inside the app are not touched.
$dest = Join-Path $env:LOCALAPPDATA 'Programs\SpreadsValuation'
@((Join-Path ([Environment]::GetFolderPath('Programs')) 'Spreads & Valuation.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop'))  'Spreads & Valuation.lnk')) |
  Where-Object { Test-Path $_ } | ForEach-Object { Remove-Item $_ -Force }
Set-Location $env:TEMP
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
'Spreads & Valuation uninstalled.'
