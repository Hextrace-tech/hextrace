# Step 1: the owner types the private key of 0x2d66…b998 into cast's hidden prompt (nothing is shown or saved in
# plain text), then a new keystore password twice. Step 2: deploy.ps1 waits for cheap gas and deploys.
& "C:\Users\Administrator\.foundry\bin\cast.exe" wallet import hextrace-deployer2 --interactive
if ($LASTEXITCODE -ne 0) { Write-Output "Import did not finish. Nothing was deployed."; exit 1 }
& (Join-Path $PSScriptRoot "deploy.ps1")
