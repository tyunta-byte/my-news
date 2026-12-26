// 検索結果が0件のとき、絞り込みを外すと見つかる件数のボタンが出て、押すとその件数だけ見つかることの確認：node tests/relax.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero');
    // 5日前の記事を7件（媒体A・life）、うち2件は同じニュース＝注目度順では6件
    await p.evaluate(() => { for (let k = 0; k < 7; k++) latest.push({ t: `ゆるめ確認${k}`, l: `https://example.com/rx${k}`, s: '媒体A', d: new Date(Date.now() - 5 * 864e5 - k * 6e4).toISOString(), g: ['life'], c: k < 2 ? 'rx' : undefined, _h: `ゆるめ確認${k}` }); });
    const search = async (o, q = 'ゆるめ確認') => {
      await p.evaluate(([o, q]) => { document.activeElement.blur(); document.querySelector('#q').value = q; period = o.period || 'all'; resetFilters();
        srcFilter = o.src || ''; tab = o.tab || 'all'; kind = o.kind || 'all'; hotOnly = false; sortBy = o.sort || 'pop'; render(); }, [o, q]);
      await p.waitForFunction(() => document.querySelector('#main .sbox') && !document.querySelector('#main .progress') && !document.querySelector('.relax[role=status]'));
      await p.waitForTimeout(400);
    };
    const btns = () => p.locator('[data-relax]').allTextContents();
    const total = async () => parseInt((await p.locator('.sbox .head .small').textContent()).replace(/,/g, ''), 10);
    const check = async (label, o, want, n) => {
      await search(o); const got = (await btns()).join('|');
      if (got !== want) { ng(`${label}: buttons "${got}" (want "${want}")`); return; }
      if (!want) return;
      if (await p.locator('.nohit').textContent().then(t => t.includes('すべての語を含む記事がありません'))) ng(`${label}: misleading message`);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`${label}: overflows by ${w}px`);
      if (shots && (label === 'period' || label === 'all at once')) await p.screenshot({ path: `${shots}/${name}-relax-${label.split(' ')[0]}.png` });
      await p.locator('[data-relax]').first().click(); await p.waitForTimeout(300);
      if (await total() !== n) ng(`${label}: ${await total()} results after the click (want ${n})`);
      if (await p.locator('[data-relax]').count()) ng(`${label}: buttons remain`);
    };
    await check('period', { period: '1d' }, '期間を全期間に（6件）', 6);
    await check('period, by date', { period: '1d', sort: 'new' }, '期間を全期間に（7件）', 7);
    await check('source', { src: 'NHK' }, 'すべての媒体に（6件）', 6);
    await check('genre', { tab: 'ai' }, 'すべてのジャンルに（6件）', 6);
    if (await p.locator('#tabs button.on').getAttribute('data-tab') !== 'all') ng('genre: tab not switched');
    await check('kind', { kind: 'paper' }, '論文・ニュースの絞り込みを外す（6件）', 6);
    await check('only one helps', { period: '1d', src: '媒体A' }, '期間を全期間に（6件）', 6);
    if (await p.evaluate(() => srcFilter) !== '媒体A') ng('the other filter was cleared too');
    await check('all at once', { period: '1d', src: 'NHK', tab: 'ai' }, '絞り込みをすべて外す（6件）', 6);
    await check('results exist', { period: '7d' }, '', 0);
    // 絞り込みを外しても見つからない語では、これまでどおりの案内
    await search({ period: '1d', src: 'NHK' }, 'どこにもない語ZZZ');
    if ((await btns()).length || !(await p.locator('.nohit').textContent()).includes('すべての語を含む記事がありません')) ng('no-match message changed');
    // 語なし（媒体の一覧）：期間を30日に広げ、媒体はそのまま
    await search({ period: '1d', src: '媒体A' }, '');
    if ((await btns())[0] !== '期間を30日に（6件）') ng(`no query: ${await btns()}`);
    else { await p.locator('[data-relax]').first().click(); await p.waitForTimeout(300);
      if (await total() !== 6 || !(await p.locator('.sbox .head').textContent()).includes('媒体A')) ng('no query: result after the click'); }
    // 表示設定（英語記事・既読）で隠れているとき：件数つきのボタンで知らせ、押すまで設定は変えない。「元に戻す」で戻る
    await p.evaluate(() => { const add = (t, l, x) => latest.push({ t, l: 'https://example.com/' + l, s: '媒体A', d: new Date(Date.now() - 5 * 864e5).toISOString(), g: ['life'], _h: t, ...x });
      for (const k of [1, 2]) add(`設定確認英語 ${k}`, 'se' + k, { en: true });
      for (const k of [1, 2, 3]) { add(`設定確認既読 ${k}`, 'sr' + k); read.add('https://example.com/sr' + k); }
      add('設定確認両方', 'sb1', { en: true }); read.add('https://example.com/sb1'); });
    const setting = (en, hide) => p.evaluate(([en, hide]) => { document.querySelector('#en').checked = en; store.set('en', en); document.querySelector('#hideRead').checked = hide; store.set('hideRead', hide); }, [en, hide]);
    const now = () => p.evaluate(() => ['en', 'hideRead'].map(k => `${document.querySelector('#' + k).checked}/${store.get(k, false)}`).join(' '));
    for (const [label, o, q, want, n, after] of [
      ['english', {}, '設定確認英語', '英語記事も表示する（2件）', 2, 'true/true true/true'],
      ['read', {}, '設定確認既読', '既読も表示する（3件）', 3, 'false/false false/false'],
      ['both settings', {}, '設定確認両方', '英語記事も既読も表示する（1件）', 1, 'true/true false/false'],
      ['filter and setting', { period: '1d' }, '設定確認既読', '絞り込みをすべて外し、既読も表示する（3件）', 3, 'false/false false/false'],
    ]) {
      await setting(false, true); await search(o, q); const got = (await btns()).join('|');
      if (got !== want) { ng(`${label}: buttons "${got}" (want "${want}")`); continue; }
      if (await now() !== 'false/false true/true') ng(`${label}: setting changed before the click`);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`${label}: overflows by ${w}px`);
      if (shots && label === 'filter and setting') await p.screenshot({ path: `${shots}/${name}-relax-setting.png` });
      await p.locator('[data-relax]').click(); await p.waitForTimeout(300);
      if (await total() !== n || await now() !== after) ng(`${label}: ${await total()} results, settings ${await now()} after the click`);
      if (shots && label === 'both settings') await p.screenshot({ path: `${shots}/${name}-relax-toast.png` });
      const undo = p.getByRole('button', { name: '元に戻す', exact: true });
      const out = await undo.evaluate(b => { const t = b.parentElement.getBoundingClientRect(); return t.left < 0 || t.right > innerWidth; }); if (out) ng(`${label}: toast does not fit the screen`);
      await undo.click(); await p.waitForTimeout(300);
      if (await total() !== 0 || await now() !== 'false/false true/true') ng(`${label}: not restored (${await now()})`);
    }
    // 絞り込みでも設定でも見つかるときは、両方を分けて出す
    await p.evaluate(() => latest.push({ t: '設定確認英語 最近', l: 'https://example.com/se3', s: '媒体A', d: new Date(Date.now() - 36e5).toISOString(), g: ['life'], en: true, _h: '設定確認英語 最近' }, { t: '設定確認英語 前', l: 'https://example.com/se4', s: '媒体A', d: new Date(Date.now() - 5 * 864e5).toISOString(), g: ['life'], _h: '設定確認英語 前' }));
    await search({ period: '1d' }, '設定確認英語');
    if ((await btns()).join('|') !== '期間を全期間に（1件）|英語記事も表示する（1件）') ng(`filter or setting: ${await btns()}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-relax-either.png` });
    await setting(false, false);
    // キーボードで押すと、見つかった最初の記事の見出しへ選択位置が移る
    await search({ period: '1d' }); await p.keyboard.press('Shift'); await p.locator('[data-relax]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    if (!await p.evaluate(() => document.activeElement === document.querySelector('#main article a[data-link]'))) ng('focus after Enter');
    // 過去の記事をまだ読んでいなくても、読み終えてから件数が出る（開いた直後に期間を絞って検索）
    const word = await p.evaluate(() => { const old = searchPool(archiveIndex).filter(i => i.d < new Date(Date.now() - 2 * 864e5).toISOString() && !i.l.includes('/rx')); return old[0] && old[0].t; });
    if (!word) ng('no old article in the dummy data');
    else { await p.evaluate(() => { for (const k in dayCache) delete dayCache[k]; for (const k in dayLoading) delete dayLoading[k]; latest = latest.filter(i => i.d > new Date(Date.now() - 864e5).toISOString()); });
      await search({ period: 'today', src: '' }, word);
      const n = await total(); if (!n && !(await btns()).length) ng(`older days not counted (${word})`);
      console.log(`[${name}] unloaded days: ${n} hits, ${(await btns()).join('|')}`); }
    console.log(`[${name}] relax: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: relax ${errors} errors` : 'OK: relax');
  process.exit(errors ? 1 : 0);
})();
