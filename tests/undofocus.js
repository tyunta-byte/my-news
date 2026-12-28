// キーボードで「元に戻す」を押したあと、選択位置が戻した記事へ移ることの確認：node tests/undofocus.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 120));
    // 選択位置が、記事 l の中の attr のボタンにあり、印も見えていて、画面の中にあるか
    const at = (l, attr) => p.evaluate(([l, attr]) => { const a = document.activeElement, r = a.getBoundingClientRect();
      return a.hasAttribute(attr) && a.closest('#main article')?.querySelector('a[data-link]').dataset.link === l && a.matches(':focus-visible') && r.top >= 48 && r.bottom <= innerHeight; }, [l, attr]);
    const linkAt = n => p.locator('#main article').nth(n).locator('a[data-link]').first().getAttribute('data-link');
    const undo = async (what, l, attr) => {
      await p.keyboard.press('Shift'); await p.locator('#toast.show button').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
      if (!await at(l, attr)) ng(`${what} → ${await who()}`); };
    // 記事の ⋯ メニューの項目をキーボードで実行する
    const menu = async (l, item) => {
      await p.keyboard.press('Shift'); const m = p.locator(`#main article [data-imenu="${l}"]`).first();
      await m.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(150);
      await m.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
      await p.locator(`#imenu ${item}`).first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(100); };
    const l = await linkAt(3);
    await menu(l, '[data-ihide]');
    if (await p.locator(`#main article [data-imenu="${l}"]`).count()) ng('not hidden');
    // 離れた所まで動いていても、戻した記事が見える所へ
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(200);
    await undo('hide', l, 'data-imenu');
    if (shots) await p.screenshot({ path: `${shots}/${name}-undofocus.png` });
    for (const item of ['[data-imutesrc]', '[data-imuteword]', '[data-ifav]', '[data-iread]', '[data-ibelow]']) { await menu(l, item); await undo(item, l, 'data-imenu'); }
    // j/k で選んでいるときは、続きも戻した記事から
    await p.evaluate(l => { kbLink = l; kbMark(); }, l);
    await menu(l, '[data-ihide]');
    if (await p.evaluate(() => kbLink) === l) ng('j/k mark did not move on');
    await undo('hide with j/k', l, 'data-imenu');
    if (await p.evaluate(() => document.querySelector('#main article.kb a[data-link]')?.dataset.link) !== l) ng('j/k mark not restored');
    // ピックを外す（一覧）
    const pick = x => p.locator(`#main article [data-pick="${x}"]`).first(), l2 = await linkAt(5);
    await pick(l).click(); await pick(l2).click(); await pick(l).click(); await undo('unpick', l, 'data-pick');
    // マイピック：ピック・今日中・メモ
    await p.locator('#tabs [data-tab="picks"]').click(); await p.waitForSelector('#pickbody article');
    await pick(l).click(); await undo('unpick in picks', l, 'data-pick');
    const td = p.locator(`#pickbody [data-today="${l}"]`);
    await td.click(); await td.click(); await undo('today', l, 'data-today');
    await p.evaluate(l => { saveMemo(l, 'メモ'); saveMemo(l, ''); }, l); await undo('memo', l, 'data-memo');
    // 履歴の ★ から外したときは、これまでどおり履歴の ★ に残る
    await p.evaluate(l => { addHist(l); setFold($('#histBox'), false); }, l);
    await p.locator(`[data-histpick="${l}"]`).click();
    await p.keyboard.press('Shift'); await p.locator('#toast.show button').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    if (!await p.evaluate(l => document.activeElement.dataset.histpick === l, l)) ng(`history → ${await who()}`);
    // その記事がない画面では、エラーにならず勝手に動かさない
    await pick(l).click(); await p.locator('#tabs [data-tab="all"]').click(); await p.waitForSelector('.hero');
    await p.evaluate(l => { latest = latest.filter(v => v.l !== l); render(); }, l);
    const y = await p.evaluate(() => scrollY);
    await p.keyboard.press('Shift'); await p.locator('#toast.show button').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    if (await p.evaluate(() => !!document.activeElement.closest('#main')) || await p.evaluate(() => scrollY) !== y) ng(`missing article → ${await who()}`);
    // マウス・指で押したときは選択位置を付けない
    await p.evaluate(() => document.activeElement.blur());
    await pick(l2).click(); await p.locator('#toast button').click(); await p.waitForTimeout(100);
    if (await p.evaluate(() => !!document.activeElement.closest('#main'))) ng(`mouse → ${await who()}`);
    console.log(`[${name}] undo focus: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: undofocus ${errors} errors` : 'OK: undofocus');
  process.exit(errors ? 1 : 0);
})();
