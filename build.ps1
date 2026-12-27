$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    New-Item -ItemType Directory -Force -Path 'build','dist' | Out-Null
    & $compiler /nologo /target:exe /out:build\Icons.exe /r:System.Drawing.dll native\Icons.cs
    if ($LASTEXITCODE -ne 0) { throw 'Icon build failed' }
    & .\build\Icons.exe
    if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed' }
    $assets = Get-ChildItem -File -Path .\extension | Where-Object Extension -In '.png','.js','.json' |
        ForEach-Object { '/resource:' + $_.FullName + ',' + $_.Name }
    & $compiler /nologo /codepage:65001 /target:winexe /platform:anycpu /optimize+ /out:dist\PocketView-0.4.2.exe /win32icon:build\PocketView.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll @assets native\Program.cs native\Bridge.cs native\PhoneWindow.cs native\Aspect.cs native\FloatBall.cs native\FrameClock.cs native\FramePainter.cs native\PreviewFrames.cs native\Transition.cs
    if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
    Get-Item .\dist\PocketView-0.4.2.exe | Select-Object FullName,Length,LastWriteTime
} finally { Pop-Location }
