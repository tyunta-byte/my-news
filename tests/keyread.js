// m キー（選んでいる記事の既読／未読の切り替え）の確認：node tests/keyread.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  const ng = m => { errors++; console.log(`[desktop] NG: ${m}`); };
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); p.setDefaultTimeout(10000);
  p.on('pageerror', e => { errors++; console.log('[desktop] PAGE ERROR:', e.message); });
  await p.goto(url); await p.waitForSelector('.hero');
  const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); };
  const flags = () => p.locator('#main article').evaluateAll(es => es.map(e => +e.classList.contains('read')).join(''));
  const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('read') || '[]').length);
  const kb = () => p.evaluate(() => [...document.querySelectorAll('#main article')].indexOf(document.querySelector('#main article.kb')));
  const toast = () => p.locator('#toast').textContent();
  // 記事を選んでいないときは何もしない
  await key('m'); if (await stored()) ng('m without selection');
  await key('j'); await key('j'); await key('m');
  console.log('[desktop] m key:', (await flags()).slice(0, 6), await stored(), await toast());
  if (!/^010*$/.test(await flags()) || await stored() !== 1 || await kb() !== 1 || !(await toast()).includes('既読')) ng('mark read');
  if (shots) { await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/desktop-keyread.png` }); }
  await key('m');
  if (/1/.test(await flags()) || await stored() || !(await toast()).includes('未読')) ng('mark unread');
  // 入力中は無効
  await key('/'); await key('m');
  if (await stored() || await p.inputValue('#q') !== 'm') ng('m while typing');
  await p.fill('#q', ''); await key('Escape'); await p.waitForTimeout(600);
  // ダイジェストの読了数も連動
  const dl = await p.evaluate(() => { const ls = [...document.querySelectorAll('#digest a')].map(a => a.dataset.link);
    return [...document.querySelectorAll('#main article')].findIndex(a => ls.includes(a.querySelector('a[data-link]').dataset.link)); });
  if (dl >= 0) {
    await p.reload(); await p.waitForSelector('.hero');
    for (let k = 0; k <= dl; k++) await key('j');
    await key('m'); if (!(await p.locator('#digestSpan').textContent()).includes('✓1/')) ng('digest progress');
    await key('m'); if ((await p.locator('#digestSpan').textContent()).includes('✓')) ng('digest progress undo');
  } else console.log('[desktop] digest: no shared article');
  // マイピックの「未読」：既読にすると一覧から外れ、次の記事が選ばれる
  await p.evaluate(() => { localStorage.setItem('picks', JSON.stringify([0, 1, 2].map(k => ({ t: `ピック${k}`, l: `https://example.com/p${k}`, s: 'テスト新聞', d: new Date().toISOString(), g: [] }))));
    localStorage.setItem('pickView', '"unread"'); });
  await p.reload(); await p.waitForSelector('.hero');
  await p.locator('#tabs [data-tab=picks]').click(); await p.waitForTimeout(200);
  await key('j'); await key('j'); await key('m');
  const left = await p.locator('#main article h3').allTextContents(), sel = await p.locator('#main article.kb h3').textContent();
  console.log('[desktop] m key in picks:', left.join(','), '| selected', sel);
  if (left.join() !== 'ピック0,ピック2' || sel !== 'ピック2') ng('picks unread view');
  if (await p.locator('#picks li.read').count() !== 1) ng('sidebar picks');
  await key('m'); await key('m');
  if (await p.locator('#main article').count() || !(await p.locator('#pickbody').textContent()).includes('未読のピックはありません')) ng('picks all read');
  await b.close();
  console.log(errors ? `NG: keyread ${errors} errors` : 'OK: keyread');
  process.exit(errors ? 1 : 0);
})();
