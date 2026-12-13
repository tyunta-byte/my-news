// ホーム画面に追加したときのための簡単なオフライン対応。
// 画面と直近の記事は「まずネットから取り、取れたら控えを保存」。ネットにつながらないときだけ控えを表示する。
const CACHE = "mynews-v1";
const KEEP = ["./", "index.html", "latest.json", "archive/index.json", "manifest.webmanifest", "icon-192.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "manifest.webmanifest", "icon-192.png"])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const isPage = req.mode === "navigate";
  if (!isPage && !KEEP.includes(path)) return;  // 日ごとの検索用データなどは控えない（容量を食うため）
  const key = isPage ? "./" : path;              // ?t=… の違いは無視して1つだけ控える
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(key)).then(r => r || Response.error()))
  );
});
