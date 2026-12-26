#!/usr/bin/env bash
# まとめて確認：ダミーデータで2回取得（引き継ぎ確認）→ 画面を開いて操作 → エラーがなければ OK
# 使い方：bash tests/check.sh [スクリーンショット保存先フォルダ]
# 画面テスト（tests/*.js）は互いに独立しているので全部を同時に走らせる。1つでも NG なら全体も NG。
# 新しいテストは tests/ に .js を置くだけで加わる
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
names=(); pids=()
for f in tests/*.js; do
  n=$(basename "$f" .js)
  node "$f" http://localhost:8765/ "${1:-}" > "$tmp/$n.log" 2>&1 &
  names+=("$n"); pids+=($!)
done
ng=()
for i in "${!pids[@]}"; do
  wait "${pids[$i]}" || ng+=("${names[$i]}")
  cat "$tmp/${names[$i]}.log"
done
if [ ${#ng[@]} -gt 0 ]; then echo "NG: ${ng[*]}"; exit 1; fi
echo "OK: no page errors"
