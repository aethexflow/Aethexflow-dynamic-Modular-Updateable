@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
    py -3 aethi_local.py
) else (
    where python >nul 2>nul
    if errorlevel 1 (
        echo Python 3 with Tkinter is required. See README.txt.
        pause
        exit /b 1
    )
    python aethi_local.py
)
if errorlevel 1 pause
