#!/bin/sh
# En mode démonstration, les comptes et achats fictifs sont (re)créés au démarrage (idempotent).
set -e
if [ "$APP_MODE" = "demo" ]; then
  node --disable-warning=ExperimentalWarning scripts/seed-demo.ts
fi
exec node --disable-warning=ExperimentalWarning server/main.ts
