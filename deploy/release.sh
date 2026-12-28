#!/usr/bin/env bash
set -euo pipefail
cd /opt/concursos
compose=(docker compose --env-file production.env -f compose.production.yml)
"${compose[@]}" config --quiet
"${compose[@]}" build backend
"${compose[@]}" up -d --wait database evolution-postgres evolution-redis
bash deploy/backup.sh
# As migrações históricas pressupõem uma base existente. Bloqueia perdas de dados.
"${compose[@]}" run --rm --no-deps -T backend ./node_modules/.bin/prisma db push --skip-generate
"${compose[@]}" up -d --wait --wait-timeout 240
