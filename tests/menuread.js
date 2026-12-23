// ⋯ メニューの「既読にする／未読に戻す」の確認：node tests/menuread.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const flags = () => p.locator('#main article').evaluateAll(es => es.map(e => +e.classList.contains('read')).join(''));
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('read') || '[]').length);
    const item = p.locator('#imenu [data-iread]');
    const openMenu = async n => {
      const m = p.locator('#main article').nth(n).locator('[data-imenu]');
      await m.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
      await m.click(); await p.waitForTimeout(200);
    };
    const press = async () => { await item.click(); await p.waitForTimeout(150); };
    // 既読にする → 押した記事だけが薄くなり、メニューは「未読に戻す」に変わる
    await openMenu(2);
    const box = await p.locator('#imenu').boundingBox(), vp = p.viewportSize();
    if (!box || box.x < 0 || box.x + box.width > vp.width || box.y < 0 || box.y + box.height > vp.height) ng('menu off screen');
    if (shots) await p.screenshot({ path: `${shots}/${name}-menuread.png` });
    const l1 = await item.textContent(); await press();
    console.log(`[${name}] menu read:`, l1, (await flags()).slice(0, 6), await p.locator('#toast').textContent());
    if (!l1.includes('既読にする') || !/^0010*$/.test(await flags()) || await stored() !== 1) ng('mark read');
    if (await p.locator('#imenu:not([hidden])').count()) ng('menu stays open');
    if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/${name}-menuread-done.png` }); }
    await openMenu(2); const l2 = await item.textContent(); await press();
    if (!l2.includes('未読に戻す') || /1/.test(await flags()) || await stored()) ng('mark unread');
    // トーストの「元に戻す」で既読に、読み込み直しても残る
    await p.locator('#toast button').click(); await p.waitForTimeout(150);
    if (!/^0010*$/.test(await flags()) || await stored() !== 1) ng('undo');
    await p.reload(); await p.waitForSelector('.hero');
    if (await stored() !== 1) ng('not kept after reload');
    // マイピックの「未読」：既読にすると一覧から外れ、「元に戻す」で戻る。キーボードの選択は付かない
    await p.evaluate(() => { localStorage.setItem('picks', JSON.stringify([0, 1, 2].map(k => ({ t: `ピック${k}`, l: `https://example.com/p${k}`, s: 'テスト新聞', d: new Date().toISOString(), g: [] }))));
      localStorage.setItem('pickView', '"unread"'); });
    await p.reload(); await p.waitForSelector('.hero');
    await p.locator('#tabs [data-tab=picks]').click(); await p.waitForTimeout(200);
    const titles = async () => (await p.locator('#main article h3').allTextContents()).join();
    await openMenu(1); await press();
    if (await titles() !== 'ピック0,ピック2') ng('picks unread view: ' + await titles());
    if (await p.locator('#main article.kb').count()) ng('keyboard selection appeared');
    await p.locator('#toast button').click(); await p.waitForTimeout(150);
    if (await titles() !== 'ピック0,ピック1,ピック2') ng('picks undo: ' + await titles());
    // 画面の低い端末でもメニューがはみ出さず、中をスクロールして一番下の項目まで押せる
    await p.setViewportSize({ width: 375, height: 420 }); await p.locator('#tabs [data-tab=all]').click(); await p.waitForTimeout(200);
    await openMenu(2);
    const sb = await p.locator('#imenu').boundingBox();
    if (!sb || sb.y < 0 || sb.y + sb.height > 420) ng('menu off small screen');
    await p.locator('#imenu [data-ihide]').click(); await p.waitForTimeout(150);
    if (!(await p.locator('#toast').textContent()).includes('隠しました')) ng('last item on small screen');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: menuread ${errors} errors` : 'OK: menuread');
  process.exit(errors ? 1 : 0);
})();
