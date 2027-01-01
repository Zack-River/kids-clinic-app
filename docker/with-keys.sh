#!/bin/sh
# Hands the secrets in /keys to the program, unless they were given another way.
set -eu
key() { [ ! -r "/keys/$1" ] || cat "/keys/$1"; }
: "${DATABASE_URL:=mysql://clinic:$(key database)@mysql:3306/clinic}"
: "${MYSQL_PWD:=$(key database)}"
: "${APP_KEY:=$(key app)}"
: "${BACKUP_KEY:=$(key backup)}"
: "${DUMMY_PASSWORD:=$(key password)}"
export DATABASE_URL MYSQL_PWD APP_KEY BACKUP_KEY DUMMY_PASSWORD
# Without this, a start file that forgets the command would end as if all were well
[ $# -gt 0 ] || { echo "with-keys.sh: no command was given" >&2; exit 64; }
exec "$@"
