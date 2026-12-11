#!/usr/bin/env python3
"""ニュースを集めて、サイト用の JSON を書き出す（標準ライブラリのみ）。

  python fetch_news.py --prev 前回のarchive.json --out docs

出力:
  latest.json  … 直近 latest_hours 時間の記事（トップ画面用）
  archive.json … retention_days 日分の記事（検索用。前回分に追記していく）
  status.json  … 取得元ごとの成否
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).parent
UA = "Mozilla/5.0 (compatible; personal-news-reader/1.0)"
NOW = datetime.now(timezone.utc)


# ---------- 取得・解析 ----------
def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read()


def local(tag):
    return tag.rsplit("}", 1)[-1].lower()


def child_text(el, *names):
    for c in el:
        if local(c.tag) in names and (c.text or "").strip():
            return c.text.strip()
    return ""


def parse_date(s):
    s = (s or "").strip()
    if not s:
        return None
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def iso(d):
    return d.astimezone(timezone.utc).isoformat(timespec="seconds")


def clean(s, n=None):
    s = re.sub(r"<[^>]+>", " ", html.unescape(s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s[:n] + "…" if n and len(s) > n else s


def parse_feed(raw, feed_name, lang, paper=False):
    """RSS 2.0 / RSS 1.0 (RDF) / Atom のどれでも読む。"""
    root = ET.fromstring(raw)
    items = []
    for el in root.iter():
        if local(el.tag) not in ("item", "entry"):
            continue
        title = clean(child_text(el, "title"))
        link = child_text(el, "link")
        if not link:  # Atom は <link href=...>
            for c in el:
                if local(c.tag) == "link" and c.get("rel", "alternate") == "alternate" and c.get("href"):
                    link = c.get("href")
                    break
        source = child_text(el, "source") or feed_name
        if source and title.endswith(" - " + source):  # Google ニュースの「 - 媒体名」を外す
            title = title[: -len(" - " + source)]
        summary = "" if "news.google.com" in link else clean(child_text(el, "description", "summary", "content", "encoded"), 300 if paper else 140)
        published = parse_date(child_text(el, "pubdate", "published", "updated", "date", "issued")) or NOW
        if title and link.startswith("http"):
            items.append({"t": title, "l": link, "s": source, "d": iso(min(published, NOW)),
                          "en": lang == "en", "x": summary, "g": [], **({"p": True} if paper else {})})
    return items


def google_news(query, lang):
    q = urllib.parse.quote(query)
    if lang == "ja":
        return f"https://news.google.com/rss/search?q={q}+when:2d&hl=ja&gl=JP&ceid=JP:ja"
    return f"https://news.google.com/rss/search?q={q}+when:2d&hl=en-US&gl=US&ceid=US:en"


def pubmed(query, days=14, retmax=60):
    """PubMed（NCBI E-utilities）で直近 days 日に登録された論文を取得。"""
    base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
    q = urllib.parse.urlencode({"db": "pubmed", "term": query, "retmode": "json", "sort": "pub_date",
                                "datetype": "edat", "reldate": days, "retmax": retmax})
    ids = json.loads(fetch(base + "esearch.fcgi?" + q))["esearchresult"]["idlist"]
    if not ids:
        return []
    time.sleep(0.5)  # NCBI の回数制限（3回/秒）に配慮
    summ = json.loads(fetch(base + "esummary.fcgi?" + urllib.parse.urlencode(
        {"db": "pubmed", "id": ",".join(ids), "retmode": "json"})))["result"]
    items = []
    for uid in ids:
        r = summ.get(uid) or {}
        title = clean(r.get("title", "")).rstrip(".")
        d = parse_date((r.get("sortpubdate") or "").replace("/", "-")) or NOW
        if title:
            items.append({"t": title, "l": f"https://pubmed.ncbi.nlm.nih.gov/{uid}/", "s": r.get("fulljournalname") or r.get("source", "PubMed"),
                          "d": iso(min(d, NOW)), "en": True, "x": "", "g": [], "p": True})
    return items


# ---------- ジャンル分類 ----------
def make_matcher(words):
    pats = []
    for w in words:
        if re.fullmatch(r"[A-Za-z0-9&.\- ]+", w):  # 英字は単語単位で判定
            pats.append(r"(?<![A-Za-z])" + re.escape(w) + r"(?![A-Za-z])")
        else:
            pats.append(re.escape(w))
    return re.compile("|".join(pats), re.I) if pats else None


def norm(title):
    return re.sub(r"[\s\W_]+", "", title.lower())[:50]


# ---------- メイン ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prev", help="前回の archive.json（無ければ新規）")
    ap.add_argument("--out", default=str(ROOT / "docs"))
    ap.add_argument("--config", default=str(ROOT / "config.json"))
    args = ap.parse_args()

    cfg = json.loads(Path(args.config).read_text(encoding="utf-8"))
    genres = cfg["genres"]

    jobs = []  # (表示名, url, lang, 既定ジャンル, 論文か)
    for g in genres:
        jobs += [(f"PubMed「{q[:40]}…」", "pubmed:" + q, "en", g["id"], True) for q in g.get("pubmed", [])]
        jobs += [(f"Google検索「{q}」", google_news(q, "ja"), "ja", g["id"], False) for q in g.get("queries", [])]
        jobs += [(f"Google検索「{q}」", google_news(q, "en"), "en", g["id"], False) for q in g.get("english_queries", [])]
    jobs += [(f["name"], f["url"], f.get("lang", "ja"), f.get("genre"), f.get("type") == "paper") for f in cfg.get("feeds", [])]

    def run(job):
        name, url, lang, genre, paper = job
        try:
            items = pubmed(url[7:]) if url.startswith("pubmed:") else parse_feed(fetch(url), name, lang, paper)
            for it in items:
                if genre:
                    it["g"].append(genre)
            return name, items, None
        except Exception as e:  # 1つ失敗しても全体は止めない
            return name, [], f"{type(e).__name__}: {e}"[:200]

    with ThreadPoolExecutor(max_workers=10) as ex:
        results = list(ex.map(run, jobs))

    status = []
    fresh = []
    for name, items, err in results:
        status.append({"name": name, "count": len(items), "error": err})
        print(f"{'NG' if err else 'OK'} {len(items):4d} {name}" + (f"  ({err})" if err else ""))
        fresh += items
    ok_sources = sum(1 for s in status if not s["error"])
    print(f"取得元 {ok_sources}/{len(status)} 成功、記事 {len(fresh)} 件")
    if not fresh:
        sys.exit("1件も取得できませんでした（前回のデータを残します）")

    # 前回分を読み込む（旧形式 data.json にも対応）
    old = []
    if args.prev and Path(args.prev).exists():
        try:
            prev = json.loads(Path(args.prev).read_text(encoding="utf-8"))
            if "items" in prev:
                old = prev["items"]
            else:
                for g in prev.get("genres", []):
                    for i in g.get("items", []):
                        old.append({"t": i["title"], "l": i["link"], "s": i.get("source", ""), "d": i["published"],
                                    "en": i.get("lang") == "en", "x": "", "g": [g["id"]]})
            print(f"前回分 {len(old)} 件を引き継ぎ")
        except Exception as e:
            print(f"前回データを読めませんでした: {e}")

    # ジャンル分類・除外
    matchers = {g["id"]: (make_matcher(g.get("keywords", [])), make_matcher(g.get("exclude", []))) for g in genres}

    hot_journals = cfg.get("highlight_journals", [])

    def classify(it):
        text = it["t"] + " " + it.get("x", "")
        gs = list(it.get("g", []))  # 先頭＝取得元の既定ジャンル（ラベル表示に使う）
        for gid, (inc, exc) in matchers.items():
            if inc and inc.search(text) and gid not in gs:
                gs.append(gid)
            if exc and exc.search(it["t"]) and gid in gs:
                gs.remove(gid)
        it["g"] = gs
        src = it["s"].lower()
        if it.get("p") and any(src.startswith(j[:-1].lower()) if j.endswith("*") else src == j.lower() for j in hot_journals):
            it["hot"] = True
        return it

    # 新しい取得分を優先して重複を除く（同じ記事が複数ジャンルに来たらジャンルを合算）
    cutoff = NOW - timedelta(days=cfg.get("retention_days", 30))
    by_key, order = {}, []
    for it in fresh + old:
        d = parse_date(it["d"])
        if not d or d < cutoff:
            continue
        it["d"] = iso(d)
        key = norm(it["t"])
        if key in by_key:
            e = by_key[key]
            e["g"] = e["g"] + [g for g in it.get("g", []) if g not in e["g"]]
            e["d"] = min(e["d"], it["d"])  # 同じ記事は最初に見つけた日時を使う
            if it.get("p"):
                e["p"] = True
            if not by_key[key].get("x") and it.get("x"):
                by_key[key]["x"] = it["x"]
            continue
        by_key[key] = dict(it)
        order.append(key)
    items = [classify(by_key[k]) for k in order]
    items.sort(key=lambda i: i["d"], reverse=True)
    # 件数上限はニュースにだけかける（論文は数が少ないので保存期間いっぱい残す）
    cap = cfg.get("max_archive_items", 15000)
    news = [i for i in items if not i.get("p")][:cap]
    keep = {id(i) for i in news}
    items = [i for i in items if i.get("p") or id(i) in keep]

    latest_cut = iso(NOW - timedelta(hours=cfg.get("latest_hours", 48)))
    meta = {
        "updated": NOW.isoformat(timespec="seconds"),
        "genres": [{"id": g["id"], "name": g["name"], "emoji": g.get("emoji", ""), **({"browse_days": g["browse_days"]} if g.get("browse_days") else {})} for g in genres],
        "source_count": ok_sources,
    }
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    dump = lambda name, obj: (out / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    dump("latest.json", {**meta, "items": [i for i in items if i["d"] >= latest_cut]})
    dump("archive.json", {**meta, "items": items})
    dump("status.json", {"updated": meta["updated"], "sources": status})
    print(f"保存: 最新 {sum(1 for i in items if i['d'] >= latest_cut)} 件 / アーカイブ {len(items)} 件")


if __name__ == "__main__":
    main()
