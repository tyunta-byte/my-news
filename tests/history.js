// 「最近開いた記事」の絞り込み・日付の小見出し・1件ずつ消す ×・書き出しの確認：node tests/history.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    const seed = async n => {
      await p.evaluate(n => localStorage.setItem('history', JSON.stringify(Array.from({ length: n }, (_, k) => ({
        t: k % 5 === 4 ? `ＡＩ半導体の新工場 その${k} <b>` : `きょうの天気と暮らしの話題 その${k}`, l: `https://example.com/h${k}`,
        s: k === 9 ? 'テスト経済' : 'テスト新聞', at: new Date(Date.now() - k * 36e5).toISOString() })))), n);
      await p.reload(); await p.waitForSelector('.hero');
    };
    const rows = () => p.locator('#hist li a').count(), cnt = () => p.locator('#histCount').textContent();
    await p.goto(url); await p.waitForSelector('.hero');
    await seed(8);
    if (await p.locator('#histQ').isVisible()) ng('filter shown with 8 items');
    await seed(12);
    if (!await p.locator('#histQ').isVisible() || await rows() !== 8) ng('filter not shown with 12 items');
    // 全角・半角の違いを問わず、最初の8件より後ろ（10件目）も見つかる
    await p.fill('#histQ', 'ai 半導体');
    console.log(`[${name}] history filter:`, await rows(), await cnt());
    if (await rows() !== 2 || await cnt() !== '2／12件' || !await p.locator('#hist mark').count() || await p.locator('#hist b').count()) ng('filter by title');
    if (await p.locator('[data-histall], [data-histclear]').count() || await p.locator('#histActs button').count() !== 2) ng('buttons while filtering');
    await p.locator('#histBox').evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histq.png` });
    await p.fill('#histQ', 'テスト経済'); if (await rows() !== 1) ng('filter by source');
    await p.fill('#histQ', '該当なしの語');
    if (await rows() || !(await p.locator('#hist').textContent()).includes('一致する記事は履歴にありません')) ng('empty message');
    await p.press('#histQ', 'Escape'); if (await rows() !== 8 || await cnt() !== '12件') ng('escape');
    await p.fill('#histQ', 'ai'); await p.locator('#histQClear').click();
    if (await rows() !== 8 || await p.locator('#histQClear').isVisible()) ng('clear button');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histq-off.png` });
    // 日付の小見出し：日本時間の今日・昨日・それ以前（9件以上のときだけ。絞り込み中も一致した分だけ出す）
    const seps = () => p.locator('#hist .hsep').allTextContents();
    const days = async (n, order) => {
      await p.evaluate(([n, order]) => {
        const day0 = Date.parse(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10) + 'T00:00:00+09:00');  // 日本時間の今日の0時
        const at = [Date.now(), day0 - 1000, day0 - 864e5, day0 - 864e5 - 1000, day0 - 9 * 864e5];
        localStorage.setItem('history', JSON.stringify(Array.from({ length: n }, (_, k) => ({ t: `見出し${order[k]} その${k}`, l: `https://example.com/d${k}`,
          s: 'テスト新聞', at: new Date(at[order[k]]).toISOString() }))));
      }, [n, order]);
      await p.reload(); await p.waitForSelector('.hero');
    };
    await days(8, [0, 0, 1, 1, 2, 3, 4, 4]); if ((await seps()).length) ng('day headings with 8 items');
    await days(10, [0, 0, 1, 1, 2, 3, 4, 4, 4, 4]);
    const order = await p.locator('#hist li').evaluateAll(es => es.map(e => e.classList.contains('hsep') ? e.textContent : '-').join(''));
    console.log(`[${name}] history days:`, order);
    if (order !== '今日--昨日---それ以前---') ng('day headings');
    const times = await p.locator('#hist time').allTextContents();
    if (times.slice(2, 5).join() !== '23:59,23:59,00:00') ng(`times under yesterday (${times})`);
    await p.locator('#histBox').evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow (days)');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histdays.png` });
    await p.locator('[data-histall]').click(); if (await rows() !== 10 || (await seps()).length !== 3) ng('day headings in full list');
    await p.fill('#histQ', '見出し1'); if ((await seps()).join() !== '昨日' || await rows() !== 2) ng('day headings while filtering');
    await p.fill('#histQ', '該当なしの語'); if ((await seps()).length) ng('day headings without results');
    if (await p.locator('#histActs button').count()) ng('export shown without results');
    // 書き出し：8件しか見えていなくても全部を、開いた日（日付）ごとに。Markdown も同じ件数で、記号で崩れない。絞り込み中は一致した分だけ
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }));
    const copy = async f => { await p.locator(`[data-exporthist="${f}"]`).click(); await p.waitForTimeout(100); return p.evaluate(() => window.__copied); };
    await p.locator('#histQClear').click(); await p.locator('[data-histall]').click();
    const txt = await copy(''), md = await copy('md'), n = (s, re) => (s.match(re) || []).length;
    console.log(`[${name}] history export:`, JSON.stringify(txt.split('\n').slice(0, 5)), '|', await p.locator('#toast').textContent());
    if (await rows() !== 8 || !txt.startsWith('最近開いた記事（10件・') || n(txt, /^・.+（テスト新聞）\n  https:/gm) !== 10 || n(txt, /^【\d+月\d+日（.）】$/gm) !== 4 || /今日|昨日/.test(txt)) ng(`export text\n${txt}`);
    if (!md.startsWith('## 最近開いた記事（10件・') || n(md, /^- \[.+\]\(https:[^\s()]+\)（テスト新聞）$/gm) !== 10 || n(md, /^### \d+月\d+日（.）$/gm) !== 4) ng(`export markdown\n${md}`);
    await p.fill('#histQ', '見出し1');
    const part = await copy(''); if (!part.startsWith('最近開いた記事（「見出し1」で絞り込み・2件・') || n(part, /^・見出し1 /gm) !== 2 || n(part, /^・/gm) !== 2) ng(`export filtered\n${part}`);
    await p.evaluate(() => localStorage.setItem('history', JSON.stringify([{ t: '[速報] A*B', l: 'https://example.com/a(1)', s: '', at: 'x' }])));
    await p.reload(); await p.waitForSelector('.hero');
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }));
    const odd = await copy('md'); if (!odd.endsWith('### 日付不明\n\n- [\\[速報\\] A\\*B](https://example.com/a%281%29)')) ng(`export odd item\n${odd}`);
    // 行の × で1件だけ消し、トーストの「元に戻す」で元の位置へ戻る（既読の印はそのまま）
    const links = () => p.evaluate(() => JSON.parse(localStorage.getItem('history')).map(h => h.l.replace('https://example.com/h', '')).join());
    const undo = async () => { await p.locator('#toast button').click(); await p.waitForTimeout(100); };
    const x = n => p.locator('#hist .x').nth(n);
    await seed(10); await p.evaluate(() => localStorage.setItem('read', '["https://example.com/h2"]')); await p.reload(); await p.waitForSelector('.hero');
    await p.locator('#histBox').evaluate(e => e.scrollIntoView({ block: 'center' }));
    await x(2).click(); await p.waitForTimeout(400);
    console.log(`[${name}] history delete:`, await links(), await p.locator('#toast').textContent());
    if (await links() !== '0,1,3,4,5,6,7,8,9' || await rows() !== 8 || await cnt() !== '9件') ng('delete one');
    if (await p.evaluate(() => localStorage.getItem('read')) !== '["https://example.com/h2"]') ng('read mark changed');
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) ng('horizontal overflow (delete)');
    const tb = await p.locator('#toast').boundingBox(); if (tb.x < 0 || tb.x + tb.width > p.viewportSize().width) ng('toast off screen');
    if (shots) await p.screenshot({ path: `${shots}/${name}-histdel.png` });
    await undo(); if (await links() !== '0,1,2,3,4,5,6,7,8,9' || await cnt() !== '10件') ng('undo delete');
    // 絞り込み中に8件以下へ減っても、語と欄は残る。語を消すと欄は隠れる
    await seed(9); await p.fill('#histQ', 'ai'); await x(0).click();
    if (!await p.locator('#histQ').isVisible() || await rows() || await p.inputValue('#histQ') !== 'ai' || await cnt() !== '0／8件') ng(`delete while filtering (${await cnt()})`);
    await undo(); if (await cnt() !== '1／9件') ng('undo while filtering');
    await x(0).click(); await p.locator('#histQClear').click();
    if (await p.locator('#histQ').isVisible() || await rows() !== 8) ng('filter box after clearing');
    // キーボードで消すと、次の行の × に移る。最後の1件を消すと「🕘 履歴」ボタンも消え、元に戻すと両方戻る
    await seed(2); await x(0).focus(); await p.keyboard.press('Enter');
    if (await p.evaluate(() => document.activeElement.dataset.histdel) !== 'https://example.com/h1') ng('focus after keyboard delete');
    const go = () => p.locator('[data-gohist]').count(), g0 = await go();
    await x(0).click(); await p.waitForTimeout(100);
    if (await rows() || await links() || !g0 || await go()) ng('delete last one');
    await undo(); if (await rows() !== 1 || await go() !== g0) ng('undo last one');
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: history ${errors} errors` : 'OK: history');
  process.exit(errors ? 1 : 0);
})();
