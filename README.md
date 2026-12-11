# My News — 自分好みのニュースサイト

GitHub Actions が毎時 Google ニュースから記事を集め、GitHub Pages で公開します（無料）。

## 公開手順（初回のみ・5分）
1. GitHub で新しいリポジトリを作成（例: `my-news`）し、このフォルダの中身をすべてアップロード
2. リポジトリの **Settings → Pages** で Source を「Deploy from a branch」、Branch を `main` / `/docs` にして Save
3. **Actions** タブ → 「Update news」→ **Run workflow** で初回取得（サンプルデータが本物に置き換わります）
4. `https://<ユーザー名>.github.io/my-news/` を開く。以後は毎時自動更新

## カスタマイズ
- **ジャンル・検索語**: `config.json` の `genres` を編集（`queries` に検索語、`exclude` に除外語、`feeds` に任意の RSS URL を追加可）
- **更新頻度**: `.github/workflows/update.yml` の `cron`（UTC）。1日1回なら `"7 21 * * *"`（日本時間 6:07）
- **ローカルで試す**: `python fetch_news.py` → `cd docs && python -m http.server` → http://localhost:8000
