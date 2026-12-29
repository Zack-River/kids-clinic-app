#!/bin/sh
# Writes the SQL between the migrations and the schema file: sh scripts/migration.sh <name>
set -e
cd "$(dirname "$0")/.."
sql=$(docker compose run --rm --no-deps -T api sh -c 'npx prisma format >&2 && npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script' </dev/null 2>/tmp/migration.log) || { cat /tmp/migration.log; exit 1; }
folder="api/prisma/migrations/$(date -u +%Y%m%d%H%M%S)_$1"
mkdir "$folder"
printf '%s\n' "$sql" > "$folder/migration.sql"
echo "$folder/migration.sql"
