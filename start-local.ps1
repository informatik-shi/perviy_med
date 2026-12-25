Set-Location $PSScriptRoot
docker compose -p perviy-med-local up -d --build
if ($LASTEXITCODE -ne 0) { throw "Docker startup failed" }
