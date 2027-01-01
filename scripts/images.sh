#!/bin/sh
# Builds the four images. With "push" it also uploads them and the start file: sh scripts/images.sh [push]
set -eu
cd "$(dirname "$0")/.."
VERSION=1.0.0
name() { echo "zackriver/kids-clinic-$1"; }
for part in api tables web backup; do
  target=$part
  [ $part = tables ] && target=migrate
  docker build -f docker/production.Dockerfile --target $target -t "$(name $part):$VERSION" -t "$(name $part):latest" .
done
[ "${1:-}" = push ] || exit 0
for part in api tables web backup; do for tag in $VERSION latest; do docker push "$(name $part):$tag"; done; done
for tag in $VERSION latest; do docker compose -f compose.run.yaml publish -y --with-env "zackriver/kids-clinic:$tag"; done
