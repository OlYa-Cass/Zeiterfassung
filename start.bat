@echo off
rem Local server for Zeiterfassung: http://localhost:8092/  (double-click to start)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
