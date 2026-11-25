# Creates the Android upload key once. Back up android.keystore and the printed password.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Get-Command keytool -ErrorAction SilentlyContinue)) {
  Write-Error "Install JDK 17, then reopen the terminal so keytool is on PATH."
}

if (Test-Path ".\android.keystore") {
  Write-Host "android.keystore already exists. Not replacing it."
  exit 0
}

$pass = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
@"
storePassword=$pass
keyPassword=$pass
keyAlias=efnan
"@ | Set-Content -Encoding ascii ".\keystore.properties"

& keytool -genkeypair -v `
  -keystore ".\android.keystore" `
  -alias efnan `
  -keyalg RSA -keysize 2048 -validity 10000 `
  -storepass $pass -keypass $pass `
  -dname "CN=Efnan Business, O=Efnan Business, C=ET"

Write-Host ""
Write-Host "Keystore created. Password is in android/keystore.properties (do not commit it)."
Write-Host "SHA-256 fingerprint:"
& keytool -list -v -keystore ".\android.keystore" -alias efnan -storepass $pass |
  Select-String "SHA256:"
Write-Host "Paste that fingerprint into stock-frontend/public/.well-known/assetlinks.json, then deploy the site before bubblewrap build."
