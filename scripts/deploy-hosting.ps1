# RoadGuard Hybrid - one-shot, zero-edit hosting deploy for Windows PowerShell 5.1+.
# Run (copy/paste, nothing to edit):
#   irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/deploy-hosting.ps1 | iex
#
# What it does: (1) Node check-first, (2) Firebase CLI, (3) latest repo code, (4) firebase login if needed,
# (5) pulls the PUBLIC web config from Firebase into a git-ignored env file, (6) builds WITHOUT any App Check
# debug token, (7) deploys Hosting + Firestore rules/indexes (all free Spark features), (8) verifies the URL.
# It never enables billing and never touches Remote Config.
$ErrorActionPreference = 'Stop'
$ProjectId = 'roadguard-hybrid'
$RepoZip   = 'https://github.com/whatsgooglyKP/roadguard-hybrid/archive/refs/heads/main.zip'
$RepoDir   = Join-Path $env:USERPROFILE 'roadguard-hybrid'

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

# 5) Public web config -> git-ignored env file ------------------------------------------------
Step '5/8 Web config'
# Public Firebase web config (safe to ship; it's in every web bundle anyway).
$envLines = @(
  "VITE_FIREBASE_API_KEY=AIzaSyAeZeO13VH17xDtPHT_AG2EU5KPD_DFXWU",
  "VITE_FIREBASE_AUTH_DOMAIN=roadguard-hybrid.firebaseapp.com",
  "VITE_FIREBASE_PROJECT_ID=roadguard-hybrid",
  "VITE_FIREBASE_STORAGE_BUCKET=roadguard-hybrid.firebasestorage.app",
  "VITE_FIREBASE_MESSAGING_SENDER_ID=462711987518",
  "VITE_FIREBASE_APP_ID=1:462711987518:web:a5e027f300503f2827606f",
  "VITE_CLOUD_MODEL_NAME=gemini-3.5-flash-lite",
  'VITE_APPCHECK_DEBUG_TOKEN='
)
# .env.production.local is git-ignored (*.local) and only used by `vite build`.
[IO.File]::WriteAllLines((Join-Path $RepoDir 'web\.env.production.local'), $envLines, (New-Object Text.UTF8Encoding($false)))
Write-Host 'Wrote web\.env.production.local (public web config only; NO debug token).'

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
