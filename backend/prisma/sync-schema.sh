#!/bin/sh
set -eu
prisma=./node_modules/.bin/prisma
normalize() {
  "$prisma" db execute --schema prisma/schema.prisma --file prisma/migrations/20261231010000_normalization/migration.sql
}
# Converte os dados legados antes de sincronizar e instala as restrições em bases novas.
normalize
"$prisma" db push --skip-generate
normalize
