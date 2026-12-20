# Starts a local fork of Ethereum mainnet for HEXTRACE Launch (anvil, port 8547, chain id 31337).
# The fork reads mainnet state through the first RPC in apps/hextrace/engine/.env (HEXTRACE_RPCS). That URL holds the
# owner's key, so this script never prints it (it is visible only in this computer's own process list).
# Chain id 31337 keeps a wallet from mixing the fork up with real mainnet. Priority is BelowNormal (ATURAN-SELF-AUDIT.md).
# Stop: Stop-Process -Name anvil
$envFile = Join-Path $PSScriptRoot "..\..\engine\.env"
$line = Get-Content $envFile | Where-Object { $_ -match '^HEXTRACE_RPCS=' } | Select-Object -First 1
if (-not $line) { Write-Output "No HEXTRACE_RPCS in engine/.env"; exit 1 }
$url = (($line -replace '^HEXTRACE_RPCS=', '') -split ',')[0].Trim().Trim('"')
$log = Join-Path $PSScriptRoot "fork.log"
$p = Start-Process -FilePath "C:\Users\Administrator\.foundry\bin\anvil.exe" -ArgumentList "--fork-url $url --port 8547 --chain-id 31337 --silent" -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
$p.PriorityClass = "BelowNormal"
Write-Output "anvil started (pid $($p.Id)) on http://127.0.0.1:8547, log in scripts/fork.log"


