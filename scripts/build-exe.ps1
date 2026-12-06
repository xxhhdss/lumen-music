$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$iconScript = Join-Path $PSScriptRoot "make-icon.ps1"
$icoPath = Join-Path $root "build\icon.ico"
$csPath = Join-Path $PSScriptRoot "launcher.cs"
$outExe = Join-Path $root "Lumen Music.exe"

if (-not (Test-Path $icoPath)) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File $iconScript
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
  throw "未找到 Windows .NET 编译器: $csc"
}

& $csc /nologo /optimize+ /target:winexe /platform:anycpu `
  /r:System.Windows.Forms.dll `
  /win32icon:"$icoPath" `
  /out:"$outExe" `
  "$csPath"

Write-Host "[build-exe] Built $outExe"
