// 画面の動作確認：node tests/smoke.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
// ページのエラーが出ないこと、主な操作が動くことを、パソコンとスマホの画面サイズで確かめる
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
    // タブの未読件数バッジ：前に開いた時刻より新しい記事の件数が出て、開くと消える
    await p.evaluate(() => localStorage.setItem('tabSeen', JSON.stringify({ all: '2000-01-01', ai: '2000-01-01', life: '2000-01-01', other: '2000-01-01' })));
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const nbs = await p.locator('#tabs .nb').allTextContents();
    console.log(`[${name}] tab badges:`, nbs.join(','));
    if (!nbs.length) { errors++; console.log(`[${name}] NG: no tab badge`); }
    if (await p.locator('#tabs [data-tab=all] .nb').count()) { errors++; console.log(`[${name}] NG: current tab has badge`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-tabs.png` });
    const bt = p.locator('#tabs button:has(.nb)').first(); const bid = await bt.getAttribute('data-tab');
    await bt.click(); await p.waitForTimeout(150);
    if (await p.locator(`#tabs [data-tab=${bid}] .nb`).count()) { errors++; console.log(`[${name}] NG: badge remains after opening ${bid}`); }
    for (const id of ['all', 'ai', 'bio', 'life', 'ent', 'picks']) {
      const t = p.locator(`#tabs [data-tab=${id}]`); if (await t.count()) { await t.click(); await p.waitForTimeout(150); }
      if (id === 'bio' && !(await p.locator('main .badge.rt').count())) { errors++; console.log(`[${name}] NG: no reading-time badge on papers`); }
    }
    await p.locator('#tabs [data-tab=all]').click();
    // タブの並び替え・非表示：⚙ で開き、▲で左へ・チェックを外すと隠れ、再読み込み後も残り、最初の並びに戻せる
    const tabIds = async () => p.locator('#tabs [data-tab]').evaluateAll(es => es.map(e => e.dataset.tab));
    const t0 = await tabIds();
    await p.locator('#tabs .tabcfg').click(); await p.waitForTimeout(150);
    if (!(await p.locator('#tabed').isVisible())) { errors++; console.log(`[${name}] NG: tab editor not shown`); }
    const mid = t0.slice(1, -1), mvId = mid[2], hideId = mid[0];
    await p.locator(`#tabed [data-tedmv="${mvId}"][data-dir="-1"]`).click(); await p.waitForTimeout(100);
    await p.locator(`#tabed [data-tedshow="${hideId}"]`).click(); await p.waitForTimeout(100);
    if (shots) await p.screenshot({ path: `${shots}/${name}-tabedit.png` });
    const ed = await p.locator("#tabed").boundingBox(), tvw = await p.evaluate(() => document.documentElement.clientWidth);
    if (ed.x < 0 || ed.x + ed.width > tvw) { errors++; console.log(`[${name}] NG: tab editor overflows`); }
    await p.locator('body').click({ position: { x: 5, y: 300 } }); await p.waitForTimeout(100);
    if (await p.locator('#tabed').isVisible()) { errors++; console.log(`[${name}] NG: tab editor not closed by outside click`); }
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const t1 = await tabIds();
    console.log(`[${name}] tabs:`, t0.join(','), '->', t1.join(','));
    if (t1.includes(hideId) || t1.indexOf(mvId) !== t1.indexOf(mid[1]) - 1 || t1[0] !== 'all' || t1.at(-1) !== 'picks') { errors++; console.log(`[${name}] NG: tab order/hide not applied`); }
    await p.locator('#tabs .tabcfg').click(); await p.locator('#tabed [data-tedreset]').click(); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    if ((await tabIds()).join() !== t0.join() || await p.locator('#tabed').isVisible()) { errors++; console.log(`[${name}] NG: tab reset/escape failed`); }
    // 続報：同じニュースのまとめの古い記事を既読にすると、新しい未読の記事があるので「🔁 続報」が出る。全部読むと消える
    // （ダミーデータは見出しが重なるだけでまとめができないので、まとめ2件を差し込んで確かめる）
    const fuOld = 'https://example.com/fu-old', fuNew = 'https://example.com/fu-new';
    await c.route('**/latest.json*', async r => { const res = await r.fetch(); const j = await res.json();
      const now = Date.now(), at = h => new Date(now - h * 36e5).toISOString();
      j.items.unshift({ t: '続報テスト：新しい報道', l: fuNew, s: 'テスト通信', d: at(1), g: ['ai'], c: 'futest', n: 2, r: 1, pop: 99 },
                      { t: '続報テスト：最初の報道', l: fuOld, s: 'テスト新聞', d: at(5), g: ['ai'], c: 'futest', n: 2, pop: 99 });
      await r.fulfill({ response: res, json: j }); });
    const rd0 = await p.evaluate(() => localStorage.getItem('read'));
    await p.evaluate(l => localStorage.setItem('read', JSON.stringify([l])), fuOld);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    const nfu = await p.locator('main .badge.fu').count(); console.log(`[${name}] follow-up badges:`, nfu);
    if (nfu !== 1) { errors++; console.log(`[${name}] NG: follow-up badge count ${nfu}`); }
    if (shots && nfu) { await p.locator('main .badge.fu').first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-followup.png` }); }
    // 続報だけを見る：「🔁 続報 1件」を押すと続報の記事だけになり、もう一度押すと元に戻る
    const fub = p.locator('main [data-fuonly]');
    if (!/続報 1件/.test(await fub.textContent().catch(() => ''))) { errors++; console.log(`[${name}] NG: follow-up filter button missing`); }
    else { const nAll = await p.locator('main article').count();
      await fub.click(); await p.waitForTimeout(150);
      const arts = await p.locator('main article').allInnerTexts();
      console.log(`[${name}] follow-up only:`, arts.length, 'of', nAll);
      if (arts.length !== 1 || !arts[0].includes('続報テスト：新しい報道')) { errors++; console.log(`[${name}] NG: follow-up filter wrong`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-fuonly.png` });
      await p.locator('main [data-fuonly]').click(); await p.waitForTimeout(150);
      if (await p.locator('main article').count() !== nAll) { errors++; console.log(`[${name}] NG: follow-up filter not cleared`); } }
    await p.evaluate(ls => localStorage.setItem('read', JSON.stringify(ls)), [fuOld, fuNew]);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    if (await p.locator('main .badge.fu').count()) { errors++; console.log(`[${name}] NG: follow-up badge not cleared after reading all`); }
    await c.unroute('**/latest.json*');
    await p.evaluate(v => v === null ? localStorage.removeItem('read') : localStorage.setItem('read', v), rd0);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // 今日の帯：日付と天気（今日の分）が出る
    const td = await p.locator('#today').innerText();
    console.log(`[${name}] today band:`, td.replace(/\s+/g, ' '));
    if (!/\d+月\d+日（.）/.test(td) || !/℃/.test(td)) { errors++; console.log(`[${name}] NG: today band missing date/weather`); }
    // 新着のお知らせ：開いたまま公開データが更新されたら「🆕 新しいニュース N件」が出て、押すと読み込み直す
    const fresh = '2099-01-01T00:00:00+00:00', nt = '新着テスト：開いたままでも新しい記事が届く';
    await c.route('**/archive/index.json*', async r => { const res = await r.fetch(); const j = await res.json(); j.updated = fresh; await r.fulfill({ response: res, json: j }); });
    await c.route('**/latest.json*', async r => { const res = await r.fetch(); const j = await res.json(); j.updated = fresh;
      j.items.unshift({ t: nt, l: 'https://example.com/fresh-test', s: 'テスト新聞', d: new Date().toISOString(), g: ['ai'] }); await r.fulfill({ response: res, json: j }); });
    await p.evaluate(() => checkNew()); await p.waitForTimeout(300);
    const pill = await p.locator('#newpill').isVisible() ? await p.locator('#newpill').textContent() : '';
    console.log(`[${name}] new pill:`, pill);
    if (!/新しいニュース 1件/.test(pill)) { errors++; console.log(`[${name}] NG: new pill not shown`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-newpill.png` });
    if (pill) { await p.locator('#newpill').click(); await p.waitForTimeout(300);
      const got = await p.locator('main').innerText();
      if (!got.includes(nt) || await p.locator('#newpill').isVisible()) { errors++; console.log(`[${name}] NG: new items not loaded after pill click`); } }
    await c.unroute('**/archive/index.json*'); await c.unroute('**/latest.json*');
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // 先頭に戻る：先頭では隠れ、長くスクロールすると右下に出て、押すと先頭へ戻る
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(250);
    if (await p.locator('#totop.show').count()) { errors++; console.log(`[${name}] NG: totop shown at top`); }
    await p.evaluate(() => scrollTo(0, innerHeight * 3)); await p.waitForTimeout(300);
    if (!await p.locator('#totop.show').count()) { errors++; console.log(`[${name}] NG: totop not shown after scroll`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-totop.png` });
    await p.locator('#totop').click(); await p.waitForTimeout(1200);
    const ty = await p.evaluate(() => scrollY); console.log(`[${name}] totop scrollY after click:`, ty);
    if (ty > 5 || await p.locator('#totop.show').count()) { errors++; console.log(`[${name}] NG: totop did not go to top`); }
    // タブごとの位置の記憶：別のタブへ行って戻ると前の位置へ。同じタブをもう一度押すと先頭へ。読み込み直しでも戻る
    await p.evaluate(() => scrollTo(0, 1200)); await p.waitForTimeout(200);
    await p.locator('#tabs [data-tab]:not([data-tab=all]):not([data-tab=picks])').first().click(); await p.waitForTimeout(200);
    const py1 = await p.evaluate(() => scrollY);
    await p.locator('#tabs [data-tab=all]').click(); await p.waitForTimeout(200);
    const py2 = await p.evaluate(() => scrollY);
    await p.locator('#tabs [data-tab=all]').click(); await p.waitForTimeout(200);
    const py3 = await p.evaluate(() => scrollY);
    await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(200);
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 }); await p.waitForTimeout(300);
    const py4 = await p.evaluate(() => scrollY);
    console.log(`[${name}] tab position: other=${py1} back=${py2} again=${py3} reload=${py4}`);
    if (py1 > 5 || Math.abs(py2 - 1200) > 5 || py3 > 5 || Math.abs(py4 - 900) > 5) { errors++; console.log(`[${name}] NG: tab scroll position not remembered`); }
    await p.evaluate(() => { sessionStorage.removeItem('tabPos'); scrollTo(0, 0); });
    // 総合タブのジャンル別「今日の件数」：棒を押すとそのタブへ
    const gbn = await p.locator('#main .gbars button').count(); console.log(`[${name}] genre bars:`, gbn);
    if (!gbn) { errors++; console.log(`[${name}] NG: genre bars missing on all tab`); }
    // 前日比（↑↓）：昨日の記事があれば各ジャンルに1つずつ添える
    // ダミーデータには昨日の記事がないので、昨日（25時間前）の記事を1件差し込んで確かめ、後で取り除く
    // 深夜0時直後でも確かめられるよう、今日の記事も2媒体分差し込む（「昨日の記事がもともとある」ときは after を問わない）
    const dd = await p.evaluate(() => { const src = latest.find(i => i.g.length && !i.en && !isMuted(i));
      const hadY = latest.some(i => jstDay(i.d) === jstDay(Date.now() - 864e5));
      const now = new Date().toISOString(), y = { ...src, l: src.l + '#yday', t: 'テスト 昨日の記事', d: new Date(Date.now() - 25 * 36e5).toISOString() };
      const add = [y, { ...src, l: src.l + '#t1', t: 'テスト 今日の記事1', s: 'テスト媒体A', c: src.l + '#t1', d: now },
        { ...src, l: src.l + '#t2', t: 'テスト 今日の記事2', s: 'テスト媒体B', c: src.l + '#t2', d: now }];
      latest.push(...add); render();
      const b = document.querySelectorAll('#main .gbars > button'), d = document.querySelectorAll('#main .gbars > button .dd');
      const t = document.querySelector(`#main .gbars > button[data-tab="${src.g[0]}"]`)?.title || '';
      // 今日よく報じている媒体の札にも前日比（札が出ているときだけ）
      const sb = document.querySelectorAll('#main .gbars .gsrc button'), sd = document.querySelectorAll('#main .gbars .gsrc button .dd');
      const st = sb[0]?.title || '';
      latest.splice(-add.length); render(); return { b: b.length, d: d.length, t, sb: sb.length, sd: sd.length, st, after: hadY ? 0 : document.querySelectorAll('#main .gbars .dd').length }; });
    console.log(`[${name}] genre day-over-day:`, JSON.stringify(dd));
    if (dd.d !== dd.b || dd.after || !/前日の同じ時刻まで \d+件/.test(dd.t) || dd.sb < 2 || dd.sd !== dd.sb || !/前日の同じ時刻まで \d+件/.test(dd.st)) { errors++; console.log(`[${name}] NG: day-over-day badge missing`); }
    else { const gb = p.locator('#main .gbars button:not(.z)').first(); const gid = await gb.getAttribute('data-tab');
      await gb.click(); await p.waitForTimeout(200);
      const cur = await p.locator('#tabs button.on').getAttribute('data-tab');
      if (cur !== gid || await p.locator('#main .gbars').count()) { errors++; console.log(`[${name}] NG: genre bar did not switch tab (${gid} -> ${cur})`); }
      await p.locator('#tabs [data-tab=all]').click(); await p.waitForTimeout(200); await p.evaluate(() => { sessionStorage.removeItem('tabPos'); scrollTo(0, 0); }); }
    // 時刻にマウスを乗せると正確な日時（「12月20日（日） 14:32」の形）
    const exT = await p.locator('main .feed .row .meta time').first().getAttribute('title').catch(() => null);
    console.log(`[${name}] exact time title:`, exT);
    if (!exT || !/^\d{1,2}月\d{1,2}日（.） \d{2}:\d{2}$/.test(exT)) { errors++; console.log(`[${name}] NG: exact time title missing`); }
    // 今日よく報じている媒体：上位の媒体を押すとその媒体の記事だけの一覧になる
    const rk = p.locator('#main .gbars .gsrc button'); const rkn = await rk.count(); console.log(`[${name}] source ranking:`, rkn);
    // 日本時間の深夜0〜3時は「今日」の記事がまだ少なく札が出ないことがあるので、その時間帯だけは確認を省く
    const earlyJst = (new Date().getUTCHours() + 9) % 24 < 3;
    if (rkn < 2 && earlyJst) console.log(`[${name}] source ranking: skipped (just after midnight JST)`);
    else if (rkn < 2) { errors++; console.log(`[${name}] NG: source ranking missing`); }
    else { const rs = await rk.first().getAttribute('data-isrc'); await rk.first().click(); await p.waitForTimeout(1500);
      const rl = await p.locator('main .feed .row .srcname').allTextContents();
      if (!rl.length || rl.some(t => t !== rs)) { errors++; console.log(`[${name}] NG: source ranking click failed (${rs})`); }
      await p.click('#home'); await p.waitForTimeout(400); await p.evaluate(() => { sessionStorage.removeItem('tabPos'); scrollTo(0, 0); }); }
    // スワイプでタブ切り替え（スマホ）：左へ大きく動かすと次のタブ、右へで戻る。縦に動かしたときは変わらない
    if (name === 'mobile') {
      const swipe = (x0, y0, x1, y1) => p.evaluate(([x0, y0, x1, y1]) => {
        const m = document.querySelector('#main .feed') || document.querySelector('#main');
        const mk = (x, y) => new Touch({ identifier: 1, target: m, clientX: x, clientY: y });
        m.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(x0, y0)], changedTouches: [mk(x0, y0)] }));
        m.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(x1, y1)] }));
      }, [x0, y0, x1, y1]);
      const cur = () => p.locator('#tabs button.on').getAttribute('data-tab');
      const ids = await p.locator('#tabs [data-tab]').evaluateAll(es => es.map(e => e.dataset.tab));
      const s0 = await cur(); await swipe(300, 400, 120, 420); await p.waitForTimeout(300);
      const s1 = await cur(); await swipe(100, 400, 110, 150); await p.waitForTimeout(200);
      const s2 = await cur(); await swipe(120, 400, 320, 390); await p.waitForTimeout(300);
      const s3 = await cur();
      console.log(`[${name}] swipe tabs: ${s0} -> ${s1} -> ${s2} -> ${s3}`);
      if (s0 !== 'all' || s1 !== ids[1] || s2 !== s1 || s3 !== 'all') { errors++; console.log(`[${name}] NG: swipe tab switch`); }
      await p.evaluate(() => { sessionStorage.removeItem('tabPos'); scrollTo(0, 0); });
    }
    // 急上昇：直近に報じる媒体が急に増えたニュースに印が出る
    const ups = await p.locator('main .badge.up').count();
    console.log(`[${name}] rising badges:`, ups);
    if (!ups) { errors++; console.log(`[${name}] NG: no rising badge`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-top.png` });
    // 朝・昼・夜のダイジェスト：時間帯の注目ニュースが最大10件並ぶ（スマホはタブ下のボタンで移動）
    const dn = await p.locator('#digest li a').count();
    console.log(`[${name}] digest:`, await p.locator('#digestTitle').textContent(), dn, '件');
    if (!dn || dn > 10) { errors++; console.log(`[${name}] NG: digest has ${dn} items`); }
    if (name === 'mobile') { await p.locator('#quick [data-godigest]').click(); await p.waitForTimeout(600);
      const top = await p.locator('#digestBox').evaluate(e => e.getBoundingClientRect().top);
      if (top < 0 || top > 300) { errors++; console.log(`[${name}] NG: digest button did not scroll (${top})`); } }
    // サイドバーの欄の折りたたみ：見出しを押すと閉じて保存され、▾ を押すと開く
    { const kwBox = p.locator('aside .box[data-fold="kw"]');
      await kwBox.locator('.sec-title').click(); await p.waitForTimeout(100);
      if (await p.locator('#kw').isVisible() || !(await kwBox.evaluate(e => e.classList.contains('folded')))) { errors++; console.log(`[${name}] NG: fold did not hide keywords`); }
      if (shots) { await kwBox.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-fold.png` }); }
      const st = await p.evaluate(() => localStorage.getItem('folded'));
      if (!st || !st.includes('kw')) { errors++; console.log(`[${name}] NG: fold not saved (${st})`); }
      await kwBox.locator('.fold-btn').click(); await p.waitForTimeout(100);
      if (await kwBox.evaluate(e => e.classList.contains('folded') || getComputedStyle(e.querySelector('#kw')).display === 'none')) { errors++; console.log(`[${name}] NG: unfold did not show keywords`); } }
    // ダイジェストの読了：開いた記事に ✓、全部読むと「すべて読みました」
    { const links = await p.locator('#digest li a').evaluateAll(as => as.map(a => a.dataset.link));
      await p.evaluate(ls => { ls.forEach(l => read.add(l)); renderDigest(); }, links);
      if (!(await p.locator('#digestDone').isVisible())) { errors++; console.log(`[${name}] NG: digest done message not shown`); }
      const span = await p.locator('#digestSpan').textContent();
      if (!span.includes(`${links.length}/${links.length}`)) { errors++; console.log(`[${name}] NG: digest progress (${span})`); }
      await p.evaluate(ls => { ls.forEach(l => read.delete(l)); ls.slice(0, ls.length - 1).forEach(l => read.add(l)); renderDigest(); }, links);
      if (await p.locator('#digestDone').isVisible()) { errors++; console.log(`[${name}] NG: digest done shown while unread remain`); }
      if (shots) { await p.locator('#digestBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-digest.png` }); await p.evaluate(() => scrollTo(0, 0)); }
      await p.evaluate(ls => { ls.forEach(l => read.delete(l)); renderDigest(); }, links);
      if (shots) { await p.evaluate(ls => { ls.forEach(l => read.add(l)); renderDigest(); }, links); await p.locator('#digestBox').scrollIntoViewIfNeeded();
        await p.screenshot({ path: `${shots}/${name}-digest-done.png` }); await p.evaluate(ls => { ls.forEach(l => read.delete(l)); renderDigest(); scrollTo(0, 0); }, links); } }
    // マイピックの読了印：開いたピックに「✓ 読了」、未読／読了で絞り込める
    await p.evaluate(() => { const ls = [...document.querySelectorAll('main a[data-link]')].map(a => a.dataset.link).filter((v, i, a) => a.indexOf(v) === i).slice(0, 2);
      localStorage.setItem('picks', JSON.stringify(ls.map(l => ({ t: 'テスト記事 ' + l.slice(-6), l, s: 'テスト', d: new Date().toISOString(), g: [] }))));
      localStorage.setItem('read', JSON.stringify([ls[0]])); localStorage.removeItem('pickView'); });
    await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
    // マイピックのタブに未読ピックの数（2件中1件が既読 → 1）
    const pkb = await p.locator('#tabs [data-tab=picks] .nb.pk').textContent().catch(() => '');
    if (pkb !== '1') { errors++; console.log(`[${name}] NG: pick tab badge "${pkb}"`); }
    await p.locator('#tabs [data-tab=picks]').click(); await p.waitForTimeout(150);
    const pv = await p.locator('.pickview [data-pickview]').allTextContents(), dn1 = await p.locator('main .badge.done').count();
    await p.locator('[data-pickview=unread]').click(); await p.waitForTimeout(100);
    const un = await p.locator('main article').count(), und = await p.locator('main .badge.done').count();
    await p.locator('[data-pickview=all]').click(); await p.waitForTimeout(100);
    if (shots) await p.screenshot({ path: `${shots}/${name}-pickbadge.png` });
    // マイピックの並び替え：媒体順・記事の新しい順に切り替えると並びが変わり、選択がブラウザに保存される
    { await p.evaluate(() => { const ps = JSON.parse(localStorage.getItem('picks')); ps[0].s = 'ん媒体'; ps[1].s = 'あ媒体'; ps[0].t = 'テスト記事 甲'; ps[1].t = 'テスト記事 乙';
        ps[0].d = new Date(Date.now() - 864e5).toISOString(); localStorage.setItem('picks', JSON.stringify(ps)); });
      await p.reload(); await p.waitForSelector('#tabs [data-tab=picks]', { timeout: 10000 }); await p.waitForTimeout(300);
      if (!(await p.locator('main [data-picksort]').count())) { await p.locator('#tabs [data-tab=picks]').click(); await p.waitForTimeout(150); }
      const h0 = await p.locator('main article h3').first().textContent();
      await p.locator('main [data-picksort]').selectOption('src'); await p.waitForTimeout(100);
      const h1 = await p.locator('main article h3').first().textContent(), srcTxt = await p.locator('main article').first().textContent();
      const ps = await p.evaluate(() => localStorage.getItem('pickSort'));
      await p.locator('main [data-picksort]').selectOption('date'); await p.waitForTimeout(100);
      const h2 = await p.locator('main article h3').first().textContent();
      console.log(`[${name}] pick sort:`, JSON.stringify([h0, h1, h2]), ps);
      if (h0 === h1 || !srcTxt.includes('あ媒体') || ps !== '"src"' || h2 !== h1) { errors++; console.log(`[${name}] NG: pick sort`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-picksort.png` });
      // ジャンルごと：ジャンルの見出し（件数つき）で区切って並ぶ
      await p.evaluate(() => { picks[0].g = []; picks[1].g = [meta.genres[0].id]; store.set('picks', picks); render(); });
      await p.locator('main [data-picksort]').selectOption('genre'); await p.waitForTimeout(100);
      const gs = await p.locator('main .daysep.gsep').allTextContents(), g0 = await p.locator('main article h3').first().textContent();
      console.log(`[${name}] pick genre:`, JSON.stringify(gs), g0);
      if (gs.length < 2 || !gs[0].includes(await p.evaluate(() => meta.genres[0].name)) || !gs[gs.length - 1].includes('その他') || !g0.includes('乙')) { errors++; console.log(`[${name}] NG: pick genre`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-pickgenre.png` });
      // 見出しを押すとそのジャンルだけ折りたたまれて保存され、絞り込み中は開き、もう一度押すと元に戻る
      { const cnt = () => p.locator('main #pickbody article').count(), n0 = await cnt(), seps = await p.locator('main .gsep').count();
        const fb = p.locator('main [data-pickfold]').first();
        await fb.click(); await p.waitForTimeout(100);
        const n1 = await cnt(), ex = await fb.getAttribute('aria-expanded'), sv = await p.evaluate(() => localStorage.getItem('pickFold')), seps1 = await p.locator('main .gsep').count();
        if (shots) await p.screenshot({ path: `${shots}/${name}-pickfold.png` });
        await p.locator('[data-pickq]').fill('テスト'); await p.waitForTimeout(100);
        const nq = await cnt(), want = await p.evaluate(() => pickQueryFilter(picks).length);
        await p.locator('[data-pickq]').fill(''); await p.waitForTimeout(100);
        await fb.click(); await p.waitForTimeout(100);
        const n2 = await cnt(), sv2 = await p.evaluate(() => localStorage.getItem('pickFold'));
        console.log(`[${name}] pick fold:`, n0, '->', n1, ex, sv, 'filter', `${nq}/${want}`, '->', n2, sv2);
        if (n1 !== n0 - 1 || ex !== 'false' || sv === '[]' || seps1 !== seps || !want || nq !== want || n2 !== n0 || sv2 !== '[]') { errors++; console.log(`[${name}] NG: pick fold`); } }
      await p.locator('main [data-picksort]').selectOption('picked'); await p.waitForTimeout(100); }
    // 古い読了ピックの整理：30日以上前の読了ピックだけを「🧹 古い読了 N件を整理」で外し、トーストで元に戻せる
    { await p.evaluate(() => { const l = 'https://example.com/oldpick-test'; picks.push({ t: 'テスト記事 古い', l, s: 'テスト', d: new Date(Date.now() - 40 * 864e5).toISOString(), g: [] });
        read.add(l); store.set('picks', picks); render(); });
      const cb = await p.locator('main [data-cleanpicks]').textContent().catch(() => '');
      if (shots) await p.screenshot({ path: `${shots}/${name}-cleanpicks.png` });
      await p.locator('main [data-cleanpicks]').click(); await p.waitForTimeout(150);
      const n1 = await p.evaluate(() => JSON.parse(localStorage.getItem('picks')).length), cb1 = await p.locator('main [data-cleanpicks]').count();
      await p.locator('#toast button').click(); await p.waitForTimeout(150);
      const n2 = await p.evaluate(() => JSON.parse(localStorage.getItem('picks')).length);
      console.log(`[${name}] clean old picks:`, JSON.stringify(cb), n1, cb1, '-> undo', n2);
      if (!cb.includes('1件') || n1 !== 2 || cb1 || n2 !== 3) { errors++; console.log(`[${name}] NG: clean old picks`); }
      await p.evaluate(() => { picks = picks.filter(x => x.l !== 'https://example.com/oldpick-test'); read.delete('https://example.com/oldpick-test'); saveRead(); store.set('picks', picks); render(); renderSide(); }); }
    // 未読のピックを開くとタブの数が消える（開いたタブは popup になるので閉じる）
    const pop = p.context().waitForEvent('page', { timeout: 3000 }).catch(() => null);
    await p.locator('main article:not(.read) a[data-link]').first().click({ modifiers: [] });
    const pg = await pop; if (pg) await pg.close().catch(() => {});
    await p.waitForTimeout(150);
    const pkb2 = await p.locator('#tabs [data-tab=picks] .nb').count();
    console.log(`[${name}] pick tab badge:`, pkb, '->', pkb2);
    if (pkb2) { errors++; console.log(`[${name}] NG: pick tab badge remains after opening`); }
    // 戻ってきたとき直前に開いた記事を光らせる：開いた記事に backflash が付き、少しして外れる
    const opened = await p.evaluate(() => sessionStorage.getItem('lastOpen'));
    await p.evaluate(() => flashBack());
    const fl = await p.locator('main article.backflash').count();
    console.log(`[${name}] back flash:`, !!opened, fl);
    if (!opened || fl !== 1) { errors++; console.log(`[${name}] NG: back flash`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-backflash.png` });
    // ピックの一言メモ：「📝 メモ」で入力欄 → 保存で記事の下に表示（ブラウザに保存）、Esc でやめる
    await p.locator('main [data-memo]').first().click(); await p.waitForTimeout(100);
    await p.locator('main [data-memoinput]').fill('あとで<b>詳しく</b>読む'); await p.locator('main [data-memosave]').click(); await p.waitForTimeout(150);
    const memoTxt = await p.locator('main .memo').first().textContent().catch(() => ''), memoLs = await p.evaluate(() => JSON.parse(localStorage.getItem('picks')).filter(x => x.m).length);
    await p.locator('main [data-memo]').nth(1).click(); await p.waitForTimeout(100);
    await p.locator('main [data-memoinput]').press('Escape'); await p.waitForTimeout(100);
    const memoEd = await p.locator('main [data-memoinput]').count(), memoN = await p.locator('main .memo').count();
    console.log(`[${name}] pick memo:`, JSON.stringify(memoTxt), '| saved', memoLs, '| shown', memoN, '| editor left', memoEd);
    if (!memoTxt.includes('あとで<b>詳しく</b>読む') || memoLs !== 1 || memoN !== 1 || memoEd) { errors++; console.log(`[${name}] NG: pick memo`); }
    // 今日中に読む：2件目に ⏰ を付けると上にまとまり見出しが出る（ブラウザに保存）、もう一度押すと外れる
    const td2 = await p.locator('main article h3').nth(1).textContent();
    await p.locator('main [data-today]').nth(1).click(); await p.waitForTimeout(150);
    const tdTop = await p.locator('main article h3').first().textContent(), tdSep = await p.locator('main .daysep.tdsep').textContent().catch(() => '');
    const tdLs = await p.evaluate(() => JSON.parse(localStorage.getItem('picks')).filter(x => x.td).length), tdSide = await p.locator('#picks li').first().textContent();
    if (shots) await p.screenshot({ path: `${shots}/${name}-today.png` });
    await p.locator('main [data-today].on').click(); await p.waitForTimeout(150);
    const tdOff = await p.locator('main .daysep').count() + await p.locator('main [data-today].on').count();
    console.log(`[${name}] read today:`, JSON.stringify(tdSep), '| moved', tdTop === td2, '| saved', tdLs, '| side', tdSide.startsWith('⏰'), '| off', tdOff);
    if (tdTop !== td2 || !tdSep.includes('今日中に読む 1件') || tdLs !== 1 || !tdSide.startsWith('⏰') || tdOff) { errors++; console.log(`[${name}] NG: read today`); }
    // マイピックの書き出し：表示中のピックの見出しとリンクがコピーされる
    await p.evaluate(() => { window.__copied = null; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }); } catch (e) {} });
    await p.locator('[data-exportpicks]').click(); await p.waitForTimeout(150);
    const cp = await p.evaluate(() => window.__copied || ''), ct = await p.locator('#toast').textContent();
    console.log(`[${name}] export picks:`, JSON.stringify(cp.split('\n').slice(0, 3)), '|', ct);
    if (!cp.startsWith('マイピック（2件') || !cp.includes('\n  メモ：あとで<b>詳しく</b>読む') || (cp.match(/\n  http/g) || []).length !== 2 || !ct.includes('2件')) { errors++; console.log(`[${name}] NG: export picks`); }
    // マイピックの絞り込み：メモの語で1件に絞れる、一致なしは案内、× で戻る（書き出しも絞り込みに従う）
    await p.locator('main [data-pickq]').fill('ｸﾜｼｸ'); await p.waitForTimeout(100);
    const pq0 = await p.locator('main article').count();
    await p.locator('main [data-pickq]').fill('詳しく'); await p.waitForTimeout(100);
    const pq1 = await p.locator('main article').count(), pqm = await p.locator('main .memo mark').count();
    await p.evaluate(() => { window.__copied = null; });
    await p.locator('[data-exportpicks]').click(); await p.waitForTimeout(150);
    const pqc = await p.evaluate(() => window.__copied || '');
    if (shots) await p.screenshot({ path: `${shots}/${name}-pickq.png` });
    await p.locator('main [data-pickqclear]').click(); await p.waitForTimeout(100);
    const pq2 = await p.locator('main article').count(), pqv = await p.locator('main [data-pickq]').inputValue();
    console.log(`[${name}] pick search: none ${pq0} | memo word ${pq1} (mark ${pqm}) | export`, JSON.stringify(pqc.split('\n')[0]), '| cleared', pq2, JSON.stringify(pqv));
    if (pq0 !== 0 || pq1 !== 1 || pqm < 1 || !pqc.startsWith('マイピック（1件') || pq2 !== 2 || pqv) { errors++; console.log(`[${name}] NG: pick search`); }
    if (shots) await p.screenshot({ path: `${shots}/${name}-picks.png` });
    console.log(`[${name}] picks:`, pv.join(','), '| done badges', dn1, '| unread rows', un);
    if (pv.length !== 3 || dn1 !== 1 || un !== 1 || und !== 0) { errors++; console.log(`[${name}] NG: pick read filter`); }
    // ピックの続報：同じニュースにピックより新しい未読の記事があれば「🔁 続報 N件」。古い記事・ミュートは数えず、押すとまとめが開き、読むと消える
    { await p.evaluate(() => { const at = h => new Date(Date.now() - h * 36e5).toISOString();
        const mk = (k, h, s) => ({ t: 'ピック続報テスト ' + k, l: 'https://example.com/pfu-' + k, s, d: at(h), g: ['ai'], c: 'pfutest', n: 4, _h: 'ピック続報テスト' });
        window._pfu = { picks, n: latest.length };
        latest.push(mk('new', 1, 'テスト通信'), mk('mute', 2, 'ミュート媒体'), mk('pick', 5, 'テスト新聞'), mk('old', 9, 'テスト放送'));
        mutedSrc.push('ミュート媒体'); picks = [{ t: 'ピック続報テスト pick', l: 'https://example.com/pfu-pick', s: 'テスト新聞', d: at(5), g: ['ai'] }, ...picks]; render(); });
      const fb = p.locator('main button.badge.fu'), ft = await fb.allTextContents();
      if (shots && ft.length) { await fb.first().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-pickfu.png` }); }
      let inCl = 0, back = -1;
      if (ft.length) { await fb.first().click(); await p.waitForTimeout(150);
        inCl = await p.locator('main article').count();
        await p.evaluate(() => { read.add('https://example.com/pfu-new'); }); await p.locator('main [data-back]').click(); await p.waitForTimeout(150);
        back = await p.locator('main button.badge.fu').count(); }
      console.log(`[${name}] pick follow-up:`, ft.join(','), '| cluster rows', inCl, '| after read', back);
      if (ft.join() !== '🔁 続報 1件' || inCl < 3 || back !== 0) { errors++; console.log(`[${name}] NG: pick follow-up`); }
      await p.evaluate(() => { latest.length = _pfu.n; mutedSrc.pop(); read.delete('https://example.com/pfu-new'); picks = _pfu.picks; render(); }); }
    await p.evaluate(() => { localStorage.removeItem('picks'); localStorage.removeItem('read'); });
    await p.locator('#tabs [data-tab=all]').click();
    // すべて既読：タブの表示中の記事がまとめて既読になり、トーストの「元に戻す」で戻る
    const ar0 = await p.locator('main article.read').count();
    await p.locator('main [data-allread]').click(); await p.waitForTimeout(150);
    const ar1 = await p.locator('main article').count(), ar2 = await p.locator('main article.read').count();
    const tt = await p.locator('#toast').textContent();
    if (shots) await p.screenshot({ path: `${shots}/${name}-allread.png` });
    console.log(`[${name}] all read:`, `${ar2}/${ar1}`, '|', tt, '| button left', await p.locator('main [data-allread]').count());
    if (!ar1 || ar1 !== ar2 || !/件を既読にしました/.test(tt) || await p.locator('main [data-allread]').count()) { errors++; console.log(`[${name}] NG: mark all read`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(150);
    if (await p.locator('main article.read').count() !== ar0 || !await p.locator('main [data-allread]').count()) { errors++; console.log(`[${name}] NG: undo mark all read`); }
    await p.evaluate(() => localStorage.removeItem('read'));
    // 見出しの読み上げ：音声合成を差し替えて、見出しが順に渡され、次へ・読み終わり・止めるが働くか確かめる
    await p.evaluate(() => { window.__spoken = []; speechSynthesis.speak = u => { window.__spoken.push(u); }; speechSynthesis.cancel = () => {}; });
    const h0 = (await p.locator('main article h2, main article h3').first().textContent()).trim();
    await p.locator('main [data-tts]').click(); await p.waitForTimeout(150);
    const tn1 = await p.locator('#ttsN').textContent(), sp1 = await p.evaluate(() => window.__spoken.map(u => u.text));
    const spk1 = await p.locator('main article.speaking').count();
    if (shots) await p.screenshot({ path: `${shots}/${name}-tts.png` });
    await p.locator('#ttsNext').click(); await p.waitForTimeout(100);
    await p.evaluate(() => window.__spoken.at(-1).onend()); await p.waitForTimeout(500);
    const tn2 = await p.locator('#ttsN').textContent(), sp2 = await p.evaluate(() => window.__spoken.length);
    console.log(`[${name}] tts:`, tn1, '→', tn2, '| spoken', sp2, '| first', sp1[0], '| marked', spk1);
    if (sp1[0] !== h0 || !/^🔈 1\//.test(tn1) || !/^🔈 3\//.test(tn2) || sp2 !== 3 || spk1 !== 1) { errors++; console.log(`[${name}] NG: tts`); }
    await p.locator('#ttsStop').click(); await p.waitForTimeout(100);
    if (!await p.locator('#ttsbar').isHidden() || await p.locator('main article.speaking').count()) { errors++; console.log(`[${name}] NG: tts stop`); }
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
    // 記事の ⋯ メニュー：語で検索の候補と媒体ミュートが出る。ミュートすると消え、「元に戻す」で戻る
    await p.waitForTimeout(2000);  // 共有のお知らせが消えるのを待つ
    const mb = p.locator('main .row [data-imenu]').first(); await mb.scrollIntoViewIfNeeded();
    const msrc = await p.locator('main .row').first().locator('.thumb .src').textContent();
    await mb.click(); await p.waitForTimeout(200);
    const mitems = await p.locator('#imenu:not([hidden]) button').allTextContents();
    console.log(`[${name}] item menu:`, mitems.join(' / '));
    if (shots) await p.screenshot({ path: `${shots}/${name}-imenu.png` });
    if (!mitems.some(t => t.includes(msrc))) { errors++; console.log(`[${name}] NG: item menu has no mute`); }
    const mdate = await p.locator('#imenu:not([hidden]) .idate').textContent().catch(() => '');
    console.log(`[${name}] item menu date:`, mdate);
    if (!/\d+月\d+日（.）\s*\d\d:\d\d 公開/.test(mdate)) { errors++; console.log(`[${name}] NG: item menu has no exact date`); }
    const mbox = await p.locator('#imenu').boundingBox(), vw = p.viewportSize().width;
    if (!mbox || mbox.x < 0 || mbox.x + mbox.width > vw) { errors++; console.log(`[${name}] NG: item menu off screen`); }
    await p.locator('#imenu [data-imutesrc]').click(); await p.waitForTimeout(300);
    const mleft = (await p.locator('main .row .thumb .src').allTextContents()).filter(t => t === msrc).length;
    if (mleft) { errors++; console.log(`[${name}] NG: muted source still shown`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.evaluate(() => JSON.parse(localStorage.getItem('muteSources') || '[]').length)) { errors++; console.log(`[${name}] NG: item menu undo failed`); }
    // ⋯ メニューの「見出しとリンクをコピー」：見出し＋リンクがクリップボードに入り、お知らせが出る
    await p.waitForTimeout(300);
    await p.evaluate(() => { window.__copied = null; window.__shared = null; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied = t; } } }); } catch (e) {} });
    await p.locator('main .row [data-imenu]').first().click(); await p.waitForTimeout(200);
    await p.locator('#imenu [data-icopy]').click(); await p.waitForTimeout(300);
    const icopied = await p.evaluate(() => window.__copied || (window.__shared && window.__shared.text)), ictoast = await p.evaluate(() => document.querySelector('#toast')?.textContent || '');
    console.log(`[${name}] menu copy:`, JSON.stringify(icopied || '').slice(0, 80), '|', ictoast);
    if (!icopied || !/\nhttps?:/.test(icopied) || !ictoast.includes('コピーしました')) { errors++; console.log(`[${name}] NG: menu copy failed`); }
    if (await p.locator('#imenu:not([hidden])').count()) { errors++; console.log(`[${name}] NG: item menu stays open after copy`); }
    // ⋯ メニューの「お気に入りに」：その媒体の記事に ♥、表示設定に一覧、外すと消える
    await p.waitForTimeout(300);
    const frow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await frow.scrollIntoViewIfNeeded();
    await frow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    const fsrc = await p.locator('#imenu [data-ifav]').getAttribute('data-ifav');
    await p.locator('#imenu [data-ifav]').click(); await p.waitForTimeout(300);
    const fhearts = await p.locator('main .row .badge.fav').count();
    const flist = await p.locator('#favSrcList').textContent();
    console.log(`[${name}] fav source:`, fsrc, '| hearts', fhearts, '|', flist.trim());
    if (shots) await p.screenshot({ path: `${shots}/${name}-fav.png` });
    if (!fhearts || !flist.includes(fsrc)) { errors++; console.log(`[${name}] NG: fav source failed`); }
    // お気に入りだけを見る：「♥ お気に入り N件」を押すとその媒体の記事だけ、もう一度押すと元に戻る
    const favb = p.locator('main [data-favonly]');
    if (!/お気に入り \d+件/.test(await favb.textContent().catch(() => ''))) { errors++; console.log(`[${name}] NG: fav filter button missing`); }
    else { const nAll = await p.locator('main article').count();
      await favb.click(); await p.waitForTimeout(150);
      const nf = await p.locator('main article').count(), nh = await p.locator('main article:has(.badge.fav)').count();
      console.log(`[${name}] fav only:`, nf, 'of', nAll);
      if (!nf || nf !== nh) { errors++; console.log(`[${name}] NG: fav filter wrong (${nh}/${nf})`); }
      if (shots) await p.screenshot({ path: `${shots}/${name}-favonly.png` });
      await p.locator('main [data-favonly]').click(); await p.waitForTimeout(150);
      if (await p.locator('main article').count() !== nAll) { errors++; console.log(`[${name}] NG: fav filter not cleared`); } }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.locator('main .row .badge.fav').count() || await p.evaluate(() => JSON.parse(localStorage.getItem('favSources') || '[]').length)) {
      errors++; console.log(`[${name}] NG: fav undo failed`); }
    // ⋯ メニューの「この記事を隠す」：その記事だけ消え、「元に戻す」で戻る
    await p.waitForTimeout(300);
    const hrow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await hrow.scrollIntoViewIfNeeded();
    const hlink = await hrow.locator('[data-imenu]').getAttribute('data-imenu');
    await hrow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    await p.locator('#imenu [data-ihide]').click(); await p.waitForTimeout(300);
    const hgone = !(await p.evaluate(l => [...document.querySelectorAll('main [data-imenu]')].some(b => b.dataset.imenu === l), hlink));
    const hnote = await p.locator('#hiddenNote').textContent();
    console.log(`[${name}] hide article:`, hgone, '|', hnote);
    if (shots) await p.screenshot({ path: `${shots}/${name}-hide.png` });
    if (!hgone || !hnote.includes('1件')) { errors++; console.log(`[${name}] NG: hide article failed`); }
    await p.locator('#toast button').click(); await p.waitForTimeout(300);
    if (await p.evaluate(() => JSON.parse(localStorage.getItem('hiddenArts') || '[]').length)) { errors++; console.log(`[${name}] NG: hide undo failed`); }
    // 隠した記事の一覧：2件隠して「一覧を見る」→ 1件だけ「戻す」→「取り消す」で元の順に戻る。見出しの記録がない古い記事も戻せる
    { const hs = () => p.evaluate(() => JSON.parse(localStorage.getItem('hiddenArts') || '[]'));
      const titles = [];
      for (let k = 0; k < 2; k++) {
        const r = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await r.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);  // 固定のタブに隠れたまま押すとスクロールが起きてメニューが閉じるので、中央に置いてから開く
        titles.unshift(await r.locator('h3').textContent());
        await r.locator('[data-imenu]').click(); await p.waitForTimeout(200);
        await p.locator('#imenu [data-ihide]').click(); await p.waitForTimeout(300);
      }
      await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('hiddenArts')); localStorage.setItem('hiddenArts', JSON.stringify([...a, 'https://example.com/gone'])); });
      await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
      const h0 = await hs();
      await p.locator('[data-hidlist]').click(); await p.waitForTimeout(200);
      const lt = await p.locator('#hidList li a').allTextContents();
      if (shots) { await p.locator('#muteBox').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${shots}/${name}-hidlist.png` }); }
      const y0 = (await p.locator('#hiddenNote').boundingBox()).y;
      await p.locator('#hidList [data-unhide]').first().click(); await p.waitForTimeout(300);
      const h1 = await hs(), y1 = (await p.locator('#hiddenNote').boundingBox()).y;
      const back = await p.evaluate(l => [...document.querySelectorAll('main [data-imenu]')].some(x => x.dataset.imenu === l), h0[0]);
      await p.locator('#toast button').click(); await p.waitForTimeout(300);
      const h2 = await hs();
      console.log(`[${name}] hidden list:`, lt.length, '| after restore', h1.length, 'back', back, '| undo', h2.length, '| shift', Math.round(y1 - y0));
      if (lt.length !== 3 || lt[0] !== titles[0] || lt[1] !== titles[1] || h1.join() !== h0.slice(1).join() || !back || h2.join() !== h0.join() || Math.abs(y1 - y0) > 2) {
        errors++; console.log(`[${name}] NG: hidden list restore failed`); }
      await p.locator('#hidList [data-unhide]').last().click(); await p.waitForTimeout(300);
      if ((await hs()).includes('https://example.com/gone')) { errors++; console.log(`[${name}] NG: old hidden article not restored`); }
      await p.locator('[data-unhideall]').click(); await p.waitForTimeout(300);
      if ((await hs()).length || await p.locator('#hidList').count()) { errors++; console.log(`[${name}] NG: unhide all failed`); }
      await p.evaluate(() => scrollTo(0, 0)); }
    // ⋯ メニューの「🔇（この語をミュート）」：その語を含む記事が消え、「元に戻す」で戻る
    await p.waitForTimeout(300);
    const wrow = p.locator('main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await wrow.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    await wrow.locator('[data-imenu]').click(); await p.waitForTimeout(200);
    if (await p.locator('#imenu [data-imuteword]').count()) {
      const mw = await p.locator('#imenu [data-imuteword]').first().getAttribute('data-imuteword');
      const nBefore = await p.locator('main article').count();
      await p.locator('#imenu [data-imuteword]').first().click(); await p.waitForTimeout(300);
      const mws = await p.evaluate(() => JSON.parse(localStorage.getItem('muteWords') || '[]'));
      const still = await p.evaluate(w => [...document.querySelectorAll('main .feed .row h3')].some(h => h.textContent.normalize('NFKC').toLowerCase().includes(w.normalize('NFKC').toLowerCase())), mw);
      console.log(`[${name}] mute word:`, mw, '|', mws.join(','), '| rows', nBefore, '->', await p.locator('main article').count());
      if (shots) await p.screenshot({ path: `${shots}/${name}-muteword.png` });
      if (!mws.includes(mw) || still) { errors++; console.log(`[${name}] NG: mute word from menu failed`); }
      await p.locator('#toast button').click(); await p.waitForTimeout(300);
      if (await p.evaluate(() => JSON.parse(localStorage.getItem('muteWords') || '[]').length)) { errors++; console.log(`[${name}] NG: mute word undo failed`); }
    } else { await p.keyboard.press('Escape'); console.log(`[${name}] mute word: no candidate`); }
    if (mitems.length > 1) { await mb.click(); await p.waitForTimeout(200);
      const w = await p.locator('#imenu [data-q]').first().textContent(); await p.locator('#imenu [data-q]').first().click(); await p.waitForTimeout(1200);
      const qv = await p.inputValue('#q'); console.log(`[${name}] item menu search:`, qv);
      if (!qv || !w.includes(qv)) { errors++; console.log(`[${name}] NG: item menu search failed`); }
      await p.fill('#q', ''); await p.waitForTimeout(400); }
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
    await p.locator('#bkDet > summary').click(); await p.locator('#bkOut').click(); await p.waitForTimeout(150);
    const bkText = await p.locator('#bkText').inputValue(); const bk = JSON.parse(bkText || '{}');
    console.log(`[${name}] settings export:`, Object.keys(bk.data || {}).join(','));
    if (bk.app !== 'my-news' || !bk.data || !('muteWords' in bk.data)) { errors++; console.log(`[${name}] NG: settings export broken`); }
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
    const prow = p.locator('#main .feed .row').filter({ has: p.locator('[data-imenu]') }).first(); await prow.scrollIntoViewIfNeeded();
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
  console.log(errors ? `NG: ${errors} page errors` : 'OK: no page errors');
  process.exit(errors ? 1 : 0);
})();
