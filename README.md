# My News — 自分好みのニュースサイト

約80の RSS（新聞・テレビ・ポータル・専門誌・学術誌）、約70の Google ニュース検索語、PubMed から30分ごとに記事を集め、
30日分をワード検索できるサイトです。GitHub Actions が収集し、GitHub Pages に公開します（無料）。

## 初回設定
**Settings → Pages → Build and deployment → Source を「GitHub Actions」** にする。以後は毎時自動更新。

## 「この話題が出ない」と言われたら（config.json）
1. **watch_queries** にその話題の語を足す → 次回から Google ニュースでその話題を毎回集める
   例: `"watch_queries": ["雇用保険 週10時間", "カウントダウンコンサート"]`
2. 略称・言い換えで探されるなら **aliases** に追加 → 例: `"スタエン": ["STARTO", ...]`
3. その分野のサイトに RSS があれば **feeds** に `{"name": "表示名", "url": "RSS の URL"}` を足す

## 注目度（人気順）の決め方
閲覧数は公開されていないため、次の手がかりを組み合わせて計算しています（fetch_news.py の score_clusters）。
- 何社が同じニュースを報じたか（似た見出しを自動でまとめて数える）
- 主要ニュース欄（Yahoo!トピックス・Google ニュースのトップ・NHK 主要・はてな人気など。feeds の `top: true`）に載ったか
- はてなブックマーク数
- 写真・説明文があるか（同じニュースの中では、写真付きで説明が詳しい記事を代表として表示）

## その他の設定
- `genres` … ジャンル。`keywords` に当たった記事がそのジャンルに入る。`queries` は Google ニュース検索語
- `weather` … ヘッダーの帯に出す天気の地点（表示名・緯度・経度。Open-Meteo を使用、APIキー不要）
- `retention_days` … 検索できる期間（日）
- `google_rotation` … Google 検索語を何回に分けて取るか（制限対策）
- 更新頻度は `.github/workflows/update.yml` の `cron`（UTC）

## 検索の書き方
- `半導体 決算` … 両方を含む（全部に一致する記事が少ないときは、一部一致の記事も下に出る）
- `ウクライナ OR ガザ` … どちらかを含む
- `日経 -大引け` … 「大引け」を含まない
- 複合語は分けても探す（「年末カウントダウン」→「年末」と「カウントダウン」を両方含む記事も一致）

## ホーム画面に追加
スマホのブラウザで共有メニュー（iPhone は Safari の「共有」→「ホーム画面に追加」、Android は Chrome のメニュー→「ホーム画面に追加」）から追加すると、アプリのように起動できます。圏外でも前回読み込んだ記事を表示します。

## ローカルで試す
python fetch_news.py --out docs && cd docs && python -m http.server
