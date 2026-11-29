# RoadGuard Hybrid - one-shot, zero-edit local dashboard launcher for Windows PowerShell 5.1+.
# Run (copy/paste, nothing to edit):
#   irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/run-local.ps1 | iex
#
# Node check-first -> latest code -> web\.env.local (ONLY if missing; public config from Firebase CLI + an
# optional App Check debug token you type at the prompt, so no secret lives in the repo) -> npm install ->
# opens Chrome at http://localhost:5173 -> npm run dev. Press Ctrl+C in this window to stop.
$ErrorActionPreference = 'Stop'
$ProjectId = 'roadguard-hybrid'
$RepoZip   = 'https://github.com/whatsgooglyKP/roadguard-hybrid/archive/refs/heads/main.zip'
$RepoDir   = Join-Path $env:USERPROFILE 'roadguard-hybrid'
$Url       = 'http://localhost:5173'

function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u"
}
function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Capture([string]$exe, [string[]]$exeArgs) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { return (& $exe @exeArgs 2>&1 | Out-String) } finally { $ErrorActionPreference = $old }
}
function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }

# 1) Node: check first, install only if missing -----------------------------------------------
Step '1/5 Node.js'
$nodeOk = $false
if (Have 'node') { try { $v = & node -v; if ($v -match '^v\d+') { $nodeOk = $true; Write-Host "Node $v found - skipping install." } } catch {} }
if (-not $nodeOk) {
  Write-Host 'Node not found - installing Node.js LTS with winget...'
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
  Refresh-Path
  if (-not (Have 'node')) { throw 'Node installed but not on PATH yet. Close this window, open a NEW PowerShell, and run the same command again.' }
  Write-Host "Node $(& node -v) installed."
}

# 2) Latest repo code -------------------------------------------------------------------------
Step '2/5 Repo'
if ((Test-Path (Join-Path $RepoDir '.git')) -and (Have 'git')) {
  git -C $RepoDir pull --ff-only origin main
} else {
  Write-Host 'Downloading latest code from GitHub (keeps your google-services.json / local files)...'
  $tmp = Join-Path $env:TEMP 'rg-hybrid-zip'
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path $tmp | Out-Null
  Invoke-WebRequest $RepoZip -OutFile (Join-Path $tmp 'repo.zip')
  Expand-Archive (Join-Path $tmp 'repo.zip') -DestinationPath $tmp
  New-Item -ItemType Directory -Path $RepoDir -Force | Out-Null
  robocopy (Join-Path $tmp 'roadguard-hybrid-main') $RepoDir /E /XD node_modules .git build .gradle /XF local.properties google-services.json '.env*' | Out-Null
}
Set-Location $RepoDir
$WebDir  = Join-Path $RepoDir 'web'
$EnvFile = Join-Path $WebDir '.env.local'

# 3) web\.env.local - only if missing ---------------------------------------------------------
Step '3/5 web\.env.local'
if (Test-Path $EnvFile) {
  Write-Host 'web\.env.local already exists - leaving it untouched.'
} else {
  if (-not (Have 'firebase.cmd') -and -not (Have 'firebase')) {
    npm.cmd install -g firebase-tools
    Refresh-Path
    $env:Path += ";$(npm.cmd config get prefix)"
  }
  $fb = if (Have 'firebase.cmd') { 'firebase.cmd' } else { 'firebase' }
  $who = Capture $fb @('login:list')
  if ($who -match 'No authorized accounts') { & $fb login }
  $cfgText = Capture $fb @('apps:sdkconfig', 'WEB', '--project', $ProjectId)
  function Pick($key) { if ($cfgText -match "[`"']?${key}[`"']?\s*:\s*[`"']([^`"']+)[`"']") { $Matches[1] } else { throw "Could not read $key from Firebase web config. Output:`n$cfgText" } }
  Write-Host ''
  Write-Host 'App Check debug token: paste it here and press Enter (blank = skip; cloud AI buttons will then fall back to Local rules).'
  Write-Host 'Where to find it: our earlier chat, or Firebase Console > App Check > Apps > RoadGuard web app > Manage debug tokens.'
  $tok = (Read-Host 'Debug token').Trim()
  $lines = @(
    "VITE_FIREBASE_API_KEY=$(Pick 'apiKey')",
    "VITE_FIREBASE_AUTH_DOMAIN=$(Pick 'authDomain')",
    "VITE_FIREBASE_PROJECT_ID=$(Pick 'projectId')",
    "VITE_FIREBASE_STORAGE_BUCKET=$(Pick 'storageBucket')",
    "VITE_FIREBASE_MESSAGING_SENDER_ID=$(Pick 'messagingSenderId')",
    "VITE_FIREBASE_APP_ID=$(Pick 'appId')",
    'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=',
    "VITE_APPCHECK_DEBUG_TOKEN=$tok",
    'VITE_CLOUD_MODEL_NAME=gemini-3.5-flash-lite'
  )
  [IO.File]::WriteAllLines($EnvFile, $lines, (New-Object Text.UTF8Encoding($false)))
  Write-Host 'Wrote web\.env.local (git-ignored; never committed).'
}

# 4) Dependencies -----------------------------------------------------------------------------
Step '4/5 npm install'
Set-Location $WebDir
npm.cmd install
if ($LASTEXITCODE -ne 0) { throw 'npm install failed - copy the red text above and send it to Grok Bot.' }

# 5) Chrome + dev server ----------------------------------------------------------------------
Step '5/5 Starting dashboard'
Write-Host "Opening Chrome at $Url in a few seconds. Leave this window open; Ctrl+C stops the server."
Start-Job -ScriptBlock {
  param($u)
  Start-Sleep -Seconds 6
  $chrome = $null
  foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe') {
    $p = (Get-ItemProperty $k -ErrorAction SilentlyContinue).'(default)'
    if ($p -and (Test-Path $p)) { $chrome = $p; break }
  }
  if ($chrome) { Start-Process $chrome $u } else { Start-Process $u }
} -ArgumentList $Url | Out-Null
npm.cmd run dev -- --host localhost --port 5173 --strictPort
