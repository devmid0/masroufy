@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

title مصروفي — تشغيل التطبيق

where node >nul 2>nul
if errorlevel 1 (
  echo [خطأ] لم يتم العثور على Node.js على هذا الجهاز.
  echo برجاء تثبيت Node.js من https://nodejs.org ثم إعادة المحاولة.
  pause
  exit /b 1
)

set "PORT=4100"
set "HEALTH_URL=http://127.0.0.1:4100/api/health"
set "APP_URL=http://localhost:4100"

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%HEALTH_URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo جاري تشغيل سيرفر مصروفي على المنفذ %PORT%...
  start "Masroufy Server" /min cmd /c "node server.js"
  set /a TRIES=0
  :wait_loop
  set /a TRIES+=1
  powershell -NoProfile -Command "Start-Sleep -Milliseconds 400; try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%HEALTH_URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
  if not errorlevel 1 goto open_app
  if !TRIES! GEQ 20 (
    echo [تنبيه] تعذر التحقق من جاهزية السيرفر خلال الوقت المتوقع، جاري محاولة الفتح...
    goto open_app
  )
  goto wait_loop
)

:open_app
echo جاري فتح تطبيق مصروفي...
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=%APP_URL%
  exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app=%APP_URL%
  exit /b 0
)
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=%APP_URL%
  exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=%APP_URL%
  exit /b 0
)

start "" "%APP_URL%"
exit /b 0
