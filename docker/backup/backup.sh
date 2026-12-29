#!/bin/bash
# One encrypted copy of the database and the files, in a folder named after its moment.
set -euo pipefail
umask 077
: "${BACKUP_KEY:?}"
stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
work=/data/backups/.unfinished
rm -rf "$work"
mkdir "$work"

lock() { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_KEY; }

# The stored triggers end with a semicolon, which mysql refuses inside a dump, so sed takes it away.
# Nothing is written before it is encrypted.
mysqldump -h "$DB_HOST" -u "$DB_USER" --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
  --triggers --hex-blob "$DB_NAME" |
  LC_ALL=C sed '/^\/\*!50003 CREATE\*\/ .* TRIGGER /s/; \*\/;;$/ *\/;;/' | gzip -1 | lock >"$work/database.sql.gz.enc"
tar -C /data/files -cf - . | lock >"$work/files.tar.enc"

# The seal shows any later change to the two files.
(cd "$work" && sha256sum -- *.enc) >"$work/sums"
openssl dgst -sha256 -mac HMAC -macopt "key:$BACKUP_KEY" <"$work/sums" | sed 's/.*= //' >"$work/seal"

# The folder gets its name last, so a half-made backup never looks finished.
mv "$work" "/data/backups/$stamp"
echo "Backup $stamp: $(du -sh "/data/backups/$stamp" | cut -f1)"

# Keeps the newest ones and removes the rest.
find /data/backups -mindepth 1 -maxdepth 1 -type d -name '20*' | sort -r | tail -n "+$((${KEEP_BACKUPS:-14} + 1))" | while read -r old; do
  rm -rf -- "$old"
done
