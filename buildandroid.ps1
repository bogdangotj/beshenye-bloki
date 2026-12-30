$env:JAVA_HOME = 'C:\Program Files\Java\jdk-25.0.5.0.3'
$env:ANDROID_HOME = 'C:\Android\sdk'
$env:ANDROID_SDK_ROOT = 'C:\Android\sdk'
$gradle = 'C:\GradleCache\wrapper\dists\gradle-9.9.4-bin\*\gradle-9.9.4\bin\gradle.bat'
$g = (Resolve-Path $gradle).Path
Set-Location 'android-app'
& $g assembleDebug --offline -x lint 2>&1 | Tee-Object -FilePath '..\android-build.log'
Write-Host "EXIT:$LASTEXITCODE"