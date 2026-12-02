# Restarts the HOMEROOM agent (picks up changes to run.cmd or .env).
# Run from an elevated (Administrator) PowerShell:
#   powershell -ExecutionPolicy Bypass -File "C:\Users\abner\GIT\zendri\agent\restart.ps1"
$TaskName = "HOMEROOM Agent"
Stop-ScheduledTask -TaskName $TaskName
# Stopping the task can leave node running; free the port so the new copy can bind it.
Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskName $TaskName
Write-Host "Restarted '$TaskName'."
