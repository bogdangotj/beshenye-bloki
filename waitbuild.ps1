for ($i=0; $i -lt 60; $i++) {
  if (Test-Path 'C:\Temp\codebuff-process-kyrael\exit.json') {
    Get-Content 'C:\Temp\codebuff-process-kyrael\exit.json'
    break
  }
  Start-Sleep -Seconds 5
}
if (-not (Test-Path 'C:\Temp\codebuff-process-kyrael\exit.json')) { 'still running' }