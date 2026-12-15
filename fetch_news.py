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
import hashlib
import html
import json
import math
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


def read_minutes(text):
    """要旨を読む時間の目安（分）。英語は1分200語、日本語は1分500字。短すぎる説明（要旨でないもの）は 0。"""
    words = len(re.findall(r"[A-Za-z]+(?:[-'][A-Za-z]+)*", text))
    cjk = len(re.findall(r"[\u3040-\u30ff\u3400-\u9fff]", text))
    if words < 60 and cjk < 150:
        return 0
    return max(1, round(words / 200 + cjk / 500))


def clean(s, n=None):
    s = re.sub(r"<[^>]+>", " ", html.unescape(s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s[:n] + "…" if n and len(s) > n else s


IMG_EXT = re.compile(r"\.(jpe?g|png|webp|gif)(\?|$)", re.I)


def find_image(el, raw_desc):
    """media:thumbnail / media:content / enclosure / 本文中の <img> から画像 URL を探す。"""
    for c in el.iter():
        name, url = local(c.tag), c.get("url") or ""
        if name == "thumbnail" and url:
            return url
        if name == "content" and url and (c.get("medium") == "image" or (c.get("type") or "").startswith("image") or IMG_EXT.search(url)):
            return url
        if name == "enclosure" and url and ((c.get("type") or "").startswith("image") or IMG_EXT.search(url)):
            return url
        if name == "imageurl" and (c.text or "").startswith("http"):  # はてな
            return c.text.strip()
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', raw_desc or "")
    return m.group(1) if m and m.group(1).startswith("http") else ""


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
        raw_desc = child_text(el, "description", "summary", "encoded", "content")
        google = "news.google.com" in link
        summary = "" if google else clean(raw_desc, 300 if paper else 140)
        published = parse_date(child_text(el, "pubdate", "published", "updated", "date", "issued")) or NOW
        if not (title and link.startswith("http")):
            continue
        it = {"t": title, "l": link, "s": source, "d": iso(min(published, NOW)),
              "en": lang == "en", "x": summary, "g": []}
        if paper:
            it["p"] = True
            rt = read_minutes(clean(raw_desc))
            if rt:
                it["rt"] = rt
        img = "" if google else find_image(el, raw_desc)
        if img:
            it["i"] = img
        if google:  # Google ニュースのトップ記事には関連記事の一覧が付く＝多くの媒体が報じている
            n = len(re.findall(r"<li", raw_desc or ""))
            if n > 1:
                it["gc"] = n
        bc = child_text(el, "bookmarkcount")  # はてなブックマークのホッテントリ
        if bc.isdigit() and int(bc) > 0:
            it["hb"] = int(bc)
        items.append(it)
    return items


def google_news(query, lang):
    q = urllib.parse.quote(query)
    if lang == "ja":
        return f"https://news.google.com/rss/search?q={q}+when:2d&hl=ja&gl=JP&ceid=JP:ja"
    return f"https://news.google.com/rss/search?q={q}+when:2d&hl=en-US&gl=US&ceid=US:en"


def weather(cfg):
    """今日・明日の天気（Open-Meteo。APIキー不要・1回の取得で1リクエスト）。失敗したら None"""
    w = cfg.get("weather") or {"name": "東京", "lat": 35.69, "lon": 139.69}
    url = ("https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode({
        "latitude": w["lat"], "longitude": w["lon"], "timezone": "Asia/Tokyo", "forecast_days": 2,
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"}))
    try:
        d = json.loads(fetch(url))["daily"]
        days = [{"date": d["time"][k], "code": d["weather_code"][k],
                 "hi": round(d["temperature_2m_max"][k]), "lo": round(d["temperature_2m_min"][k]),
                 **({"pop": d["precipitation_probability_max"][k]} if d["precipitation_probability_max"][k] is not None else {})}
                for k in range(len(d["time"]))]
        print(f"天気: {w['name']} {len(days)} 日分")
        return {"place": w["name"], "days": days}
    except Exception as e:  # 天気が取れなくてもニュースは公開する
        print(f"天気: 取得できませんでした（{e}）")
        return None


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


# ---------- 人気度 ----------
def hatena_counts(urls):
    """はてなブックマーク数を 50 件ずつまとめて取得。"""
    out = {}
    for k in range(0, len(urls), 50):
        chunk = urls[k:k + 50]
        q = "&".join("url=" + urllib.parse.quote(u, safe="") for u in chunk)
        try:
            out.update(json.loads(fetch("https://bookmark.hatenaapis.com/count/urls?" + q)))
        except Exception as e:
            print(f"  ! はてなブックマーク数: {type(e).__name__}: {e}")
            break
        time.sleep(0.3)
    return out


def shingles(title):
    t = re.sub(r"【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)", "", title)  # 【速報】(写真) などは除く
    t = re.sub(r"[\s\W_]+", "", t.lower())
    return {t[k:k + 2] for k in range(len(t) - 1)}


def cluster(items, hours=48):
    """似た見出し（文字2-gramの重なり）を同じニュースとしてまとめる。"""
    cut = iso(NOW - timedelta(hours=hours))
    recent = [i for i in items if i["d"] >= cut and not i.get("p")]
    sh = [shingles(i["t"]) for i in recent]
    srcs = [frozenset([i["s"], *i.get("ss", [])]) for i in recent]
    post = {}
    for k, ss in enumerate(sh):
        for b in ss:
            post.setdefault(b, []).append(k)
    parent = list(range(len(recent)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for k, ss in enumerate(sh):
        if len(ss) < 6:
            continue
        cnt = {}
        for b in ss:
            lst = post[b]
            if len(lst) > 80:  # どこにでも出る 2-gram は手がかりにしない
                continue
            for j in lst:
                if j < k:
                    cnt[j] = cnt.get(j, 0) + 1
        for j, c in cnt.items():
            # 同じ媒体の似た見出し（「【アナリスト評価】○○社…」のような定型文）はまとめない
            if c >= 5 and c / (len(ss) + len(sh[j]) - c) >= 0.4 and not (srcs[k] == srcs[j] and len(srcs[k]) == 1):
                parent[find(k)] = find(j)
    groups = {}
    for k in range(len(recent)):
        groups.setdefault(find(k), []).append(recent[k])
    return list(groups.values())


MAJOR = ("NHK", "共同通信", "時事通信", "読売", "朝日", "毎日", "日本経済新聞", "日経", "産経", "東京新聞", "TBS", "日テレ", "テレ朝", "フジ", "ロイター", "Reuters", "BBC", "Bloomberg", "ブルームバーグ")


def is_rising(g, hours=3, min_new=3):
    """直近 hours 時間に min_new 社以上が報じ、それが報道全体の半分以上＝急に報道が増えたニュース。"""
    cut = iso(NOW - timedelta(hours=hours))
    old, new = set(), set()
    for i in g:
        (new if i["d"] >= cut else old).update([i["s"], *i.get("ss", [])])
    new -= old
    return len(new) >= min_new and len(new) * 2 >= len(new | old)


def score_clusters(groups):
    """まとめたニュースごとに人気度を計算し、代表記事（写真付き・説明が詳しい・主要媒体）を選ぶ。"""
    for g in groups:
        up = is_rising(g)
        srcs = set()
        for i in g:
            srcs.add(i["s"])
            srcs.update(i.get("ss", []))
        cov = len(srcs)
        top = any(i.get("tp") for i in g)
        gc = max((i.get("gc", 0) for i in g), default=0)
        hb = max((i.get("hb", 0) for i in g), default=0)
        img = any(i.get("i") for i in g)
        detail = max((len(i.get("x", "")) for i in g), default=0)
        pop = (2.0 * math.log(cov) + 1.5 * top + 0.8 * math.log1p(gc) + 1.2 * math.log1p(hb)
               + 0.3 * img + 0.2 * (detail > 60))
        rep = max(g, key=lambda i: (bool(i.get("i")), "news.google.com" not in i["l"], any(m in i["s"] for m in MAJOR),
                                     len(i.get("x", "")), i.get("hb", 0)))
        cid = hashlib.md5(rep["l"].encode()).hexdigest()[:8]
        for i in g:
            i.pop("r", None)
            i["pop"] = round(pop, 2)
            i.pop("c", None)
            i.pop("n", None)
            i.pop("up", None)
            if up:
                i["up"] = 1
            if len(g) > 1:
                i["c"] = cid
            if cov > 1:
                i["n"] = cov
        if len(g) > 1:
            rep["r"] = 1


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
    slot = (NOW.hour * 2 + NOW.minute // 30) % rot  # 30分ごとの実行で順番に回す
    jobs = [j for k, j in enumerate(jobs) if not j[0].startswith("Google検索") or k % rot == slot]
    jobs += [(f"Google検索「{q}」", google_news(q, "ja"), "ja", None, False) for q in cfg.get("watch_queries", [])]
    jobs += [(f["name"], f["url"], f.get("lang", "ja"), f.get("genre"), f.get("type") == "paper") for f in cfg.get("feeds", [])]
    top_feeds = {f["name"] for f in cfg.get("feeds", []) if f.get("top")}

    def run(job):
        name, url, lang, genre, paper = job
        try:
            items = pubmed(url[7:]) if url.startswith("pubmed:") else parse_feed(fetch(url), name, lang, paper)
            for it in items:
                if genre:
                    it["g"].append(genre)
                if name in top_feeds:  # 編集部が選んだ主要ニュース欄に載った
                    it["tp"] = 1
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
            for k in ("p", "tp"):
                if it.get(k):
                    e[k] = it[k]
            for k in ("gc", "hb", "hbt"):
                if it.get(k, 0) > e.get(k, 0):
                    e[k] = it[k]
            if it.get("i") and not e.get("i"):
                e["i"] = it["i"]
            if it["s"] != e["s"] or it.get("ss"):  # 同じ見出しを載せた媒体を覚えておく
                e["ss"] = sorted((set(e.get("ss", [])) | {it["s"]} | set(it.get("ss", []))) - {e["s"]})[:20]
            if not e.get("x") and it.get("x"):
                e["x"] = it["x"]
            continue
        by_key[key] = dict(it)
        order.append(key)
    items = [classify(by_key[k]) for k in order]
    items.sort(key=lambda i: i["d"], reverse=True)

    # はてなブックマーク数（直近48時間の記事を、3時間ごとに取り直す。Google の転送リンクは対象外）
    hour = int(NOW.timestamp() // 3600)
    cut48 = iso(NOW - timedelta(hours=48))
    targets = [i for i in items if i["d"] >= cut48 and "news.google.com" not in i["l"]
               and hour - i.get("hbt", 0) >= 3][: cfg.get("hatena_max_urls", 1500)]
    counts = hatena_counts([i["l"] for i in targets])
    for i in targets:
        if i["l"] in counts:
            i["hbt"] = hour
            if counts[i["l"]]:
                i["hb"] = counts[i["l"]]
    print(f"はてなブックマーク数: {len(counts)} 件確認、{sum(1 for v in counts.values() if v)} 件にブックマークあり")

    for i in items:  # 急上昇は毎回計算し直す（古い印は残さない）
        i.pop("up", None)
    groups = cluster(items)
    score_clusters(groups)
    print(f"話題のまとめ: {sum(1 for g in groups if len(g) > 1)} 件のニュースを複数媒体の報道としてまとめました")
    print(f"急上昇: {sum(1 for g in groups if g[0].get('up'))} 件（直近3時間に報じる媒体が急に増えたニュース）")
    for i in items:  # 空の項目は省いてサイズを節約
        for k in ("x", "g", "ss"):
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
    wx = weather(cfg)
    if wx:
        meta["weather"] = wx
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
