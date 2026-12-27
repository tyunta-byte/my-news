// サイドバーの「保存した検索」の並べ替えの確認：node tests/savedsort.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const seed = async l => { await p.evaluate(l => localStorage.setItem('savedSearches', JSON.stringify(l)), l); await p.goto(url); await p.reload(); await p.waitForSelector('.hero'); };
    const order = () => p.locator('#saved .go').evaluateAll(l => l.map(x => x.dataset.q).join());
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('savedSearches')).map(s => s.q).join());
    const btn = k => p.locator(`[data-svsort="${k}"]`);
    await p.goto(url); await p.waitForSelector('.hero');
    if (await btn('new').isVisible()) ng('sort shown with no saved search');
    await seed([{ q: 'enzyme', seen: '2000-01-01T00:00:00Z' }]);
    if (await btn('new').isVisible()) ng('sort shown with 1 saved search');
    await seed([{ q: 'zzza' }, { q: 'zzzb' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }, { q: 'zzzc' }]);
    const base = 'zzza,zzzb,enzyme,zzzc', top = 'enzyme,zzza,zzzb,zzzc';
    if (await order() !== base) ng('default order');
    await btn('new').click();
    const o1 = await order(), tabs = await p.locator('#tabs [data-sqtab]').evaluateAll(l => l.map(x => x.dataset.sqtab).join());
    console.log(`[${name}] saved sort:`, o1, '| tabs', tabs);
    if (o1 !== top || await stored() !== base || tabs !== base) ng('new first');
    if (await btn('new').getAttribute('aria-pressed') !== 'true' || await btn('saved').getAttribute('aria-pressed') !== 'false') ng('aria-pressed');
    await p.locator('[data-fold="saved"]').evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-savedsort.png` });
    // 読み込み直しても選んだ並びのまま。その検索を開いて新着が消えると、保存した順の位置に戻る
    await p.reload(); await p.waitForSelector('.hero');
    if (await order() !== top) ng('not kept after reload');
    await p.locator('#saved [data-q="enzyme"]').click(); await p.waitForSelector('.sbox');
    await p.waitForFunction(() => !document.querySelector('#saved .nw'));
    if (await order() !== base) ng('order after opening');
    // 並べ替え中に消しても、押した語だけが消える
    await seed([{ q: 'zzza' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }, { q: 'zzzb' }]);
    await p.locator('#saved [data-unsave="zzza"]').click();
    if (await order() !== 'enzyme,zzzb' || await stored() !== 'enzyme,zzzb') ng('remove while sorted');
    // × で消した後、トーストの「元に戻す」で元の位置へ（前回見た印も）戻る。長い語でもトーストは画面に収まる
    const long = 'とても長い保存した検索ワード OR もうひとつの長い語';
    await seed([{ q: 'zzza' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }, { q: long }, { q: 'zzzb' }]);
    const raw = () => p.evaluate(() => localStorage.getItem('savedSearches')), before = await raw(), undo = p.locator('#toast button');
    for (const w of ['zzza', 'enzyme', long, 'zzzb']) {
      await p.locator(`#saved [data-unsave="${w}"]`).click();
      if ((await stored()).split(',').includes(w)) ng(`undo: ${w} not removed`);
      if (w === long) {
        const r = await p.locator('#toast').boundingBox(), vw = await p.evaluate(() => innerWidth);
        if (r.x < 0 || r.x + r.width > vw) ng(`toast overflow ${JSON.stringify(r)}`);
        await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-savedundo.png` });
      }
      await undo.click();
      if (await raw() !== before) ng(`undo: ${w} not restored`);
    }
    if (await order() !== `enzyme,zzza,${long},zzzb` || await p.locator('#tabs [data-sqtab]').count() !== 4) ng('undo: list / tabs');
    // 消した後に別の語を保存しても、元の並びの位置に戻る
    await p.locator('#saved [data-unsave="enzyme"]').click();
    await p.evaluate(() => { const b = document.createElement('button'); b.dataset.save = 'zzzn'; document.body.appendChild(b); b.click(); b.remove(); });
    await undo.click();
    if (await stored() !== `zzzn,zzza,enzyme,${long},zzzb`) ng('undo after saving another');
    // 検索結果の「★ 保存済み」を押して外したときも、「元に戻す」で元の位置へ戻る。長い語でもトーストは画面に収まる
    await seed([{ q: 'zzza' }, { q: long }, { q: 'zzzb' }]);
    const star = p.locator('.sbox [data-save]'), base2 = `zzza,${long},zzzb`;
    await p.locator(`#saved [data-q="${long}"]`).click(); await p.waitForSelector('.sbox [data-save].on');
    const vp = p.viewportSize(); if (name === 'mobile') await p.setViewportSize({ width: 360, height: vp.height });  // 幅の狭い機種でも
    await star.click();
    if (await stored() !== 'zzza,zzzb' || !(await star.textContent()).includes('ワードを保存')) ng('star: not removed');
    const tr = await p.locator('#toast').boundingBox(), tw = await p.evaluate(() => innerWidth), tt = await p.locator('#toast').textContent();
    console.log(`[${name}] star undo:`, tt);
    if (!tt.includes('を外しました') || tr.x < 0 || tr.x + tr.width > tw) ng(`star toast ${tt} ${JSON.stringify(tr)}`);
    await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-starundo.png` });
    await p.setViewportSize(vp);
    await undo.click();
    if (await stored() !== base2 || !(await star.textContent()).includes('保存済み')) ng('star: not restored');
    // 外した直後にもう一度押して保存し直すと、古い「元に戻す」は消える（先頭に保存される）
    await star.click(); await star.click();
    if (await stored() !== `${long},zzza,zzzb`) ng('star: save again');
    if (await p.evaluate(() => document.querySelector('#toast').classList.contains('show'))) ng('star: stale undo left');
    await btn('saved').click();
    if (await p.evaluate(() => localStorage.getItem('savedSort')) !== '"saved"') ng('back to saved order');
    // 「並べ替え」で自分の順番にできる：▲▼ は押したときだけ出て、保存の順番とタブに反映し、読み込み直しても残る
    await seed([{ q: 'zzza' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }, { q: long }]);
    const edit = p.locator('[data-svedit]'), mv = (w, d) => p.locator(`#saved [data-svmv="${w}"][data-dir="${d}"]`);
    const tabOrd = () => p.locator('#tabs [data-sqtab]').evaluateAll(l => l.map(x => x.dataset.sqtab).join());
    // ボタンが欄からはみ出さず、普通の文字の大きさなら1行に収まる
    const fit = await p.evaluate(() => { const l = [...document.querySelectorAll('#savedSortBox .btn')].map(b => b.getBoundingClientRect()), r = document.querySelector('#saved').getBoundingClientRect();
      return l.every(x => x.right <= r.right + 1 && Math.abs(x.top - l[0].top) < 2); });
    if (!fit) ng('sort buttons do not fit in the box');
    await p.locator('[data-fold="saved"]').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    if (shots) await p.screenshot({ path: `${shots}/${name}-savededit-off.png` });
    await btn('new').click();
    if (await p.locator('#saved [data-svmv]').count()) ng('move buttons shown before edit');
    await edit.click();
    if (await order() !== `zzza,enzyme,${long}`) ng('edit: not in saved order');
    if (!await mv('zzza', -1).isDisabled() || !await mv(long, 1).isDisabled()) ng('edit: ends not disabled');
    await edit.click();
    if (await order() !== `enzyme,zzza,${long}`) ng('edit: closing without a move changed the sort');
    await edit.click();
    await mv(long, -1).click();
    const foc = () => p.evaluate(() => `${document.activeElement.dataset.svmv}/${document.activeElement.dataset.dir}`);
    if (await foc() !== `${long}/-1`) ng(`edit: focus ${await foc()}`);
    const y0 = await p.evaluate(() => scrollY);
    await p.keyboard.press('Enter');  // 続けて押せる。先頭まで来たら ▼ に選択が移る
    const want = `${long},zzza,enzyme`;
    if (await foc() !== `${long}/1` || await p.evaluate(() => scrollY) !== y0) ng(`edit: focus at top ${await foc()}`);
    console.log(`[${name}] moved:`, await order());
    if (await order() !== want || await stored() !== want || await tabOrd() !== want) ng('edit: order / stored / tabs');
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('edit: horizontal overflow');
    await p.locator('[data-fold="saved"]').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
    if (shots) await p.screenshot({ path: `${shots}/${name}-savededit.png` });
    await edit.click();
    if (await p.locator('#saved [data-svmv]').count() || await order() !== want) ng('edit: after done');
    if (shots) await p.screenshot({ path: `${shots}/${name}-savededit-done.png` });
    await p.reload(); await p.waitForSelector('.hero');
    if (await order() !== want || await tabOrd() !== want || await p.locator('#saved [data-svmv]').count()) ng('edit: after reload');
    if (!await p.evaluate(() => JSON.parse(localStorage.getItem('savedSearches')).find(s => s.q === 'enzyme').seen)) ng('edit: seen lost');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: savedsort ${errors} errors` : 'OK: savedsort');
  process.exit(errors ? 1 : 0);
})();
