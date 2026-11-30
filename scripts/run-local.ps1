# RoadGuard Hybrid - local dashboard launcher for Windows PowerShell 5.1+.
# Before the first run, copy web\.env.example to web\.env.local and fill in the
# VITE_FIREBASE_* values from Firebase Console > Project settings > Your apps > Web.
# Existing web\.env.local is left untouched (values are never printed).
#
# Run:
#   irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/run-local.ps1 | iex
#
# Node check-first -> latest code -> confirm web\.env.local (or build it from a repo .env /
# environment variables; optional App Check debug token at the prompt) -> npm install ->
# opens Chrome at http://localhost:5173 -> npm run dev. Press Ctrl+C in this window to stop.
$ErrorActionPreference = 'Stop'
$ProjectId = 'roadguard-hybrid'
$RepoZip   = 'https://github.com/whatsgooglyKP/roadguard-hybrid/archive/refs/heads/main.zip'
$RepoDir   = Join-Path $env:USERPROFILE 'roadguard-hybrid'
$Url       = 'http://localhost:5173'

# Required Firebase web config. These used to be hardcoded in this script; they
# now come from a local .env file or from environment variables so they are never
# stored in the repo. Optional keys (model name, reCAPTCHA, App Check debug token)
# are loaded the same way when present.
$RequiredEnvKeys = @(
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID'
)

# Load KEY=value pairs from a local .env file. Existing keys in $into are left
# alone, so environment variables (loaded first) always win. Values are never printed.
function Import-DotEnv([string]$path, [hashtable]$into) {
  if (-not (Test-Path $path)) { return }
  foreach ($raw in [IO.File]::ReadAllLines($path)) {
    $line = $raw.Trim()
    if ($line -eq '' -or $line.StartsWith('#')) { continue }
    $eq = $line.IndexOf('=')
    if ($eq -lt 1) { continue }
    $k = $line.Substring(0, $eq).Trim()
    $v = $line.Substring($eq + 1).Trim()
    if ($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))) {
      $v = $v.Substring(1, $v.Length - 2)
    }
    if ($k -and -not $into.ContainsKey($k)) { $into[$k] = $v }
  }
}

# Read Firebase web config from the environment, then from the first .env files
# that define each key. Throws a clear setup message if a required value is missing.
# Never logs or prints secret values.
function Get-FirebaseWebConfig {
  param([string[]]$SearchPaths)
  $allKeys = $RequiredEnvKeys + @('VITE_CLOUD_MODEL_NAME', 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY', 'VITE_APPCHECK_DEBUG_TOKEN')
  $cfg = @{}
  foreach ($k in $allKeys) {
    $ev = [Environment]::GetEnvironmentVariable($k)
    if (-not $ev) { $ev = [Environment]::GetEnvironmentVariable($k, 'User') }
    if ($ev) { $cfg[$k] = $ev }
  }
  foreach ($p in $SearchPaths) { Import-DotEnv $p $cfg }
  $missing = @($RequiredEnvKeys | Where-Object { -not $cfg[$_] })
  if ($missing.Count -gt 0) {
    throw @"
Missing Firebase web config: $($missing -join ', ').

Copy web\.env.example to web\.env.local and fill in the values from:
  Firebase Console > Project settings > General > Your apps > Web app > SDK setup and configuration.

These values are no longer hardcoded in the repo. They are also picked up from
environment variables, or from web\.env, web\.env.local, web\.env.production.local,
or a .env file at the repo root.
"@
  }
  return $cfg
}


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

# 3) web\.env.local - reuse if present; otherwise build from env / other .env files ------------
Step '3/5 web\.env.local'
if (Test-Path $EnvFile) {
  Write-Host 'web\.env.local already exists - leaving it untouched.'
  # Verify required keys are present. Values are never printed.
  [void](Get-FirebaseWebConfig -SearchPaths @($EnvFile))
} else {
  $cfg = Get-FirebaseWebConfig -SearchPaths @(
    (Join-Path $WebDir '.env'),
    (Join-Path $RepoDir '.env')
  )
  Write-Host ''
  Write-Host 'App Check debug token: paste it here and press Enter (blank = skip; cloud AI buttons will then fall back to Local rules).'
  Write-Host 'Where to find it: our earlier chat, or Firebase Console > App Check > Apps > RoadGuard web app > Manage debug tokens.'
  $tok = (Read-Host 'Debug token').Trim()
  $model = $cfg['VITE_CLOUD_MODEL_NAME']
  if (-not $model) { $model = 'gemini-3.5-flash-lite' }
  $recaptcha = $cfg['VITE_RECAPTCHA_ENTERPRISE_SITE_KEY']
  if (-not $recaptcha) { $recaptcha = '' }
  $lines = @(
    "VITE_FIREBASE_API_KEY=$($cfg['VITE_FIREBASE_API_KEY'])",
    "VITE_FIREBASE_AUTH_DOMAIN=$($cfg['VITE_FIREBASE_AUTH_DOMAIN'])",
    "VITE_FIREBASE_PROJECT_ID=$($cfg['VITE_FIREBASE_PROJECT_ID'])",
    "VITE_FIREBASE_STORAGE_BUCKET=$($cfg['VITE_FIREBASE_STORAGE_BUCKET'])",
    "VITE_FIREBASE_MESSAGING_SENDER_ID=$($cfg['VITE_FIREBASE_MESSAGING_SENDER_ID'])",
    "VITE_FIREBASE_APP_ID=$($cfg['VITE_FIREBASE_APP_ID'])",
    "VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=$recaptcha",
    "VITE_APPCHECK_DEBUG_TOKEN=$tok",
    "VITE_CLOUD_MODEL_NAME=$model"
  )
  [IO.File]::WriteAllLines($EnvFile, $lines, (New-Object Text.UTF8Encoding($false)))
  Write-Host 'Wrote web\.env.local (git-ignored; never committed). Values were not printed.'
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
