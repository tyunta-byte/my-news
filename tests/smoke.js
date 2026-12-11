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
    await c.close();
  }
  await b.close();
  console.log(errors ? `NG: ${errors} page errors` : 'OK: no page errors');
  process.exit(errors ? 1 : 0);
})();
