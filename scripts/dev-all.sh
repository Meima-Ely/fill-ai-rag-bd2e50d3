#!/usr/bin/env bash
# Lance tout le projet avec une seule commande (npm run dev) :
#   1. l'agent CrewAI Telegram (s'il est installé dans agent-crewai/)
#   2. l'application web (Vite) sur http://localhost:8080
# Ctrl + C arrête les deux.
set -u
cd "$(dirname "$0")/.."

# Libère le port 8080 si un ancien serveur l'occupe encore
if command -v fuser >/dev/null 2>&1; then fuser -k 8080/tcp >/dev/null 2>&1 || true; fi

AGENT_DIR="agent-crewai"
if [ -x "$AGENT_DIR/.venv/bin/python" ] && [ -f "$AGENT_DIR/.env" ]; then
  # Un seul agent à la fois (sinon Telegram renvoie une erreur "Conflict")
  pkill -f "python main.py" >/dev/null 2>&1 || true
  echo "▶ Démarrage de l'agent CrewAI (Telegram)…"
  (cd "$AGENT_DIR" && exec .venv/bin/python main.py) &
  AGENT_PID=$!
  trap 'echo; echo "■ Arrêt de l agent CrewAI"; kill "$AGENT_PID" 2>/dev/null' EXIT INT TERM
else
  echo "ℹ Agent CrewAI non installé (agent-crewai/.venv ou agent-crewai/.env manquant) : seule l'application web démarre."
fi

echo "▶ Démarrage de l'application web…"
echo "➜ Tableau de bord : http://localhost:8080/dashboard"
npx vite --open /dashboard
