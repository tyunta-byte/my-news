// 「最近開いた記事」の ☆／★ でマイピックに入れる・外す動きの確認：node tests/histpick.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const picks = () => p.evaluate(() => JSON.parse(localStorage.getItem('picks') || '[]'));
    const star = l => p.locator(`#hist [data-histpick="${l}"]`), text = l => star(l).textContent();
    const toast = () => p.locator('#toast').textContent();
    await p.goto(url); await p.waitForSelector('.hero');
    // 記事を開くと、履歴にジャンルと公開日時も残る
    const live = await p.evaluate(() => { const l = document.querySelector('#main [data-pick]').dataset.pick; addHist(l); return l; });
    const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('history'))[0]);
    if (rec.l !== live || !rec.d || !Array.isArray(rec.g)) ng(`history record ${JSON.stringify(rec)}`);
    // 一覧にもうない記事（項目のそろった新しい形と、見出し・媒体だけの前の形）を足す
    const gone = 'https://example.com/gone', old = 'https://example.com/old', at = new Date().toISOString();
    await p.evaluate(([gone, old, at]) => localStorage.setItem('history', JSON.stringify([...JSON.parse(localStorage.getItem('history')),
      { t: '一覧から消えた記事の見出しが少し長くて折り返すとき', l: gone, s: 'テスト新聞', d: '2026-12-01T03:00:00Z', g: ['ai'], at },
      { t: '前の形の履歴 <b>', l: old, s: 'テスト経済', at }])), [gone, old, at]);
    await p.reload(); await p.waitForSelector('.hero');
    // 入れる：★ に変わり、一覧の同じ記事のボタンも合う。欄の位置は動かず、フォーカスも残る
    await star(live).scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
    const top = () => star(live).evaluate(e => e.getBoundingClientRect().top), y = await top();
    await star(live).click(); await p.waitForTimeout(200);
    if ((await picks()).map(v => v.l).join() !== live || await text(live) !== '★' || await star(live).getAttribute('aria-pressed') !== 'true') ng('not picked');
    if (!(await toast()).includes('マイピックに入れました')) ng(`toast ${await toast()}`);
    if (!(await p.locator(`#main [data-pick="${live}"]`).first().textContent()).includes('ピック済')) ng('list button');
    if (Math.abs(await top() - y) > 2) ng(`moved ${y} -> ${await top()}`);
    if (await p.evaluate(() => document.activeElement.dataset.histpick) !== live) ng('focus');
    await star(gone).click(); await star(old).click(); await p.waitForTimeout(200);
    const got = await picks();
    console.log(`[${name}] history pick:`, got.map(v => v.t).join(' / '));
    if (got.map(v => v.l).join() !== [old, gone, live].join() || got[1].g[0] !== 'ai' || !got[1].d || 'at' in got[1]) ng(`picks ${JSON.stringify(got)}`);
    const vw = await p.evaluate(() => innerWidth);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    const r = await star(gone).boundingBox(), x = await p.locator('#hist .x').nth(1).boundingBox();
    if (r.width < 36 || r.height < 36 || r.x + r.width > x.x + 1 || x.x + x.width > vw) ng(`layout ${JSON.stringify([r, x])}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-histpick.png` });
    // 外す → 元に戻す：メモも並びもそのまま
    await p.evaluate(l => { picks.find(v => v.l === l).m = 'メモ'; store.set('picks', picks); }, gone);
    const before = JSON.stringify(await picks());
    await star(gone).click(); if ((await picks()).length !== 2 || await text(gone) !== '☆') ng('not removed');
    await p.locator('#toast button').click(); if (JSON.stringify(await picks()) !== before || await text(gone) !== '★') ng('undo');
    // マイピックのタブ：公開日時のない記事も崩れず、履歴から外すと一覧からも消える。どの並び順でもエラーにならない
    await p.locator('#tabs [data-tab="picks"]').click(); await p.waitForSelector('#pickbody article');
    const body = await p.locator('#pickbody').textContent();
    if (await p.locator('#pickbody article').count() !== 3 || /Invalid|NaN|undefined/.test(body)) ng(`picks tab ${body}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-histpick-tab.png` });
    for (const v of ['date', 'src', 'genre', 'picked']) { await p.selectOption('[data-picksort]', v); if (await p.locator('#pickbody article').count() !== 3) ng(`sort ${v}`); }
    await star(old).click(); await p.waitForTimeout(200); if (await p.locator('#pickbody article').count() !== 2) ng('picks tab not updated');
    // 一覧側で外すと、履歴の印も ☆ に戻る
    await p.locator(`#pickbody [data-pick="${gone}"]`).click(); if (await text(gone) !== '☆') ng('star not synced');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: histpick ${errors} errors` : 'OK: histpick');
  process.exit(errors ? 1 : 0);
})();
