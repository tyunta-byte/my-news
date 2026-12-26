// 検索結果が0件のとき、絞り込みを外すと見つかる件数のボタンが出て、押すとその件数だけ見つかることの確認：node tests/relax.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
