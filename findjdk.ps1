Get-ChildItem 'C:\' -Recurse -Filter 'java.exe' -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match 'jdk-1[789]|jdk1[789]|temurin|adoptium|openjdk|jdk-2[01]' } |
  Select-Object -First 15 FullName |
  Out-File -FilePath 'findjdk.txt' -Encoding utf8
Write-Host "done"