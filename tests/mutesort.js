// ミュートの札の並べ替え（登録した順／件数の多い順）の確認：node tests/mutesort.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium, devices } = require('./lib/pw');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'], viewport: { width: 360, height: 664 } }]].map(async ([name, ctxOpt]) => {
    const ng = m => { errors++; console.log(`[${name}] NG: ${m}`); };
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    const seed = async (w, s, sort) => { await p.evaluate(([w, s, sort]) => { localStorage.setItem('muteWords', JSON.stringify(w)); localStorage.setItem('muteSources', JSON.stringify(s)); localStorage.setItem('muteSort', JSON.stringify(sort)); }, [w, s, sort]); await p.reload(); await p.waitForSelector('#muteList button'); };
    const order = a => p.locator(`#muteBox [${a}]`).evaluateAll((l, a) => l.map(x => x.getAttribute(a)).join(), a);
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('muteWords')).join());
    const btn = k => p.locator(`[data-mutesort="${k}"]`);
    await p.goto(url); await p.waitForSelector('.hero');
    if (await btn('count').isVisible()) ng('sort shown with no mutes');
    // 当てはまる件数の違う語を2つ選び、当てはまらない語の間に少ない方を先にして入れる
    const [few, many, src] = await p.evaluate(() => {
      const n = w => latest.filter(i => has(i._h, nz(w))).length, ws = [...new Set(latest.flatMap(i => [...titleWords(i.t)]))].sort((a, b) => n(b) - n(a));
      const m = ws.filter(w => n(w) >= 2).pop();  // 記事の少ないダミーデータで一覧が空にならないよう、多すぎない語にする
      return [ws.find(w => n(w) < n(m)), m, latest[0].s]; });
    const z = k => 'zzz' + k, words = [z(1), z(2), few, z(3), z(4), many, z(5), z(6), z(7), z(8)];
    const sorted = [many, few, ...[1, 2, 3, 4, 5, 6, 7, 8].map(z)].join();
    await seed(words.slice(0, 9), [], 'added');
    if (await btn('count').isVisible()) ng('sort shown with 9 words');
    await seed(words, ['テスト媒体', src], 'added');
    if (await order('data-unmute') !== words.join()) ng('default order');
    await btn('count').scrollIntoViewIfNeeded(); await p.waitForTimeout(100);
    const y0 = (await btn('count').boundingBox()).y;
    await btn('count').click(); await p.waitForTimeout(100);
    if (Math.abs((await btn('count').boundingBox()).y - y0) > 2) ng('buttons moved');
    console.log(`[${name}] mute sort:`, await order('data-unmute'), '|', await order('data-unmutesrc'));
    if (await order('data-unmute') !== sorted || await order('data-unmutesrc') !== `${src},テスト媒体`) ng('count order');
    if (await stored() !== words.join()) ng('stored order changed');
    if (await btn('count').getAttribute('aria-pressed') !== 'true' || await btn('added').getAttribute('aria-pressed') !== 'false') ng('aria-pressed');
    await p.locator('#muteBox').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-mutesort.png` });
    await p.reload(); await p.waitForSelector('#muteList button');
    if (await order('data-unmute') !== sorted) ng('not kept after reload');
    // 並べ替え中にキーボードで解除すると、見た目で次の札へ選択が移る。10件を切っても並びとボタンは残り、「元に戻す」で登録の順番も戻る
    await p.locator('#muteIn').focus(); await p.keyboard.press('Shift'); await p.locator(`[data-unmute="${many}"]`).focus(); await p.keyboard.press('Enter');
    const f = await p.evaluate(() => document.activeElement.getAttribute('data-unmute'));
    if (f !== few) ng(`focus after unmute: ${f}`);
    if (!await btn('added').isVisible() || await order('data-unmute') !== sorted.split(',').slice(1).join()) ng('sort lost below 10');
    await p.locator('#toast button').click();
    if (await stored() !== words.join() || await order('data-unmute') !== sorted) ng('undo while sorted');
    await btn('added').click();
    if (await order('data-unmute') !== words.join()) ng('back to added order');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: mutesort ${errors} errors` : 'OK: mutesort');
  process.exit(errors ? 1 : 0);
})();
