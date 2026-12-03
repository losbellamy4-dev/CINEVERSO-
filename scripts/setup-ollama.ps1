# CineVerso — instala Ollama en Windows y descarga un modelo adecuado a la RAM.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\setup-ollama.ps1 [modelo]
param([string]$Model = "")
$ErrorActionPreference = "Stop"
$OllamaUrl = if ($env:OLLAMA_URL) { $env:OLLAMA_URL } else { "http://127.0.0.1:11434" }
Write-Host "== CineVerso · IA local con Ollama =="

if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Instalando Ollama con winget..."
    winget install --id Ollama.Ollama -e --accept-source-agreements --accept-package-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
  } else {
    Write-Host "winget no está disponible. Descarga Ollama desde https://ollama.com/download/windows"; exit 1
  }
}

function Test-Ollama { try { Invoke-RestMethod -Uri "$OllamaUrl/api/tags" -TimeoutSec 2 | Out-Null; return $true } catch { return $false } }
if (-not (Test-Ollama)) {
  Write-Host "Arrancando 'ollama serve'..."
  Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
  for ($i = 0; $i -lt 30 -and -not (Test-Ollama); $i++) { Start-Sleep -Seconds 1 }
}
if (-not (Test-Ollama)) { Write-Host "Ollama no responde en $OllamaUrl"; exit 1 }

$memGB = [math]::Floor((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if (-not $Model) {
  if ($memGB -lt 8) { $Model = "llama3.2:1b" }
  elseif ($memGB -lt 16) { $Model = "llama3.2:3b" }
  elseif ($memGB -lt 32) { $Model = "qwen2.5:7b" }
  else { $Model = "qwen2.5:14b" }
}
Write-Host "RAM detectada: $memGB GB -> modelo recomendado: $Model"
ollama pull $Model

Write-Host ""
Write-Host "Listo. Añade estas líneas a server\.env y reinicia el backend:"
Write-Host "OLLAMA_URL=$OllamaUrl"
Write-Host "OLLAMA_MODEL=$Model"
