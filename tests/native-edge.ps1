param([string]$TestScript = 'tests\edge.js')
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$testName = 'local.pocketview.test_' + [guid]::NewGuid().ToString('N')
$hostKey = "HKCU:\SOFTWARE\Microsoft\Edge\NativeMessagingHosts\$testName"
$oldHost = $env:PV_TEST_HOST
$oldHeaded = $env:HEADED
$created = $false
try {
    if (Test-Path $hostKey) { throw 'Existing registration found. This test will not change it.' }
    $hostFile = Join-Path $PWD 'build\test-host.json'
    $exePath = (Resolve-Path .\dist\PocketView-0.4.2.exe).Path
    $spec = @{
        name=$testName
        description='PocketView integration test'
        path=$exePath
        type='stdio'
        allowed_origins=@('chrome-extension://ekjiepakccoakbbhmgngpjnfdkjahgjf/')
    } | ConvertTo-Json
    [System.IO.File]::WriteAllText($hostFile, $spec, [System.Text.UTF8Encoding]::new($false))
    New-Item -Path $hostKey -Value $hostFile | Out-Null
    $created = $true
    $env:HEADED = 'yes'
    $env:PV_TEST_HOST = $testName
    node $TestScript @args
    if ($LASTEXITCODE -ne 0) { throw 'Edge test failed' }
} finally {
    if ($created -and (Get-Item -LiteralPath $hostKey).GetValue('') -eq $hostFile) {
        Remove-Item -LiteralPath $hostKey
    }
    $env:PV_TEST_HOST = $oldHost
    $env:HEADED = $oldHeaded
    Pop-Location
}
