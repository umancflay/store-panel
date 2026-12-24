# Voo Indirici'yi Windows acilisinda penceresiz baslatir ve hemen calistirir.
# Kaldirmak icin Baslangic klasorundeki "Voo Indirici.vbs" dosyasini silmek yeterli (Win+R > shell:startup).
$server = Join-Path $PSScriptRoot 'server.mjs'
$node = (Get-Command node).Source
$vbs = Join-Path ([Environment]::GetFolderPath('Startup')) 'Voo Indirici.vbs'
$line = 'CreateObject("WScript.Shell").Run """' + $node + '"" ""' + $server + '""", 0, False'
Set-Content -LiteralPath $vbs -Value $line -Encoding Unicode
wscript.exe $vbs
Start-Sleep -Seconds 5
Get-Item -LiteralPath $vbs | Select-Object -ExpandProperty FullName
(Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:8765/durum' -Headers @{ Origin = 'https://umancflay.github.io' }).Content
