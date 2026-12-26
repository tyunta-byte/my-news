#!/usr/bin/env bash
# まとめて確認：ダミーデータで2回取得（引き継ぎ確認）→ 画面を開いて操作 → エラーがなければ OK
# 使い方：bash tests/check.sh [スクリーンショット保存先フォルダ]
# 画面テスト（tests/*.js）は互いに独立しているので同時に走らせる（一斉だと重すぎるので、CPU の数＋2本まで）。1つでも NG なら全体も NG。
# 新しいテストは tests/ に .js を置くだけで加わる。Playwright は tests/lib/pw.js から読み込む（画面が落ち着くまで待ってくれる）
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
run() {
  local n; n=$(basename "$1" .js)
  node "$1" http://localhost:8765/ "$2" > "$3/$n.log" 2>&1 || touch "$3/$n.ng"
}
export -f run
# 大きい（＝時間のかかる）テストから順に始めると、全体が早く終わる
ls -S tests/*.js | xargs -P "$(($(nproc) + 2))" -I{} bash -c 'run "$@"' _ {} "${1:-}" "$tmp"
ng=()
for f in tests/*.js; do
  n=$(basename "$f" .js)
  cat "$tmp/$n.log"
  if [ -e "$tmp/$n.ng" ]; then ng+=("$n"); fi
done
if [ ${#ng[@]} -gt 0 ]; then echo "NG: ${ng[*]}"; exit 1; fi
echo "OK: no page errors"
