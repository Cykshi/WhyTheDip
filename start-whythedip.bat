@echo off
title WhyTheDip Launcher
start "WhyTheDip Backend" /D "%~dp0backend" cmd /k ".venv\Scripts\uvicorn.exe main:app --reload --port 8000"
start "WhyTheDip Frontend" /D "%~dp0frontend" cmd /k "npm run dev"
timeout /t 3 /nobreak >nul
start http://127.0.0.1:5173
