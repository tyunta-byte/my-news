// 画面の動作確認（記事の ⋯ メニュー（媒体のミュート・お気に入り・隠す・語のミュート））：node tests/smoke-menu.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// 時間短縮のため smoke*.js に分けて同時に走らせる。ページのエラーが出ないこと、主な操作が動くことを、パソコンとスマホの画面サイズで確かめる
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  // パソコンとスマホは別々のブラウザ環境なので、同時に進めて待ち時間を半分にする
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]].map(async ([name, ctxOpt]) => {
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero', { timeout: 10000 });
    // 記事の ⋯ メニュー：語で検索の候補と媒体ミュートが出る。ミュートすると消え、「元に戻す」で戻る
    await p.waitForTimeout(2000);  // 共有のお知らせが消えるのを待つ
    const mb = p.locator('main .row [data-imenu]').first(); await mb.scrollIntoViewIfNeeded();
    const msrc = await p.locator('main .row').first().locator('.thumb .src').textContent();
    await mb.click(); await p.waitForTimeout(200);
    const mitems = await p.locator('#imenu:not([hidden]) button').allTextContents();
    console.log(`[${name}] item menu:`, mitems.join(' / '));
    if (shots) await p.screenshot({ path: `${shots}/${name}-imenu.png` });
    if (!mitems.some(t => t.includes(msrc))) { errors++; console.log(`[${name}] NG: item menu has no mute`); }
    const mdate = await p.locator('#imenu:not([hidden]) .idate').textContent().catch(() => '');
    console.log(`[${name}] item menu date:`, mdate);
    if (!/\d+月\d+日（.）\s*\d\d:\d\d 公開/.test(mdate)) { errors++; console.log(`[${name}] NG: item menu has no exact date`); }
    const mbox = await p.locator('#imenu').boundingBox(), vw = p.viewportSize().width;
    if (!mbox || mbox.x < 0 || mbox.x + mbox.width > vw) { errors++; console.log(`[${name}] NG: item menu off screen`); }
    await p.locator('#imenu [data-imutesrc]').click(); await p.waitForTimeout(300);
    const mleft = (await p.locator('main .row .thumb .src').allTextContents()).filter(t => t === msrc).length;
    if (mleft) { errors++; console.log(`[${name}] NG: muted source still shown`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.evaluate(() => JSON.parse(localStorage.getItem('muteSources') || '[]').length)) { errors++; console.log(`[${name}] NG: item menu undo failed`); }
    // ⋯ メニューの「見出しとリンクをコピー」：見出し＋リンクがクリップボードに入り、お知らせが出る
    await p.waitForTimeout(300);
    await p.evaluate(() => { window.__copied = null; window.__shared = null; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }); } catch (e) {} });
    await p.locator('main .row [data-imenu]').first().click(); await p.waitForTimeout(200);
    await p.locator('#imenu [data-icopy]').click(); await p.waitForTimeout(300);
    const icopied = await p.evaluate(() => window.__copied || (window.__shared && window.__shared.text)), ictoast = await p.evaluate(() => document.querySelector('#toast')?.textContent || '');
    console.log(`[${name}] menu copy:`, JSON.stringify(icopied || '').slice(0, 80), '|', ictoast);
    if (!icopied || !/\nhttps?:/.test(icopied) || !ictoast.includes('コピーしました')) { errors++; console.log(`[${name}] NG: menu copy failed`); }
    if (await p.locator('#imenu:not([hidden])').count()) { errors++; console.log(`[${name}] NG: item menu stays open after copy`); }
    // ⋯ メニューの「お気に入りに」：その媒体の記事に ♥、表示設定に一覧、外すと消える
    await p.waitForTimeout(300);
    const frow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await frow.scrollIntoViewIfNeeded();
    await frow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    const fsrc = await p.locator('#imenu [data-ifav]').getAttribute('data-ifav');
    await p.locator('#imenu [data-ifav]').click(); await p.waitForTimeout(300);
    const fhearts = await p.locator('main .row .badge.fav').count();
    const flist = await p.locator('#favSrcList').textContent();
    console.log(`[${name}] fav source:`, fsrc, '| hearts', fhearts, '|', flist.trim());
    if (shots) await p.screenshot({ path: `${shots}/${name}-fav.png` });
    if (!fhearts || !flist.includes(fsrc)) { errors++; console.log(`[${name}] NG: fav source failed`); }
    // お気に入りだけを見る：「♥ お気に入り N件」を押すとその媒体の記事だけ、もう一度押すと元に戻る
    const favb = p.locator('main [data-favonly]');
    if (!/お気に入り \d+件/.test(await favb.textContent().catch(() => ''))) { errors++; console.log(`[${name}] NG: fav filter button missing`); }
    else { const nAll = await p.locator('main article').count();
      await favb.click(); await p.waitForTimeout(150);
      const nf = await p.locator('main article').count(), nh = await p.locator('main article:has(.badge.fav)').count();
      console.log(`[${name}] fav only:`, nf, 'of', nAll);
      if (!nf || nf !== nh) { errors++; console.log(`[${name}] NG: fav filter wrong (${nh}/${nf})`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-favonly.png` });
      await p.locator('main [data-favonly]').click(); await p.waitForTimeout(150);
      if (await p.locator('main article').count() !== nAll) { errors++; console.log(`[${name}] NG: fav filter not cleared`); } }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.locator('main .row .badge.fav').count() || await p.evaluate(() => JSON.parse(localStorage.getItem('favSources') || '[]').length)) {
      errors++; console.log(`[${name}] NG: fav undo failed`); }
    // ⋯ メニューの「この記事を隠す」：その記事だけ消え、「元に戻す」で戻る
    await p.waitForTimeout(300);
    const hrow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await hrow.scrollIntoViewIfNeeded();
    const hlink = await hrow.locator('[data-imenu]').getAttribute('data-imenu');
    await hrow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    await p.locator('#imenu [data-ihide]').click(); await p.waitForTimeout(300);
    const hgone = !(await p.evaluate(l => [...document.querySelectorAll('main [data-imenu]')].some(b => b.dataset.imenu === l), hlink));
    const hnote = await p.locator('#hiddenNote').textContent();
    console.log(`[${name}] hide article:`, hgone, '|', hnote);
    if (shots) await p.screenshot({ path: `${shots}/${name}-hide.png` });
    if (!hgone || !hnote.includes('1件')) { errors++; console.log(`[${name}] NG: hide article failed`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.evaluate(() => JSON.parse(localStorage.getItem('hiddenArts') || '[]').length)) { errors++; console.log(`[${name}] NG: hide undo failed`); }
    // 隠した記事の一覧：2件隠して「一覧を見る」→ 1件だけ「戻す」→「取り消す」で元の順に戻る。見出しの記録がない古い記事も戻せる
    { const hs = () => p.evaluate(() => JSON.parse(localStorage.getItem('hiddenArts') || '[]'));
      const titles = [];
      for (let k = 0; k < 2; k++) {
        const r = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await r.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);  // 固定のタブに隠れたまま押すとスクロールが起きてメニューが閉じるので、中央に置いてから開く
        titles.unshift(await r.locator('h3').textContent());
        await r.locator('[data-imenu]').click(); await p.waitForTimeout(200);
        await p.locator('#imenu [data-ihide]').click(); await p.waitForTimeout(300);
      }
      await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('hiddenArts')); localStorage.setItem('hiddenArts', JSON.stringify([...a, 'https://example.com/gone'])); });
      await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
      const h0 = await hs();
      await p.locator('[data-hidlist]').click(); await p.waitForTimeout(200);
      const lt = await p.locator('#hidList li a').allTextContents();
      if (shots) { await p.locator('#muteBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-hidlist.png` }); }
      const y0 = (await p.locator('#hiddenNote').boundingBox()).y;
      await p.locator('#hidList [data-unhide]').first().click(); await p.waitForTimeout(300);
      const h1 = await hs(), y1 = (await p.locator('#hiddenNote').boundingBox()).y;
      const back = await p.evaluate(l => [...document.querySelectorAll('main [data-imenu]')].some(x => x.dataset.imenu === l), h0[0]);
      await p.locator('#toast button').click(); await p.waitForTimeout(300);
      const h2 = await hs();
      console.log(`[${name}] hidden list:`, lt.length, '| after restore', h1.length, 'back', back, '| undo', h2.length, '| shift', Math.round(y1 - y0));
      if (lt.length !== 3 || lt[0] !== titles[0] || lt[1] !== titles[1] || h1.join() !== h0.slice(1).join() || !back || h2.join() !== h0.join() || Math.abs(y1 - y0) > 2) {
        errors++; console.log(`[${name}] NG: hidden list restore failed`); }
      await p.locator('#hidList [data-unhide]').last().click(); await p.waitForTimeout(300);
      if ((await hs()).includes('https://example.com/gone')) { errors++; console.log(`[${name}] NG: old hidden article not restored`); }
      await p.locator('[data-unhideall]').click(); await p.waitForTimeout(300);
      if ((await hs()).length || await p.locator('#hidList').count()) { errors++; console.log(`[${name}] NG: unhide all failed`); }
      await p.evaluate(() => scrollTo(0, 0)); }
    // ⋯ メニューの「🔇（この語をミュート）」：その語を含む記事が消え、「元に戻す」で戻る
    await p.waitForTimeout(300);
    const wrow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await wrow.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    await wrow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    if (await p.locator('#imenu [data-imuteword]').count()) {
      const mw = await p.locator('#imenu [data-imuteword]').first().getAttribute('data-imuteword');
      const nBefore = await p.locator('main article').count();
      await p.locator('#imenu [data-imuteword]').first().click(); await p.waitForTimeout(300);
      const mws = await p.evaluate(() => JSON.parse(localStorage.getItem('muteWords') || '[]'));
      const still = await p.evaluate(w => [...document.querySelectorAll('main .feed .row h3')].some(h => h.textContent.normalize('NFKC').toLowerCase().includes(w.normalize('NFKC').toLowerCase())), mw);
      console.log(`[${name}] mute word:`, mw, '|', mws.join(','), '| rows', nBefore, '->', await p.locator('main article').count());
      if (shots) await p.screenshot({ path: `${shots}/${name}-muteword.png` });
      if (!mws.includes(mw) || still) { errors++; console.log(`[${name}] NG: mute word from menu failed`); }
      await p.locator('#toast button').click(); await p.waitForTimeout(300);
      if (await p.evaluate(() => JSON.parse(localStorage.getItem('muteWords') || '[]').length)) { errors++; console.log(`[${name}] NG: mute word undo failed`); }
    } else { await p.keyboard.press('Escape'); console.log(`[${name}] mute word: no candidate`); }
    if (mitems.length > 1) { await mb.click(); await p.waitForTimeout(200);
      const w = await p.locator('#imenu [data-q]').first().textContent(); await p.locator('#imenu [data-q]').first().click(); await p.waitForTimeout(1200);
      const qv = await p.inputValue('#q'); console.log(`[${name}] item menu search:`, qv);
      if (!qv || !w.includes(qv)) { errors++; console.log(`[${name}] NG: item menu search failed`); }
      await p.fill('#q', ''); await p.waitForTimeout(400); }
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: smoke-menu ${errors} errors` : 'OK: smoke-menu');
  process.exit(errors ? 1 : 0);
})();
