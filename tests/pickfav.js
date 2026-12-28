// マイピックで、お気に入りの媒体のピックだけを見る切り替えの確認：node tests/pickfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // 媒体A 3件（うち1件は読了）・媒体B 2件・媒体C 1件
    await p.evaluate(() => {
      picks = ['A', 'B', 'A', 'C', 'B', 'A'].map((s, k) => ({ t: `ピック確認${k} ${s}`, l: `https://example.com/pf${k}`, s: '媒体' + s, d: new Date(Date.now() - k * 36e5).toISOString(), g: [k < 3 ? 'ai' : 'life'] }));
      store.set('picks', picks); read.add('https://example.com/pf0'); saveRead();
      window.copied = ''; copyText = t => { window.copied = t; };
    });
    await p.locator('#tabs [data-tab="picks"]').click(); await p.waitForSelector('#pickbody article');
    const fav = p.locator('[data-pickfav]');
    const rows = () => p.locator('#pickbody article [data-pick]').evaluateAll(x => x.map(e => e.dataset.pick.slice(-1)).join(''));
    const setF = f => p.evaluate(f => { setFav(f); render(); renderSide(); }, f);
    const want = async (exp, m) => { const r = await rows(); if (r !== exp) ng(`${m}: ${r}（正しくは ${exp}）`); };
    // お気に入りがない・ピックに当てはまらないときは出さない
    if (await fav.count()) ng('shown without favorites');
    await setF(['ピックにない媒体']); if (await fav.count()) ng('shown without favorite picks');
    await setF(['媒体A', '媒体C']);
    if (!(await fav.textContent()).includes('お気に入り 4') || await fav.getAttribute('aria-pressed') !== 'false') ng('button');
    await want('012345', 'before');
    // 押すと絞り込まれ、件数も連動。未読／読了・絞り込み欄・書き出しと重ねて使える
    await fav.click(); await want('0235', 'on');
    if (await fav.getAttribute('aria-pressed') !== 'true' || await p.locator('[data-pickview="unread"]').textContent() !== '未読 3') ng('counts');
    const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`overflows by ${w}px`);
    await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-pickfav.png` });
    await p.locator('[data-exportpicks]').first().click();
    const out = await p.evaluate(() => window.copied); if (!out.includes('4件') || out.includes('媒体B')) ng(`export ${out}`);
    await p.locator('[data-pickview="done"]').click(); await want('0', 'done');
    await p.locator('[data-pickview="all"]').click();
    await p.fill('[data-pickq]', '媒体C'); await want('3', 'query');
    await p.fill('[data-pickq]', '媒体B'); await want('', 'query without favorites');
    if (!(await p.locator('#pickbody .empty').textContent()).includes('「媒体B」に一致するお気に入りの媒体のピックはありません') || await fav.getAttribute('aria-pressed') !== 'true') ng('empty text');
    await fav.click(); await want('14', 'off with query');
    await p.fill('[data-pickq]', '');
    // ジャンルごとで折りたたんでいても、絞り込み中は一致したピックが全部見える
    await p.selectOption('[data-picksort]', 'genre'); await p.locator('[data-pickfold="ai"]').click(); await want('345', 'folded');
    await fav.click(); await want('0235', 'folded + favorites'); await fav.click(); await want('345', 'still folded');
    await p.locator('[data-pickfold="ai"]').click(); await p.selectOption('[data-picksort]', 'picked');
    // キーボードで押しても選択位置はボタンに残る
    await p.locator('[data-pickview="done"]').focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
    if (!await p.evaluate(() => document.activeElement.matches('[data-pickfav][aria-pressed="true"]'))) ng('keyboard focus');
    // 絞り込み中にお気に入りを外すと一覧から減り、最後の1つを外すと全部の表示に戻る
    await setF(['媒体C']); await want('3', 'unfavorite one');
    await setF([]); await want('012345', 'unfavorite all'); if (await fav.count()) ng('button remains');
    await setF(['媒体A']); await want('012345', 'does not come back on');
    console.log(`[${name}] pickfav: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: pickfav ${errors} errors` : 'OK: pickfav');
  process.exit(errors ? 1 : 0);
})();
