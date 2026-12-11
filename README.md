# My News — 自分好みのニュースサイト

40近いニュースサイト・RSS と Google ニュース検索から毎時記事を集め、30日分をワード検索できるサイトです。
GitHub Actions が収集して GitHub Pages に公開します（無料）。

## 初回設定
**Settings → Pages → Build and deployment → Source を「GitHub Actions」** にする。
以後は毎時自動更新。`main` に push したときもすぐ反映されます。

## カスタマイズ（config.json）
- `feeds` … 取得元の RSS。`{"name": "表示名", "url": "RSS の URL"}` を足すだけで増やせる（英語なら `"lang": "en"`、特定ジャンル専用なら `"genre": "ai"`）
- `genres` … ジャンル。`keywords` に当たった記事がそのジャンルに入る。`queries` は Google ニュース検索語
- `retention_days` … 検索できる期間（日）
- 更新頻度は `.github/workflows/update.yml` の `cron`（UTC）

## 検索の書き方
- `半導体 決算` … 両方を含む
- `ウクライナ OR ガザ` … どちらかを含む
- `日経 -大引け` … 「大引け」を含まない

## ローカルで試す
python fetch_news.py --out docs && cd docs && python -m http.server
