// 「同じニュースを報じた記事」の一覧で、お気に入りの媒体を先頭に並べることの確認：node tests/clusterfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', devices['iPhone 13']]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero'); await p.waitForTimeout(400);
    // 同じニュース5件：媒体1〜5。何もなければ説明の長い順（媒体1が先頭）
    await p.evaluate(() => { for (const k of [1, 2, 3, 4, 5]) latest.push({ t: `まとめ順の確認${k}`, l: `https://example.com/cf${k}`, s: `媒体${k}`,
      x: 'あ'.repeat(60 - k * 10), d: new Date(Date.now() - k * 36e5).toISOString(), g: ['ai'], c: 'cf', n: 5, _h: 'まとめ順の確認' }); render(); });
    const setF = f => p.evaluate(f => { setFav(f); render(); renderSide(); }, f);
    const want = async (exp, fav, m) => {
      const r = (await p.locator('#main article h3').allTextContents()).map(t => t.slice(-1)).join('');
      if (r !== exp) ng(`${m}: ${r}（正しくは ${exp}）`);
      if ((await p.locator('#main .hint').textContent()).includes('お気に入りの媒体を先頭に') !== fav) ng(`${m}: hint`);
    };
    await p.locator('#main article [data-cluster="cf"]').first().click(); await p.waitForSelector('#main [data-back]');
    await want('12345', false, 'no favorites');
    await setF(['このニュースにない媒体']); await want('12345', false, 'no matching favorites');
    // お気に入りどうし・ほかの媒体どうしの順番は、登録の順ではなく従来どおり
    await setF(['媒体5', '媒体3']); await want('35124', true, 'favorites first');
    if (await p.locator('#main article .badge.fav').count() !== 2) ng('heart marks');
    const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`overflows by ${w}px`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-clusterfav.png` });
    await setF([]); await want('12345', false, 'favorites removed');
    console.log(`[${name}] clusterfav: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: clusterfav ${errors} errors` : 'OK: clusterfav');
  process.exit(errors ? 1 : 0);
})();
