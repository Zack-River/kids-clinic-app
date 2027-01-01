#!/bin/sh
# Makes the secrets of this copy once, on its first start. They stay in a volume of their own, and nothing prints them.
set -eu
umask 077
cd /keys
new() { [ -s "$1" ] || { od -An -N"$2" -tx1 /dev/urandom | tr -d ' \n' >"$1.new" && mv "$1.new" "$1"; }; }
new database 24
new root 24
new app 32
new backup 32
new password 8
# The programs that read them do not run as root
chmod 755 .
chmod 444 database root app backup password
