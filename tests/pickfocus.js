// マイピックの上のボタンをキーボードで使ったあと、選択位置が残ることの確認：node tests/pickfocus.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // ピック4件：1件は読了、1件は40日前の読了（「整理」のボタンが出る）
    await c.addInitScript(() => {
      if (localStorage.getItem('picks')) return;
      const pk = (n, days) => ({ l: `https://example.com/p${n}`, t: `ピックの見出し${n}`, s: `媒体${n}`, g: [], d: new Date(Date.now() - days * 864e5).toISOString() });
      localStorage.setItem('picks', JSON.stringify([pk(1, 0), pk(2, 1), pk(3, 2), pk(4, 40)]));
      localStorage.setItem('read', JSON.stringify(['https://example.com/p3', 'https://example.com/p4']));
    });
    await p.goto(url + '#tab=picks'); await p.waitForSelector('.pickview [data-cleanpicks]'); await p.waitForTimeout(400);
    // 描き直しで元の要素は消えるので、「描き直された」ことを確かめてから選択位置を見る
    const mark = () => p.evaluate(() => { document.querySelector('.pickview').dataset.old = '1'; });
    const redrawn = () => p.waitForFunction(() => { const s = document.querySelector('.pickview'); return s && !s.dataset.old; });
    const at = sel => p.evaluate(s => document.activeElement.matches(s) && document.activeElement.matches(':focus-visible'), sel);
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 80));
    const press = async (sel, want = sel, key = 'Enter') => {
      await p.keyboard.press('Shift');  // キーボードで操作中の状態にする
      await p.locator(sel).focus(); await mark(); await p.keyboard.press(key); await redrawn();
      if (!await at(want)) ng(`${sel} → ${await who()}`); };
    const arts = () => p.locator('#pickbody article').count();
    await press('[data-pickview="unread"]');
    if (await arts() !== 2) ng('unread filter');
    if (shots) await p.screenshot({ path: `${shots}/${name}-pickfocus.png` });
    // 続けて Tab で隣の「読了」へ進める
    await p.keyboard.press('Tab');
    if (!await at('[data-pickview="done"]')) ng(`Tab → ${await who()}`);
    await press('[data-pickview="done"]', undefined, 'Space');
    if (await arts() !== 2) ng('done filter');
    // 画面全体の描き直し（新着の取り込みなど）でも残る
    await mark(); await p.evaluate(() => render()); await redrawn();
    if (!await at('[data-pickview="done"]')) ng(`full redraw → ${await who()}`);
    // 並び順の選択欄
    await p.locator('[data-picksort]').focus(); await mark(); await p.selectOption('[data-picksort]', 'date'); await redrawn();
    if (!await at('[data-picksort]')) ng(`sort → ${await who()}`);
    // 整理すると、そのボタンは消えるので、選ばれている絞り込みへ
    await press('[data-cleanpicks]', '[data-pickview="done"]');
    if (await p.locator('[data-cleanpicks]').count() || await arts() !== 1) ng('clean');
    // マウスで押したときは選択位置を付けない
    await p.evaluate(() => document.activeElement.blur());
    await mark(); await p.locator('[data-pickview="all"]').click(); await redrawn();
    if (await p.evaluate(() => document.activeElement !== document.body)) ng(`focus after a mouse click: ${await who()}`);
    // 絞り込み欄で打っている間は絞り込み欄のまま
    await p.locator('[data-pickq]').focus(); await mark(); await p.keyboard.type('1'); await redrawn();
    if (!await at('[data-pickq]')) ng(`typing → ${await who()}`);
    console.log(`[${name}] pick focus: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: pickfocus ${errors} errors` : 'OK: pickfocus');
  process.exit(errors ? 1 : 0);
})();
