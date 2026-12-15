#!/usr/bin/env python3
"""ネットに出ずに fetch_news.py を動かすテスト。ダミーの RSS / PubMed / はてな応答で出力を作る。

  python tests/fake_run.py 出力フォルダ [前回の出力フォルダ]
"""
import hashlib
import json
import sys
import urllib.parse
from datetime import timedelta
from email.utils import format_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import fetch_news as f  # noqa: E402

NOW = f.NOW
TITLES = [
    "札幌市の住宅で女性死亡 殺人容疑で同居の男を逮捕", "札幌の住宅で女性死亡、殺人容疑で同居の男逮捕 北海道警",
    "雇用保険、週10時間以上の労働者に適用拡大へ 2028年10月から", "高齢者の雇用保険、65歳以上の加入要件を見直し",
    "STARTO ENTERTAINMENT、年末恒例カウントダウンコンサートの開催を発表", "紅白歌合戦の曲順発表",
    "首相、補正予算の成立に意欲 国会答弁", "日経平均が反落 円高を嫌気", "OpenAIが新モデルを発表",
    "ウクライナ東部でミサイル攻撃", "大谷翔平が2年連続MVP", "箱根駅伝のエントリー発表", "台風の進路 気象庁",
    "Stocks rally on Wall Street as Fed holds rates", "Ukraine ceasefire talks resume",
]
OUTLETS = ["朝日新聞", "読売新聞", "毎日新聞", "NHK", "時事通信", "共同通信", "テレ朝NEWS", "TBS NEWS DIG"]
PAPER_HOSTS = ("nature.com", "sciencedirect", "pubs.acs", "biomedcentral", "biorxiv")


def fake_fetch(url):
    if "07349750" in url:  # 取得元の状態の確認用：1つだけ失敗させる
        raise OSError("HTTP Error 503: テスト用の失敗")
    if "open-meteo" in url:
        t = NOW.astimezone(f.JST).date()
        return json.dumps({"daily": {"time": [str(t), str(t + timedelta(days=1))], "weather_code": [1, 61],
                                     "temperature_2m_max": [12.4, 9.8], "temperature_2m_min": [4.1, 5.2],
                                     "precipitation_probability_max": [10, 80]}}).encode()
    if "hatenaapis" in url:
        urls = [urllib.parse.unquote(x[4:]) for x in url.split("?", 1)[1].split("&")]
        return json.dumps({u: (len(u) % 7) * 20 for u in urls}).encode()
    if "esearch" in url:
        return json.dumps({"esearchresult": {"idlist": ["101", "102"]}}).encode()
    if "esummary" in url:
        return json.dumps({"result": {
            "101": {"title": "Engineering Yarrowia for high-titer lipid production.", "fulljournalname": "Metabolic engineering", "sortpubdate": "2026/12/01 00:00"},
            "102": {"title": "A CRISPR toolkit for Corynebacterium.", "fulljournalname": "ACS synthetic biology", "sortpubdate": "2026/12/03 00:00"}}}).encode()
    h = int(hashlib.md5(url.encode()).hexdigest(), 16)
    if any(x in url for x in PAPER_HOSTS):
        return (f"<rss><channel><item><title>Paper {h % 997}: enzyme cascade in E. coli</title>"
                f"<link>https://doi.example/{h % 997}</link><pubDate>{format_datetime(NOW - timedelta(days=h % 10))}</pubDate>"
                "<description>Abstract: metabolic engineering of a biosynthetic pathway."
                + (" We report a tunable enzyme cascade that improves titer." * (h % 3 * 15)) +  # 長い要旨（読了時間の目安の確認用）
                "</description></item></channel></rss>").encode()
    items = ""
    for k in range(5):
        t = TITLES[(h + k * 3) % len(TITLES)]
        src = OUTLETS[(h + k) % len(OUTLETS)]
        img = f'<media:thumbnail url="https://img.example/{h % 50}.jpg"/>' if k == 0 else ""
        d = NOW - timedelta(hours=(h % 60) + k * 11)
        if t == TITLES[12]:  # 速報：どの媒体も直近に報じた＝急上昇になるニュース
            d = NOW - timedelta(minutes=10 + h % 100)
        items += (f"<item><title>{t} - {src}</title><link>https://news.example/{h % 99999}/{k}</link>"
                  f"<pubDate>{format_datetime(d)}</pubDate><source url='x'>{src}</source>"
                  f"<description>{t}。詳しい説明文がここに入ります。</description>{img}</item>")
    return f'<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>{items}</channel></rss>'.encode()


if __name__ == "__main__":
    out = sys.argv[1]
    f.fetch = fake_fetch
    f.time.sleep = lambda s: None
    sys.argv = ["fetch_news.py", "--out", out] + (["--prev", sys.argv[2]] if len(sys.argv) > 2 else [])
    f.main()
