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
node tests/smoke.js http://localhost:8765/ "${1:-}"
