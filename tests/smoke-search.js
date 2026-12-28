// 画面の動作確認（検索（候補・保存した検索・結果の書き出し・媒体ごと・期間・共有））：node tests/smoke-search.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// 時間短縮のため smoke*.js に分けて同時に走らせる。ページのエラーが出ないこと、主な操作が動くことを、パソコンとスマホの画面サイズで確かめる
const { chromium, devices } = require('./lib/pw');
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
    // 検索ワードの候補：入力欄に触れると候補が出て、文字を打つと絞られ、選ぶとその語で検索する
    await p.evaluate(() => { localStorage.setItem('savedSearches', JSON.stringify([{ q: '雇用保険 高齢者' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }])); localStorage.removeItem('recentQ'); });
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // 保存した検索のタブ：タブ列に「🔖 語」が並び、押すとその語で検索して選択中になる。設定で消せる
    const sqn = await p.locator('#tabs [data-sqtab]').count();
    await p.locator('#tabs [data-sqtab="enzyme"]').click(); await p.waitForTimeout(800);
    const sqq = await p.inputValue('#q'), sqOn = await p.locator('#tabs .on').getAttribute('data-sqtab'), sqBox = await p.locator('.sbox').count();
    console.log(`[${name}] saved tabs:`, sqn, '| clicked ->', sqq, sqOn, sqBox);
    if (shots) await p.screenshot({ path: `${shots}/${name}-savedtabs.png` });
    if (sqn !== 2 || sqq !== 'enzyme' || sqOn !== 'enzyme' || !sqBox) { errors++; console.log(`[${name}] NG: saved search tabs`); }
    if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) { errors++; console.log(`[${name}] NG: saved tabs overflow`); }
    if (name === 'desktop') { await p.locator('#savedTabs').uncheck();
      if (await p.locator('#tabs [data-sqtab]').count()) { errors++; console.log(`[${name}] NG: saved tabs did not turn off`); }
      await p.locator('#savedTabs').check(); await p.evaluate(() => localStorage.removeItem('savedTabs')); }
    await p.fill('#q', ''); await p.waitForTimeout(300);
    await p.locator('#q').click(); await p.waitForTimeout(100);
    const sg0 = await p.locator('#sugg button').count();
    await p.locator('#q').pressSequentially('enz'); await p.waitForTimeout(100);
    const sgTxt = await p.locator('#sugg button span').allTextContents();
    console.log(`[${name}] suggest: focus`, sg0, '| typed enz ->', sgTxt.slice(0, 4).join(','));
    if (sg0 < 2 || !sgTxt.length || !sgTxt.every(t => /enz/i.test(t))) { errors++; console.log(`[${name}] NG: suggestions not shown/filtered`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-suggest.png` });
    const pickQ = await p.locator('#sugg button').first().getAttribute('data-q');
    if (name === 'desktop') { await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); }
    else await p.locator('#sugg button').first().tap();
    await p.waitForTimeout(800);
    const hidden = await p.locator('#sugg').isHidden(), qv = await p.inputValue('#q');
    if (!hidden || qv !== pickQ || !(await p.locator('.sbox').count())) { errors++; console.log(`[${name}] NG: choosing suggestion did not search (${qv})`); }
    await p.fill('#q', ''); await p.waitForTimeout(300);
    // 最近の検索：選んだ語が入力欄が空のときの候補の先頭に「最近の検索」として出て、× で消せる
    await p.locator('#q').click(); await p.waitForTimeout(150);
    const rq0 = await p.locator('#sugg li.rq button[role=option]').first().getAttribute('data-q').catch(() => null);
    const gh0 = await p.locator('#sugg .gh').first().textContent().catch(() => '');
    console.log(`[${name}] recent search:`, gh0, rq0);
    if (shots) await p.screenshot({ path: `${shots}/${name}-recent.png` });
    if (gh0 !== '最近の検索' || rq0 !== pickQ) { errors++; console.log(`[${name}] NG: recent search not shown`); }
    await p.locator('#sugg li.rq .rqx').first().click(); await p.waitForTimeout(150);
    const rq1 = await p.locator('#sugg li.rq').count(), rqs = await p.evaluate(() => JSON.parse(localStorage.getItem('recentQ') || '[]'));
    if (rq1 !== 0 || rqs.length !== 0) { errors++; console.log(`[${name}] NG: recent search not removed (${rq1}, ${rqs})`); }
    await p.keyboard.press('Escape'); await p.locator('#q').blur(); await p.waitForTimeout(200);
    await p.fill('#q', '雇用保険 高齢者'); await p.waitForTimeout(1200);
    const n = await p.locator('.sbox .small').first().textContent();
    console.log(`[${name}] search:`, n);
    if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
    // 日別件数ミニグラフ：何日にもまたがる語で検索すると棒グラフが出る
    await p.fill('#q', 'enzyme'); await p.waitForTimeout(1200);
    if (await p.locator('#saved li:has([data-q="enzyme"]) .nw').count()) { errors++; console.log(`[${name}] NG: saved search new badge not cleared`); }
    if ((await p.evaluate(() => { showSugg(); const n = document.querySelectorAll('#sugg .nw').length; hideSugg(); return n; }))) { errors++; console.log(`[${name}] NG: suggest new badge not cleared`); }
    const bars = await p.locator('#spark .bars i').count();
    console.log(`[${name}] spark bars:`, bars, '|', bars ? await p.locator('#spark .ax').textContent() : '');
    if (bars < 2) { errors++; console.log(`[${name}] NG: no daily chart`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-spark.png` });
    // 検索結果の書き出し：見出し・媒体・日付・リンクが件数どおりコピーされる
    {
      await p.evaluate(() => { window.__copied = null; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }); } catch (e) {} });
      await p.locator('main [data-exportsearch=""]').click(); await p.waitForTimeout(150);
      const sc = await p.evaluate(() => window.__copied || ''), hits = parseInt((await p.locator('.sbox .small').first().textContent()).replace(/,/g, ''), 10);
      const nl = (sc.match(/\n  http/g) || []).length;
      console.log(`[${name}] export search:`, JSON.stringify(sc.split('\n').slice(0, 3)), '| links', nl, '/', hits);
      if (!sc.startsWith('「enzyme」の検索結果（') || nl !== Math.min(hits, 100) || !/^・.+（.+・\d+\/\d+）$/m.test(sc)) { errors++; console.log(`[${name}] NG: export search`); }
      // Markdown 形式：「## 見出し」と「- [見出し](リンク)（媒体・日付）」が同じ件数
      await p.locator('main [data-exportsearch="md"]').click(); await p.waitForTimeout(150);
      const mc = await p.evaluate(() => window.__copied || ''), ml = (mc.match(/^- \[.+\]\(https?:\/\/[^\s()]+\)/gm) || []).length;
      console.log(`[${name}] export search md:`, JSON.stringify(mc.split('\n').slice(0, 3)), '| links', ml);
      if (!mc.startsWith('## 「enzyme」の検索結果（') || ml !== Math.min(hits, 100)) { errors++; console.log(`[${name}] NG: export search markdown`); }
    }
    // 媒体ごとに見る：切り替えると媒体の見出しごとにまとまり、媒体名（や「すべて見る」）でその媒体に絞り込む。一覧に戻す
    await p.fill('#q', '発表 OR 雇用保険 OR 日経平均 OR 台風 OR 大谷翔平 OR 札幌'); await p.waitForTimeout(1200);
    await p.selectOption('#sort', 'new'); await p.waitForTimeout(300);
    await p.locator('[data-sview="src"]').click(); await p.waitForTimeout(300);
    const grps = await p.locator('main .sgrp').count(), grpRows = await p.locator('main .sgrp .row').count();
    console.log(`[${name}] by source: groups`, grps, 'rows', grpRows);
    if (!grps || !grpRows) { errors++; console.log(`[${name}] NG: grouping by source showed nothing`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-bysrc.png` });
    const all = p.locator('main .sgrp [data-allsrc]').last();
    if (await all.count()) { const s = await all.getAttribute('data-allsrc'); await all.click(); await p.waitForTimeout(300);
      const v = await p.inputValue('#src'), srcs = await p.locator('main .row .srcname').allTextContents();
      console.log(`[${name}] all of source:`, s, srcs.length);
      if (shots) await p.screenshot({ path: `${shots}/${name}-allsrc.png` });
      if (v !== s || srcs.some(t => t.trim() !== s)) { errors++; console.log(`[${name}] NG: "see all" did not filter by source`); }
      await p.selectOption('#src', ''); await p.waitForTimeout(300); }
    else { errors++; console.log(`[${name}] NG: no "see all" button`); }
    await p.locator('[data-sview="list"]').click(); await p.waitForTimeout(300);
    if (await p.locator('main .sgrp').count()) { errors++; console.log(`[${name}] NG: list view still grouped`); }
    // 多く報じた媒体の札：上位の札を押すとその媒体に絞り込み、もう一度押すと解除
    {
      const chips = p.locator('main .qsrc [data-qsrc]'); const nc = await chips.count();
      console.log(`[${name}] top source chips:`, nc);
      if (nc < 2) { errors++; console.log(`[${name}] NG: no top source chips`); }
      else { const s = await chips.first().getAttribute('data-qsrc'); await chips.first().click(); await p.waitForTimeout(300);
        const v = await p.inputValue('#src'), srcs = await p.locator('main .row .srcname').allTextContents();
        if (shots) await p.screenshot({ path: `${shots}/${name}-qsrc.png` });
        if (v !== s || !srcs.length || srcs.some(t => t.trim() !== s) || !(await p.locator('main .qsrc button.on').count())) { errors++; console.log(`[${name}] NG: chip did not filter by source`); }
        await p.locator('main .qsrc button.on').click(); await p.waitForTimeout(300);
        if (await p.inputValue('#src') !== '') { errors++; console.log(`[${name}] NG: chip did not clear filter`); } }
    }
    // 期間ボタン：「今日」を押すと期間の選択欄も「今日」になり、件数が全期間以下。もう一度押すと全期間に戻る
    {
      const per = p.locator('main .qper [data-qper="today"]');
      if (!(await per.count())) { errors++; console.log(`[${name}] NG: no period buttons`); }
      else { const cnt = async () => parseInt((await p.locator('main .sbox .head .small').first().textContent()).replace(/,/g, ''));
        const n0 = await cnt(); await per.click(); await p.waitForTimeout(300);
        const n1 = await cnt(), v = await p.inputValue('#period');
        console.log(`[${name}] period today:`, n0, '->', n1);
        if (shots) await p.screenshot({ path: `${shots}/${name}-qper.png` });
        if (v !== 'today' || n1 > n0 || !(await p.locator('main .qper button.on').count())) { errors++; console.log(`[${name}] NG: period button did not filter`); }
        await p.locator('main .qper button.on').click(); await p.waitForTimeout(300);
        if (await p.inputValue('#period') !== 'all') { errors++; console.log(`[${name}] NG: period button did not reset`); } }
    }
    // 日付の区切り：新しい順の一覧には「今日」などの見出しが入り、注目度順には入らない
    const seps = await p.locator('main .daysep').allTextContents();
    console.log(`[${name}] day separators:`, seps.slice(0, 4).join(' / '));
    if (!seps.length) { errors++; console.log(`[${name}] NG: no day separators in newest-first list`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-daysep.png` });
    await p.selectOption('#sort', 'pop'); await p.waitForTimeout(300);
    if (await p.locator('main .daysep').count()) { errors++; console.log(`[${name}] NG: day separators in popularity order`); }
    await p.fill('#q', ''); await p.waitForTimeout(300);
    // 共有：共有シートがあれば呼ばれ、なければリンクをコピーしてお知らせが出る
    await p.evaluate(() => { window.__shared = null;
      if (navigator.share) navigator.share = async d => { window.__shared = d; };
      else Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__shared = { text: t }; } } }); });
    await p.locator('main .row [data-share]').first().click(); await p.waitForTimeout(300);
    const shared = await p.evaluate(() => window.__shared);
    const toastTxt = await p.evaluate(() => document.querySelector('#toast')?.textContent || '');
    console.log(`[${name}] share:`, JSON.stringify(shared).slice(0, 80), '|', toastTxt);
    if (!shared || !/http/.test(shared.url || shared.text)) { errors++; console.log(`[${name}] NG: share did nothing`); }
    if (shots && toastTxt) await p.screenshot({ path: `${shots}/${name}-share.png` });
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: smoke-search ${errors} errors` : 'OK: smoke-search');
  process.exit(errors ? 1 : 0);
})();
