// お気に入りの媒体の並べ替え（登録した順／件数の多い順）の確認：node tests/favsort.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'], viewport: { width: 360, height: 664 } }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    const seed = async l => { await p.evaluate(l => localStorage.setItem('favSources', JSON.stringify(l)), l); await p.reload(); await p.waitForSelector('#favSrcList [data-unfav]'); };
    const order = () => p.locator('#favSrcList [data-unfav]').evaluateAll(l => l.map(e => e.dataset.unfav).join());
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('favSources')).join());
    const btn = k => p.locator(`[data-favsort="${k}"]`);
    // ダミーデータは1媒体1件ずつなので、3件を同じ媒体にして件数に差をつける
    await c.route('**/latest.json*', async r => { const res = await r.fetch(); const j = await res.json();
      const l = j.items.filter(i => i.p); l[1].s = l[2].s = l[0].s; await r.fulfill({ response: res, json: j }); });
    await p.goto(url); await p.waitForSelector('.hero');
    if (await btn('count').isVisible()) ng('sort shown with no favorites');
    // 件数の違う媒体を2つ選び、記事のない媒体の間に少ない方を先にして入れる
    const [few, many] = await p.evaluate(() => {
      const n = {}; for (const i of latest) n[i.s] = (n[i.s] || 0) + 1;
      const l = Object.entries(n).sort((a, b) => b[1] - a[1]); return [l.find(x => x[1] < l[0][1])[0], l[0][0]]; });
    const z = k => 'テスト媒体' + k, list = [z(1), z(2), few, z(3), z(4), many, z(5), z(6), z(7), z(8)];
    const sorted = [many, few, ...[1, 2, 3, 4, 5, 6, 7, 8].map(z)].join();
    await seed(list.slice(0, 9));
    if (await btn('count').isVisible()) ng('sort shown with 9 sources');
    await seed(list);
    if (!await btn('count').isVisible() || await order() !== list.join()) ng('default order');
    await btn('count').scrollIntoViewIfNeeded(); await p.waitForTimeout(100);
    const y0 = (await btn('count').boundingBox()).y;
    await btn('count').click(); await p.waitForTimeout(100);
    if (Math.abs((await btn('count').boundingBox()).y - y0) > 2) ng('buttons moved');
    console.log(`[${name}] fav sort:`, await order());
    if (await order() !== sorted) ng('count order');
    if (await stored() !== list.join()) ng('stored order changed');
    if (await btn('count').getAttribute('aria-pressed') !== 'true' || await btn('added').getAttribute('aria-pressed') !== 'false') ng('aria-pressed');
    await p.locator('#favBox').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-favsort.png` });
    await p.reload(); await p.waitForSelector('#favSrcList [data-unfav]');
    if (await order() !== sorted) ng('not kept after reload');
    // 並べ替え中にキーボードで外すと、見た目で次の札へ選択が移る。10件を切っても並びとボタンは残り、「元に戻す」で登録の順番も戻る
    await p.keyboard.press('Shift'); await p.locator(`[data-unfav="${many}"]`).focus(); await p.keyboard.press('Enter');
    const f = await p.evaluate(() => document.activeElement.getAttribute('data-unfav'));
    if (f !== few) ng(`focus after unfav: ${f}`);
    if (!await btn('added').isVisible() || await order() !== sorted.split(',').slice(1).join()) ng('sort lost below 10');
    await p.locator('#toast button').click();
    if (await stored() !== list.join() || await order() !== sorted) ng('undo while sorted');
    await btn('added').click();
    if (await order() !== list.join()) ng('back to added order');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: favsort ${errors} errors` : 'OK: favsort');
  process.exit(errors ? 1 : 0);
})();
