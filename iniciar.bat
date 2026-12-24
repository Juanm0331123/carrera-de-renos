@echo off
chcp 65001 >nul
title Carrera de renos
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Se abre la pagina para descargarlo: instala la version LTS y vuelve a abrir este archivo.
  start "" https://nodejs.org/es/download
  pause
  exit /b 1
)
echo Deja esta ventana abierta mientras juegan. Para apagar el juego, cierrala.
echo.
node servidor.js --abrir
pause
