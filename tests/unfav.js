// お気に入りの媒体を × で外したときの「元に戻す」の確認：node tests/unfav.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
// パソコン・横向きタブレット（2列になる幅の下限）・スマホ（欄は記事の一覧の下。タブ下の「♥ 媒体」から移る）で確かめる
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['tablet', { ...devices['iPhone 13'], viewport: { width: 900, height: 700 } }], ['mobile', devices['iPhone 13']]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero');
    const src = await p.evaluate(() => latest.find(i => !i.en).s), long = 'とても長い名前のテスト用の媒体';
    const list = ['テスト媒体あ', src, long], base = list.join();
    await p.evaluate(l => localStorage.setItem('favSources', JSON.stringify(l)), list);
    await p.reload(); await p.waitForSelector('.hero');
    const undo = p.locator('#toast button'), x = s => p.locator(`[data-unfav="${s}"]`);
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('favSources')).join());
    const shownList = () => p.locator('[data-unfav]').evaluateAll(l => l.map(e => e.dataset.unfav).join());
    const hearts = () => p.locator('main .badge.fav').count();
    // スマホ：タブ下の「♥ 媒体（3）」で、折りたたんであっても欄が開いて画面に入る。広い画面には出ない
    const go = p.locator('#quick [data-gofav]'), top = () => p.locator('#favSrcList').evaluate(e => e.getBoundingClientRect().top);
    if (await go.isVisible() !== (name === 'mobile')) ng('go button visibility');
    if (name === 'mobile') {
      if (!(await go.textContent()).includes('（3）')) ng(`go button ${await go.textContent()}`);
      if (shots) await p.screenshot({ path: `${shots}/${name}-favgo.png` });
      await p.evaluate(() => setFold(document.querySelector('#favBox'), true));
      await go.click(); await p.waitForTimeout(1200);
      const r = await p.locator('#favBox').boundingBox();
      if (!await x(src).isVisible() || r.y < 0 || r.y + r.height > await p.evaluate(() => innerHeight)) ng(`box not in view ${JSON.stringify(r)}`);
      // ♥ の記事が消えて一覧の高さが変わっても、見ている欄は動かない（元に戻すときも）
      const y = await top(); await x(src).click(); await p.waitForTimeout(300); const y1 = await top();
      await undo.click(); await p.waitForTimeout(300); const y2 = await top();
      console.log(`[${name}] fav box top:`, y, y1, y2);
      if (Math.abs(y1 - y) > 2 || Math.abs(y2 - y) > 2) ng('fav box moved');
    }
    // 札ごとに直近の記事の件数が出る。記事のない媒体は 0件（薄い色）。画面の幅に収まる
    const want = await p.evaluate(l => l.map(s => latest.filter(i => i.s === s).length.toLocaleString() + '件').join(), list);
    const chips = await p.locator('#favSrcList .go').evaluateAll(l => l.map(e => { const m = e.querySelector('small'); return { n: m.textContent, zero: m.className === 'zero', aria: e.getAttribute('aria-label'), r: e.parentNode.getBoundingClientRect().right }; }));
    console.log(`[${name}] fav counts:`, chips.map(k => k.n).join());
    if (chips.map(k => k.n).join() !== want || !/^0件,[1-9].*,0件$/.test(want)) ng(`fav counts: ${chips.map(k => k.n)} / ${want}`);
    const vw = await p.evaluate(() => innerWidth);
    if (chips.some(k => k.zero !== (k.n === '0件') || !k.aria.includes(k.n) || k.r > vw)) ng(`fav chips: ${JSON.stringify(chips)}`);
    if (shots) await p.locator('#favBox').screenshot({ path: `${shots}/${name}-favcount.png` });
    const h0 = await hearts();
    if (!h0) ng('no hearts at start');
    for (const s of list) {
      await x(s).click();
      if ((await stored()).split(',').includes(s)) ng(`${s} not removed`);
      if (s === src && await hearts()) ng('hearts still shown');
      const r = await p.locator('#toast').boundingBox(), t = await p.locator('#toast').textContent();
      if (!t.includes('を外しました') || r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`toast ${t} ${JSON.stringify(r)}`);
      if (s === long) { console.log(`[${name}] unfav undo:`, t); await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-unfav.png` }); }
      await undo.click();
      if (await stored() !== base || await shownList() !== base || await hearts() !== h0) ng(`${s} not restored: ${await stored()}`);
    }
    // 外した後に登録し直してから「元に戻す」を押しても、二重にならない
    await x(src).click(); await p.evaluate(s => { setFav([...favSrc, s]); render(); renderSide(); }, src); await undo.click();
    if (await stored() !== [list[0], long, src].join()) ng(`duplicated: ${await stored()}`);
    // キーボードで外すと次の媒体へ選択が移り、最後の1つを消すとすぐ上の設定へ
    await p.keyboard.press('Shift'); await p.locator('[data-unfav]').first().focus();
    for (let k = 0; k < 3; k++) {
      await p.keyboard.press('Enter');
      const f = await p.evaluate(() => document.activeElement.id || document.activeElement.hasAttribute('data-unfav') || document.activeElement.matches('#favBox .fold-btn') && 'fold');
      if (f !== (k === 2 ? 'fold' : true)) ng(`focus after key ${k}: ${f}`);
    }
    if (await stored() !== '') ng('not empty after keys');
    // 0件になっても、スマホのボタンは「♡ 媒体を登録」として残る（追加欄へ移れるように）
    if (!(await go.textContent()).includes('媒体を登録') || await go.isVisible() !== (name === 'mobile')) ng(`go button with no favorites: ${await go.textContent()}`);
    await undo.click();
    if (await stored() !== src) ng('last one not restored');
    // 媒体名を押すと、その媒体だけの一覧が先頭から開く（お気に入りは外れない）。名前と × は重ならず、× は指で押せる大きさ
    const nm = p.locator(`#favSrcList [data-isrc="${src}"]`), a = await nm.boundingBox(), d = await x(src).boundingBox();
    if (a.x + a.width > d.x + 1 || d.width < 32 || d.height < 32 || d.x + d.width > await p.evaluate(() => innerWidth)) ng(`chip layout ${JSON.stringify([a, d])}`);
    if (shots) { await p.locator('#favBox').scrollIntoViewIfNeeded(); await p.locator('#favBox').screenshot({ path: `${shots}/${name}-favchip.png` }); }
    await nm.click(); await p.waitForFunction(() => !document.querySelector('#main .loading'));
    await p.waitForSelector('#main article');
    const o = await p.evaluate(s => ({ f: srcFilter, tab, y: scrollY, head: document.querySelector('#main').textContent.includes(`🗞 ${s} の記事`), n: lastSearch.items.length, only: lastSearch.items.every(i => i.s === s) }), src);
    console.log(`[${name}] fav source list:`, JSON.stringify(o));
    if (o.f !== src || o.tab !== 'all' || o.y > 0 || !o.head || !o.n || !o.only) ng('source list not opened');
    if (await stored() !== src) ng('favorite removed by opening the list');
    if (shots) await p.screenshot({ path: `${shots}/${name}-favopen.png` });
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: unfav ${errors} errors` : 'OK: unfav');
  process.exit(errors ? 1 : 0);
})();
