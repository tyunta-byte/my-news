// z キーで、いま出ている「元に戻す」を押せることの確認：node tests/undokey.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero'); await p.waitForTimeout(300);
    const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); };
    const sel = () => p.evaluate(() => kbLink), marked = () => p.evaluate(() => document.querySelector('#main article.kb a[data-link]')?.dataset.link);
    const picked = l => p.evaluate(l => isPicked(l), l), act = () => p.evaluate(() => !!document.querySelector('#toast.act'));
    await key('z');  // 何も出ていないときは何も起きない
    // j で選ぶ → p で入れて p で外す → z で戻る。もう一度 z を押しても何も起きない
    await key('j'); await key('j'); const l = await sel();
    await key('p'); if (!await picked(l)) ng('p did not pick');
    await key('z'); if (!await picked(l)) ng('z worked on a toast without a button');
    await key('p'); if (await picked(l) || !await act()) ng('p did not unpick');
    if (shots) await p.screenshot({ path: `${shots}/${name}-undokey.png` });
    await key('z'); if (!await picked(l) || await act()) ng('z did not undo');
    await key('z'); if (!await picked(l)) ng('second z changed something');
    // j/k の印は戻した記事にあり、ボタンへは移らない（Enter で記事を開ける）
    if (await sel() !== l || await marked() !== l || await p.evaluate(() => document.activeElement !== document.body)) ng('j/k mark after z');
    // 隠した記事を z で戻すと、印もその記事へ戻る
    await key('.'); await p.waitForSelector('#imenu:not([hidden])');
    await key('z'); if (!await p.locator('#imenu').isVisible()) ng('z reached the page behind the menu');
    await p.locator('#imenu [data-ihide]').focus(); await key('Enter');
    if (await p.locator(`#main article a[data-link="${l}"]`).count() || !await act()) ng('not hidden');
    await key('z'); if (await marked() !== l || await p.evaluate(() => document.activeElement !== document.body)) ng(`mark after hide: ${await marked()}`);
    // 入力中は文字として入り、取り消さない。Ctrl+Z でも動かない
    await key('p'); await p.locator('#q').focus(); await key('z');
    if (await picked(l) || !(await p.locator('#q').inputValue()).includes('z')) ng('while typing');
    await p.locator('#q').fill(''); await p.locator('#q').blur(); await key('Control+z'); if (await picked(l)) ng('Ctrl+Z');
    // 消えた後の z では戻らない
    await p.evaluate(() => document.querySelector('#toast').classList.remove('show', 'act')); await key('z'); if (await picked(l)) ng('after the toast is gone');
    // j/k を使っていないときは、戻した記事の元のボタンへ選択位置が移る
    await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(300);
    const btn = p.locator('#main article [data-pick]').nth(4), l2 = await btn.getAttribute('data-pick');
    await btn.click(); await p.locator(`#main article [data-pick="${l2}"]`).first().click(); await p.evaluate(() => document.activeElement.blur());
    await key('z'); if (!await picked(l2) || await p.evaluate(() => document.activeElement.dataset.pick) !== l2) ng('focus without j/k');
    // 履歴の ★ から外したときは、履歴の ★ に残る
    await p.evaluate(l => { addHist(l); setFold($('#histBox'), false); }, l2);
    await p.locator(`[data-histpick="${l2}"]`).focus(); await key('Enter'); await key('z');
    if (!await picked(l2) || await p.evaluate(() => document.activeElement.dataset.histpick) !== l2) ng('history star');
    console.log(`[${name}] undo key: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: undokey ${errors} errors` : 'OK: undokey');
  process.exit(errors ? 1 : 0);
})();
