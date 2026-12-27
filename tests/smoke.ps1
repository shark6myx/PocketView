# Run after build.ps1. This check never registers a native host or opens a browser.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $manifest = Get-Content -LiteralPath extension\manifest.json -Raw -Encoding UTF8 | ConvertFrom-Json
    $version = $manifest.version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid extension version' }
    $exe = Get-Item -LiteralPath "dist\PocketView-$version.exe"
    if ($exe.VersionInfo.FileVersion -ne "$version.0") { throw 'App and extension versions differ' }
    if ($manifest.host_permissions -or $manifest.content_scripts) { throw 'Unexpected persistent site access' }
    if ($manifest.manifest_version -ne 3) { throw 'Expected an MV3 extension' }

    $compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    New-Item -ItemType Directory -Force -Path 'build' | Out-Null
    & $compiler /nologo /codepage:65001 /out:build\CheckSetup.exe tests\CheckSetup.cs
    if ($LASTEXITCODE -ne 0) { throw 'Could not compile the resource check' }
    & .\build\CheckSetup.exe --resources-only
    if ($LASTEXITCODE -ne 0) { throw 'Embedded files differ from source' }

    & $compiler /nologo /codepage:65001 /out:build\AspectCases.exe native\Aspect.cs tests\AspectCases.cs
    if ($LASTEXITCODE -ne 0) { throw 'Could not compile the geometry tests' }
    & .\build\AspectCases.exe
    if ($LASTEXITCODE -ne 0) { throw 'Geometry tests failed' }

    & $compiler /nologo /codepage:65001 /out:build\FrameCases.exe /r:System.Drawing.dll native\FramePainter.cs tests\FrameCases.cs
    if ($LASTEXITCODE -ne 0) { throw 'Could not compile the preview tests' }
    & .\build\FrameCases.exe
    if ($LASTEXITCODE -ne 0) { throw 'Preview pixels failed' }

    Get-ChildItem -LiteralPath extension,tests -Filter '*.js' -File | ForEach-Object {
        & node --check $_.FullName
        if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax error in $($_.Name)" }
    }
    Write-Output "PASS PocketView $version"
    Get-FileHash -Algorithm SHA256 -LiteralPath $exe.FullName | Format-List Hash,Path
} finally {
    Pop-Location
}
