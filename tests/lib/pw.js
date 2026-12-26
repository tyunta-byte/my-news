// 画面テスト共通の Playwright。require('./lib/pw') の chromium で開いたページは、waitForTimeout と
// waitForSelector のあとに「画面が落ち着くまで」も待つ。固定の時間だけだと、パソコンが混んでいるときに
// 描き直し・なめらかなスクロール・読み込みの途中で次へ進んでしまい、たまに NG になるため。
// 待つのは最大 MAX ミリ秒で、落ち着かなくても先へ進む（壊れていれば、そのあとの確認が NG になる）
const { chromium, devices } = require('playwright');
const MAX = 5000, QUIET = 100;

// 画面の中で実行：スクロール位置と中身が QUIET ミリ秒かつ4コマ続けて変わらず、「検索中」の表示もなければ落ち着いたとみなす
const quiet = ([QUIET, max]) => new Promise(done => {
  const t0 = performance.now();
  let last = t0, frames = 0, y = scrollY;
  const mo = new MutationObserver(() => { last = performance.now(); frames = 0; });
  mo.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  const step = () => {
    const now = performance.now();
    if (scrollY !== y || document.querySelector('#main .progress')) { y = scrollY; last = now; frames = 0; } else frames++;
    if ((frames >= 4 && now - last >= QUIET) || now - t0 > max) { mo.disconnect(); done(); } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

function patch(p) {
  // 記事データなどの読み込み中の数（画像は、ダミーの住所で返事が遅いことがあるので数えない）
  const busy = new Set(), end = r => busy.delete(r);
  p.on('request', r => { if (r.resourceType() === 'fetch') busy.add(r); });
  p.on('requestfinished', end); p.on('requestfailed', end);
  p.on('framenavigated', f => { if (f === p.mainFrame()) busy.clear(); });
  const sleep = p.waitForTimeout.bind(p), sel = p.waitForSelector.bind(p);
  const settle = async () => {
    const until = Date.now() + MAX;
    do {
      while (busy.size && Date.now() < until) await sleep(20);
      try { await p.evaluate(quiet, [QUIET, Math.max(0, until - Date.now())]); }
      catch (e) { if (!/context was destroyed|navigation|has been closed/i.test(e.message)) throw e; return; }  // 別のページへ移った
    } while (busy.size && Date.now() < until);
  };
  p.waitForTimeout = async ms => { await sleep(ms); await settle(); };
  p.waitForSelector = async (...a) => { const r = await sel(...a); await settle(); return r; };
  return p;
}

const launch = async (...a) => {
  const b = await chromium.launch(...a), newContext = b.newContext.bind(b);
  b.newContext = async (...o) => {
    const c = await newContext(...o), newPage = c.newPage.bind(c);
    c.newPage = async () => patch(await newPage());
    return c;
  };
  return b;
};
module.exports = { chromium: { launch }, devices };
