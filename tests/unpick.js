// 一覧・マイピックの「✓ ピック済」で外したときの「元に戻す」の確認：node tests/unpick.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const raw = () => p.evaluate(() => localStorage.getItem('picks'));
    const links = async () => JSON.parse(await raw()).map(v => v.l).join();
    const undo = p.locator('#toast button'), shown = () => p.evaluate(() => document.querySelector('#toast').classList.contains('show'));
    await p.goto(url); await p.waitForSelector('.hero');
    // 一覧の3件をピックし、真ん中の1件にメモと「今日中に読む」を付けておく
    const ls = await p.evaluate(() => [...new Set([...document.querySelectorAll('#main [data-pick]')].map(x => x.dataset.pick))].slice(0, 3));
    const btn = l => p.locator(`#main [data-pick="${l}"]`).first();
    for (const l of ls) await btn(l).click();
    const mid = ls[1];
    await p.evaluate(l => { const v = picks.find(x => x.l === l); v.m = '大事なメモ'; v.td = jstDay(Date.now()); store.set('picks', picks); }, mid);
    const before = await raw();
    // 一覧で外す → 元に戻す：メモも順番もそのまま。トーストは画面に収まる
    await btn(mid).click();
    if (await links() !== [ls[2], ls[0]].join() || !(await btn(mid).textContent()).includes('＋')) ng('not removed');
    if (!(await p.locator('#toast').textContent()).includes('マイピックから外しました')) ng('toast text');
    const r = await p.locator('#toast').boundingBox(); if (r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`toast ${JSON.stringify(r)}`);
    await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-unpick.png` });
    await undo.click();
    if (await raw() !== before || !(await btn(mid).textContent()).includes('ピック済') || await shown()) ng('undo');
    // 外した直後に同じボタンをもう一度押しても、メモごと元の位置へ戻る（古い「元に戻す」は残らない）
    await btn(mid).click(); await btn(mid).click();
    if (await raw() !== before || await shown()) ng('press again');
    // 「元に戻す」が消えた後は、ふつうに新しいピックとして先頭に入る
    await btn(mid).click(); await p.evaluate(() => document.querySelector('#toast').classList.remove('show', 'act')); await btn(mid).click();
    if (await links() !== [mid, ls[2], ls[0]].join() || JSON.parse(await raw())[0].m) ng('fresh pick');
    // 別の記事を外した「元に戻す」が出ているときに違う記事をピックしても、混ざらない
    await btn(ls[0]).click(); await btn(mid).click(); await btn(ls[0]).click();
    if (await links() !== [ls[0], ls[2]].join()) ng(`mixed ${await links()}`);
    // マイピックのタブ：外すと一覧から消え、「元に戻す」で同じ位置に戻る。最後の1件でも戻せる
    await p.locator('#tabs [data-tab="picks"]').click(); await p.waitForSelector('#pickbody article');
    const rows = () => p.locator('#pickbody article [data-pick]').evaluateAll(x => x.map(e => e.dataset.pick).join());
    const all = await rows();
    await btn(ls[2]).click(); if (await rows() !== ls[0]) ng('picks tab: not removed');
    await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-unpick-tab.png` });
    await undo.click(); if (await rows() !== all) ng('picks tab: undo');
    await btn(ls[2]).click(); await btn(ls[0]).click(); if (await rows()) ng('picks tab: not empty');
    await undo.click(); if (await rows() !== ls[0]) ng('picks tab: undo last');
    console.log(`[${name}] unpick: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: unpick ${errors} errors` : 'OK: unpick');
  process.exit(errors ? 1 : 0);
})();
