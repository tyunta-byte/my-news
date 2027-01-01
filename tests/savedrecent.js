// サイドバーの「保存した検索」を最近使った順に並べることの確認：node tests/savedrecent.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const order = () => p.locator('#saved .go').evaluateAll(l => l.map(x => x.dataset.q).join());
    const tabs = () => p.locator('#tabs [data-sqtab]').evaluateAll(l => l.map(x => x.dataset.sqtab).join());
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('savedSearches')).map(s => s.q).join());
    const want = async (w, m) => { const o = await order(); if (o !== w) ng(`${m}: ${o} (want ${w})`); };
    const go = w => p.locator(`#saved .go[data-q="${w}"]`), own = p.locator('[data-svsort="own"]'), recent = p.locator('[data-svsort="recent"]'), edit = p.locator('[data-svedit]');
    await p.goto(url); await p.waitForSelector('.hero');
    await p.evaluate(() => localStorage.setItem('savedSearches', JSON.stringify(['zzza', 'zzzb', 'enzyme', 'zzzc'].map(q => ({ q })))));
    await p.reload(); await p.waitForSelector('.hero');
    const base = 'zzza,zzzb,enzyme,zzzc';
    if (await own.getAttribute('aria-pressed') !== 'true' || !await edit.isVisible()) ng('default is not own order');
    // 自分の順のままなら、使っても並びは変わらない（使った時刻だけ覚える）
    await go('zzzb').click(); await want(base, 'own order after use');
    await recent.click(); await want('zzzb,zzza,enzyme,zzzc', 'recent: used first, unused in own order');
    if (await edit.isVisible()) ng('recent: edit button shown');
    // サイドバー・タブ・検索欄のどこから使っても上に来る
    await p.waitForTimeout(5); await go('enzyme').click(); await want('enzyme,zzzb,zzza,zzzc', 'from sidebar');
    await p.waitForTimeout(5); await p.locator('#tabs [data-sqtab="zzzc"]').click(); await want('zzzc,enzyme,zzzb,zzza', 'from tab');
    await p.locator('#q').fill('ZZZA'); await p.keyboard.press('Enter'); await want('zzza,zzzc,enzyme,zzzb', 'from search box');
    if (await stored() !== base || await tabs() !== base) ng(`saved order / tabs changed: ${await stored()} / ${await tabs()}`);
    // キーボードで押したら、選択位置は同じ語に残る
    await p.waitForTimeout(300); await go('zzzb').focus(); await p.keyboard.press('Enter');
    await want('zzzb,zzza,zzzc,enzyme', 'by keyboard');
    if (await p.evaluate(() => document.activeElement.dataset.q) !== 'zzzb') ng('focus lost');
    await p.locator('#savedSortBox').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-savedrecent.png` });
    // × で消して「元に戻す」と、使った順の元の位置へ戻る
    await p.locator('#saved [data-unsave="zzza"]').click(); await want('zzzb,zzzc,enzyme', 'remove');
    await p.locator('#toast button').click(); await want('zzzb,zzza,zzzc,enzyme', 'undo');
    if (await stored() !== base) ng('undo: saved order');
    // 読み込み直しても残り、自分の順に戻せる。自分の順では「並べ替え」が使える
    await p.reload(); await p.waitForSelector('#saved .go'); await want('zzzb,zzza,zzzc,enzyme', 'after reload');
    await own.click(); await want(base, 'back to own order');
    await edit.click(); if (!await p.locator('#saved [data-svmv]').count()) ng('edit not available');
    await recent.click(); if (await p.locator('#saved [data-svmv]').count()) ng('recent: move buttons left');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: savedrecent ${errors} errors` : 'OK: savedrecent');
  process.exit(errors ? 1 : 0);
})();
