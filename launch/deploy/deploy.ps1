# HEXTRACE Launch one-time setup on Ethereum mainnet: deploys the vault, the FeeSplitter and the InstantLaunchStrategy
# (Uniswap liquidity-launcher v3.3.0 code, unchanged) through the public CREATE2 deployer, from the keystore
# "hextrace-deployer2". This script never sees a private key.
#
# Signing: if save-password.ps1 stored the keystore password (pw.dpapi, Windows DPAPI, this user only), every
# transaction is signed without a prompt, so the script can run unattended and send the moment gas is cheap. The
# password exists in plain text only in a temp file during each `cast` call; pw.dpapi is deleted at the end.
# Without pw.dpapi, cast asks for the password at each step as before.
#
# Safety (the first deployer wallet was emptied by someone holding its key on 2026-12-18):
# - the keystore must belong to the expected address, and its nonce must only move by our own transactions;
#   any other transaction from the wallet stops the script at once;
# - fixed gas limits about 6% above the gas used in eth_simulateV1 from this wallet (1,442,626 / 1,700,206 / 2,522,822);
# - every transaction is capped at $Cap gwei, sent only when the base fee is at or below $WaitBelow gwei, and only when
#   the balance covers that transaction's full gas reserve;
# - a transaction already waiting in the mempool (-PendingTx) is waited for, never sent twice;
# - contracts that already exist are skipped; the script stops at the first failure.
# Defaults fit a 0.00243 ETH balance (all three succeed at a 0.40 gwei base fee, 0.00228 ETH spent).
# With more ETH:  .\deploy.ps1 -Cap 0.7 -WaitBelow 0.68 -Tip 0.01   (a higher -Tip also replaces the waiting vault tx)
# -Only vault,feeSplitter deploys just those (the fair-launch pair).
param(
  [double]$Cap = 0.42,
  [double]$WaitBelow = 0.40,
  [string[]]$Only = @(),
  [double]$Tip = 0.002,
  # The vault deploy sent on 2026-12-19 at 0.42 gwei, still waiting for a cheaper block when this was written.
  [string]$PendingTx = "0xf4dff6d4881d8563993913273e476c3656c042817258b4be2c74c1b012ef9045"
)
$ErrorActionPreference = "Stop"
$cast = "C:\Users\Administrator\.foundry\bin\cast.exe"
$rpc = "https://ethereum-rpc.publicnode.com"
$deployer = "0x4e59b44847b379578588920cA78FbF26c0B4956C"
$account = "hextrace-deployer2"
$expected = "0x2d66a74b2d1eb69d5A2cEAB92B6Adea2A6C9b998"
$pwFile = Join-Path $PSScriptRoot "pw.dpapi"
$steps = @(
  @{ name = "vault"; address = "0x67C08807cf307ce4ee778d5AABCD25Bf25C666C6"; gas = 1530000 },
  @{ name = "feeSplitter"; address = "0x38b3EAb1Dd9aC3a3089BBC29545F924f33cdd8f1"; gas = 1800000 },
  @{ name = "instant"; address = "0x04368ff2083177b1c429a8FEf36Da5CC18E86955"; gas = 2680000 }
)

# Runs cast with the keystore password from pw.dpapi when there is one (temp file, deleted right after).
function Invoke-Signed([string[]]$castArgs) {
  if (-not (Test-Path $pwFile)) { & $cast @castArgs; return }
  $sec = Get-Content $pwFile | ConvertTo-SecureString
  $tmp = Join-Path $env:TEMP ([IO.Path]::GetRandomFileName())
  try {
    [IO.File]::WriteAllText($tmp, [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)))
    & $cast @castArgs --password-file $tmp
  } finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  }
}
function Code([string]$a) { (& $cast code $a --rpc-url $rpc).Trim() }
function Nonce { [int](& $cast nonce $expected --rpc-url $rpc) }
# "mined", "pending" or "gone" for the transaction that was already sent.
function PendingState {
  if (-not $script:PendingTx) { return "gone" }
  $ErrorActionPreference = "Continue"
  $out = (& $cast tx $script:PendingTx blockNumber --rpc-url $rpc 2>&1 | Out-String).Trim()
  if ($out -match "^\d+$") { return "mined" }
  if ($out -match "not found") { return "gone" }
  return "pending"
}

if (Test-Path $pwFile) { Write-Output "Signing with the saved (encrypted) password; no prompts." } else { Write-Output "No saved password: type the password of $account at each prompt." }
$me = (Invoke-Signed @("wallet", "address", "--account", $account))
if (-not $me -or "$me".Trim() -ne $expected) { Write-Output "Keystore address '$me' is not $expected (wrong password?). Stopping."; exit 1 }
Write-Output "Deployer: $expected"
$nonce = Nonce
Write-Output "Confirmed nonce: $nonce"

try {
  foreach ($s in $steps) {
    if ($Only.Count -gt 0 -and $Only -notcontains $s.name) { Write-Output "$($s.name) left for later (-Only)."; continue }
    if ((Code $s.address) -ne "0x") { Write-Output "$($s.name) already at $($s.address), skipping."; continue }
    while ($true) {
      $now = Nonce
      if ($now -ne $nonce) {
        # The only transaction allowed to move the nonce is the one already sent (the waiting vault deploy).
        if ($now -eq $nonce + 1 -and (PendingState) -eq "mined") { Write-Output "The waiting transaction $PendingTx was mined."; $nonce = $now; $script:PendingTx = "" }
        else { Write-Output "ALERT: the wallet sent a transaction this script did not send (nonce $nonce -> $now). Stopping."; exit 1 }
      }
      if ((Code $s.address) -ne "0x") { break }
      $base = [double](& $cast base-fee --rpc-url $rpc) / 1e9
      $waiting = $s.name -eq "vault" -and $Tip -le 0.002 -and (PendingState) -eq "pending"
      if (-not $waiting -and $base -le $WaitBelow) { break }
      $why = if ($waiting) { "the vault tx sent earlier is still waiting to be mined" } else { "above $WaitBelow" }
      Write-Output ("{0:HH:mm:ss}  base fee {1:N3} gwei, {2}; checking again in 30 s..." -f (Get-Date), $base, $why)
      Start-Sleep -Seconds 30
    }
    if ((Code $s.address) -ne "0x") { Write-Output "$($s.name) deployed at $($s.address) (by the waiting transaction)."; continue }

    $balance = [double](& $cast balance $expected --rpc-url $rpc) / 1e18
    $reserve = $s.gas * $Cap / 1e9
    if ($balance -lt $reserve) { Write-Output ("Balance {0:N6} ETH does not cover the {1:N6} ETH gas reserve for {2}. Stopping." -f $balance, $reserve, $s.name); exit 1 }
    $data = (Get-Content (Join-Path $PSScriptRoot "$($s.name).hex") -Raw).Trim()
    [console]::beep(880, 300)
    Write-Output ("{0:HH:mm:ss}  Deploying {1} to {2} (base fee {3:N3} gwei, cap {4} gwei)..." -f (Get-Date), $s.name, $s.address, $base, $Cap)
    # A higher -Tip on the vault step replaces the waiting transaction (same nonce) instead of adding a second one.
    $sendArgs = @("send", $deployer, $data, "--account", $account, "--rpc-url", $rpc, "--gas-limit", "$($s.gas)", "--gas-price", "$($Cap)gwei", "--priority-gas-price", "$($Tip)gwei", "--nonce", "$nonce", "--timeout", "900")
    $ErrorActionPreference = "Continue"
    Invoke-Signed $sendArgs
    $ErrorActionPreference = "Stop"
    if ((Code $s.address) -eq "0x") { Write-Output "Not on chain yet (send failed, or not mined within 15 min). Run this script again; nothing is sent twice. Stopping."; exit 1 }
    $nonce = Nonce
    Write-Output "$($s.name) deployed at $($s.address)."
  }
  [console]::beep(660, 300); [console]::beep(990, 500)
  Write-Output "Done. Contracts on Ethereum mainnet:"
  foreach ($s in $steps) { Write-Output ("  {0,-12} {1}  {2}" -f $s.name, $s.address, $(if ((Code $s.address) -ne "0x") { "deployed" } else { "not yet" })) }
} finally {
  if (Test-Path $pwFile) { Remove-Item $pwFile -Force; Write-Output "Saved password file deleted." }
}
