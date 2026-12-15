@echo off
cd /d "%~dp0"
title Mi Biblioteca Personal

where python >nul 2>nul
if %errorlevel%==0 (
    python server.py
    goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
    py server.py
    goto :eof
)

where node >nul 2>nul
if %errorlevel%==0 (
    node server.js
    goto :eof
)

echo No se encontro Python ni Node.js en este equipo.
echo Abriendo en modo navegador directo (usa Exportar/Importar para mover tus datos).
start "" "index.html"
pause
