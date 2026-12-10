# Creates a certificate for https://localhost that only this PC trusts,
# so the app opens without the "connection is not private" warning.
# Windows shows one confirmation box the first time ("Do you want to install this certificate?").

$ErrorActionPreference = 'Stop'
$LauncherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$CertDir = Join-Path $LauncherDir 'certs'
$Pfx = Join-Path $CertDir 'localhost.pfx'
$Cer = Join-Path $CertDir 'localhost.cer'
$ThumbFile = Join-Path $CertDir 'thumbprint.txt'
$Password = ConvertTo-SecureString 'dzmz-streamz-local' -AsPlainText -Force

New-Item -ItemType Directory -Force -Path $CertDir | Out-Null

if ((Test-Path $Pfx) -and (Test-Path $ThumbFile)) {
    $thumb = (Get-Content $ThumbFile -Raw).Trim()
    $trusted = Get-ChildItem Cert:\CurrentUser\Root | Where-Object { $_.Thumbprint -eq $thumb -and $_.NotAfter -gt (Get-Date).AddDays(30) }
    if ($trusted) {
        Write-Host '[ok] Local certificate already set up'
        exit 0
    }
}

Write-Host 'Creating local certificate for https://localhost ...'
$cert = New-SelfSignedCertificate `
    -Subject 'CN=localhost' `
    -FriendlyName 'DZMZ STREAMZ local' `
    -CertStoreLocation 'Cert:\CurrentUser\My' `
    -NotAfter (Get-Date).AddYears(5) `
    -KeyExportPolicy Exportable `
    -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 `
    -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.1', '2.5.29.17={text}DNS=localhost&IPAddress=127.0.0.1')

try {
    Export-PfxCertificate -Cert $cert -FilePath $Pfx -Password $Password -CryptoAlgorithmOption AES256_SHA256 | Out-Null
} catch {
    Export-PfxCertificate -Cert $cert -FilePath $Pfx -Password $Password | Out-Null
}
Export-Certificate -Cert $cert -FilePath $Cer | Out-Null

Write-Host ''
Write-Host 'Windows will now ask if you want to install a certificate for "localhost".'
Write-Host 'Click YES. It is only used by DZMZ STREAMZ on this computer.'
Write-Host ''
try {
    Import-Certificate -FilePath $Cer -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
    Set-Content -Path $ThumbFile -Value $cert.Thumbprint
    Write-Host '[ok] Certificate trusted'
} catch {
    Write-Host '[!] Certificate was not trusted. The app still works, but the browser may show a warning.'
}
