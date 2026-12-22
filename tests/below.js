// ⋯ メニューの「この記事より下を既読にする」の確認：node tests/below.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// 注目・新着の両方で、押した記事と上の記事は未読のまま、下の記事だけが既読になり、「元に戻す」で戻ることを確かめる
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
    await p.goto(url); await p.waitForSelector('.hero');
    const flags = () => p.locator('#main article').evaluateAll(es => es.map(e => e.classList.contains('read')));
    const openMenu = async n => {
      const m = p.locator('#main article').nth(n).locator('[data-imenu]');
      await m.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
      await m.click(); await p.waitForTimeout(200);
    };
    for (const sort of ['pop', 'new']) {
      await p.locator(`[data-bsort=${sort}]:visible`).click(); await p.waitForTimeout(200);
      const before = await flags(), k = 3;
      await openMenu(k);
      const box = await p.locator('#imenu').boundingBox(), vp = p.viewportSize();
      if (!box || box.x < 0 || box.x + box.width > vp.width || box.y < 0 || box.y + box.height > vp.height) ng('menu off screen');
      if (shots && sort === 'pop') await p.screenshot({ path: `${shots}/${name}-below-menu.png` });
      const label = await p.locator('#imenu [data-ibelow]').textContent();
      await p.locator('#imenu [data-ibelow]').click(); await p.waitForTimeout(200);
      const after = await flags(), t = await p.locator('#toast').textContent();
      if (shots && sort === 'pop') await p.screenshot({ path: `${shots}/${name}-below.png` });
      console.log(`[${name}] read below (${sort}):`, label, '|', after.map(Number).join(''), '|', t);
      if (before.some(Boolean) || after.length !== before.length || after.length < k + 2 || after.some((r, i) => r !== i > k)) ng(`read below (${sort})`);
      if (label.match(/([\d,]+)件/)[1] !== t.match(/^([\d,]+)件/)?.[1]) ng('count in menu differs from toast');
      // 下に未読がなくなったら、メニューに出さない
      await openMenu(k);
      if (await p.locator('#imenu [data-ibelow]').count()) ng('offered with nothing unread below');
      await p.keyboard.press('Escape');
      await p.locator('#toast button').click(); await p.waitForTimeout(200);
      if ((await flags()).some(Boolean)) ng(`undo read below (${sort})`);
    }
    // 検索結果では出さない
    await p.fill('#q', '首相'); await p.waitForTimeout(1200);
    const sm = p.locator('#main [data-imenu]').first();
    if (await sm.count()) { await sm.click(); await p.waitForTimeout(200);
      if (await p.locator('#imenu [data-ibelow]').count()) ng('offered in search results'); }
    else ng('no search results to check');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: below ${errors} errors` : 'OK: below');
  process.exit(errors ? 1 : 0);
})();
