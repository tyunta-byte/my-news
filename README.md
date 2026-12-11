# My News — 自分好みのニュースサイト

約80の RSS（新聞・テレビ・ポータル・専門誌・学術誌）、約70の Google ニュース検索語、PubMed から毎時記事を集め、
30日分をワード検索できるサイトです。GitHub Actions が収集し、GitHub Pages に公開します（無料）。

## 初回設定
**Settings → Pages → Build and deployment → Source を「GitHub Actions」** にする。以後は毎時自動更新。

## 「この話題が出ない」と言われたら（config.json）
1. **watch_queries** にその話題の語を足す → 次回から Google ニュースでその話題を毎回集める
   例: `"watch_queries": ["雇用保険 週10時間", "カウントダウンコンサート"]`
2. 略称・言い換えで探されるなら **aliases** に追加 → 例: `"スタエン": ["STARTO", ...]`
3. その分野のサイトに RSS があれば **feeds** に `{"name": "表示名", "url": "RSS の URL"}` を足す

## その他の設定
- `genres` … ジャンル。`keywords` に当たった記事がそのジャンルに入る。`queries` は Google ニュース検索語
- `retention_days` … 検索できる期間（日）
- `google_rotation` … Google 検索語を何回に分けて取るか（制限対策）
- 更新頻度は `.github/workflows/update.yml` の `cron`（UTC）

## 検索の書き方
- `半導体 決算` … 両方を含む（全部に一致する記事が少ないときは、一部一致の記事も下に出る）
- `ウクライナ OR ガザ` … どちらかを含む
- `日経 -大引け` … 「大引け」を含まない
- 複合語は分けても探す（「年末カウントダウン」→「年末」と「カウントダウン」を両方含む記事も一致）

## ローカルで試す
python fetch_news.py --out docs && cd docs && python -m http.server
