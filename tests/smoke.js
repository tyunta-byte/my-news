// 画面の動作確認：node tests/smoke.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// ページのエラーが出ないこと、主な操作が動くことを、パソコンとスマホの画面サイズで確かめる
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  for (const [name, ctxOpt] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]]) {
    const c = await b.newContext(ctxOpt); const p = await c.newPage();
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero', { timeout: 10000 });
    for (const id of ['all', 'ai', 'bio', 'life', 'ent', 'picks']) {
      const t = p.locator(`#tabs [data-tab=${id}]`); if (await t.count()) { await t.click(); await p.waitForTimeout(150); }
    }
    await p.locator('#tabs [data-tab=all]').click();
    await p.fill('#q', '雇用保険 高齢者'); await p.waitForTimeout(1200);
    const n = await p.locator('.sbox .small').first().textContent();
    console.log(`[${name}] search:`, n);
    if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
    await p.fill('#q', ''); await p.waitForTimeout(300);
    // ミュートワード：登録するとその語の記事が検索結果から消え、解除すると戻る
    if (name === 'mobile') await p.locator('#quick [data-gomute]').click();  // スマホはタブ下のボタンから入力欄へ
    await p.fill('#muteIn', '雇用保険'); await p.press('#muteIn', 'Enter'); await p.waitForTimeout(200);
    await p.fill('#q', '雇用保険'); await p.waitForTimeout(1200);
    const rows = await p.locator('main .feed .row').count();
    console.log(`[${name}] muted search rows:`, rows, '|', await p.locator('#muteNote').textContent());
    if (rows) { errors++; console.log(`[${name}] NG: muted articles still shown`); }
    if (shots && name === 'mobile') { await p.locator('#muteBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/mobile-mute.png` }); }
    if (shots && name === 'desktop') await p.screenshot({ path: `${shots}/desktop-mute.png` });
    await p.locator('[data-unmute]').first().click(); await p.waitForTimeout(1200);
    const back = await p.locator('main .feed .row').count();
    console.log(`[${name}] unmuted search rows:`, back);
    if (!back) { errors++; console.log(`[${name}] NG: unmute did not restore articles`); }
    await p.fill('#q', ''); await p.waitForTimeout(300);
    await c.close();
  }
  await b.close();
  console.log(errors ? `NG: ${errors} page errors` : 'OK: no page errors');
  process.exit(errors ? 1 : 0);
})();
