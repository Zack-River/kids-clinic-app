#!/bin/sh
# Tries the screens in a real browser: sh scripts/screens.sh [playwright options]
# First a small children's clinic, then the same clinic grown into a hospital. ONLY=clinic or ONLY=hospital runs one of them.
cd "$(dirname "$0")/.."
# Compose reads both files, and the services of the second exist only while this runs.
all="docker compose --progress quiet -f compose.yaml -f compose.test.yaml"
rm -f web/results.json web/results-hospital.json
$all rm -sf api-test web-test </dev/null >/dev/null 2>&1
$all up -d --wait --wait-timeout 90 web-test </dev/null || { $all logs --tail 40 api-test web-test; $all rm -sf api-test web-test; exit 1; }
result=0
if [ "$ONLY" != hospital ]; then
  $all run --rm --no-deps -T -e GALLERY screens npx playwright test "$@" </dev/null || result=1
fi
if [ "$ONLY" != clinic ]; then
  $all exec -T api-test npm run dummy -- --hospital </dev/null >/dev/null &&
    $all run --rm --no-deps -T -e HOSPITAL=1 -e GALLERY screens npx playwright test "$@" </dev/null || result=1
fi
[ $result = 0 ] || $all logs --no-color api-test | grep -v 'LOG' | tail -20
[ -n "$KEEP" ] || $all rm -sf api-test web-test
exit $result
