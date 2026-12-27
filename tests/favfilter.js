// 検索結果の媒体の選択欄で、お気に入りの媒体が先頭にまとまることの確認：node tests/favfilter.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // 件数の違う60媒体の記事を足す（媒体0 が最多、媒体59 が最少の1件）
    await p.evaluate(() => { for (let k = 0; k < 60; k++) for (let n = 0; n < 60 - k; n++)
      latest.push({ t: `媒体欄確認 ${k}-${n}`, l: `https://example.com/ff${k}-${n}`, s: '媒体' + k, d: new Date(Date.now() - 36e5).toISOString(), g: ['life'], _h: `媒体欄確認 ${k}-${n}` }); });
    const search = async (favs, src = '', q = '媒体欄確認') => { await p.evaluate(([f, s, q]) => { setFav(f); document.querySelector('#q').value = q; srcFilter = s; period = 'all'; render(); }, [favs, src, q]); await p.waitForTimeout(200); };
    const groups = () => p.locator('#src optgroup').evaluateAll(l => l.map(g => [g.label, [...g.children].map(o => o.value)]));
    const values = () => p.locator('#src option').evaluateAll(l => l.map(o => o.value));
    // お気に入りなし・結果にお気に入りがない：まとめず、件数の多い順に50まで
    const plain = ['', ...Array.from({ length: 50 }, (_, k) => '媒体' + k)].join();
    await search([]); if ((await groups()).length || (await values()).join() !== plain) ng(`no favorites: ${await values()}`);
    await search(['この検索にない媒体']); if ((await groups()).length || (await values()).join() !== plain) ng('favorite without hits');
    // お気に入りは件数の多い順に先頭へ。50位より下の媒体も出て、二重には出ない
    await search(['媒体59', '媒体3']);
    const g = await groups(), v = await values();
    console.log(`[${name}] source filter:`, g.map(([l, s]) => `${l} ${s.length}`).join(' / '));
    if (g.length !== 2 || g[0][0] !== '♥ お気に入りの媒体' || g[0][1].join() !== '媒体3,媒体59' || g[1][0] !== 'ほかの媒体' || g[1][1].length !== 50 || g[1][1][0] !== '媒体0') ng(`groups ${JSON.stringify(g)}`);
    if (v[0] !== '' || new Set(v).size !== v.length) ng('duplicate options');
    // 選ぶと絞り込まれ、選んだ状態と候補が残る
    await p.selectOption('#src', '媒体59'); await p.waitForTimeout(300);
    if (await p.locator('#src').inputValue() !== '媒体59' || !(await p.locator('.sbox .head .small').textContent()).startsWith('1件') || (await groups())[0][1].join() !== '媒体3,媒体59') ng('select favorite');
    const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`overflows by ${w}px`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-favfilter.png` });
    // 選んでいる媒体に当てはまる記事がなくても、選択は残る
    for (const s of ['媒体3', '媒体5']) { await search(['媒体3'], s, 'どこにもない語ZZZ'); if (await p.locator('#src').inputValue() !== s) ng(`selection lost: ${s}`); }
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: favfilter ${errors} errors` : 'OK: favfilter');
  process.exit(errors ? 1 : 0);
})();
