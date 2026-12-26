// 画面の動作確認（検索（候補・保存した検索・結果の書き出し・媒体ごと・期間・NEW 印・共有））：node tests/smoke-search.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    // 検索ワードの候補：入力欄に触れると候補が出て、文字を打つと絞られ、選ぶとその語で検索する
    await p.evaluate(() => { localStorage.setItem('savedSearches', JSON.stringify([{ q: '雇用保険 高齢者' }, { q: 'enzyme', seen: '2000-01-01T00:00:00Z' }])); localStorage.removeItem('recentQ'); });
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // 保存した検索の新着件数：前回開いた後の記事があれば「新着N」が出る
    const nw0 = await p.locator('#saved li:has([data-q="enzyme"]) .nw').textContent().catch(() => '');
    console.log(`[${name}] saved search new badge:`, nw0);
    if (shots) await p.locator('[data-fold="saved"]').screenshot({ path: `${shots}/${name}-savednew.png` });
    if (!/^新着\d/.test(nw0 || '')) { errors++; console.log(`[${name}] NG: saved search new badge missing`); }
    // 検索欄の候補の「保存した検索」にも同じ新着件数が出る（最近の検索に出ている語でも）。前回の記録がない語には出ない
    const sgNw = q => p.locator(`#sugg button[data-q="${q}"] .nw`).allTextContents();
    await p.locator('#q').click(); await p.waitForTimeout(150);
    const sn1 = await sgNw('enzyme'), sn2 = await sgNw('雇用保険 高齢者');
    if (shots) await p.screenshot({ path: `${shots}/${name}-suggestnew.png` });
    await p.locator('#q').blur(); await p.waitForTimeout(250);
    await p.evaluate(() => addRecent('enzyme')); await p.locator('#q').click(); await p.waitForTimeout(150);
    const sn3 = await p.locator('#sugg li.rq button[data-q="enzyme"] .nw').allTextContents();
    await p.locator('#sugg li.rq .rqx').first().click(); await p.locator('#q').blur(); await p.waitForTimeout(250);
    console.log(`[${name}] suggest new badge:`, sn1.join(), '| no record', sn2.length, '| recent', sn3.join());
    if (sn1.join() !== nw0 || sn2.length || sn3.join() !== nw0) { errors++; console.log(`[${name}] NG: suggest new badge`); }
    // 保存した検索が6件以上でも、新着のある語が候補の先頭に来る（残りは保存した順のまま、最大5件。保存の順番は変えない）
    const so = await p.evaluate(() => {
      const keep = saved; saved = [..."abcdef"].map(x => ({ q: 'zzz' + x })).concat([{ q: 'enzyme', seen: '2000-01-01T00:00:00Z' }]);
      const get = () => { showSugg(); return [...document.querySelectorAll('#sugg li:not(.rq) button[data-q]')].filter(b => b.textContent.startsWith('☆')).map(b => b.dataset.q).join(); };
      const top = get(), order = saved.map(s => s.q).join();
      saved[6].seen = newestD(); const none = get();
      saved = keep; hideSugg(); return { top, order, none };
    });
    console.log(`[${name}] suggest new first:`, so.top, '| no new ->', so.none);
    if (so.top !== 'enzyme,zzza,zzzb,zzzc,zzzd' || so.none !== 'zzza,zzzb,zzzc,zzzd,zzze' || !so.order.endsWith('zzzf,enzyme')) { errors++; console.log(`[${name}] NG: suggest new first`); }
    // 保存した検索のタブ：タブ列に「🔖 語」が並び（新着の数つき）、押すとその語で検索して選択中になる。設定で消せる
    const sqn = await p.locator('#tabs [data-sqtab]').count(), sqb = await p.locator('#tabs [data-sqtab="enzyme"] .nb').textContent().catch(() => '');
    await p.locator('#tabs [data-sqtab="enzyme"]').click(); await p.waitForTimeout(800);
    const sqq = await p.inputValue('#q'), sqOn = await p.locator('#tabs .on').getAttribute('data-sqtab'), sqBox = await p.locator('.sbox').count();
    console.log(`[${name}] saved tabs:`, sqn, '| badge', sqb, '| clicked ->', sqq, sqOn, sqBox);
    if (shots) await p.screenshot({ path: `${shots}/${name}-savedtabs.png` });
    if (sqn !== 2 || !/^\d/.test(sqb || '') || sqq !== 'enzyme' || sqOn !== 'enzyme' || !sqBox) { errors++; console.log(`[${name}] NG: saved search tabs`); }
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
    // 検索の NEW 印：初めての語には出ない。前回の検索時刻を30日前にして（ダミー記事の日付の偏りに左右されないよう）同じ語を検索し直すと、その後の未読記事に NEW がつく
    {
      const nq = '発表 OR 雇用保険 OR 日経平均 OR 台風 OR 大谷翔平 OR 札幌';
      const nw0 = await p.locator('main .row .badge.nw').count(), qd0 = await p.locator('main .qsrc .qd').count();
      await p.evaluate(q => { const k = nz(q).trim(); qSeen[k] = new Date(Date.now() - 30 * 864e5).toISOString(); newMark = { q: "", since: "" }; }, nq);
      await p.fill('#q', ''); await p.waitForTimeout(300); await p.fill('#q', nq); await p.waitForTimeout(800);
      const nw1 = await p.locator('main .row .badge.nw').count(), hint = await p.locator('main .nwhint').count();
      const saved2 = await p.evaluate(() => JSON.parse(localStorage.getItem('qSeen') || '{}'));
      console.log(`[${name}] search NEW marks:`, nw0, '->', nw1, 'hint', hint);
      if (nw0 || !nw1 || !hint || !Object.keys(saved2).length) { errors++; console.log(`[${name}] NG: search NEW marks`); }
      // 多く報じた媒体の札にも「+N」（前回検索後に増えた件数）が添わる。初回の検索では出ない
      const qd1 = await p.locator('main .qsrc .qd').allTextContents();
      console.log(`[${name}] source chip increases:`, qd0, '->', qd1.join(' '));
      if (qd0 || !qd1.length || qd1.some(t => !/^\+\d+$/.test(t))) { errors++; console.log(`[${name}] NG: source chip increases`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-searchnew.png` });
      await p.selectOption('#sort', 'pop'); await p.waitForTimeout(300);
      if (await p.locator('main .row .badge.nw').count()) { errors++; console.log(`[${name}] NG: NEW marks in popularity order`); }
    }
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
