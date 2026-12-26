#!/usr/bin/env bash
# まとめて確認：ダミーデータで2回取得（引き継ぎ確認）→ 画面を開いて操作 → エラーがなければ OK
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
python3 tests/fake_run.py "$tmp/run1" > /dev/null
python3 tests/fake_run.py "$tmp/run2" "$tmp/run1" | tail -3
cp docs/index.html docs/sw.js docs/manifest.webmanifest docs/*.png "$tmp/run2/"
(cd "$tmp/run2" && exec python3 -m http.server 8765 > /dev/null 2>&1) &
srv=$!
trap 'kill $srv 2>/dev/null; rm -rf "$tmp"' EXIT
sleep 1
# 互いに独立した画面テストは同時に走らせる（どちらかが NG なら全体も NG）
node tests/below.js http://localhost:8765/ "${1:-}" > "$tmp/below.log" 2>&1 &
below=$!
node tests/history.js http://localhost:8765/ "${1:-}" > "$tmp/history.log" 2>&1 &
history=$!
node tests/keyread.js http://localhost:8765/ "${1:-}" > "$tmp/keyread.log" 2>&1 &
keyread=$!
node tests/savedsort.js http://localhost:8765/ "${1:-}" > "$tmp/savedsort.log" 2>&1 &
savedsort=$!
node tests/menuread.js http://localhost:8765/ "${1:-}" > "$tmp/menuread.log" 2>&1 &
menuread=$!
node tests/menukeys.js http://localhost:8765/ "${1:-}" > "$tmp/menukeys.log" 2>&1 &
menukeys=$!
node tests/unmute.js http://localhost:8765/ "${1:-}" > "$tmp/unmute.log" 2>&1 &
unmute=$!
node tests/searchfocus.js http://localhost:8765/ "${1:-}" > "$tmp/searchfocus.log" 2>&1 &
searchfocus=$!
node tests/unfav.js http://localhost:8765/ "${1:-}" > "$tmp/unfav.log" 2>&1 &
unfav=$!
node tests/keyhelp.js http://localhost:8765/ "${1:-}" > "$tmp/keyhelp.log" 2>&1 &
keyhelp=$!
node tests/enterkey.js http://localhost:8765/ "${1:-}" > "$tmp/enterkey.log" 2>&1 &
enterkey=$!
node tests/pickfocus.js http://localhost:8765/ "${1:-}" > "$tmp/pickfocus.log" 2>&1 &
pickfocus=$!
node tests/rowfocus.js http://localhost:8765/ "${1:-}" > "$tmp/rowfocus.log" 2>&1 &
rowfocus=$!
node tests/morefocus.js http://localhost:8765/ "${1:-}" > "$tmp/morefocus.log" 2>&1 &
morefocus=$!
node tests/relax.js http://localhost:8765/ "${1:-}" > "$tmp/relax.log" 2>&1 &
relax=$!
rc=0
node tests/smoke.js http://localhost:8765/ "${1:-}" || rc=1
wait $below || rc=1
wait $history || rc=1
wait $keyread || rc=1
wait $savedsort || rc=1
wait $menuread || rc=1
wait $menukeys || rc=1
wait $unmute || rc=1
wait $searchfocus || rc=1
wait $unfav || rc=1
wait $keyhelp || rc=1
wait $enterkey || rc=1
wait $pickfocus || rc=1
wait $rowfocus || rc=1
wait $morefocus || rc=1
wait $relax || rc=1
cat "$tmp/below.log" "$tmp/history.log" "$tmp/keyread.log" "$tmp/savedsort.log" "$tmp/menuread.log" "$tmp/menukeys.log" "$tmp/unmute.log" "$tmp/searchfocus.log" "$tmp/unfav.log" "$tmp/keyhelp.log" "$tmp/enterkey.log" "$tmp/pickfocus.log" "$tmp/rowfocus.log" "$tmp/morefocus.log" "$tmp/relax.log"
exit $rc
