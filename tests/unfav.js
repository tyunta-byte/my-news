// お気に入りの媒体を × で外したときの「元に戻す」の確認：node tests/unfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
// 媒体の一覧がある「表示設定」は幅 900px 以上でだけ出るので、パソコンと、横向きタブレット（指の操作・出る幅の下限）で確かめる
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['tablet', { ...devices['iPhone 13'], viewport: { width: 900, height: 700 } }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero');
    const src = await p.evaluate(() => latest.find(i => !i.en).s), long = 'とても長い名前のテスト用の媒体';
    const list = ['テスト媒体あ', src, long], base = list.join();
    await p.evaluate(l => localStorage.setItem('favSources', JSON.stringify(l)), list);
    await p.reload(); await p.waitForSelector('.hero');
    const undo = p.locator('#toast button'), x = s => p.locator(`[data-unfav="${s}"]`);
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('favSources')).join());
    const shownList = () => p.locator('[data-unfav]').evaluateAll(l => l.map(e => e.dataset.unfav).join());
    const hearts = () => p.locator('main .badge.fav').count();
    const h0 = await hearts();
    if (!h0) ng('no hearts at start');
    for (const s of list) {
      await x(s).click();
      if ((await stored()).split(',').includes(s)) ng(`${s} not removed`);
      if (s === src && await hearts()) ng('hearts still shown');
      const r = await p.locator('#toast').boundingBox(), t = await p.locator('#toast').textContent();
      if (!t.includes('を外しました') || r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`toast ${t} ${JSON.stringify(r)}`);
      if (s === long) { console.log(`[${name}] unfav undo:`, t); await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-unfav.png` }); }
      await undo.click();
      if (await stored() !== base || await shownList() !== base || await hearts() !== h0) ng(`${s} not restored: ${await stored()}`);
    }
    // 外した後に登録し直してから「元に戻す」を押しても、二重にならない
    await x(src).click(); await p.evaluate(s => { setFav([...favSrc, s]); render(); renderSide(); }, src); await undo.click();
    if (await stored() !== [list[0], long, src].join()) ng(`duplicated: ${await stored()}`);
    // キーボードで外すと次の媒体へ選択が移り、最後の1つを消すとすぐ上の設定へ
    await p.keyboard.press('Shift'); await p.locator('[data-unfav]').first().focus();
    for (let k = 0; k < 3; k++) {
      await p.keyboard.press('Enter');
      const f = await p.evaluate(() => document.activeElement.id || document.activeElement.hasAttribute('data-unfav'));
      if (f !== (k === 2 ? 'savedTabs' : true)) ng(`focus after key ${k}: ${f}`);
    }
    if (await stored() !== '') ng('not empty after keys');
    await undo.click();
    if (await stored() !== src) ng('last one not restored');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: unfav ${errors} errors` : 'OK: unfav');
  process.exit(errors ? 1 : 0);
})();
