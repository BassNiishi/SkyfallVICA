@echo off
chcp 65001 >nul
title VICA - Central de Despacho

echo ==================================================
echo   VICA // CENTRAL DE DESPACHO - INICIANDO JOGO
echo ==================================================
echo.

cd /d "%~dp0"

REM 1. Procurar Node.js instalado (PATH do sistema ou via fnm)
where node >nul 2>nul
if %errorlevel% neq 0 (
  for /d %%D in ("%APPDATA%\fnm\node-versions\v*") do (
    if exist "%%D\installation\node.exe" (
      set "PATH=%%D\installation;%PATH%"
    )
  )
)

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERRO] Node.js nao encontrado neste computador.
  echo Instale o Node.js LTS em https://nodejs.org/ e tente novamente.
  pause
  exit /b 1
)

REM 2. Instalar pacotes automaticamente na primeira vez
if not exist "node_modules" (
  echo Primeira execucao detectada: instalando arquivos do jogo...
  call npm.cmd install
  if %errorlevel% neq 0 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)

echo.
echo Iniciando servidor local e abrindo o jogo no navegador...
echo (Mantenha esta janela aberta enquanto joga. Feche-a quando terminar.)
echo.

REM 3. Iniciar o servidor local e abrir o navegador automaticamente na porta pronta
call npm.cmd run dev -- --open --port 5173
pause
