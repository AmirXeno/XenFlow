$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$version = (Get-Content -Raw src-tauri/tauri.conf.json | ConvertFrom-Json).version
$release = 'src-tauri/target/release'
$exe = Get-Item "$release/notchflow-personal.exe"
$setup = Get-Item "$release/bundle/nsis/XenFlow_${version}_x64-setup.exe"
if ($exe.VersionInfo.ProductName -ne 'XenFlow' -or $exe.VersionInfo.ProductVersion -ne $version) {
    throw 'Build XenFlow for the current version before packaging.'
}
$dest = 'local-release/assets'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
if (Get-ChildItem -Force $dest) { throw 'Move previous assets out of local-release/assets first.' }
Copy-Item -LiteralPath $setup.FullName -Destination $dest
$portable = "XenFlow-$version-x64-portable.zip"
Compress-Archive -LiteralPath $exe.FullName, 'LICENSE', 'NOTICE.md', 'README.md', 'README.fa.md', 'docs' -DestinationPath "$dest/$portable"
$setup.Name, $portable | ForEach-Object {
    $sha = (Get-FileHash -LiteralPath "$dest/$_" -Algorithm SHA256).Hash.ToLowerInvariant()
    "$sha  $_"
} | Set-Content -Encoding ascii "$dest/SHA256SUMS.txt"
