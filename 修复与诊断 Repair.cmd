@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "PYTHONUTF8=1"
set "LL_UV=%LOCALAPPDATA%\LiuLiangStudio\uv-0.14.0\uv.exe"
if exist "%LL_UV%" goto launch
echo Preparing Python runtime...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $d=Join-Path $env:TEMP ([guid]::NewGuid().ToString()); New-Item -ItemType Directory -Path $d | Out-Null; $z=Join-Path $d 'uv.zip'; Invoke-WebRequest -UseBasicParsing 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-pc-windows-msvc.zip' -OutFile $z; if((Get-FileHash -LiteralPath $z -Algorithm SHA256).Hash -ne '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'){throw 'Checksum mismatch'}; Expand-Archive -LiteralPath $z -DestinationPath $d; New-Item -ItemType Directory -Force -Path (Split-Path $env:LL_UV) | Out-Null; Copy-Item -LiteralPath (Join-Path $d 'uv.exe') -Destination $env:LL_UV; Remove-Item -LiteralPath $d -Recurse -Force"
if errorlevel 1 goto failed
:launch
"%LL_UV%" run --no-project --managed-python --python 3.12 python -X utf8 bootstrap.py --repair
if errorlevel 1 goto failed
popd
exit /b 0
:failed
echo Check the message above, network and disk space. Retry with Repair.
pause
exit /b 1
