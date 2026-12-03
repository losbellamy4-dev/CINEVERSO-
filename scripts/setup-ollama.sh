#!/usr/bin/env bash
# CineVerso — instala/arranca Ollama y descarga un modelo adecuado a la RAM del equipo (Linux / macOS).
set -euo pipefail
OLLAMA_URL="${OLLAMA_URL:-http://127.0.0.1:11434}"
OS="$(uname -s)"

echo "== CineVerso · IA local con Ollama =="
if ! command -v ollama >/dev/null 2>&1; then
  case "$OS" in
    Linux)
      echo "Ollama no está instalado. Instalando con el script oficial (https://ollama.com/install.sh)…"
      curl -fsSL https://ollama.com/install.sh | sh ;;
    Darwin)
      if command -v brew >/dev/null 2>&1; then
        echo "Instalando Ollama con Homebrew…"; brew install ollama
      else
        echo "Instala Ollama desde https://ollama.com/download (o instala Homebrew y ejecuta: brew install ollama)."; exit 1
      fi ;;
    *) echo "Sistema no soportado por este script. En Windows usa scripts/setup-ollama.ps1"; exit 1 ;;
  esac
fi

# Arranca el servidor si no responde
if ! curl -fsS --max-time 2 "$OLLAMA_URL/api/tags" >/dev/null 2>&1; then
  echo "Arrancando 'ollama serve' en segundo plano…"
  nohup ollama serve >/tmp/ollama-serve.log 2>&1 &
  for _ in $(seq 1 30); do
    curl -fsS --max-time 2 "$OLLAMA_URL/api/tags" >/dev/null 2>&1 && break
    sleep 1
  done
fi
curl -fsS --max-time 3 "$OLLAMA_URL/api/tags" >/dev/null 2>&1 || { echo "Ollama no responde en $OLLAMA_URL (revisa /tmp/ollama-serve.log)."; exit 1; }

# Memoria total en GB
if [ "$OS" = "Darwin" ]; then
  MEM_GB=$(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 ))
else
  MEM_GB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1024 / 1024 ))
fi
if   [ "$MEM_GB" -lt 8 ];  then MODEL="llama3.2:1b"
elif [ "$MEM_GB" -lt 16 ]; then MODEL="llama3.2:3b"
elif [ "$MEM_GB" -lt 32 ]; then MODEL="qwen2.5:7b"
else MODEL="qwen2.5:14b"; fi
MODEL="${1:-$MODEL}"

echo "RAM detectada: ${MEM_GB} GB → modelo recomendado: $MODEL"
ollama pull "$MODEL"

echo
echo "Listo. Añade estas líneas a server/.env y reinicia el backend:"
echo "OLLAMA_URL=$OLLAMA_URL"
echo "OLLAMA_MODEL=$MODEL"
