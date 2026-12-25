// 「もっと見る」をキーボードで押したあと、新しく出た最初の記事へ選択位置が移ることの確認：node tests/morefocus.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero'); await p.waitForTimeout(400);
    // ダミーデータは件数が少ないので、400件（100媒体）足す
    await p.evaluate(() => { for (let k = 0; k < 400; k++) latest.push({ t: `続きテスト${k}`, l: `https://example.com/mf${k}`, s: `続き媒体${k % 100}`, d: new Date(Date.now() - k * 6e5).toISOString(), g: ['ai'], _h: `続きテスト${k}` }); });
    const count = () => p.locator('#main article').count();
    const more = p.locator('#main [data-more]');
    const show = async n => { await p.evaluate(n => { document.activeElement.blur(); scrollTo(0, 0); shown = n; render(); }, n); await p.waitForTimeout(100); };
    // 選択位置が n 番目（0から）の記事の見出しにあり、画面の中に見えているか
    const at = n => p.evaluate(n => { const a = document.activeElement, r = a.getBoundingClientRect();
      return a === document.querySelectorAll('#main article')[n]?.querySelector('a[data-link]') && a.matches(':focus-visible') && r.top >= 48 && r.bottom <= innerHeight; }, n);
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 120));
    const grew = n => p.waitForFunction(n => document.querySelectorAll('#main article').length > n, n);
    const press = async (where, key) => {
      const n = await count();
      await p.keyboard.press('Shift'); await more.focus(); await p.keyboard.press(key); await grew(n);
      if (!await at(n)) ng(`${where} ${key} → ${await who()}`);
    };
    // 自動の読み込みが終わった後（150件〜）のボタン。注目順と新着順
    for (const sort of ['pop', 'new']) {
      await p.evaluate(s => { browseSort = s; }, sort); await show(150);
      await press(sort, 'Enter'); await press(sort, 'Space');
      if (shots && sort === 'new') await p.screenshot({ path: `${shots}/${name}-morefocus.png` });
    }
    // 続けて Tab で、その記事の中のボタンへ進める
    await p.keyboard.press('Tab');
    if (!await p.evaluate(() => document.activeElement.matches('#main article button, #main article a'))) ng(`Tab → ${await who()}`);
    // ボタンを選んだところで自動の読み込みが動いたときも、選択位置を失わない
    await show(30);
    { const n = await count(); await p.keyboard.press('Shift'); await more.focus(); await grew(n); await p.waitForTimeout(300);
      if (!await at(n)) ng(`auto load on the button → ${await who()}`); }
    // ほかの場所を選んでいるときの自動の読み込みでは動かさない
    await show(30);
    { const n = await count(); await p.keyboard.press('Shift'); await p.locator('#q').focus();
      await more.evaluate(e => e.scrollIntoView()); await grew(n); await p.waitForTimeout(300);
      if (!await p.evaluate(() => document.activeElement.id === 'q')) ng(`auto load moved the focus → ${await who()}`); }
    // マウス・指で押したときは選択位置を付けない
    await show(150);
    { const n = await count(); await more.click(); await grew(n);
      if (!await p.evaluate(() => document.activeElement === document.body)) ng(`focus after a mouse click: ${await who()}`); }
    // 検索結果（一覧・媒体ごと）
    await p.locator('#q').fill('続きテスト'); await p.keyboard.press('Enter'); await p.waitForSelector('.sbox #sort');
    await p.waitForFunction(() => !document.querySelector('#main .progress')); await p.waitForTimeout(500);
    await p.evaluate(() => { searchView = 'list'; }); await show(150); await press('search', 'Enter');
    await p.evaluate(() => { searchView = 'src'; }); await show(150); await press('search by source', 'Enter');
    // 過去の記事が届いただけの描き直しでは「もっと見る」のまま（どちらの見せ方でも、記事の数が増えても）
    for (const v of ['list', 'src']) {
      await p.evaluate(v => { searchView = v; }, v); await show(150); await p.keyboard.press('Shift'); await more.focus();
      await p.evaluate(() => { document.querySelector('#main article').dataset.old = '1';
        for (let k = 0; k < 9; k++) latest.push({ t: `続きテスト追加${k}`, l: `https://example.com/mg${searchView}${k}`, s: '続き媒体0', d: new Date().toISOString(), g: ['ai'], _h: `続きテスト追加${k}` });
        render(); });
      await p.waitForFunction(() => { const s = document.querySelector('#main article'); return s && !s.dataset.old; });
      if (!await p.evaluate(() => document.activeElement.matches('#main [data-more]'))) ng(`redraw (${v}) → ${await who()}`);
    }
    console.log(`[${name}] more focus: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: morefocus ${errors} errors` : 'OK: morefocus');
  process.exit(errors ? 1 : 0);
})();
