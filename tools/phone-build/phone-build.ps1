<#
Builds the Android release APK of a git ref in the build worktree and installs it on the phone over adb.
Runs `expo prebuild --clean` only when the app's native fingerprint (tools/phone-build/fingerprint.mjs) differs from the
one the current android/ folder was generated from; otherwise Gradle rebuilds incrementally (minutes, not half an hour).

Usage (PowerShell, from anywhere):
  powershell -File tools\phone-build\phone-build.ps1 [-Ref origin/main] [-Worktree C:\dev\ArabicLearning-build]
                 [-ForcePrebuild] [-NoInstall] [-KeepDaemon] [-SkipChecks] [-NoPublish] [-Arch arm64-v8a]
                 [-Bundle section1|full] [-Store]

-Store builds the Google Play release instead: an Android App Bundle (bundleRelease, every ABI; Play splits it) at
android\app\build\outputs\bundle\release\app-release.aab, with KIFAK_STORE=1 so the app has no "new version" prompt
(Play forbids updating outside Play; apps/mobile/app.config.js). It implies -NoInstall and -NoPublish: upload the .aab in
the Play Console (docs/store/google-play.md). Same signing key as the phone builds.

After Gradle, r8-check.mjs stops the build when R8 removed a class the app loads by name (Google sign-in).
Before Gradle it runs the release gate on the commit it builds (CI is blocked, so nothing else does, audit OPS-01/AUD-07):
`pnpm check` (validate-content, build-content, typecheck, every package's tests) and `node --test tools/tts-eleven` (the
audio gate: no clip outside the ElevenLabs applied lists and the frozen Azure legacy list, ADR 0015 5b). A failure stops
the build before anything is installed. -SkipChecks skips them (only to rebuild a commit that already passed).

versionCode = major*10000 + minor*100 + patch of app.json expo.version (1.9.5 -> 10905). The install is refused when the
phone already has a higher versionCode; the app is never uninstalled (that wipes local progress).
A build of origin/main is then published to the app's update channel (backend/api/src/routes/appRelease.ts): the APK and
android/latest.json go to the R2 bucket kifak-releases with wrangler, and every installed app offers the new version.
-NoPublish skips that. A version lower than the one already published is never published.

What the APK bundles (-Bundle, the APP_BUNDLE scope of tools/build-packs/src/app-bundle.ts; audit D9, PERF-01):
  section1  (default for origin/main) Sections 0-1 (U00-U08) with their audio; every later unit and its audio arrive as
            per-unit packs from the Worker (ADR 0007 4), which every push to main deploys. About 45 MB less audio.
  full      (default for any other ref) every unit and every clip. A branch build has no matching packs on the
            Worker (packs built for an older app are ignored, ADR 0007 4), so it would lose U09 and later.
The gate always runs on the full course (the app's tests assume it); the scope is applied by rebuilding the content
right before Gradle.
Build alone: tests, agents or another Gradle build running at the same time make it several times slower.
#>
param(
  [string]$Ref = 'origin/main',
  [string]$Worktree = 'C:\dev\ArabicLearning-build',
  [string]$Arch = 'arm64-v8a',
  [string]$JavaHome = 'C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot',
  [switch]$ForcePrebuild,
  [switch]$NoInstall,
  [switch]$KeepDaemon,
  [switch]$SkipChecks,
  [switch]$NoPublish,
  [ValidateSet('', 'section1', 'full')][string]$Bundle = '',
  [switch]$Store
)
$ErrorActionPreference = 'Continue'   # native tools write progress to stderr; Run and throw check every failure
# Renamed 2026-10-25 and again 2026-11-11 (com.bentzisla.kifak -> app.kifak, before the first Play upload): the app under
# an old package id stays installed as a separate app. Release builds are signed
# with the Kifak release key when ~/.gradle/gradle.properties has KIFAK_UPLOAD_* (apps/mobile/AUTH-SETUP.md 1a).
$package = 'app.kifak'
$bucket = 'kifak-releases'
$apiOrigin = 'https://arabic-api.arabic-v1.workers.dev'
$clock = [Diagnostics.Stopwatch]::StartNew()
$times = [ordered]@{}
function Step([string]$name, [scriptblock]$body) {
  Write-Host "== $name" -ForegroundColor Cyan
  $t = [Diagnostics.Stopwatch]::StartNew()
  & $body
  $times[$name] = [int]$t.Elapsed.TotalSeconds
}
function Run([string]$exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { throw "$exe $($argv -join ' ') failed with exit code $LASTEXITCODE" }
}

$env:JAVA_HOME = $JavaHome
if ($Store) { $NoInstall = [switch]$true; $NoPublish = [switch]$true }
if (-not $Bundle) { $Bundle = if ($Ref -eq 'origin/main') { 'section1' } else { 'full' } }
# The global pnpm cannot switch to the repo's pinned version here. pnpm-workspace.yaml sets managePackageManagerVersions: false
# (which also reaches nested pnpm calls); the variable covers building an older ref that predates that setting.
$env:npm_config_manage_package_manager_versions = 'false'
$app = Join-Path $Worktree 'apps\mobile'
$android = Join-Path $app 'android'
$fpFile = Join-Path $android '.phone-build-fingerprint'
$lockFile = Join-Path $Worktree 'node_modules\.phone-build-lock-hash'

$freeGb = [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB, 1)
if ($freeGb -lt 6) { Write-Warning "Only $freeGb GB of RAM free: close other builds, test runs and agents, or expect a slow build." }

# One build at a time in the build worktree: two sessions building there at once wipe each other's native output and
# take hours (2026-10-17: 3 h 38 min). The lock names the PID that holds it; a lock left by a dead process is taken over.
$lock = Join-Path $Worktree '.phone-build.lock'
if (Test-Path $lock) {
  $holder = [int](Get-Content $lock -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($holder -and (Get-Process -Id $holder -ErrorAction SilentlyContinue)) {
    throw "Another phone build is running in $Worktree (PID $holder). Wait for it, or stop it, then retry."
  }
}
Set-Content $lock $PID
$global:phoneBuildLock = $lock
Register-EngineEvent PowerShell.Exiting -Action { Remove-Item $global:phoneBuildLock -ErrorAction SilentlyContinue } | Out-Null

Set-Location $Worktree
Step 'checkout' {
  # prebuild rewrites apps/mobile/package.json scripts; that local edit is the only one expected here.
  Run git @('checkout', '--', 'apps/mobile/package.json')
  $dirty = git status --short --untracked-files=no
  if ($dirty) { throw "The build worktree has local changes:`n$dirty" }
  Run git @('fetch', '--quiet', 'origin')
  Run git @('checkout', '--quiet', '--detach', $Ref)
  Write-Host (git log --oneline -1)
}

# The copy of this script that runs may be older than the one in $Ref (C:\dev\ArabicLearning sits on whatever branch it
# was left on): 2026-11-04 every build of 1.10.0 ran a copy without -Bundle and bundled the full course. When the copy
# in the build worktree differs, hand over to it with the same arguments.
$current = Join-Path $Worktree 'tools\phone-build\phone-build.ps1'
if ((Test-Path $current) -and ((Get-FileHash $current).Hash -ne (Get-FileHash $PSCommandPath).Hash)) {
  Write-Warning "This phone-build.ps1 differs from the one in ${Ref}: running $current instead."
  $argv = @()
  foreach ($k in $PSBoundParameters.Keys) {
    $v = $PSBoundParameters[$k]
    if ($v -is [System.Management.Automation.SwitchParameter]) { if ($v.IsPresent) { $argv += "-$k" } }
    else { $argv += "-$k"; $argv += "$v" }
  }
  Remove-Item $lock -ErrorAction SilentlyContinue
  & powershell -NoProfile -File $current @argv
  exit $LASTEXITCODE
}

Step 'install' {
  $lockHash = (Get-FileHash (Join-Path $Worktree 'pnpm-lock.yaml')).Hash
  if ((Test-Path $lockFile) -and ((Get-Content $lockFile) -eq $lockHash)) { Write-Host 'lockfile unchanged: skipped' }
  else { Run pnpm @('install', '--frozen-lockfile'); Set-Content $lockFile $lockHash }
}

if ($SkipChecks) {
  Write-Warning 'Checks skipped (-SkipChecks): this commit goes to the phone untested.'
} else {
  # The gate runs on the full course: the app's tests assume every unit is bundled. Two turbo tasks at a time: the
  # full parallel run times out on this PC (2026-11-04: workerd and vitest timeouts only, no failed assertion).
  Step 'checks' {
    $env:APP_BUNDLE = 'full'
    # And two vitest workers per package instead of one per core: the load that timed out was inside @app/mobile's run.
    $env:VITEST_MAX_WORKERS = '2'
    Run pnpm @('check', '--concurrency=2')
    Run node @('--test', 'tools/tts-eleven')
  }
}
# What the APK bundles: generated/content/app-course.json and app-tts-assets.ts for the -Bundle scope.
Step 'content' {
  $env:APP_BUNDLE = $Bundle
  Push-Location (Join-Path $Worktree 'tools\build-packs')
  try { Run npx @('tsx', 'src/index.ts', '../../content', '../../generated/content') } finally { Pop-Location; Remove-Item Env:APP_BUNDLE }
  Write-Host "APP_BUNDLE=$Bundle"
}

$fingerprint = (node (Join-Path $Worktree 'tools\phone-build\fingerprint.mjs') $app)
if ($LASTEXITCODE -ne 0 -or -not $fingerprint) { throw 'fingerprint failed' }
$previous = if (Test-Path $fpFile) { Get-Content $fpFile } else { '' }
$prebuild = $ForcePrebuild -or -not (Test-Path (Join-Path $android 'app\build.gradle')) -or ($previous -ne $fingerprint)
Write-Host "native fingerprint $fingerprint ($(if ($prebuild) { 'prebuild' } else { 'same as android/: no prebuild' }))"

if ($prebuild) {
  Step 'prebuild' {
    Push-Location $app
    try { Run npx @('expo', 'prebuild', '--platform', 'android', '--clean') } finally { Pop-Location }
    Run git @('checkout', '--', 'apps/mobile/package.json')
    Set-Content $fpFile $fingerprint
  }
}

$version = (Get-Content (Join-Path $app 'app.json') -Raw | ConvertFrom-Json).expo.version
$parts = $version.Split('.') | ForEach-Object { [int]$_ }
if ($parts.Count -ne 3 -or $parts[1] -gt 99 -or $parts[2] -gt 99) { throw "expo.version '$version' does not fit major.minor.patch with minor, patch < 100" }
$versionCode = $parts[0] * 10000 + $parts[1] * 100 + $parts[2]
$gradleFile = Join-Path $android 'app\build.gradle'
$gradle = Get-Content $gradleFile -Raw
$gradle = $gradle -replace 'versionCode \d+', "versionCode $versionCode" -replace 'versionName "[^"]*"', "versionName `"$version`""
[IO.File]::WriteAllText($gradleFile, $gradle)
Write-Host "version $version, versionCode $versionCode"

Step 'gradle' {
  # The JS bundle task only watches apps/mobile, not generated/content (content edits, the -Bundle scope): without this,
  # Gradle calls it UP-TO-DATE and packages the previous build's JS and mp3s (2026-11-04: a section1 build kept the full
  # course's 3498 clips). Deleting its outputs makes it run on every build. Metro writes the clips to
  # generated\res\react\release and adds files there without removing old ones, and the merged resources keep them too:
  # with only the task's own folders deleted, 1.10.2 to 1.10.11 still shipped ~3500 clips (2026-11-06). All of them go.
  foreach ($d in @(
      'generated\assets\createBundleReleaseJsAndAssets', 'generated\res\createBundleReleaseJsAndAssets',
      'generated\assets\react', 'generated\res\react',
      'intermediates\merged-not-compiled-resources\release', 'intermediates\packaged_res\release',
      'intermediates\merged_res\release')) {
    Remove-Item -Recurse -Force (Join-Path $android "app\build\$d") -ErrorAction SilentlyContinue
  }
  Push-Location $android
  try {
    if ($Store) {
      # Read by app.config.js while Gradle embeds the app config: extra.storeBuild turns the update prompt off.
      $env:KIFAK_STORE = '1'
      try { Run '.\gradlew.bat' @('bundleRelease') } finally { Remove-Item Env:KIFAK_STORE -ErrorAction SilentlyContinue }
    } else {
      Run '.\gradlew.bat' @('assembleRelease', "-PreactNativeArchitectures=$Arch")
    }
    # A daemon started by this run holds this script's output pipe open (Windows handle inheritance): a caller that
    # reads the output, such as an agent, would wait for hours. Stopping it also frees ~3 GB of RAM; the build cache
    # in ~/.gradle keeps the next build fast.
    if (-not $KeepDaemon) { & '.\gradlew.bat' --stop | Out-Null }
  } finally { Pop-Location }
}
$apk = if ($Store) { Join-Path $android 'app\build\outputs\bundle\release\app-release.aab' } else { Join-Path $android 'app\build\outputs\apk\release\app-release.apk' }

# R8 cannot see classes loaded by name (Google sign-in's Credential Manager provider): no test runs the release APK, so
# this is the one place that notices R8 removed one, before the APK reaches the phone or the update channel.
Step 'r8-check' {
  Run node @((Join-Path $Worktree 'tools\phone-build\r8-check.mjs'), (Join-Path $android 'app\build\outputs\mapping\release\mapping.txt'))
}

# The APK must hold the clips the content step bundled, not stale ones from an earlier build (2026-11-06).
Step 'clip-check' {
  $assets = Join-Path $Worktree 'generated\content\app-tts-assets.ts'
  $bundled = @(Select-String -Path $assets -Pattern 'require\(' -AllMatches).Count
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($apk)
  try { $inApk = @($zip.Entries | Where-Object { $_.FullName -like '*.mp3' }).Count } finally { $zip.Dispose() }
  Write-Host "clips: $bundled bundled (APP_BUNDLE=$Bundle), $inApk mp3 in the APK, APK $([math]::Round((Get-Item $apk).Length / 1MB, 1)) MB"
  if ($inApk -gt $bundled + 50) { throw "The APK has $inApk mp3 files but the content bundles ${bundled}: stale clips from an earlier build. APK: $apk" }
}

if (-not $NoInstall) {
  Step 'adb' {
    $devices = adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\tdevice$' }
    if (-not $devices) { throw "No phone on adb (it drops off when it locks: re-enable Wireless debugging). APK: $apk" }
    # Wireless debugging can list the same phone twice (two mDNS names); adb then refuses to pick one.
    if (-not $env:ANDROID_SERIAL -and @($devices).Count -gt 1) {
      $env:ANDROID_SERIAL = (@($devices)[0] -split "`t")[0]
      Write-Host "several adb devices, using $env:ANDROID_SERIAL (set ANDROID_SERIAL to choose)"
    }
    $installed = adb shell dumpsys package $package | Select-String 'versionCode=(\d+)' | Select-Object -First 1
    if ($installed -and [int]$installed.Matches[0].Groups[1].Value -gt $versionCode) {
      throw "The phone has versionCode $($installed.Matches[0].Groups[1].Value) > $versionCode; bump expo.version. Never uninstall. APK: $apk"
    }
    Run adb @('install', '-r', $apk)
    adb shell dumpsys package $package | Select-String 'versionName|versionCode' | Select-Object -First 2 | ForEach-Object { Write-Host $_.Line.Trim() }
    adb shell monkey -p $package 1 | Out-Null
  }
}

# Publish only what is on main: a branch build never reaches other learners.
$isMain = (git rev-parse HEAD) -eq (git rev-parse origin/main)
if ($NoPublish) { Write-Host 'publish skipped (-NoPublish)' }
elseif (-not $isMain) { Write-Host "publish skipped: $Ref is not origin/main" }
else {
  Step 'publish' {
    $published = $null
    try { $published = Invoke-RestMethod "$apiOrigin/v1/app/android/latest" -TimeoutSec 20 } catch { }
    if ($published -and [int]$published.versionCode -gt $versionCode) {
      Write-Warning "The update channel already has $($published.version) > $version; not published."
      return
    }
    $file = "kifak-$version.apk"
    $descriptor = [ordered]@{
      version     = $version
      versionCode = $versionCode
      apk         = "/v1/app/android/$file"
      sizeBytes   = (Get-Item $apk).Length
      sha256      = (Get-FileHash $apk -Algorithm SHA256).Hash.ToLower()
      publishedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    }
    $latest = Join-Path $env:TEMP 'kifak-latest.json'
    [IO.File]::WriteAllText($latest, ($descriptor | ConvertTo-Json -Compress))
    Push-Location (Join-Path $Worktree 'backend\api')
    try {
      # The APK first: latest.json must never point at a file that is not there yet.
      Run npx @('wrangler', 'r2', 'object', 'put', "$bucket/android/$file", '--file', $apk, '--content-type', 'application/vnd.android.package-archive', '--remote')
      Run npx @('wrangler', 'r2', 'object', 'put', "$bucket/android/latest.json", '--file', $latest, '--content-type', 'application/json', '--remote')
    } finally { Pop-Location }
    Write-Host "published ${version}: $apiOrigin/download"
  }
}

Write-Host ''
foreach ($k in $times.Keys) { Write-Host ("{0,-12} {1,5} s" -f $k, $times[$k]) }
Write-Host ("{0,-12} {1,5} s   APK: {2}" -f 'total', [int]$clock.Elapsed.TotalSeconds, $apk) -ForegroundColor Green
if (-not $NoInstall) {
  # No test signs in with Google on a real phone, and a refresh token keeps an old session alive for weeks, so a broken
  # sign-in (R8, a client id missing from GOOGLE_CLIENT_IDS) went unseen for 10 days (2026-10-25 to 2026-11-04).
  Write-Host 'Check on the phone: Profile > sign out, then sign in again with Google (the whole chain: Google, the app, the Worker).' -ForegroundColor Yellow
}
Remove-Item $lock -ErrorAction SilentlyContinue
