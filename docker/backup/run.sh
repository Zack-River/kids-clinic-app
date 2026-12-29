#!/bin/bash
# Makes a backup once a day. After a restart it looks at the last one, so no day is skipped.
set -u
while true; do
  last=$(find /data/backups -mindepth 1 -maxdepth 1 -type d -name '20*' -mmin -1380 | head -1)
  [ -n "$last" ] || /backup/backup.sh || echo "The backup failed" >&2
  sleep 600 &
  wait $!
done
