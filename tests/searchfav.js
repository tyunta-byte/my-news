// 検索結果で、お気に入りの媒体の記事だけを見る切り替えの確認：node tests/searchfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // 媒体A 4件（うち1件は5日前）・媒体B 6件・媒体C 2件
    await p.evaluate(() => { for (const [s, n] of [['A', 4], ['B', 6], ['C', 2]]) for (let k = 0; k < n; k++)
        latest.push({ t: `検索お気 ${s}${k}`, l: `https://example.com/sf${s}${k}`, s: '媒体' + s, d: new Date(Date.now() - (s === 'A' && k === 3 ? 5 * 864e5 : 6e5 + k * 6e4)).toISOString(), g: ['life'], _h: `検索お気 ${s}${k}`.toLowerCase() });
      window.copied = ''; copyText = t => { window.copied = t; }; });
    const settle = async () => { await p.waitForFunction(() => document.querySelector('#main .sbox') && !document.querySelector('#main .progress')); await p.waitForTimeout(350); };
    const search = async (favs, q = '検索お気') => { await p.evaluate(([f, q]) => { setFav(f); document.querySelector('#q').value = q; period = 'all'; sortBy = 'new'; searchView = 'list'; resetFilters(); render(); }, [favs, q]); await settle(); };
    const fav = p.locator('[data-qfav]');
    const total = async () => parseInt(await p.locator('.sbox .head .small').textContent(), 10);
    const srcs = () => p.locator('#main [data-link^="https://example.com/sf"]').evaluateAll(l => [...new Set(l.map(e => e.dataset.link.split('/sf')[1][0]))].sort().join(''));
    const want = async (n, s, m) => { const r = [await total(), await srcs()]; if (r[0] !== n || r[1] !== s) ng(`${m}: ${r}（正しくは ${n},${s}）`); };
    // お気に入りがない・結果に当てはまらないときは出さない
    await search([]); if (await fav.count()) ng('shown without favorites');
    await search(['この検索にない媒体']); if (await fav.count()) ng('shown without favorite hits');
    await search(['媒体A', '媒体C']); await want(12, 'ABC', 'before');
    if (await fav.textContent() !== '♥ お気に入り 6件 押して絞り込む' || await fav.getAttribute('aria-pressed') !== 'false') ng('button');
    if (shots) await p.screenshot({ path: `${shots}/${name}-searchfav-off.png` });
    await fav.click(); await settle(); await want(6, 'AC', 'on');
    if (await fav.textContent() !== '♥ お気に入りだけ表示中（6件） ✕ 解除' || await fav.getAttribute('aria-pressed') !== 'true') ng('button while on');
    const w = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (w > 0) ng(`overflows by ${w}px`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-searchfav.png` });
    // 書き出し・期間・並び順・媒体ごとと重ねて使える
    await p.locator('[data-exportsearch=""]').click();
    const out = await p.evaluate(() => window.copied); if (!out.startsWith('「検索お気」の検索結果（6件・お気に入りの媒体・') || out.includes('媒体B')) ng(`export ${out}`);
    await p.selectOption('#period', '1d'); await settle(); await want(5, 'AC', 'with period');
    await p.selectOption('#period', 'all'); await settle(); await p.selectOption('#sort', 'pop'); await settle(); await want(6, 'AC', 'by popularity');
    await p.locator('[data-sview="src"]').click(); await settle();
    const heads = await p.locator('#main .sgrp .sname').evaluateAll(l => l.map(e => e.dataset.allsrc).join()); if (heads !== '媒体A,媒体C') ng(`by source ${heads}`);
    await p.locator('[data-sview="list"]').click(); await settle();
    // 媒体を1つ選んでいる間はその媒体だけ（ボタンは隠す）。「すべての媒体」に戻すとお気に入りの絞り込みに戻る
    await p.selectOption('#src', '媒体B'); await settle(); await want(6, 'B', 'one source'); if (await fav.count()) ng('shown with one source');
    await p.selectOption('#src', ''); await settle(); await want(6, 'AC', 'back from one source');
    // もう一度押すと解除。キーボードでも選択位置はボタンに残る
    await fav.click(); await settle(); await want(12, 'ABC', 'off');
    await p.focus('#sort'); await p.keyboard.press('Tab');
    for (let k = 0; k < 15 && !await p.evaluate(() => document.activeElement.matches('[data-qfav]')); k++) await p.keyboard.press('Tab');
    await p.keyboard.press('Enter'); await settle(); await want(6, 'AC', 'keyboard');
    if (!await p.evaluate(() => document.activeElement.matches('[data-qfav][aria-pressed="true"]'))) ng('keyboard focus');
    // 絞り込み中にお気に入りを全部外すと元に戻り、登録し直しても勝手に絞り込まない
    const setF = async f => { await p.evaluate(f => { setFav(f); render(); }, f); await settle(); };
    await setF(['媒体C']); await want(2, 'C', 'unfavorite one'); await setF([]); await want(12, 'ABC', 'unfavorite all');
    await setF(['媒体C']); await want(12, 'ABC', 'does not come back on');
    // 一部のワードに一致した記事も同じように絞る
    await search(['媒体C'], '検索お気 C0 どこにもない語ZZZ'); if (await fav.count()) ng('shown with partial hits only');
    await search(['媒体C'], '検索お気 C0'); if (await srcs() !== 'ABC') ng(`partial before ${await srcs()}`);
    await fav.click(); await settle(); if (await srcs() !== 'C') ng(`partial ${await srcs()}`);
    // 別の語を入力すると解除
    await p.fill('#q', '検索お気'); await p.waitForTimeout(400); await settle(); await want(12, 'ABC', 'new word');
    console.log(`[${name}] searchfav: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: searchfav ${errors} errors` : 'OK: searchfav');
  process.exit(errors ? 1 : 0);
})();
