#!/usr/bin/env bash
# Enciende la carrera si está apagada y abre la pantalla del host.
cd "$(dirname "$(readlink -f "$0")")" || exit 1

# Sin systemd (Mac y algunos Linux) el servidor queda en esta ventana.
if ! command -v systemd-run >/dev/null || ! systemctl --user show-environment >/dev/null 2>&1; then
  exec node servidor.js --abrir
fi

# Ajustes propios de este PC, si los hay.
[ -f red.local.sh ] && . ./red.local.sh
RENOS_PUERTO=${RENOS_PUERTO:-2414}

if ! systemctl --user is-active --quiet carrera-de-renos; then
  systemctl --user reset-failed carrera-de-renos 2>/dev/null
  systemd-run --user --quiet --unit=carrera-de-renos --property=Restart=on-failure --setenv=RENOS_PUERTO="$RENOS_PUERTO" ${RENOS_URL:+--setenv=RENOS_URL="$RENOS_URL"} --working-directory="$PWD" "$(command -v node)" servidor.js
  for _ in {1..40}; do
    curl -fs -o /dev/null "http://localhost:$RENOS_PUERTO/" && break
    sleep 0.1
  done
fi
[ "$1" = "--sin-abrir" ] || xdg-open "http://localhost:$RENOS_PUERTO/host"
