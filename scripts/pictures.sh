#!/bin/sh
# Photographs every page of the invented clinic and hospital, then writes docs/SCREENS.md: sh scripts/pictures.sh
cd "$(dirname "$0")/.."
GALLERY=1 sh scripts/screens.sh "$@" && docker compose run --rm --no-deps -T -v "$PWD:/repo" -w /repo web node scripts/gallery.mjs
