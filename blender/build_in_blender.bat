@echo off
setlocal EnableDelayedExpansion

REM ===========================================================================
REM Salt Lake City & The Avenues (1847-2026) - Automated Blender 3.6/4.x Build
REM Auto-detects blender.exe and generates:
REM   - blender\slc_avenues_1847_2026.blend
REM   - blender\slc_avenues_3d.glb
REM Forwards optional CLI flags after `--` (e.g. --StaticYear 2026 --pack-photos)
REM ===========================================================================

set "SCRIPT_DIR=%~dp0"
set "JSON_DATA=%SCRIPT_DIR%avenues_scene_data.json"
set "PS_EXTRACT=%SCRIPT_DIR%extract_scene_json.ps1"
set "PY_BUILDER=%SCRIPT_DIR%build_avenues_3d_blender.py"
set "BLENDER_BIN="

echo ===========================================================================
echo  Salt Lake City ^& The Avenues (1847-2026) - Native Blender 3D Pipeline
echo ===========================================================================

REM 1. Ensure avenues_scene_data.json exists (auto-extract from src\geography.js if needed)
if not exist "%JSON_DATA%" (
    echo [INFO] avenues_scene_data.json not found; extracting from src\geography.js ...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%PS_EXTRACT%"
    if errorlevel 1 (
        echo [ERROR] Failed to generate avenues_scene_data.json.
        exit /b 1
    )
)

REM 2. Honor explicit BLENDER_EXE environment override if provided
if defined BLENDER_EXE (
    if exist "%BLENDER_EXE%" (
        set "BLENDER_BIN=%BLENDER_EXE%"
    )
)

REM 3. Check system PATH for blender.exe
if not defined BLENDER_BIN (
    for /f "delims=" %%P in ('where blender.exe 2^>nul') do (
        if not defined BLENDER_BIN set "BLENDER_BIN=%%P"
    )
)

REM 4. Search standard Windows Blender Foundation directories (pick latest version)
if not defined BLENDER_BIN (
    if exist "%ProgramFiles%\Blender Foundation" (
        for /f "delims=" %%D in ('dir /b /ad /o-n "%ProgramFiles%\Blender Foundation\Blender*" 2^>nul') do (
            if not defined BLENDER_BIN (
                if exist "%ProgramFiles%\Blender Foundation\%%D\blender.exe" (
                    set "BLENDER_BIN=%ProgramFiles%\Blender Foundation\%%D\blender.exe"
                )
            )
        )
    )
)

REM 5. Search user-local and Steam install paths
if not defined BLENDER_BIN (
    if exist "%LOCALAPPDATA%\Programs\Blender Foundation" (
        for /f "delims=" %%D in ('dir /b /ad /o-n "%LOCALAPPDATA%\Programs\Blender Foundation\Blender*" 2^>nul') do (
            if not defined BLENDER_BIN (
                if exist "%LOCALAPPDATA%\Programs\Blender Foundation\%%D\blender.exe" (
                    set "BLENDER_BIN=%LOCALAPPDATA%\Programs\Blender Foundation\%%D\blender.exe"
                )
            )
        )
    )
)
if not defined BLENDER_BIN (
    if exist "%ProgramFiles(x86)%\Steam\steamapps\common\Blender\blender.exe" (
        set "BLENDER_BIN=%ProgramFiles(x86)%\Steam\steamapps\common\Blender\blender.exe"
    )
)
if not defined BLENDER_BIN (
    if exist "C:\Users\jessd\.gemini\antigravity\brain\c9ae28ab-e1bb-4691-bf31-686cb8d7aa3d\scratch\blender-5.3.1-windows-x64\blender.exe" (
        set "BLENDER_BIN=C:\Users\jessd\.gemini\antigravity\brain\c9ae28ab-e1bb-4691-bf31-686cb8d7aa3d\scratch\blender-5.3.1-windows-x64\blender.exe"
    )
)

if not defined BLENDER_BIN (
    echo.
    echo [ERROR] Could not locate blender.exe in PATH or standard Windows install folders:
    echo         - C:\Program Files\Blender Foundation\Blender *\blender.exe
    echo         - %%LOCALAPPDATA%%\Programs\Blender Foundation\Blender *\blender.exe
    echo         - Steam common\Blender\blender.exe
    echo.
    echo Install Blender 3.6 LTS or Blender 4.x from https://www.blender.org/download/
    echo or set BLENDER_EXE="C:\path\to\blender.exe" and re-run build_in_blender.bat.
    exit /b 1
)

echo [INFO] Found Blender: "%BLENDER_BIN%"
echo [INFO] Running procedural 3D builder: "%PY_BUILDER%"
echo.

if "%~1"=="" (
    "%BLENDER_BIN%" --background --python "%PY_BUILDER%"
) else (
    "%BLENDER_BIN%" --background --python "%PY_BUILDER%" -- %*
)

set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Blender exited with code %EXIT_CODE%.
    exit /b %EXIT_CODE%
)

echo.
echo [DONE] Outputs ready in "%SCRIPT_DIR%":
if exist "%SCRIPT_DIR%slc_avenues_1847_2026.blend" echo        - slc_avenues_1847_2026.blend
if exist "%SCRIPT_DIR%slc_avenues_3d.glb"       echo        - slc_avenues_3d.glb
exit /b 0
