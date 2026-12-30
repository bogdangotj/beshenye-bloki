$ErrorActionPreference = 'Continue'
$sdk = 'C:\Android\sdk'
$bt = "$sdk\build-tools\36.0.0"
$platform = "$sdk\platforms\android-36\android.jar"
$src = 'android-app\app\src\main'
$out = 'android-build'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out | Out-Null
New-Item -ItemType Directory -Path "$out\classes" | Out-Null
New-Item -ItemType Directory -Path "$out\dex" | Out-Null

# 1. Compile Java
$javac = 'C:\Program Files\Java\jdk-25.0.5.0.3\bin\javac.exe'
& $javac -source 8 -target 8 -cp $platform -d "$out\classes" "$src\java\com\beshenye\webview\MainActivity.java"
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

# 2. Dex
& "$bt\d8.bat" --lib $platform --output "$out\dex" "$out\classes\com\beshenye\webview\MainActivity.class"
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }
Copy-Item "$out\dex\classes.dex" "$out\classes.dex" -Force

# 3. Package with aapt
& "$bt\aapt.exe" package -f -M "$src\AndroidManifest.xml" -I $platform -F "$out\app.unsigned.apk"
if ($LASTEXITCODE -ne 0) { throw "aapt package failed" }

# add classes.dex
Push-Location $out
& "$bt\aapt.exe" add app.unsigned.apk classes.dex
Pop-Location

# 4. Align
& "$bt\zipalign.exe" -p 4 "$out\app.unsigned.apk" "$out\app.aligned.apk"
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

# 5. Keystore
$ks = "$out\debug.keystore"
if (-not (Test-Path $ks)) {
  $keytool = 'C:\Program Files\Java\jdk-25.0.5.0.3\bin\keytool.exe'
  & $keytool -genkeypair -v -keystore $ks -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" 2>&1 | Out-Null
}

# 6. Sign
& "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:android --key-pass pass:android "$out\app.aligned.apk"
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

Copy-Item "$out\app.aligned.apk" "BeshenyeWebView.apk" -Force
Write-Host "APK built: BeshenyeWebView.apk"