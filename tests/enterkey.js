// j/k で記事を選んでいるときの Enter の行き先の確認：node tests/enterkey.js http://localhost:8765/
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  const ng = m => { errors++; console.log(`[desktop] NG: ${m}`); };
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); p.setDefaultTimeout(10000);
  p.on('pageerror', e => { errors++; console.log('[desktop] PAGE ERROR:', e.message); });
  await p.goto(url); await p.waitForSelector('.hero');
  // 記事のリンクが押されたことだけを記録し、外のページは開かない
  await p.evaluate(() => { window.opened = []; document.addEventListener('click', e => { const a = e.target.closest('a[data-link]'); if (a) { e.preventDefault(); opened.push(a.dataset.link); } }, true); });
  const opened = () => p.evaluate(() => opened.splice(0).join());
  const sel = () => p.evaluate(() => document.querySelector('#main article.kb a[data-link]')?.dataset.link);
  const picks = () => p.evaluate(() => JSON.parse(localStorage.getItem('picks') || '[]').map(i => i.l).join());
  const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); };
  // Tab で目的の要素まで移動する（本物のキー操作で選択の印を出す）
  const tabTo = async (what, css) => {
    for (let k = 0; k < 150; k++) { await p.keyboard.press('Tab'); if (await p.evaluate(c => document.activeElement.matches(c), css)) return; }
    ng(`cannot tab to ${what}`);
  };
  // 選んでいるだけなら Enter で記事が開く
  await key('j'); await key('Enter');
  const first = await sel();
  if (!first || await opened() !== first) ng('Enter on selected article');
  // Tab で移った先のボタンはボタンが動き、記事は開かない
  await tabTo('pick', '#main article [data-pick]'); await key('Enter');
  const o1 = await opened(), p1 = await picks();
  console.log('[desktop] Enter on button: opened', o1 || 'none', '| picked', p1 ? 1 : 0);
  if (o1 || !p1) ng('Enter on focused button');
  // 別の記事の見出しリンクなら、選んでいる記事ではなくそのリンクが開く
  await p.evaluate(l => [...document.querySelectorAll('#main article a[data-link]:not([tabindex="-1"])')].forEach(a => a.toggleAttribute('data-other', a.dataset.link !== l)), await sel());
  await tabTo('another link', '#main a[data-other]');
  const other = await p.evaluate(() => document.activeElement.dataset.link);
  await key('Enter');
  if (await opened() !== other) ng('Enter on focused link');
  // o は選んでいる記事
  await key('o'); if (await opened() !== await sel()) ng('o key');
  // もう一度 j を押すと、印が外れて Enter は記事へ戻る
  await tabTo('button', '#main article [data-imenu]'); await key('j');
  if (await p.evaluate(() => document.activeElement !== document.body)) ng('focus left after j');
  await key('Enter');
  const second = await sel(), o2 = await opened();
  if (second === first || o2 !== second || await p.locator('#imenu:visible').count()) ng(`Enter after j: ${o2}`);
  // マウスで押したボタン（印は見えていない）のあとは、これまでどおり記事が開く
  const before = await picks();
  await p.locator('#main article.kb [data-pick]').click(); const after = await picks();
  await key('Enter');
  if (before === after || await picks() !== after || await opened() !== second) ng('Enter after mouse click');
  // j の直後（画面がまだ動いている間）に . を押しても、⋯ メニューが開いたまま残る
  for (const ms of [0, 60, 120]) {
    await p.keyboard.press('j'); await p.waitForTimeout(ms); await p.keyboard.press('.'); await p.waitForTimeout(1200);
    if (!await p.locator('#imenu:visible').count()) ng(`menu closed right after j (${ms}ms)`);
    await key('Escape');
  }
  // j/k で選んだ直後の Tab は、前に使ったボタンの続きではなく、選んでいる記事の中のボタンから始まる
  const focus = () => p.evaluate(() => { const a = document.activeElement, art = a.closest('#main article'); return { kb: !!art?.classList.contains('kb'), title: a.matches('a[data-link]'), vis: a.matches(':focus-visible'), before: !!(document.querySelector('#main article.kb')?.compareDocumentPosition(a) & 2) }; });
  const inKb = async what => { const f = await focus(); if (!f.kb || f.title || !f.vis) ng(`Tab ${what}: ${JSON.stringify(f)}`); };
  await p.reload(); await p.waitForSelector('.hero');
  await key('j'); await key('Tab'); await inKb('after first j (hero)');
  for (let n = 0; n < 3; n++) await key('j');
  await key('Tab'); await inKb('after j x3');
  await key('Tab'); await key('Tab'); const far = await focus();  // 続けて押すと普段どおり先へ進む
  if (!far.vis || far.before) ng(`Tab goes on: ${JSON.stringify(far)}`);
  await key('k'); await key('Tab'); await inKb('after k');
  await key('j'); await key('p'); await key('Tab'); await inKb('after j, p');
  await key('j'); await key('Shift+Tab'); const back = await focus();
  if (back.kb || !back.before) ng(`Shift+Tab: ${JSON.stringify(back)}`);
  // j のあとに検索欄など別の場所を使ったら、Tab はそこから続く
  await key('j'); await key('/'); await key('Escape'); await key('Tab');
  if ((await focus()).kb) ng('Tab after search box');
  await b.close();
  console.log(errors ? `NG: enterkey ${errors} errors` : 'OK: enterkey');
  process.exit(errors ? 1 : 0);
})();
