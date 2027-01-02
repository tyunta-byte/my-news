// ? キーで出すキーボード操作の一覧の確認：node tests/keyhelp.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['dark', { viewport: { width: 1280, height: 320 }, colorScheme: 'dark' }], ['mobile', { ...devices['iPhone 13'] }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero');
    const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); };
    const open = () => p.evaluate(() => document.querySelector('#keyhelp').open);
    const sel = () => p.evaluate(() => kbLink);
    const want = async (v, m) => { if (await open() !== v) ng(`${m}: open should be ${v}`); };
    await want(false, 'at start');
    if (await p.locator('#keyhelp').isVisible()) ng('visible at start');
    await key('j'); await key('j'); const l0 = await sel();
    if (!l0) ng('nothing selected');
    await key('?'); await want(true, '?');
    const r = await p.locator('#keyhelp').evaluate(e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: innerWidth - r.right, b: innerHeight - r.bottom, sw: e.scrollWidth - e.clientWidth }; });
    if (r.l < 0 || r.t < 0 || r.r < 0 || r.b < 0 || r.sw > 0) ng(`out of the screen ${JSON.stringify(r)}`);
    // 「記事」「画面」の小見出しごとに分かれている（キーの抜け・重複がない）
    const groups = await p.locator('#keyhelp dl').evaluateAll(l => l.map(d => `${d.previousElementSibling.textContent.replace(/[^ぁ-んァ-ヶ一-龠]/g, '')}:${[...d.querySelectorAll('kbd')].map(k => k.textContent).join(' ')}`).join(' | '));
    if (groups !== '記事:j k o Enter p m . Tab ↑ ↓ | 画面:/ z Esc ?') ng(`groups: ${groups}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-keyhelp.png` });
    // 後ろの記事は動かない・ピックされない
    const picks = () => p.evaluate(() => localStorage.getItem('picks'));
    const p0 = await picks(), y0 = await p.evaluate(() => scrollY);
    for (const k of ['j', 'k', 'p', 'm', '.', '/']) await key(k);
    await want(true, 'after other keys');
    if (await sel() !== l0 || await picks() !== p0 || await p.locator('#q').evaluate(e => e === document.activeElement)) ng('keys reached the page behind');
    await key('Escape'); await want(false, 'Esc');
    if (await sel() !== l0 || await p.evaluate(() => scrollY) !== y0) ng('selection or position lost');
    await key('?'); await key('?'); await want(false, 'second ?');
    await key('?'); await p.locator('#keyhelp button').click(); await want(false, '×');
    await key('?'); await p.locator('#keyhelp dd').first().click(); await want(true, 'click inside');
    await p.mouse.click(3, 3); await want(false, 'click outside');
    await key('?'); await key('Enter'); await want(false, 'Enter on ×');  // 選んでいる記事は開かない
    if (c.pages().length !== 1) ng('an article was opened');
    await key('j'); if (await sel() === l0) ng('j does not work after closing');
    // Esc は一覧だけを閉じ、⋯ メニューが開いている間は出ない
    await key('.'); await p.waitForTimeout(600); await key('?'); await want(false, 'while the menu is open'); await key('Escape');
    // 入力中は文字として入る
    await p.locator('#q').focus(); await key('?'); await want(false, 'while typing');
    if (!(await p.locator('#q').inputValue()).includes('?')) ng('? not typed');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: keyhelp ${errors} errors` : 'OK: keyhelp');
  process.exit(errors ? 1 : 0);
})();
