#!/bin/sh
# Everything a phase must pass: sh scripts/check.sh <phase>
cd "$(dirname "$0")/.."
run="docker compose run --rm --no-deps -T"
out=$(mktemp -d)
chmod 777 "$out" # The containers write here as user 1000, who may be someone else on this machine
$run api sh -c 'npx tsc --noEmit -p tsconfig.json && npx oxlint --type-aware src test prisma && npx prettier --check src test "prisma/*.ts" "!src/generated/**"' </dev/null >"$out/static" 2>&1 & static=$!
$run -v "$out:/out" -e NO_COLOR=1 api npx vitest run --reporter=default --reporter=json --outputFile.json=/out/api.json </dev/null >"$out/tests" 2>&1 & tests=$!
failed=0
wait $static || { failed=1; grep -v 'npm notice\|Container' "$out/static" | tail -40; }
wait $tests || { failed=1; grep -E 'FAIL|Error:|❯ (src|test)|Expected|Received|^ +[-+] ' "$out/tests" | cut -c1-300 | head -${LINES_SHOWN:-70}; }
if [ "$1" -ge 8 ]; then
  # The screens use the same test database, so they wait for the tests above.
  $run web sh -c 'npx tsc -b && npx oxlint --deny-warnings && npx prettier --check src e2e "*.ts"' </dev/null >"$out/web" 2>&1 || { failed=1; grep -v 'npm notice\|Container' "$out/web" | tail -30; }
  # The tests above leave the database holding half a gigabyte. On a computer with 4 GB, the browser then freezes.
  docker compose --progress quiet restart mysql </dev/null >/dev/null 2>&1; docker compose --progress quiet up -d --wait mysql </dev/null >/dev/null 2>&1
  sh scripts/screens.sh >"$out/screens" 2>&1 || { failed=1; grep -v '^\[' "$out/screens" | cut -c1-300 | tail -${LINES_SHOWN:-70}; }
  more="web/results.json web/results-hospital.json"
fi
node scripts/tables.mjs
if [ "$1" -ge 9 ]; then
  rm -f production.json
  node scripts/production.mjs >"$out/production" 2>&1 || { failed=1; grep -v 'ExperimentalWarning' "$out/production" | cut -c1-600 | tail -60; }
  more="$more production.json"
fi
node scripts/phase.mjs "$1" "$out/api.json" $more || failed=1
[ $failed = 0 ] && echo "phase $1: finished" || echo "phase $1: not finished"
exit $failed
