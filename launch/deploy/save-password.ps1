# Saves the keystore password of hextrace-deployer2 so deploy.ps1 can sign on its own when gas is cheap.
# The password is encrypted with Windows DPAPI: only this Windows user on this computer can decrypt it, and it is
# never written in plain text except a temp file that exists for the few seconds of each signature.
# deploy.ps1 deletes pw.dpapi when it finishes.
$ErrorActionPreference = "Stop"
$cast = "C:\Users\Administrator\.foundry\bin\cast.exe"
$expected = "0x2d66a74b2d1eb69d5A2cEAB92B6Adea2A6C9b998"
$file = Join-Path $PSScriptRoot "pw.dpapi"

$sec = Read-Host "Keystore password of hextrace-deployer2" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$tmp = Join-Path $env:TEMP ([IO.Path]::GetRandomFileName())
try {
  [IO.File]::WriteAllText($tmp, $plain)
  $me = (& $cast wallet address --account hextrace-deployer2 --password-file $tmp)
} finally {
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  $plain = $null
}
if (-not $me -or $me.Trim() -ne $expected) { Write-Output "Wrong password (or wrong keystore). Nothing saved. Run this again."; exit 1 }
ConvertFrom-SecureString $sec | Set-Content $file
Write-Output "Password checked and saved (encrypted) for $expected. Now run deploy.ps1; it signs by itself."
