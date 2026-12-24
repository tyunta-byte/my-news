// ⋯ メニューの矢印キー操作の確認：node tests/menukeys.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const btn = p.locator('#main article').nth(2).locator('[data-imenu]');
    const isOpen = () => p.locator('#imenu:not([hidden])').count();
    // 選択中の項目：🔇 を除いた行の番号（🔇 なら「番号m」、メニューの外なら「外」、印が見えていなければ「?」）
    const at = () => p.evaluate(() => { const a = document.activeElement, m = document.querySelector('#imenu');
      if (!m.contains(a)) return '外';
      const rows = [...m.querySelectorAll('button:not(.imw)')], mute = a.classList.contains('imw');
      return rows.indexOf(mute ? a.parentElement.querySelector('button') : a) + (mute ? 'm' : '') + (a.matches(':focus-visible') ? '' : '?'); });
    const key = async (k, want) => { await p.keyboard.press(k); const g = await at(); if (g !== String(want)) ng(`${k}: ${g} (expected ${want})`); };
    await btn.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    const y0 = await p.evaluate(() => scrollY);
    // キーボードで開く：最初の項目が選ばれていて、↑↓・Home・End で動く。端では反対側へ
    await btn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const n = await p.locator('#imenu button:not(.imw)').count();
    console.log(`[${name}] menu keys:`, n, await at());
    if (n < 5 || await at() !== '0') ng('first item after opening by keyboard');
    await key('ArrowDown', 1); await key('ArrowDown', 2); await key('ArrowUp', 1); await key('Home', 0); await key('ArrowUp', n - 1);
    await key('ArrowDown', 0); await key('End', n - 1); await key('Home', 0); await key('ArrowRight', 0);
    // 検索の語の行：→ で 🔇、← で語へ。🔇 からの ↓ は次の行
    const w = await p.evaluate(() => [...document.querySelectorAll('#imenu button:not(.imw)')].findIndex(x => x.parentElement.querySelector(':scope > .imw')));
    if (w < 0) ng('no word row in test data');
    else { for (let k = 1; k <= w; k++) await key('ArrowDown', k);
      await key('ArrowRight', w + 'm'); await key('ArrowLeft', w); await key('ArrowRight', w + 'm');
      if (shots) await p.screenshot({ path: `${shots}/${name}-menukeys-mute.png` });
      await key('ArrowDown', w + 1); await key('ArrowUp', w); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-menukeys.png` });
    if (!await isOpen() || await p.evaluate(() => scrollY) !== y0) ng('page scrolled or menu closed');
    await p.keyboard.press('Escape');
    if (await isOpen() || !await btn.evaluate(e => e === document.activeElement)) ng('escape returns to the button');
    // 閉じているときの End は、いつもどおりページを動かす
    await p.keyboard.press('End'); await p.waitForTimeout(500);
    if (await p.evaluate(() => scrollY) <= y0) ng('End key blocked while menu is closed');
    // マウス・指で開いた直後：↓ は最初、↑ は最後の項目から
    const first = async (k, want) => { await p.evaluate(() => document.activeElement.blur()); await btn.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
      await p.mouse.click(5, 5); await btn.click(); await p.waitForTimeout(150); await key(k, want); await p.keyboard.press('Escape'); };
    await first('ArrowUp', n - 1);
    // Enter で実行できる
    await btn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    for (let k = 0; k < n && !await p.evaluate(() => document.activeElement.matches('[data-iread]')); k++) await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    if (await isOpen() || !await p.locator('#main article').nth(2).evaluate(e => e.classList.contains('read'))) ng('run item with Enter');
    // j/k で選んだ記事のメニューを . で開閉する（j の直後、なめらかに動いている途中でも開いたまま）
    await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await p.waitForTimeout(300);
    await p.keyboard.press('.'); await p.waitForTimeout(150);
    if (await isOpen()) ng('. opened a menu with no article selected');
    for (let k = 0; k < 6; k++) await p.keyboard.press('j');
    await p.keyboard.press('.'); await p.waitForTimeout(700);
    const kb = p.locator('#main article.kb'), link = () => kb.locator('a[data-link]').first().getAttribute('data-link'), l0 = await link();
    if (!await isOpen() || await at() !== '0' || await kb.locator('[data-imenu]').getAttribute('aria-expanded') !== 'true') ng(`. opens the menu of the selected article: ${await at()}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-dotmenu.png` });
    await p.keyboard.press('j'); if (!await isOpen() || await link() !== l0) ng('j moved the selection behind the menu');
    await p.keyboard.press('.'); if (await isOpen() || !await kb.locator('[data-imenu]').evaluate(e => e === document.activeElement)) ng('. closes the menu');
    // 記事を選んだままでも、Enter は記事を開かずメニューの項目を実行する
    const pages = c.pages().length, was = await kb.evaluate(e => e.classList.contains('read'));
    await p.keyboard.press('.'); await p.waitForTimeout(150);
    for (let k = 0; k < n && !await p.evaluate(() => document.activeElement.matches('[data-iread]')); k++) await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    if (await isOpen() || c.pages().length !== pages || await kb.evaluate(e => e.classList.contains('read')) === was) ng('Enter runs the menu item while an article is selected');
    // キーボードで実行したあと、選択位置がその記事の ⋯ ボタンに戻る。記事が消えたら次の記事へ（j/k の選択も移る）
    const run = async sel => { for (let k = 0; k < 2 * n && !await p.evaluate(s => document.activeElement.matches(s), sel); k++) await p.keyboard.press('ArrowDown');
      if (!await p.evaluate(s => document.activeElement.matches(s), sel)) ng('item not found: ' + sel);
      await p.keyboard.press('Enter'); await p.waitForTimeout(300); };
    const back = () => p.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect();
      return a.matches('#main [data-imenu]:focus-visible') && r.top >= 46 && r.bottom <= innerHeight ? a.dataset.imenu : `外（${a.tagName} ${Math.round(r.top)}）`; });
    const links = () => p.$$eval('#main article [data-imenu]', xs => xs.map(x => x.dataset.imenu));
    if (await back() !== l0) ng(`focus after read toggle: ${await back()}`);
    for (const sel of ['[data-ifav]', '[data-ifav]']) {  // 一覧を描き直す項目（登録して、外して元どおり）
      await p.keyboard.press('.'); await p.waitForTimeout(150); await run(sel);
      if (await back() !== l0) ng(`focus after ${sel}: ${await back()}`); }
    const before = await links(), next = before[before.indexOf(l0) + 1];
    await p.keyboard.press('.'); await p.waitForTimeout(150); await run('[data-ihide]');
    if ((await links()).includes(l0) || await back() !== next || await link() !== next) ng(`focus after hiding: ${await back()} (expected ${next})`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-menuback.png` });
    await p.keyboard.press('.'); await p.waitForTimeout(150); await run('[data-imutesrc]');
    if ((await links()).includes(next) || (await back()).startsWith('外')) ng(`focus after muting the source: ${await back()}`);
    // マウス・指で実行したときは選択位置を動かさない
    const b1 = p.locator('#main article').nth(1).locator('[data-imenu]');
    await b1.click(); await p.waitForTimeout(150); await p.locator('#imenu [data-iread]').click(); await p.waitForTimeout(200);
    if (await p.evaluate(() => document.activeElement.matches('#main [data-imenu]'))) ng('focus moved after a mouse click');
    // 画面の外まで動かしたあとでも、選んだ記事の所へ戻って開く
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(300);
    await p.keyboard.press('.'); await p.waitForTimeout(300);
    const top = await kb.evaluate(e => e.getBoundingClientRect().top), bt = await kb.locator('[data-imenu]').evaluate(e => { const r = e.getBoundingClientRect(); return [r.top, innerHeight - r.bottom]; });
    if (!await isOpen() || top < 46 || bt.some(v => v < 0)) ng(`. after scrolling away: ${top} ${bt}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-dotmenu-back.png` });
    await p.keyboard.press('Escape');
    // 検索欄で打つ . は文字のまま
    await p.locator('#q').focus(); await p.keyboard.press('.'); await p.waitForTimeout(150);
    if (await isOpen() || await p.locator('#q').inputValue() !== '.') ng('. in the search box');
    await p.locator('#q').fill(''); await p.waitForTimeout(500); await p.keyboard.press('Escape');
    // 画面の低い端末：End で一番下の項目がメニューの中で見える位置まで動く
    await p.reload(); await p.waitForSelector('.hero');  // 記事の選択を外す
    await p.setViewportSize({ width: 375, height: 420 }); await btn.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    await btn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150); await p.keyboard.press('End'); await p.waitForTimeout(150);
    const box = await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), m = document.querySelector('#imenu').getBoundingClientRect(); return [r.top - m.top, m.bottom - r.bottom]; });
    if (!await isOpen() || await at() === '外' || box.some(v => v < -1)) ng('last item not visible on small screen');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: menukeys ${errors} errors` : 'OK: menukeys');
  process.exit(errors ? 1 : 0);
})();
