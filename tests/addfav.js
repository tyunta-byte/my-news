// 「♥ お気に入りの媒体」の欄から媒体を選んで追加する動きの確認：node tests/addfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero');
    const [src, muted] = await p.evaluate(() => { const s = latest.find(i => !i.en).s; return [s, latest.find(i => i.s !== s).s]; });
    if (!muted) ng('no source to mute');
    await p.evaluate(m => localStorage.setItem('muteSources', JSON.stringify([m])), muted);
    await p.reload(); await p.waitForSelector('.hero');
    const sel = p.locator('#favIn'), add = p.locator('#favForm button'), undo = p.locator('#toast button');
    const opts = () => sel.locator('option').evaluateAll(l => l.slice(1).map(o => o.textContent));
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('favSources') || '[]'));
    const top = () => p.locator('#favForm').evaluate(e => e.getBoundingClientRect().top);
    // スマホ：まだ1つも登録していなくても、タブ下のボタンから（欄を閉じていても開いて）追加欄へ移れる
    const go = p.locator('#quick [data-gofav]');
    if (name === 'mobile') {
      if (!(await go.textContent()).includes('媒体を登録')) ng(`quick label ${await go.textContent()}`);
      await p.evaluate(() => setFold($('#favBox'), true));
      await go.scrollIntoViewIfNeeded(); if (shots) await p.screenshot({ path: `${shots}/${name}-addfav-quick.png` });
      await go.click();
      await p.waitForFunction(() => { const r = document.querySelector('#favForm').getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }).catch(() => ng('quick button did not reach the form'));
    }
    // 候補には直近の記事のある媒体が並び、ミュート中の媒体は出ない
    let o = await opts();
    if (!o.includes(src) || o.includes(muted)) ng(`options ${o}`);
    // 選ばずに押しても何も起きない
    await add.click(); if ((await stored()).length) ng('added without choosing');
    // 追加すると札と ♥ が出て、候補から消え、欄は動かない
    await sel.selectOption(src); await p.locator('#favBox').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    const y = await top(); await add.click(); await p.waitForTimeout(300); const y1 = await top();
    const t = await p.locator('#toast').textContent(), hearts = () => p.locator('main .badge.fav').count();
    console.log(`[${name}] add fav:`, t, y, y1);
    if ((await stored()).join() !== src || !await p.locator(`[data-unfav="${src}"]`).isVisible() || !await hearts()) ng('not added');
    if (name === 'mobile' && !(await go.textContent()).includes('媒体（1）')) ng(`quick label after add ${await go.textContent()}`);
    if ((await opts()).includes(src) || await sel.inputValue()) ng('still in options');
    if (!t.includes('を追加しました')) ng(`toast ${t}`);
    if (Math.abs(y1 - y) > 2) ng('form moved');
    const vw = await p.evaluate(() => innerWidth), r = await p.locator('#favForm').boundingBox(), q = await add.boundingBox();
    if (r.x < 0 || q.x + q.width > vw || q.height > 45) ng(`layout ${JSON.stringify([r, q])}`);
    if (shots) { await p.screenshot({ path: `${shots}/${name}-addfav.png` }); await p.locator('#favBox').screenshot({ path: `${shots}/${name}-addfav-box.png` }); }
    // 元に戻す
    await undo.click();
    if ((await stored()).length || await hearts() || !(await opts()).includes(src)) ng('undo failed');
    if (name === 'mobile' && !(await go.textContent()).includes('媒体を登録')) ng('quick label after undo');
    // 上限の50媒体に達していたら、増やさずに知らせる（欄からも ⋯ メニューからも）
    await p.evaluate(() => { setFav(Array.from({ length: 50 }, (_, k) => 'テスト媒体' + k)); render(); renderSide(); });
    const full = async how => { const t = await p.locator('#toast').textContent();
      if (!t.includes('50媒体まで') || (await stored()).length !== 50 || (await stored()).includes(src)) ng(`limit (${how}): ${t}`); };
    await sel.selectOption(src); await add.click(); await full('form');
    await p.evaluate(() => { toast('-'); scrollTo(0, 0); }); await p.waitForTimeout(300);
    await p.locator('main [data-imenu]').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.locator('main [data-imenu]').first().click(); await p.locator('#imenu [data-ifav]').click(); await full('menu');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: addfav ${errors} errors` : 'OK: addfav');
  process.exit(errors ? 1 : 0);
})();
