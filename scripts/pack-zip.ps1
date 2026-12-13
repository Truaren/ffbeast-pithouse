# Packs the release build into the zip that the app downloads to update
# itself, and that people can use without installing:
#   FFBeast Pit House/ffbeast-pit-house.exe
#   FFBeast Pit House/pedals/...
# Run after `npm run app:build`.
param([string]$Version = (Get-Content "$PSScriptRoot/../package.json" -Raw | ConvertFrom-Json).version)

$ErrorActionPreference = "Stop"
$root = Resolve-Path "$PSScriptRoot/.."
$exe = Join-Path $root "src-tauri/target/release/ffbeast-pit-house.exe"
if (-not (Test-Path $exe)) { throw "No release build at $exe. Run npm run app:build first." }

$stage = Join-Path ([IO.Path]::GetTempPath()) "pithouse-zip-$PID"
$app = Join-Path $stage "FFBeast Pit House"
New-Item -ItemType Directory -Force $app | Out-Null
try {
  Copy-Item $exe $app
  Copy-Item -Recurse (Join-Path $root "pedals") (Join-Path $app "pedals")

  $outDir = Join-Path $root "src-tauri/target/release/bundle/zip"
  New-Item -ItemType Directory -Force $outDir | Out-Null
  # GitHub turns spaces into dots, so the name is the same everywhere.
  $out = Join-Path $outDir "FFBeast.Pit.House.$Version.zip"
  Compress-Archive -Path $app -DestinationPath $out -Force
  Write-Output $out
}
finally {
  Remove-Item -Recurse -Force $stage
}
