// 一覧・検索結果の記事の中のボタンをキーボードで使ったあと、選択位置が残ることの確認：node tests/rowfocus.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // 描き直しで元の記事の要素は消えるので、「描き直された」ことを確かめてから選択位置を見る
    const mark = () => p.evaluate(() => { document.querySelector('#main article').dataset.old = '1'; });
    const redrawn = () => p.waitForFunction(() => { const s = document.querySelector('#main article'); return s && !s.dataset.old; });
    const at = sel => p.evaluate(s => document.activeElement.matches(s) && document.activeElement.matches(':focus-visible'), sel);
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 120));
    const none = () => p.evaluate(() => document.activeElement === document.body);
    const picked = l => p.evaluate(l => JSON.parse(localStorage.getItem('picks') || '[]').some(i => i.l === l), l);
    const pickAt = async (where, n) => {
      const l = await p.locator('#main article [data-pick]').nth(n).getAttribute('data-pick'), sel = `#main article [data-pick="${l}"]`;
      await p.keyboard.press('Shift');  // キーボードで操作中の状態にする
      await p.locator(sel).first().focus();
      for (const [key, want] of [['Enter', true], ['Space', false]]) {  // 続けて押すと、ピック → 外す
        const y = await p.evaluate(() => scrollY);
        await mark(); await p.keyboard.press(key); await redrawn();
        if (!await at(sel)) ng(`${where} ${key} → ${await who()}`);
        if (await picked(l) !== want) ng(`${where} ${key}: picked is not ${want}`);
        if (Math.abs(await p.evaluate(() => scrollY) - y) > 1) ng(`${where} ${key}: page moved`);
      }
      return sel; };
    await pickAt('hero', 0);
    const row = await pickAt('list', 2);
    if (shots) await p.screenshot({ path: `${shots}/${name}-rowfocus.png` });
    // 描き直し（続きの読み込みなど）でも残り、Tab で次の記事へ進める
    await mark(); await p.evaluate(() => { shown += 30; render(); }); await redrawn();
    if (!await at(row)) ng(`redraw → ${await who()}`);
    await p.keyboard.press('Tab');
    if (!await p.evaluate(s => { const r = document.querySelector(s).closest('article'); return !!(r.compareDocumentPosition(document.activeElement) & 4) && !r.contains(document.activeElement) && !!document.activeElement.closest('#main'); }, row)) ng(`Tab → ${await who()}`);
    // 「N社が報道」を開いたときは先頭から（記事の中へは移さない）。開いた一覧の中のピックは残る
    // （ダミーデータにはまとめがないので、同じニュース3件を足す）
    await p.evaluate(() => { for (const k of [1, 2, 3]) latest.push({ t: `まとめテスト${k}`, l: `https://example.com/rf${k}`, s: `媒体${k}`, d: new Date(Date.now() - k * 36e5).toISOString(), g: ['ai'], c: 'rf', n: 3, _h: 'まとめテスト' }); render(); });
    await p.locator('#main article [data-cluster="rf"]').first().focus(); await p.keyboard.press('Enter'); await p.waitForSelector('#main [data-back]');
    if (await p.evaluate(() => scrollY) !== 0 || !await none()) ng(`cluster open → ${await who()}`);
    await pickAt('cluster', 1);
    await p.locator('#main [data-back]').click(); await p.waitForSelector('.hero');
    // 検索結果
    await p.locator('#q').fill('まとめテスト'); await p.keyboard.press('Enter'); await p.waitForSelector('.sbox #sort');
    await p.selectOption('#sort', 'new');  // 注目度順だと同じニュースが1件にまとまる
    await p.waitForFunction(() => !document.querySelector('#main .progress')); await p.waitForTimeout(500);
    const hit = await pickAt('search', 1);
    await mark(); await p.evaluate(() => render()); await redrawn();
    if (!await at(hit)) ng(`search redraw → ${await who()}`);
    // マウス・指で押したときは選択位置を付けない
    await p.evaluate(() => document.activeElement.blur());
    await mark(); await p.locator(hit).first().click(); await redrawn();
    if (!await none()) ng(`focus after a mouse click: ${await who()}`);
    console.log(`[${name}] row focus: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: rowfocus ${errors} errors` : 'OK: rowfocus');
  process.exit(errors ? 1 : 0);
})();
