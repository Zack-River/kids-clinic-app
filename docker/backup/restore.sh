#!/bin/bash
# Puts a backup back: restore.sh <backup folder name> [database] [files folder]
# Stop the api first. Everything now in that database is replaced.
set -euo pipefail
: "${BACKUP_KEY:?}"
from="/data/backups/${1:?which backup? $(ls /data/backups | tr '\n' ' ')}"
database=${2:-$DB_NAME}
files=${3:-/data/files}
open() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY; }

seal=$(openssl dgst -sha256 -mac HMAC -macopt "key:$BACKUP_KEY" <"$from/sums" | sed 's/.*= //')
[ "$seal" = "$(cat "$from/seal")" ] || { echo "Refused: the key is wrong or the backup was changed" >&2; exit 1; }
(cd "$from" && sha256sum --check --quiet --strict sums) || { echo "Refused: the backup was changed" >&2; exit 1; }

open <"$from/database.sql.gz.enc" | gunzip | mysql -h "$DB_HOST" -u "$DB_USER" "$database"
mkdir -p "$files"
open <"$from/files.tar.enc" | tar -C "$files" -xf -
echo "Restored $1 into $database"
