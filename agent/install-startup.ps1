# Registers the HOMEROOM agent as a Windows scheduled task that starts at boot
# (before anyone logs in), runs in the background, and restarts if it crashes.
# Run once from an elevated (Administrator) PowerShell:
#   powershell -ExecutionPolicy Bypass -File agent\install-startup.ps1

$ErrorActionPreference = "Stop"
$TaskName = "HOMEROOM Agent"
$AgentDir = $PSScriptRoot
# run.cmd calls `node` from the system PATH (C:\Program Files\nodejs).
$null = Get-Command node -ErrorAction Stop
$Log = Join-Path $AgentDir "agent.log"

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this from an Administrator PowerShell."
}
if (-not (Test-Path (Join-Path $AgentDir ".env"))) { throw "Missing agent\.env (copy .env.example and fill it in)." }

# run.cmd loops forever (restarts the agent if it exits) and logs to agent.log.
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $AgentDir 'run.cmd')`"" -WorkingDirectory $AgentDir
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Host "Installed and started '$TaskName'. Log: $Log"
Write-Host "Remove with: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
