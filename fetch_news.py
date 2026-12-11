#!/usr/bin/env python3
"""ニュースを集めて、サイト用の JSON を書き出す（標準ライブラリのみ）。

  python fetch_news.py --prev https://xxx.github.io/my-news --out _site
  （--prev は公開中サイトの URL か、前回の出力フォルダ。無ければ新規）

出力:
  latest.json              … 直近の記事（トップ画面用）
  archive/index.json       … 保存している日付の一覧
  archive/YYYY-MM-DD.json  … 日ごとの記事（検索用。日本時間の日付で分割）
  status.json              … 取得元ごとの成否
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
JST = timezone(timedelta(hours=9))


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


# ---------- 前回分の読み込み ----------
def read_any(base, name):
    """base が URL なら HTTP で、フォルダならファイルから読む。"""
    if base.startswith("http"):
        return json.loads(fetch(base.rstrip("/") + "/" + name + "?t=" + str(int(time.time()))))
    p = Path(base) / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def load_prev(base):
    if not base:
        return []
    try:
        idx = read_any(base, "archive/index.json")
        if idx:
            def day(d):
                try:
                    return read_any(base, f"archive/{d['date']}.json") or []
                except Exception as e:
                    print(f"  ! archive/{d['date']}.json: {e}")
                    return []
            with ThreadPoolExecutor(max_workers=6) as ex:
                return [i for items in ex.map(day, idx["days"]) for i in items]
    except Exception as e:
        print(f"archive/index.json なし（{type(e).__name__}）")
    for name in ("archive.json", "data.json"):  # 旧形式
        try:
            prev = read_any(base, name)
        except Exception:
            continue
        if not prev:
            continue
        if "items" in prev:
            return prev["items"]
        return [{"t": i["title"], "l": i["link"], "s": i.get("source", ""), "d": i["published"],
                 "en": i.get("lang") == "en", "x": "", "g": [g["id"]]}
                for g in prev.get("genres", []) for i in g.get("items", [])]
    return []


# ---------- メイン ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prev", help="前回分：公開中サイトの URL か出力フォルダ")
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
    # Google 検索は件数が多いので、毎回すべては取らず google_rotation 回に分けて順番に取る（検索は2日分なので取りこぼさない）
    rot = max(1, cfg.get("google_rotation", 1))
    slot = NOW.hour % rot
    jobs = [j for k, j in enumerate(jobs) if not j[0].startswith("Google検索") or k % rot == slot]
    jobs += [(f"Google検索「{q}」", google_news(q, "ja"), "ja", None, False) for q in cfg.get("watch_queries", [])]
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

    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(run, jobs))

    status, fresh = [], []
    for name, items, err in results:
        status.append({"name": name, "count": len(items), "error": err})
        print(f"{'NG' if err else 'OK'} {len(items):4d} {name}" + (f"  ({err})" if err else ""))
        fresh += items
    ok_sources = sum(1 for s in status if not s["error"])
    print(f"取得元 {ok_sources}/{len(status)} 成功、記事 {len(fresh)} 件")
    if not fresh:
        sys.exit("1件も取得できませんでした（前回のデータを残します）")

    old = load_prev(args.prev)
    print(f"前回分 {len(old)} 件を引き継ぎ")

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

    # 重複を除く（同じ記事が複数の取得元から来たらジャンルを合算し、最初に見つけた日時を使う）
    cutoff = NOW - timedelta(days=cfg.get("retention_days", 30))
    by_key, order = {}, []
    for it in fresh + old:
        d = parse_date(it.get("d"))
        if not d or d < cutoff or not it.get("t"):
            continue
        it["d"] = iso(d)
        key = norm(it["t"])
        if key in by_key:
            e = by_key[key]
            e["g"] = e["g"] + [g for g in it.get("g", []) if g not in e["g"]]
            e["d"] = min(e["d"], it["d"])
            if it.get("p"):
                e["p"] = True
            if not e.get("x") and it.get("x"):
                e["x"] = it["x"]
            continue
        by_key[key] = dict(it)
        order.append(key)
    items = [classify(by_key[k]) for k in order]
    items.sort(key=lambda i: i["d"], reverse=True)
    for i in items:  # 空の項目は省いてサイズを節約
        for k in ("x", "g"):
            if not i.get(k):
                i.pop(k, None)
        if not i.get("en"):
            i.pop("en", None)

    # 日ごと（日本時間）に分割。1日あたりの上限はニュースにだけかける
    per_day_cap = cfg.get("max_items_per_day", 12000)
    days = {}
    for i in items:
        days.setdefault(datetime.fromisoformat(i["d"]).astimezone(JST).date().isoformat(), []).append(i)
    for d, lst in days.items():
        news = [i for i in lst if not i.get("p")]
        if len(news) > per_day_cap:
            drop = {id(i) for i in news[per_day_cap:]}
            days[d] = [i for i in lst if id(i) not in drop]

    latest_cut = iso(NOW - timedelta(hours=cfg.get("latest_hours", 48)))
    paper_cut = iso(NOW - timedelta(days=max([g.get("browse_days", 0) for g in genres] + [0])))
    latest = [i for i in items if i["d"] >= latest_cut or (i.get("p") and i["d"] >= paper_cut)]
    latest = latest[: cfg.get("max_latest_items", 8000)]

    meta = {
        "updated": NOW.isoformat(timespec="seconds"),
        "genres": [{"id": g["id"], "name": g["name"], "emoji": g.get("emoji", ""),
                    **({"browse_days": g["browse_days"]} if g.get("browse_days") else {})} for g in genres],
        "aliases": cfg.get("aliases", {}),
        "source_count": ok_sources,
        "latest_hours": cfg.get("latest_hours", 48),
    }
    out = Path(args.out)
    (out / "archive").mkdir(parents=True, exist_ok=True)
    for old_file in (out / "archive").glob("*.json"):
        old_file.unlink()

    def dump(name, obj):
        (out / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    dump("latest.json", {**meta, "items": latest})
    for d, lst in days.items():
        dump(f"archive/{d}.json", lst)
    dump("archive/index.json", {"updated": meta["updated"],
                                "days": [{"date": d, "count": len(days[d])} for d in sorted(days, reverse=True)]})
    dump("status.json", {"updated": meta["updated"], "sources": status})
    total = sum(len(v) for v in days.values())
    print(f"保存: トップ用 {len(latest)} 件 / 検索用 {total} 件（{len(days)} 日分）")


if __name__ == "__main__":
    main()
