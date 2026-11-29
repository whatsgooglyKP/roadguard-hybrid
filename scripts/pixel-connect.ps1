# RoadGuard Hybrid - Pixel 10 <-> Windows connection helper (adb). Zero-edit, PowerShell 5.1+.
# Run (copy/paste, nothing to edit):
#   irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/pixel-connect.ps1 | iex
#
# Menu: 1) Wireless pairing  2) USB  3) Fetch the Android App Check debug token from logcat.
# Nothing is saved to disk; the token is only printed in this window.
$ErrorActionPreference = 'Continue'   # adb writes normal status to stderr; don't treat it as an error
$Console = 'https://console.firebase.google.com/project/roadguard-hybrid/appcheck/apps'

$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $adb)) {
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { $adb = $cmd.Source }
  else { Write-Host "adb.exe not found at $adb. Open Android Studio once and finish the setup wizard (it installs platform-tools), then rerun." -ForegroundColor Red; return }
}
Write-Host "Using $adb" -ForegroundColor DarkGray

function Show-Devices {
  Write-Host "`n--- adb devices ---" -ForegroundColor Cyan
  & $adb devices
  Write-Host 'A line ending in "device" = ready. "unauthorized" = unlock the phone and tap Allow on the USB/Wi-Fi debugging prompt, then rerun option 2/3. Empty = not connected.'
}

function Connect-Wireless {
  Write-Host @'

On the Pixel 10 (same Wi-Fi as this laptop):
  Settings > System > Developer options > Wireless debugging > ON
  Tap "Pair device with pairing code"  -> note the IP:port and 6-digit code shown in the popup
'@
  $pairAddr = (Read-Host 'Pairing IP:port (e.g. 192.168.1.23:37115)').Trim()
  $code     = (Read-Host '6-digit pairing code').Trim()
  & $adb pair $pairAddr $code
  Write-Host @'

Now close the popup. On the main "Wireless debugging" screen note the "IP address & Port" under the device name
(this port is DIFFERENT from the pairing port).
'@
  $connAddr = (Read-Host 'Connect IP:port').Trim()
  & $adb connect $connAddr
  Show-Devices
}

function Connect-Usb {
  Write-Host @'

USB checklist: use a DATA cable, unlock the phone, swipe down and set the USB notification to "File transfer / Android Auto",
turn on Settings > System > Developer options > USB debugging, then tap "Allow" on the "Allow USB debugging?" prompt.
'@
  Read-Host 'Plug in the phone, then press Enter' | Out-Null
  & $adb kill-server | Out-Null
  & $adb start-server | Out-Null
  Show-Devices
}

function Get-DebugToken {
  Write-Host "`nReading logcat for DebugAppCheckProvider (the app must have been launched at least once from Android Studio)..." -ForegroundColor Cyan
  $hits = & $adb logcat -d -s DebugAppCheckProvider 2>&1 | Select-String 'DebugAppCheckProvider'
  if (-not $hits) { $hits = & $adb logcat -d 2>&1 | Select-String 'DebugAppCheckProvider' }
  if (-not $hits) {
    Write-Host 'No DebugAppCheckProvider lines yet. In Android Studio press Run (green arrow) on the Pixel 10, wait for the app to open, then run option 3 again.' -ForegroundColor Yellow
    return
  }
  $hits | Select-Object -Last 5 | ForEach-Object { Write-Host $_.Line }
  $m = $hits | ForEach-Object { [regex]::Match($_.Line, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}') } | Where-Object { $_.Success } | Select-Object -Last 1
  if ($m) { Write-Host "`nANDROID DEBUG TOKEN: $($m.Value)" -ForegroundColor Green }
  Write-Host "`nRegister it: Firebase Console > App Check > Apps > RoadGuard Field (Android) > the 3-dot menu > Manage debug tokens > Add debug token > paste > Save."
  Write-Host "Opening $Console"
  Start-Process $Console
}

Write-Host @'

RoadGuard - Pixel 10 helper
  1) Pair + connect over Wi-Fi (Wireless debugging)
  2) Connect over USB
  3) Get Android App Check debug token from logcat (after the app has run)
  4) Just show adb devices
'@
switch ((Read-Host 'Choose 1-4').Trim()) {
  '1' { Connect-Wireless }
  '2' { Connect-Usb }
  '3' { Get-DebugToken }
  '4' { Show-Devices }
  default { Write-Host 'Pick 1, 2, 3 or 4 and rerun.' }
}
