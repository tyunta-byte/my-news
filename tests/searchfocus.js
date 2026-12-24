// 検索結果のボタンをキーボードで使ったあと、選択位置が残ることの確認：node tests/searchfocus.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url + '#q=' + encodeURIComponent('発表 OR 雇用保険 OR 日経平均 OR 台風 OR 大谷翔平 OR 札幌 OR enzyme')); await p.waitForSelector('.sbox [data-save]');
    await p.waitForFunction(() => !document.querySelector('.sbox .progress')); await p.waitForTimeout(400);
    // 描き直しで元の要素は消えるので、「描き直された」ことを確かめてから選択位置を見る
    const mark = () => p.evaluate(() => { document.querySelector('.sbox').dataset.old = '1'; });
    const redrawn = () => p.waitForFunction(() => { const s = document.querySelector('.sbox'); return s && !s.dataset.old; });
    const at = sel => p.evaluate(s => document.activeElement.matches(s) && document.activeElement.matches(':focus-visible'), sel);
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 80));
    const press = async (sel, want = sel, key = 'Enter') => {
      await p.keyboard.press('Shift');  // キーボードで操作中の状態にする
      await p.locator(sel).first().focus(); await p.waitForTimeout(100); const y = await p.evaluate(() => scrollY);
      await mark(); await p.keyboard.press(key); await redrawn();
      if (await p.evaluate(() => scrollY) !== y) ng(`${sel}: page scrolled`);
      if (!await at(want)) ng(`${sel} → ${await who()}`); };
    await press('.sbox [data-save]');
    if (shots) await p.screenshot({ path: `${shots}/${name}-searchfocus.png` });
    if (await p.locator('.sbox [data-save].on').count() !== 1) ng('not saved');
    await mark(); await p.keyboard.press('Enter'); await redrawn();  // 続けてもう一度押せる
    if (await p.locator('.sbox [data-save].on').count() || !await at('[data-save]')) ng('second Enter');
    for (const s of ['[data-qper="7d"]', '[data-qper="7d"]', '[data-sview="src"]', '[data-sview="list"]']) await press('.sbox ' + s);
    if (await p.locator('.qsrc button').count()) {
      const s = await p.locator('.qsrc button').first().getAttribute('data-qsrc');
      for (let k = 0; k < 2; k++) await press(`.sbox [data-qsrc="${s}"]`);
    } else ng('no source chips in test data');
    // 絞り込みを解除して札そのものが消えたら、媒体の選択欄へ
    const low = await p.evaluate(() => { const on = [...document.querySelectorAll('.qsrc button')].map(x => x.dataset.qsrc); return [...document.querySelectorAll('#src option')].map(o => o.value).find(v => v && !on.includes(v)); });
    if (low) { await mark(); await p.selectOption('#src', low); await redrawn(); await press(`.sbox [data-qsrc="${low}"]`, '#src'); }
    else ng('no 4th source in test data');
    // 選択欄：値を変えたあとも同じ欄にいる
    await p.keyboard.press('Shift'); await p.locator('#sort').focus(); await mark(); await p.selectOption('#sort', 'new'); await redrawn();
    if (!await at('#sort')) ng(`#sort → ${await who()}`);
    if (await p.locator('.subf [data-kind="paper"]').count()) await press('.subf [data-kind="paper"]'); else ng('no .subf in test data');
    // マウスで押したときは選択位置を付けない
    await p.evaluate(() => document.activeElement.blur());
    await mark(); await p.locator('.sbox [data-qper="1d"]').click(); await redrawn();
    if (await p.evaluate(() => document.activeElement !== document.body)) ng(`focus after a mouse click: ${await who()}`);
    // 検索欄で打っている間は検索欄のまま
    await mark(); await p.fill('#q', '発表'); await redrawn();
    if (!await at('#q')) ng(`typing → ${await who()}`);
    console.log(`[${name}] search focus: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: searchfocus ${errors} errors` : 'OK: searchfocus');
  process.exit(errors ? 1 : 0);
})();
