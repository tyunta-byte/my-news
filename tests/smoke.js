// 画面の動作確認（タブ・トップの帯・ダイジェスト・マイピック）：node tests/smoke.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.locator('[data-exportpicks=""]').click(); await p.waitForTimeout(150);
    const cp = await p.evaluate(() => window.__copied || ''), ct = await p.locator('#toast').textContent();
    console.log(`[${name}] export picks:`, JSON.stringify(cp.split('\n').slice(0, 3)), '|', ct);
    if (!cp.startsWith('マイピック（2件') || !cp.includes('\n  メモ：あとで<b>詳しく</b>読む') || (cp.match(/\n  http/g) || []).length !== 2 || !ct.includes('2件')) { errors++; console.log(`[${name}] NG: export picks`); }
    // Markdown 形式：記号・かっこを含む見出しやリンクも壊れず、メモは1段下げる。ジャンルごとのときは「### ジャンル名」で区切る
    {
      const md = async () => { await p.locator('[data-exportpicks="md"]').click(); await p.waitForTimeout(150); return p.evaluate(() => window.__copied || ''); };
      const m1 = await md(), mt = await p.locator('#toast').textContent();
      const m2 = await p.evaluate(() => { const o = [picks, pickSort]; pickSort = 'genre';
        picks = [{ t: '[速報] A*B <b>', l: 'https://example.com/a_(b)', s: 'テスト', g: [], d: '' }]; exportPicks('md'); [picks, pickSort] = o; return window.__copied; });
      console.log(`[${name}] export picks md:`, JSON.stringify(m1.split('\n').slice(0, 3)), '|', mt, '|', JSON.stringify(m2));
      if (!m1.startsWith('## マイピック（2件') || (m1.match(/^- \[.+\]\(https?:\/\/[^\s()]+\)/gm) || []).length !== 2 || !m1.includes('\n  - メモ：あとで\\<b>詳しく\\</b>読む') || !mt.includes('2件を Markdown')
        || !m2.endsWith('\n\n### その他\n\n- [\\[速報\\] A\\*B \\<b>](https://example.com/a_%28b%29)（テスト）')) { errors++; console.log(`[${name}] NG: export picks markdown`); }
    }
    // マイピックの絞り込み：メモの語で1件に絞れる、一致なしは案内、× で戻る（書き出しも絞り込みに従う）
    await p.locator('main [data-pickq]').fill('ｸﾜｼｸ'); await p.waitForTimeout(100);
    const pq0 = await p.locator('main article').count();
    await p.locator('main [data-pickq]').fill('詳しく'); await p.waitForTimeout(100);
    const pq1 = await p.locator('main article').count(), pqm = await p.locator('main .memo mark').count();
    await p.evaluate(() => { window.__copied = null; });
    await p.locator('[data-exportpicks=""]').click(); await p.waitForTimeout(150);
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
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: smoke ${errors} errors` : 'OK: smoke');
  process.exit(errors ? 1 : 0);
})();
