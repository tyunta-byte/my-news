// 画面の動作確認（⋯ メニューからの一覧・ジャンル、ミュート欄、表示の設定、履歴、オフライン）：node tests/smoke-view.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// 時間短縮のため smoke*.js に分けて同時に走らせる。ページのエラーが出ないこと、主な操作が動くことを、パソコンとスマホの画面サイズで確かめる
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3];
(async () => {
  const b = await chromium.launch();
  let errors = 0;
  // パソコンとスマホは別々のブラウザ環境なので、同時に進めて待ち時間を半分にする
  await Promise.all([['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]].map(async ([name, ctxOpt]) => {
    const c = await b.newContext(ctxOpt); const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', e => { errors++; console.log(`[${name}] PAGE ERROR:`, e.message); });
    await p.goto(url); await p.waitForSelector('.hero', { timeout: 10000 });
    // ⋯ メニューの「この媒体の記事を一覧で見る」：その媒体の記事だけが並ぶ
    await p.evaluate(() => window.scrollTo(0, 0));
    const mb2 = p.locator('main .row [data-imenu]').first(); await mb2.scrollIntoViewIfNeeded();
    const msrc2 = await p.locator('main .row').first().locator('.thumb .src').textContent();
    await mb2.click(); await p.waitForTimeout(200);
    await p.locator('#imenu [data-isrc]').click(); await p.waitForTimeout(1500);
    const listSrc = await p.locator('main .feed .row .srcname').allTextContents();
    const head = await p.locator('main .sbox .head strong').textContent();
    console.log(`[${name}] item menu source list:`, head, listSrc.length, 'rows');
    if (shots) await p.screenshot({ path: `${shots}/${name}-srclist.png` });
    if (!listSrc.length || listSrc.some(t => t !== msrc2) || !head.includes(msrc2)) { errors++; console.log(`[${name}] NG: source list failed`); }
    await p.click('#home'); await p.waitForTimeout(400);
    // ⋯ メニューの「「ジャンル」のタブを開く」：総合からも検索結果からもそのタブが開き、検索は解除。開いたタブでは同じ項目を出さない
    for (const from of ['home', 'search']) {
      if (from === 'search') { await p.fill('#q', '雇用保険'); await p.waitForTimeout(1200); }
      const gb = p.locator('main .row [data-imenu]').first(); await gb.scrollIntoViewIfNeeded();
      await gb.click(); await p.waitForTimeout(200);
      const gbtn = p.locator('#imenu [data-igenre]').first();
      if (!await gbtn.count()) { errors++; console.log(`[${name}] NG: item menu has no genre (${from})`); await p.keyboard.press('Escape'); continue; }
      const gid = await gbtn.getAttribute('data-igenre'), glabel = await gbtn.textContent();
      if (shots && from === 'home') await p.screenshot({ path: `${shots}/${name}-igenre.png` });
      await gbtn.click(); await p.waitForTimeout(500);
      const gst = await p.evaluate(() => ({ on: document.querySelector('#tabs .on')?.dataset.tab, q: document.querySelector('#q').value, hash: location.hash, y: scrollY, arts: document.querySelectorAll('main [data-link]').length }));
      console.log(`[${name}] item menu genre (${from}):`, glabel, JSON.stringify(gst));
      if (gst.on !== gid || gst.q || gst.hash !== '#tab=' + gid || gst.y > 0 || !gst.arts) { errors++; console.log(`[${name}] NG: item menu genre failed (${from})`); }
      const gb2 = p.locator('main .row [data-imenu]').first();
      if (await gb2.count()) { await gb2.scrollIntoViewIfNeeded(); await gb2.click(); await p.waitForTimeout(200); }  // 記事が少ないタブは一覧の行がないこともある
      if (await p.locator(`#imenu:not([hidden]) [data-igenre="${gid}"]`).count()) { errors++; console.log(`[${name}] NG: item menu offers current genre`); }
      await p.keyboard.press('Escape');
      await p.click('#home'); await p.waitForTimeout(400);
    }
    // ミュートワード：登録するとその語の記事が検索結果から消え、解除すると戻る
    if (name === 'mobile') await p.locator('#quick [data-gomute]').click();  // スマホはタブ下のボタンから入力欄へ
    await p.fill('#muteIn', '雇用保険'); await p.press('#muteIn', 'Enter'); await p.waitForTimeout(200);
    await p.fill('#q', '雇用保険'); await p.waitForTimeout(1200);
    const rows = await p.locator('main .feed .row').count();
    console.log(`[${name}] muted search rows:`, rows, '|', await p.locator('#muteNote').textContent());
    if (rows) { errors++; console.log(`[${name}] NG: muted articles still shown`); }
    if (shots && name === 'mobile') { await p.locator('#muteBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/mobile-mute.png` }); }
    if (shots && name === 'desktop') await p.screenshot({ path: `${shots}/desktop-mute.png` });
    await p.locator('[data-unmute]').first().click(); await p.waitForTimeout(1200);
    const back = await p.locator('main .feed .row').count();
    console.log(`[${name}] unmuted search rows:`, back);
    if (!back) { errors++; console.log(`[${name}] NG: unmute did not restore articles`); }
    await p.fill('#q', ''); await p.waitForTimeout(300);
    // 媒体のミュート：選んだ媒体の記事が一覧から消え、解除すると戻る
    const firstSrc = (await p.locator('main .row .srcname').first().textContent()).trim();
    const srcRows = () => p.locator('main .row .srcname', { hasText: firstSrc }).evaluateAll((els, s) => els.filter(e => e.textContent.trim() === s).length, firstSrc);
    const srcBefore = await srcRows();
    await p.selectOption('#muteSrcIn', firstSrc); await p.locator('#muteSrcForm button').click(); await p.waitForTimeout(300);
    const srcAfter = await srcRows();
    console.log(`[${name}] source mute "${firstSrc}":`, srcBefore, '->', srcAfter, '|', await p.locator('#muteCount').textContent());
    if (!srcBefore || srcAfter) { errors++; console.log(`[${name}] NG: source mute did not hide articles`); }
    if (shots) { await p.locator('#muteBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-mutesrc.png` }); }
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 1) { errors++; console.log(`[${name}] NG: page is ${wide}px wider than the screen`); }
    await p.locator('[data-unmutesrc]').first().click(); await p.waitForTimeout(300);
    if (!(await srcRows())) { errors++; console.log(`[${name}] NG: source unmute did not restore articles`); }
    await p.evaluate(() => scrollTo(0, 0));
    // 取得元の状態：成功数と失敗した取得元（テストでは1つ失敗させている）が一番上に出る
    await p.locator('#stDet').scrollIntoViewIfNeeded(); await p.locator('#stSum').click(); await p.waitForTimeout(150);
    const stSum = await p.locator('#stSum').textContent(), stFirst = await p.locator('#stBody li').first().textContent();
    console.log(`[${name}] status:`, stSum, '|', stFirst.slice(0, 40), '|', await p.locator('#stBody li').count(), 'rows');
    if (!/失敗/.test(stSum) || !/失敗.*Biotechnology Advances/.test(stFirst)) { errors++; console.log(`[${name}] NG: source status not shown`); }
    if (shots) { await p.evaluate(() => document.querySelector('#toast')?.classList.remove('show')); await p.waitForTimeout(250);
      await p.locator('#stDet').locator('..').screenshot({ path: `${shots}/${name}-status.png` }); }
    if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) { errors++; console.log(`[${name}] NG: status list overflows`); }
    // 設定の引っ越し：書き出した JSON を読み込むと設定が置き換わる（壊れた文字は読み込まない）
    // いろいろな設定を使っている状態にして、どれも書き出しに含まれ、読み込んでも残ることを確かめる（終わったら元に戻す）
    const seed = { favSources: ['テスト媒体'], savedSearches: [{ q: 'enzyme' }], hiddenArts: ['https://example.com/x'], hiddenInfo: {}, history: [], tabOrder: [], tabHidden: [],
      folded: [], pickView: 'all', pickSort: 'added', pickFold: [], searchView: 'list' };
    const kept = await p.evaluate(s => Object.fromEntries(Object.keys(s).map(k => { const v = localStorage.getItem(k); localStorage.setItem(k, JSON.stringify(s[k])); return [k, v]; })), seed);
    await p.locator('#bkDet > summary').click(); await p.locator('#bkOut').click(); await p.waitForTimeout(150);
    const bkText = await p.locator('#bkText').inputValue(); const bk = JSON.parse(bkText || '{}');
    console.log(`[${name}] settings export:`, Object.keys(bk.data || {}).join(','));
    if (bk.app !== 'my-news' || !bk.data || !('muteWords' in bk.data)) { errors++; console.log(`[${name}] NG: settings export broken`); }
    const lost = Object.keys(seed).filter(k => JSON.stringify(bk.data?.[k]) !== JSON.stringify(seed[k]));
    if (lost.length) { errors++; console.log(`[${name}] NG: settings missing from export: ${lost}`); }
    if (shots) await p.locator('#bkDet').screenshot({ path: `${shots}/${name}-backup.png` });
    await p.locator('#bkText').fill('{こわれた'); await p.locator('#bkIn').click();
    if (!/読み込めません/.test(await p.locator('#bkMsg').textContent())) { errors++; console.log(`[${name}] NG: bad settings not rejected`); }
    const origMute = bk.data.muteWords;
    bk.data.muteWords = ['引っ越しテスト語'];
    await p.locator('#bkText').fill(JSON.stringify(bk));
    p.once('dialog', d => d.accept());
    await Promise.all([p.waitForEvent('load'), p.locator('#bkIn').click()]); await p.waitForSelector('.hero', { timeout: 10000 });
    const mwAfter = await p.evaluate(() => localStorage.getItem('muteWords'));
    if (!/引っ越しテスト語/.test(mwAfter || '')) { errors++; console.log(`[${name}] NG: settings import did not apply`, mwAfter); }
    const gone = await p.evaluate(ks => ks.filter(k => localStorage.getItem(k) === null), Object.keys(seed));
    if (gone.length) { errors++; console.log(`[${name}] NG: settings lost by import: ${gone}`); }
    await p.evaluate(o => { for (const [k, v] of Object.entries(o)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); }, kept);
    await p.evaluate(m => m === undefined ? localStorage.removeItem('muteWords') : localStorage.setItem('muteWords', JSON.stringify(m)), origMute);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    await p.evaluate(() => scrollTo(0, 0));
    // 文字サイズ：大にすると見出しが大きくなり、再読み込みしても保たれる
    const h3size = () => p.locator('.row h3').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));
    const before = await h3size();
    if (name === 'mobile') await p.locator('#quick [data-fsnext]').click();  // 中→大
    else await p.locator('#fsz [data-fsset=l]').click();
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const after = await h3size();
    console.log(`[${name}] font size:`, before, '->', after);
    if (!(after > before)) { errors++; console.log(`[${name}] NG: font size did not grow`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-large.png` });
    await p.evaluate(() => localStorage.removeItem('fontSize'));
    // コンパクト表示：写真が消えて記事の行が低くなり、再読み込みしても保たれる。戻すと写真が出る
    const rowH = () => p.locator('#main .feed .row').first().evaluate(e => e.getBoundingClientRect().height);
    const ch0 = await rowH();
    if (name === 'mobile') await p.locator('#quick [data-compactnext]').click(); else await p.locator('#compact').check();
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const ch1 = await rowH(), thumbs = await p.locator('#main .row .thumb:visible, #main .hero .thumb:visible').count();
    console.log(`[${name}] compact row height:`, ch0, "->", ch1, 'visible thumbs', thumbs);
    if (!(ch1 < ch0) || thumbs) { errors++; console.log(`[${name}] NG: compact view not applied`); }
    if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) { errors++; console.log(`[${name}] NG: compact view overflows`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-compact.png` });
    // 説明の先読み：パソコンは見出しにマウスを乗せる、スマホは ⋯ メニューの「説明を見る」で説明の枠が出る
    const prow = p.locator('#main .feed .row').filter({ has: p.locator('[data-imenu]') }).first();
    // 上の固定バーに隠れた行だと、乗せる直前に画面が動いて枠が閉じるので、先に画面の中央へ出しておく
    await prow.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(150);
    if (name === 'mobile') { await prow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
      if (await p.locator('#imenu [data-ipeek]').count()) await p.locator('#imenu [data-ipeek]').click(); }
    else { await prow.locator('.txt > a.t h3').hover(); }
    await p.waitForTimeout(800);
    const peek = await p.evaluate(() => { const b = document.getElementById('peek'); if (!b || b.hidden) return null;
      const r = b.getBoundingClientRect(); return { t: b.textContent, l: r.left, r: r.right }; });
    console.log(`[${name}] compact peek:`, peek && peek.t.slice(0, 40));
    if (!peek || !peek.t.trim()) { errors++; console.log(`[${name}] NG: description peek not shown`); }
    else if (peek.l < 0 || peek.r > p.viewportSize().width) { errors++; console.log(`[${name}] NG: description peek overflows`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-peek.png` });
    await p.mouse.move(2, 2); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    if (name === 'mobile') await p.locator('#quick [data-compactnext]').click(); else await p.locator('#compact').uncheck();
    if (!(await p.locator('#main .row .thumb:visible').count())) { errors++; console.log(`[${name}] NG: compact view did not turn off`); }
    await p.evaluate(() => localStorage.removeItem('compact'));
    // 写真を小さく：写真が小さめの正方形になり見出しが広がる。再読み込みしても保たれ、戻すと元の大きさ
    const tw = () => p.locator('#main .feed .row .thumb').first().evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
    const hw = () => p.locator('#main .feed .row .txt').first().evaluate(e => e.getBoundingClientRect().width);
    const [w0] = await tw(), sh0 = await hw();
    if (name === 'mobile') await p.locator('#quick [data-stnext]').click(); else await p.locator('#smallThumb').check();
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const [w1, ht1] = await tw(), sh1 = await hw();
    console.log(`[${name}] small thumb:`, w0, '->', w1, 'x', ht1, 'headline width', sh0, '->', sh1);
    if (!(w1 < w0) || Math.abs(w1 - ht1) > 1 || !(sh1 > sh0)) { errors++; console.log(`[${name}] NG: small thumbnails not applied`); }
    if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) { errors++; console.log(`[${name}] NG: small thumbnails overflow`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-smallthumb.png` });
    if (name === 'mobile') await p.locator('#quick [data-stnext]').click(); else await p.locator('#smallThumb').uncheck();
    if (!((await tw())[0] >= w0 - 1)) { errors++; console.log(`[${name}] NG: small thumbnails did not turn off`); }
    await p.evaluate(() => localStorage.removeItem('smallThumb'));
    // 既読を下へ：一覧の上の方の2件を既読にしてスイッチを入れると、「✓ 既読の記事」の区切りより後ろに既読だけが並ぶ
    {
      const before = await p.evaluate(() => [...document.querySelectorAll('#main .feed .row a.t[data-link]:not([tabindex])')].map(a => a.dataset.link));
      const rd0 = await p.evaluate(() => localStorage.getItem('read'));
      await p.evaluate(ls => { const r = JSON.parse(localStorage.getItem('read') || '[]'); localStorage.setItem('read', JSON.stringify([...r, ...ls])); }, before.slice(0, 2));
      await p.evaluate(() => localStorage.setItem('readLast', 'true'));
      await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
      const chk = await p.evaluate(() => {
        const rows = [...document.querySelectorAll('#main .feed > .row, #main .feed > .readsep')];
        const k = rows.findIndex(e => e.classList.contains('readsep'));
        return { k, checked: document.getElementById('readLast').checked,
          ok: k > 0 && rows.slice(0, k).every(e => !e.classList.contains('read')) && rows.slice(k + 1).every(e => e.classList.contains('read')) };
      });
      console.log(`[${name}] read last:`, JSON.stringify(chk));
      if (!chk.ok || !chk.checked) { errors++; console.log(`[${name}] NG: read articles not moved below`); }
      if (shots) await p.locator('#main .readsep').scrollIntoViewIfNeeded().then(() => p.screenshot({ path: `${shots}/${name}-readlast.png` }));
      await p.evaluate(() => { const c = document.getElementById('readLast'); c.checked = false; c.dispatchEvent(new Event('change')); });
      if (await p.locator('#main .readsep').count()) { errors++; console.log(`[${name}] NG: read-last did not turn off`); }
      await p.evaluate(rd => { localStorage.removeItem('readLast'); if (rd === null) localStorage.removeItem('read'); else localStorage.setItem('read', rd); }, rd0);
      await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    }
    // 配色：ダークにすると背景が暗くなり、再読み込みしても保たれる。ライトに戻すと明るくなる
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const lum = c => c.match(/\d+/g).slice(0, 3).reduce((a, x) => a + +x, 0);
    const setTheme = async k => { if (name === 'mobile') { while (await p.evaluate(() => JSON.parse(localStorage.getItem('theme')) ?? 'auto') !== k) await p.locator('#quick [data-thnext]').click(); }
                                  else await p.locator(`#thm [data-thset=${k}]`).click(); };
    await setTheme('dark'); await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const dark = await bg();
    if (shots) await p.screenshot({ path: `${shots}/${name}-dark.png` });
    await setTheme('light'); const light = await bg();
    console.log(`[${name}] theme bg: dark`, dark, '/ light', light);
    if (!(lum(dark) < 100 && lum(light) > 600)) { errors++; console.log(`[${name}] NG: theme switch did not change colors`); }
    await p.evaluate(() => localStorage.removeItem('theme'));
    // ホーム画面に追加・オフライン：manifest があり、ネットが切れても前回の記事とお知らせが出る
    // キーボード操作（パソコン）：j で記事を選び、k で戻り、p でピック、/ で検索欄へ
    if (name === 'desktop') {
      await p.locator('#tabs [data-tab=all]').click(); await p.evaluate(() => scrollTo(0, 0)); await p.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
      for (const k of ['j', 'j', 'j', 'k']) await p.keyboard.press(k);
      const kbi = await p.evaluate(() => [...document.querySelectorAll('#main article')].indexOf(document.querySelector('#main article.kb')));
      await p.keyboard.press('p'); await p.waitForTimeout(100);
      const kbPicked = await p.locator('#main article.kb [data-pick].on').count();
      await p.keyboard.press('p'); await p.waitForTimeout(100);
      await p.keyboard.press('/'); const kbFocus = await p.evaluate(() => document.activeElement.id);
      await p.keyboard.press('Escape');
      console.log(`[${name}] keyboard: selected #${kbi}, pick ${kbPicked}, focus ${kbFocus}`);
      if (kbi !== 1 || kbPicked !== 1 || kbFocus !== 'q') { errors++; console.log(`[${name}] NG: keyboard shortcuts`); }
      if (shots) { await p.keyboard.press('j'); await p.waitForTimeout(400); await p.screenshot({ path: `${shots}/${name}-keyboard.png` }); }
    }
    // 関連する記事：記事を開くと、その下に同じ語を含む直近の記事が最大3件出る（×で閉じる）
    await p.locator('#tabs [data-tab=all]').click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    const rel = await p.evaluate(() => {
      document.addEventListener('click', e => { if (e.target.closest('a[data-link]')) e.preventDefault(); });
      for (const a of [...document.querySelectorAll('#main .feed .row a.t h3')].slice(0, 40)) {
        a.closest('a').click();
        const box = document.querySelector('#main .related');
        if (box) { box.scrollIntoView({ block: 'center' }); return box.querySelectorAll('li a').length; }
      }
      return 0;
    });
    console.log(`[${name}] related:`, rel, '件');
    if (!rel || rel > 3) { errors++; console.log(`[${name}] NG: related articles not shown (${rel})`); }
    if (shots) { await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/${name}-related.png` }); }
    await p.locator('#main [data-closerel]').click().catch(() => {});
    if (await p.locator('#main .related').count()) { errors++; console.log(`[${name}] NG: related box did not close`); }
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // 最近開いた記事：開いた記事が新しい順に残り、「履歴を消す」→「元に戻す」で戻る
    const hs = await p.evaluate(() => JSON.parse(localStorage.getItem('history') || '[]'));
    const hn = await p.locator('#hist li a').count(), h1 = await p.locator('#hist li a').first().getAttribute('data-link').catch(() => null);
    console.log(`[${name}] history:`, hs.length, '件 / shown', hn);
    if (!hs.length || !hn || hn > 8 || h1 !== hs[0].l || !hs[0].t || !hs[0].s) { errors++; console.log(`[${name}] NG: history not recorded`); }
    if (name === 'mobile') { await p.locator('#quick [data-gohist]').click(); await p.waitForTimeout(600);
      const top = await p.locator('#histBox').evaluate(e => e.getBoundingClientRect().top);
      if (top < 0 || top > 300) { errors++; console.log(`[${name}] NG: history button did not scroll (${top})`); } }
    else await p.locator('#histBox').scrollIntoViewIfNeeded();
    if (shots) await p.screenshot({ path: `${shots}/${name}-history.png` });
    await p.locator('[data-histclear]').click(); await p.waitForTimeout(150);
    if (await p.locator('#hist li a').count()) { errors++; console.log(`[${name}] NG: history not cleared`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(150);
    if (await p.locator('#hist li a').count() !== hn) { errors++; console.log(`[${name}] NG: history undo failed`); }
    await p.evaluate(() => scrollTo(0, 0));
    // 無限スクロール：一覧の下まで行くと「もっと見る」を押さなくても続きが出る（150件まで）
    await p.locator('#tabs [data-tab=all]').click(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    const r0 = await p.locator('main .feed .row').count();
    if (await p.locator('main [data-more]').count()) {
      for (let k = 0; k < 8; k++) { await p.locator('main [data-more]').last().scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(300); }
      const r1 = await p.locator('main .feed .row').count();
      console.log(`[${name}] infinite scroll: rows`, r0, '->', r1);
      if (r1 <= r0 || r1 > 150) { errors++; console.log(`[${name}] NG: infinite scroll did not load (${r0} -> ${r1})`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-more.png` });
      await p.evaluate(() => scrollTo(0, 0));
    } else console.log(`[${name}] infinite scroll: skipped (${r0} rows only)`);
    // タブを URL で開く：#tab=〇〇 で開くとそのタブ、タブを押すと URL も変わり、アドレスの書き換えでも切り替わる
    { const gids = await p.locator('#tabs [data-tab]:not([data-tab=all]):not([data-tab=picks])').evaluateAll(es => es.map(e => e.dataset.tab));
      const cur = () => p.locator('#tabs button.on').getAttribute('data-tab');
      await p.goto(url + '#tab=' + gids[0]); await p.reload(); await p.waitForSelector('#tabs button.on', { timeout: 10000 }); await p.waitForTimeout(200);
      if (await cur() !== gids[0]) { errors++; console.log(`[${name}] NG: #tab= did not open ${gids[0]}`); }
      await p.locator(`#tabs [data-tab=${gids[1]}]`).click(); await p.waitForTimeout(150);
      if (!(await p.evaluate(() => location.hash)).endsWith('#tab=' + gids[1])) { errors++; console.log(`[${name}] NG: hash not updated on tab click`); }
      await p.evaluate(g => { location.hash = '#tab=' + g; }, gids[0]); await p.waitForTimeout(250);
      if (await cur() !== gids[0]) { errors++; console.log(`[${name}] NG: hashchange did not switch tab`); }
      await p.locator('#tabs [data-tab=all]').click(); await p.waitForTimeout(150);
      if (await p.evaluate(() => location.hash)) { errors++; console.log(`[${name}] NG: hash remains on 総合`); }
      console.log(`[${name}] tab url: ok (${gids[0]}, ${gids[1]})`); }
    const mf = await p.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    if (!mf.shortcuts?.length || !mf.shortcuts.every(x => /^\.\/#tab=/.test(x.url))) { errors++; console.log(`[${name}] NG: manifest shortcuts broken`); }
    if (!mf.icons?.length || !mf.start_url) { errors++; console.log(`[${name}] NG: manifest broken`); }
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 }); await p.waitForTimeout(500);  // 控えを作る
    await c.setOffline(true);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const off = await p.locator('#offline').isVisible();
    console.log(`[${name}] offline: rows`, await p.locator('main .row').count(), '| banner', off);
    if (!off) { errors++; console.log(`[${name}] NG: offline banner not shown`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-offline.png` });
    await c.setOffline(false);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: smoke-view ${errors} errors` : 'OK: smoke-view');
  process.exit(errors ? 1 : 0);
})();
