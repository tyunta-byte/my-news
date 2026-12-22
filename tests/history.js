// 「最近開いた記事」の絞り込みの確認：node tests/history.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    const seed = async n => {
      await p.evaluate(n => localStorage.setItem('history', JSON.stringify(Array.from({ length: n }, (_, k) => ({
        t: k % 5 === 4 ? `ＡＩ半導体の新工場 その${k} <b>` : `きょうの天気と暮らしの話題 その${k}`, l: `https://example.com/h${k}`,
        s: k === 9 ? 'テスト経済' : 'テスト新聞', at: new Date(Date.now() - k * 36e5).toISOString() })))), n);
      await p.reload(); await p.waitForSelector('.hero');
    };
    const rows = () => p.locator('#hist li a').count(), cnt = () => p.locator('#histCount').textContent();
    await p.goto(url); await p.waitForSelector('.hero');
    await seed(8);
    if (await p.locator('#histQ').isVisible()) ng('filter shown with 8 items');
    await seed(12);
    if (!await p.locator('#histQ').isVisible() || await rows() !== 8) ng('filter not shown with 12 items');
    // 全角・半角の違いを問わず、最初の8件より後ろ（10件目）も見つかる
    await p.fill('#histQ', 'ai 半導体');
    console.log(`[${name}] history filter:`, await rows(), await cnt());
    if (await rows() !== 2 || await cnt() !== '2／12件' || !await p.locator('#hist mark').count() || await p.locator('#hist b').count()) ng('filter by title');
    if (await p.locator('#histActs button').count()) ng('buttons shown while filtering');
    await p.locator('#histBox').evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histq.png` });
    await p.fill('#histQ', 'テスト経済'); if (await rows() !== 1) ng('filter by source');
    await p.fill('#histQ', '該当なしの語');
    if (await rows() || !(await p.locator('#hist').textContent()).includes('一致する記事は履歴にありません')) ng('empty message');
    await p.press('#histQ', 'Escape'); if (await rows() !== 8 || await cnt() !== '12件') ng('escape');
    await p.fill('#histQ', 'ai'); await p.locator('#histQClear').click();
    if (await rows() !== 8 || await p.locator('#histQClear').isVisible()) ng('clear button');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histq-off.png` });
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: history ${errors} errors` : 'OK: history');
  process.exit(errors ? 1 : 0);
})();
