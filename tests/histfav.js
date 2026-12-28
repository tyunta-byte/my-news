// 「最近開いた記事」で、お気に入りの媒体だけを見る切り替えの確認：node tests/histfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero');
    // 12件：媒体A は 0・4・8・11 番目、媒体C は 9 番目（最初に見える8件より後ろにもある）、ほかは媒体B
    await p.evaluate(() => {
      hist = [...'ABBBABBBACBA'].map((s, k) => ({ t: `履歴の確認 その${k}番`, l: `https://example.com/hf${k}`, s: '媒体' + s, at: new Date(Date.now() - k * 6e4).toISOString() }));
      store.set('history', hist); renderHist();
      window.copied = ''; copyText = t => { window.copied = t; };
    });
    const fav = p.locator('#histFav');
    const want = async (exp, m) => { const r = await p.locator('#hist [data-histdel]').evaluateAll(x => x.map(e => e.dataset.histdel.split('hf')[1]).join()); if (r !== exp) ng(`${m}: ${r}（正しくは ${exp}）`); };
    const setF = f => p.evaluate(f => { setFav(f); render(); renderSide(); }, f);
    const cnt = () => p.locator('#histCount').textContent(), first8 = '0,1,2,3,4,5,6,7';
    // お気に入りがない・履歴に当てはまらないときは出さない
    if (await fav.isVisible()) ng('shown without favorites');
    await setF(['履歴にない媒体']); if (await fav.isVisible()) ng('shown without favorite items');
    await setF(['媒体A', '媒体C']); await want(first8, 'before');
    if (await fav.textContent() !== '♥ お気に入り 5' || await fav.getAttribute('aria-pressed') !== 'false') ng('button');
    // 押すと後ろの分も含めて全部見える。履歴すべてを消すボタンは、絞り込み中は出さない
    await fav.click(); await want('0,4,8,9,11', 'on');
    if (await cnt() !== '5／12件' || await fav.getAttribute('aria-pressed') !== 'true' || await p.locator('[data-histall], [data-histclear]').count()) ng('state while on');
    await p.locator('#histBox').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(100);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histfav.png` });
    // 書き出し・語の絞り込みと重ねて使える
    const copy = async () => { await p.locator('[data-exporthist=""]').click(); return p.evaluate(() => window.copied); };
    let out = await copy(); if (!out.startsWith('最近開いた記事（お気に入りの媒体・5件・') || out.includes('媒体B')) ng(`export ${out}`);
    await p.fill('#histQ', '媒体C'); await want('9', 'query'); if (await fav.textContent() !== '♥ お気に入り 1 ✕') ng('count with query');
    out = await copy(); if (!out.startsWith('最近開いた記事（お気に入りの媒体・「媒体C」で絞り込み・1件・')) ng(`export with query ${out}`);
    await p.fill('#histQ', '媒体B'); await want('', 'query without favorites');
    if (await p.locator('#hist').textContent() !== '「媒体B」に一致するお気に入りの媒体の記事は履歴にありません' || !await fav.isVisible()) ng('empty text');
    await fav.click(); await want('1,2,3,5,6,7,10', 'off with query'); await p.fill('#histQ', ''); await want(first8, 'off');
    // キーボードで押しても選択位置はボタンに残る
    await p.focus('#histQ'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await want('0,4,8,9,11', 'keyboard');
    if (!await p.evaluate(() => document.activeElement.matches('#histFav[aria-pressed="true"]'))) ng('keyboard focus');
    // 1件消しても絞り込みは続き、元に戻すと元の位置へ
    await p.locator('#hist .x').nth(1).click(); await want('0,8,9,11', 'delete'); if (await cnt() !== '4／11件') ng('count after delete');
    await p.locator('#toast button').click(); await want('0,4,8,9,11', 'undo');
    // 絞り込み中にお気に入りを外すと減り、最後の1つを外すと全部の表示に戻る（登録し直しても勝手に絞り込まない）
    await setF(['媒体C']); await want('9', 'unfavorite one');
    await setF([]); await want(first8, 'unfavorite all'); if (await fav.isVisible()) ng('button remains');
    await setF(['媒体A']); await want(first8, 'does not come back on');
    console.log(`[${name}] histfav: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: histfav ${errors} errors` : 'OK: histfav');
  process.exit(errors ? 1 : 0);
})();
