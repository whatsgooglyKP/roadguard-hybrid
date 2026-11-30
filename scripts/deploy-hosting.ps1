# RoadGuard Hybrid - hosting deploy for Windows PowerShell 5.1+.
# Before the first run, copy web\.env.example to web\.env.local and fill in the
# VITE_FIREBASE_* values from Firebase Console > Project settings > Your apps > Web.
# Existing web\.env.local or web\.env.production.local is reused (values are never printed).
#
# Run:
#   irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/deploy-hosting.ps1 | iex
#
# What it does: (1) Node check-first, (2) Firebase CLI, (3) latest repo code, (4) firebase login if needed,
# (5) writes a git-ignored production env file from your local .env / environment (no secrets in the repo),
# (6) builds WITHOUT any App Check debug token, (7) deploys Hosting + Firestore rules/indexes
# (all free Spark features), (8) verifies the URL.
# It never enables billing and never touches Remote Config.
$ErrorActionPreference = 'Stop'
$ProjectId = 'roadguard-hybrid'
$RepoZip   = 'https://github.com/whatsgooglyKP/roadguard-hybrid/archive/refs/heads/main.zip'
$RepoDir   = Join-Path $env:USERPROFILE 'roadguard-hybrid'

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

function Get-EnvSearchPaths([string]$repoDir, [string]$webDir) {
  return @(
    (Join-Path $webDir '.env.production.local'),
    (Join-Path $webDir '.env.local'),
    (Join-Path $webDir '.env'),
    (Join-Path $repoDir '.env')
  )
}

function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u"
}
function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
# PS 5.1 turns redirected native stderr into terminating errors under 'Stop'; capture output safely.
function Capture([string]$exe, [string[]]$exeArgs) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { return (& $exe @exeArgs 2>&1 | Out-String) } finally { $ErrorActionPreference = $old }
}
function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }

# 1) Node: check first, install only if missing -----------------------------------------------
Step '1/8 Node.js'
$nodeOk = $false
if (Have 'node') { try { $v = & node -v; if ($v -match '^v\d+') { $nodeOk = $true; Write-Host "Node $v found - skipping install." } } catch {} }
if (-not $nodeOk) {
  Write-Host 'Node not found - installing Node.js LTS with winget...'
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
  Refresh-Path
  if (-not (Have 'node')) { throw 'Node installed but not on PATH yet. Close this window, open a NEW PowerShell, and run the same command again.' }
  Write-Host "Node $(& node -v) installed."
}

# 2) Firebase CLI -----------------------------------------------------------------------------
Step '2/8 Firebase CLI'
if (-not (Have 'firebase.cmd') -and -not (Have 'firebase')) {
  npm.cmd install -g firebase-tools
  Refresh-Path
  $env:Path += ";$(npm.cmd config get prefix)"
}
$fb = if (Have 'firebase.cmd') { 'firebase.cmd' } else { 'firebase' }
Write-Host "Firebase CLI $(& $fb --version)"

# 3) Latest repo code -------------------------------------------------------------------------
Step '3/8 Repo'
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
$WebDir = Join-Path $RepoDir 'web'

# 4) Login (opens browser only if needed) -----------------------------------------------------
Step '4/8 Firebase login'
$who = Capture $fb @('login:list')
if ($who -match 'No authorized accounts') { & $fb login } else { Write-Host 'Already logged in.' }
$projs = Capture $fb @('projects:list')
if ($projs -notmatch 'roadguard-hybrid') {
  Write-Host 'This Firebase login cannot see project roadguard-hybrid. Re-signing in - pick the Google account that owns the project.' -ForegroundColor Yellow
  & $fb login --reauth
  $projs = Capture $fb @('projects:list')
  if ($projs -notmatch 'roadguard-hybrid') { throw 'Still no access to roadguard-hybrid. Run: firebase logout   then rerun this line and sign in with the account that created the project.' }
}
Write-Host 'Firebase account can access roadguard-hybrid.' -ForegroundColor Green

# 5) Public web config -> git-ignored env file (from local .env / environment, never hardcoded)
Step '5/8 Web config'
$cfg = Get-FirebaseWebConfig -SearchPaths (Get-EnvSearchPaths $RepoDir $WebDir)
$model = $cfg['VITE_CLOUD_MODEL_NAME']
if (-not $model) { $model = 'gemini-3.5-flash-lite' }
$recaptcha = $cfg['VITE_RECAPTCHA_ENTERPRISE_SITE_KEY']
if (-not $recaptcha) { $recaptcha = '' }
# Production builds must not include an App Check debug token.
$envLines = @(
  "VITE_FIREBASE_API_KEY=$($cfg['VITE_FIREBASE_API_KEY'])",
  "VITE_FIREBASE_AUTH_DOMAIN=$($cfg['VITE_FIREBASE_AUTH_DOMAIN'])",
  "VITE_FIREBASE_PROJECT_ID=$($cfg['VITE_FIREBASE_PROJECT_ID'])",
  "VITE_FIREBASE_STORAGE_BUCKET=$($cfg['VITE_FIREBASE_STORAGE_BUCKET'])",
  "VITE_FIREBASE_MESSAGING_SENDER_ID=$($cfg['VITE_FIREBASE_MESSAGING_SENDER_ID'])",
  "VITE_FIREBASE_APP_ID=$($cfg['VITE_FIREBASE_APP_ID'])",
  "VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=$recaptcha",
  "VITE_CLOUD_MODEL_NAME=$model",
  'VITE_APPCHECK_DEBUG_TOKEN='
)
# .env.production.local is git-ignored (*.local) and only used by `vite build`.
[IO.File]::WriteAllLines((Join-Path $WebDir '.env.production.local'), $envLines, (New-Object Text.UTF8Encoding($false)))
Write-Host 'Wrote web\.env.production.local from local env (NO debug token). Values were not printed.'

# 6-7) Build (via firebase.json predeploy) + deploy -------------------------------------------
Step '6/8 Build + 7/8 Deploy (Hosting + Firestore rules/indexes)'
$env:VITE_APPCHECK_DEBUG_TOKEN = ''
& $fb deploy --only 'hosting,firestore:rules,firestore:indexes' --project $ProjectId
if ($LASTEXITCODE -ne 0) { throw 'firebase deploy failed - copy the red text above and send it to Grok Bot.' }

# 8) Verify -----------------------------------------------------------------------------------
Step '8/8 Verify'
$r = Invoke-WebRequest 'https://roadguard-hybrid.web.app/' -UseBasicParsing
Write-Host "https://roadguard-hybrid.web.app/ -> HTTP $($r.StatusCode)" -ForegroundColor Green
Write-Host 'Done. Note: hosted Cloud AI buttons show "Local rules" until a reCAPTCHA Enterprise key is added (App Check).'
