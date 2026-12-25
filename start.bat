@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo  PowerBank one-click start (backend :8080 + Vue dev :5173)
echo  Prerequisite: MySQL (3306) and Redis (6379) are running.
echo ============================================================

netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul
if errorlevel 1 (
  echo [1/2] Backend not detected on :8080, starting Spring Boot ...
  start "powerbank-backend" cmd /k "mvn -o -q spring-boot:run -Dspring-boot.run.jvmArguments=-Dfile.encoding=UTF-8"
) else (
  echo [1/2] Backend already running on :8080
)

echo [2/2] Starting Vue dev server at http://localhost:5173 ...
cd /d "%~dp0frontend"
if not exist "node_modules" (
  echo Installing frontend dependencies ^(first run only^) ...
  call npm install
)
call npm run dev -- --open
endlocal
