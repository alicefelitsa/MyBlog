param([string]$Target = 'windows')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:GOOS=$Target
$env:GOARCH='amd64'
$env:CGO_ENABLED='0'
if (!(Test-Path web/node_modules)) {
 npm.cmd --prefix web ci --legacy-peer-deps
 if ($LASTEXITCODE) { throw 'npm ci failed' }
}
npm.cmd --prefix web run build
if ($LASTEXITCODE) { throw 'vite failed' }
$out=if ($Target -eq 'windows') {'momo.exe'} else {'momo'}
go build -ldflags='-s -w' -o $out .
if ($LASTEXITCODE) { throw 'go build failed' }
