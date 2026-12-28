#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/concursos
set -a
source ./backup.env
set +a
: "${RESTIC_PASSWORD:?}" "${RESTIC_REPOSITORY:?}"
[[ "$RESTIC_REPOSITORY" == s3:https://* ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
compose=(docker compose --env-file production.env -f compose.production.yml)
dump() {
  "${compose[@]}" exec -T "$1" pg_dump -U "$2" -Fc "$2" > "$tmp/$2.dump"
  "${compose[@]}" exec -T "$1" pg_restore -l < "$tmp/$2.dump" >/dev/null
}
dump database concursos
dump evolution-postgres evolution
cd "$tmp"
restic backup --tag concursos concursos.dump evolution.dump
restic forget --tag concursos --group-by tags --keep-last 3 --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
