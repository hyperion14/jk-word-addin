@echo off
rem Starter fuer jk-word-addin.ps1. Aendert keine Systemeinstellung: "Bypass" gilt nur fuer diesen einen Prozess.
setlocal EnableExtensions DisableDelayedExpansion
title OI + Mistral fuer Word
if not exist "%~dp0jk-word-addin.ps1" goto nichtentpackt
if not exist "%~dp0manifest.xml" goto nichtentpackt

"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0jk-word-addin.ps1" -Aktion Installieren
set "RC=%ERRORLEVEL%"
rem 0 = fertig, 2 = das Skript hat den Fehler selbst erklaert. Alles andere: PowerShell hat das Skript nicht ausgefuehrt.
if "%RC%"=="0" goto ende
if "%RC%"=="2" goto ende
echo.
echo FEHLER: Windows hat das Skript nicht ausgefuehrt.
echo Meist verbietet das eine Gruppenrichtlinie der Organisation. Bitte die IT ansprechen
echo oder das Manifest von Hand in Word hochladen, siehe LIESMICH-Windows.txt.
goto ende

:nichtentpackt
echo FEHLER: Es fehlen Dateien neben diesem Programm.
echo Bitte die ZIP-Datei erst entpacken: Rechtsklick auf die ZIP-Datei, "Alle extrahieren".
echo Danach im entpackten Ordner erneut starten.
set "RC=2"

:ende
echo.
echo Zum Schliessen eine Taste druecken.
pause >nul
exit /b %RC%
