#!/usr/bin/env python3
"""config.json のジャンルごとにニュースを集め、docs/data.json に書き出す。
外部ライブラリ不要（Python 標準ライブラリのみ）。"""
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).parent
CONFIG = ROOT / "config.json"
OUT = ROOT / "docs" / "data.json"
UA = "Mozilla/5.0 (personal news aggregator)"


def google_news_url(query, lang="ja"):
    q = urllib.parse.quote(query)
    if lang == "ja":
        return f"https://news.google.com/rss/search?q={q}&hl=ja&gl=JP&ceid=JP:ja"
    return f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def parse_rss(raw, lang):
    items = []
    root = ET.fromstring(raw)
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        src_el = it.find("source")
        source = src_el.text.strip() if src_el is not None and src_el.text else ""
        # Google ニュースはタイトル末尾に " - 媒体名" が付くので外す
        if source and title.endswith(" - " + source):
            title = title[: -len(" - " + source)]
        try:
            published = parsedate_to_datetime(it.findtext("pubDate") or "")
            if published.tzinfo is None:
                published = published.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            published = datetime.now(timezone.utc)
        if title and link:
            items.append({"title": title, "link": link, "source": source,
                          "published": published.isoformat(), "lang": lang})
    return items


def norm(title):
    return re.sub(r"[\s\W_]+", "", title.lower())[:40]


def collect(genre, cfg):
    jobs = [(q, "ja", google_news_url(q, "ja")) for q in genre.get("queries", [])]
    jobs += [(q, "en", google_news_url(q, "en")) for q in genre.get("english_queries", [])]
    jobs += [(u, "feed", u) for u in genre.get("feeds", [])]  # 任意の RSS も追加可

    def run(job):
        q, lang, url = job
        try:
            return parse_rss(fetch(url), "en" if lang == "en" else "ja")
        except Exception as e:  # 1つ失敗しても全体は止めない
            print(f"  ! {genre['id']} '{q}': {e}", file=sys.stderr)
            return []

    with ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(run, jobs))

    cutoff = datetime.now(timezone.utc) - timedelta(hours=cfg.get("max_age_hours", 72))
    exclude = [w.lower() for w in genre.get("exclude", [])]
    seen, merged = set(), []
    for items in results:
        for it in items:
            key = norm(it["title"])
            if key in seen or any(w in it["title"].lower() for w in exclude):
                continue
            if datetime.fromisoformat(it["published"]) < cutoff:
                continue
            seen.add(key)
            merged.append(it)
    merged.sort(key=lambda x: x["published"], reverse=True)
    return merged[: cfg.get("max_items_per_genre", 60)]


def main():
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    out = {"updated": datetime.now(timezone.utc).isoformat(), "genres": []}
    for g in cfg["genres"]:
        items = collect(g, cfg)
        print(f"{g['name']}: {len(items)} 件")
        out["genres"].append({"id": g["id"], "name": g["name"],
                              "emoji": g.get("emoji", ""), "items": items})
    if sum(len(g["items"]) for g in out["genres"]) == 0:
        sys.exit("1件も取得できませんでした（前回のデータを残します）")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
