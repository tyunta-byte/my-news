// ミュートの語・媒体を × で解除したときの「元に戻す」の確認：node tests/unmute.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero');
    const src = await p.evaluate(() => latest.find(i => !i.en).s), long = 'とても長いミュートワードのテスト用の語';
    const undo = p.locator('#toast button');
    for (const [key, attr, list, input] of [['muteWords', 'data-unmute', ['zzza', long, 'zzzb'], 'muteIn'], ['muteSources', 'data-unmutesrc', ['テスト媒体あ', src, 'テスト媒体い'], 'muteSrcIn']]) {
      await p.evaluate(([k, l]) => { localStorage.setItem('muteWords', '[]'); localStorage.setItem('muteSources', '[]'); localStorage.setItem(k, JSON.stringify(l)); }, [key, list]);
      await p.reload(); await p.waitForSelector('.hero');
      const stored = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)).join(), key);
      const shownList = () => p.locator(`[${attr}]`).evaluateAll((l, a) => l.map(x => x.getAttribute(a)).join(), attr);
      const hidden = () => p.evaluate(() => latest.filter(isMuted).length), x = w => p.locator(`[${attr}="${w}"]`);
      const base = list.join(), h0 = await hidden();
      if (key === 'muteSources' && !h0) ng('source not muted at start');
      for (const w of list) {
        await x(w).click();
        if ((await stored()).split(',').includes(w)) ng(`${w} not removed`);
        if (w === src && await hidden()) ng('source still hidden');
        const r = await p.locator('#toast').boundingBox(), t = await p.locator('#toast').textContent();
        if (!t.includes('を解除しました') || r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`toast ${t} ${JSON.stringify(r)}`);
        if (w === long) { console.log(`[${name}] unmute undo:`, t); await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-unmute.png` }); }
        await undo.click();
        if (await stored() !== base || await shownList() !== base || await hidden() !== h0) ng(`${w} not restored`);
      }
      // 解除した後に同じものを登録し直してから「元に戻す」を押しても、二重にならない
      if (key === 'muteWords') {
        await x('zzza').click(); await p.fill('#muteIn', 'ZZZA'); await p.press('#muteIn', 'Enter');
        if (await stored() !== `${long},zzzb,ZZZA`) ng(`duplicated: ${await stored()}`);
        await undo.click();  // いま出ているのは登録し直した分の「元に戻す」
        if (await stored() !== `${long},zzzb`) ng(`re-added word not undone: ${await stored()}`);
      }
      // キーボードで解除すると次の語へ選択が移り、最後の1つを消すと入力欄へ
      const first = p.locator(`[${attr}]`).first(), n = await p.locator(`[${attr}]`).count();
      await p.locator('#' + input).focus(); await p.keyboard.press('Shift'); await first.focus();
      for (let k = 0; k < n; k++) {
        await p.keyboard.press('Enter');
        const f = await p.evaluate(a => document.activeElement.id || document.activeElement.hasAttribute(a), attr);
        if (f !== (k === n - 1 ? input : true)) ng(`focus after key ${k}: ${f}`);
      }
      if (await stored() !== '') ng('not empty after keys');
      await undo.click();
      if ((await stored()).split(',').length !== 1 || !(await stored())) ng('last one not restored');
    }
    // 札ごとに、直近の記事のうち当てはまる件数が出る。当てはまらない語は 0件（薄い色）。画面の幅に収まる
    const chipW = await p.evaluate(s => { const w = latest.filter(i => !i.en && !i.p).flatMap(i => [...titleWords(i.t)])[0];
      localStorage.setItem('muteWords', JSON.stringify([w, 'とても長いミュートワードのテスト用の語', 'zzz先'])); localStorage.setItem('muteSources', JSON.stringify([s])); return w; }, src);
    await p.reload(); await p.waitForSelector('.hero');
    const want = await p.evaluate(([w, s]) => [latest.filter(i => has(i._h, nz(w))).length, 0, 0, latest.filter(i => i.s === s).length].map(n => n.toLocaleString() + '件').join(), [chipW, src]);
    const chips = await p.locator('#muteBox .chips button').evaluateAll(l => l.map(x => ({ n: x.querySelector('small').textContent, zero: x.querySelector('small').className === 'zero', aria: x.getAttribute('aria-label'), r: x.getBoundingClientRect().right })));
    console.log(`[${name}] mute chips:`, chips.map(x => x.n).join());
    if (chips.map(x => x.n).join() !== want || /^0件|,0件$/.test(want)) ng(`chip counts: ${chips.map(x => x.n)} / ${want}`);
    if (chips.some(x => x.zero !== (x.n === '0件') || !x.aria.includes(x.n) || x.r > p.viewportSize().width)) ng(`chips: ${JSON.stringify(chips)}`);
    await p.locator('#muteBox').evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    if (shots) await p.screenshot({ path: `${shots}/${name}-mutechips.png` });
    // 登録すると隠れた件数と「元に戻す」が出て、押すと登録前に戻る。画面の幅に収まる
    const w1 = await p.evaluate(() => { localStorage.setItem('muteWords', '["zzz先"]'); localStorage.setItem('muteSources', '[]'); return latest.filter(i => !i.en && !i.p).flatMap(i => [...titleWords(i.t)])[0]; });
    await p.reload(); await p.waitForSelector('.hero');
    const nHid = () => p.evaluate(() => latest.filter(isMuted).length), saved = () => p.evaluate(() => muted.join() + '|' + mutedSrc.join());
    for (const [v, isSrc] of [[w1, 0], [`${w1} ${long}`, 0], [`${long} zzzc`, 0], [src, 1]]) {
      const h0 = await nHid();
      if (isSrc) { await p.selectOption('#muteSrcIn', v); await p.locator('#muteSrcForm button').click(); }
      else { await p.fill('#muteIn', v); await p.press('#muteIn', 'Enter'); }
      const n = await nHid() - h0, t = await p.locator('#toast').textContent(), r = await p.locator('#toast').boundingBox();
      console.log(`[${name}] mute toast:`, t.replace('\n', ' '));
      if (!t.includes(n ? `（${n.toLocaleString()}件を隠しました）` : '新しく隠れた記事はありません') || (!isSrc && v.includes(' ') && !t.includes('など2語'))) ng(`mute toast text: ${t} (${n})`);
      if (v !== `${long} zzzc` && !n) ng(`${v} hid nothing`);
      if (r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`mute toast off screen ${JSON.stringify(r)}`);
      if (!isSrc && await p.evaluate(() => document.activeElement.id === 'muteIn') !== (name === 'desktop')) ng('focus after adding a word');
      await p.waitForTimeout(300); if (shots) await p.screenshot({ path: `${shots}/${name}-mutetoast${isSrc ? '-src' : ''}.png` });
      await undo.click();
      if (await saved() !== 'zzz先|' || await nHid() !== h0) ng(`mute not undone: ${await saved()}`);
    }
    // 記事の ⋯ メニューからのミュートでも、同じように件数と「元に戻す」が出る。「もっと見る」で開いた分は閉じない
    await p.evaluate(() => { shown = 60; render(); scrollTo(0, 0); });
    for (const sel of ['[data-imuteword]', '[data-imutesrc]']) {
      const l = await p.evaluate(() => { const i = latest.find(i => !i.en && !i.p && document.querySelector(`#main [data-imenu="${CSS.escape(i.l)}"]`) && [...titleWords(i.t)].some(w => w.length >= 2));
        document.querySelector(`#main [data-imenu="${CSS.escape(i.l)}"]`).scrollIntoView({ block: 'center' }); return i.l; });
      await p.waitForTimeout(300); const h0 = await nHid();
      await p.locator(`#main [data-imenu="${l}"]`).first().click(); await p.waitForTimeout(150);
      await p.locator('#imenu ' + sel).first().click(); await p.waitForTimeout(300);
      const n = await nHid() - h0, t = await p.locator('#toast').textContent(), r = await p.locator('#toast').boundingBox();
      console.log(`[${name}] menu mute toast:`, t.replace('\n', ' '));
      if (!n || !t.includes(`（${n.toLocaleString()}件を隠しました）`)) ng(`menu mute toast: ${t} (${n})`);
      if (r.x < 0 || r.x + r.width > await p.evaluate(() => innerWidth)) ng(`menu mute toast off screen ${JSON.stringify(r)}`);
      if (await p.evaluate(() => shown) < 60) ng('menu mute closed the opened rows');
      if (shots) await p.screenshot({ path: `${shots}/${name}-menumute${sel.includes('src') ? '-src' : ''}.png` });
      await undo.click();
      if (await saved() !== 'zzz先|' || await nHid() !== h0) ng(`menu mute not undone: ${await saved()}`);
    }
    // 直近の記事に当たらない（過去の記事だけが隠れる）ときは、件数を出さない
    await p.evaluate(w => addMute([w], false, true), long);
    if (/件|ありません/.test(await p.locator('#toast').textContent())) ng('menu mute toast with 0 hits');
    await undo.click();
    // 上限の100件に達していたら登録せずに知らせる
    await p.evaluate(() => { muted = Array.from({ length: 100 }, (_, k) => 'zzz' + k); });
    await p.fill('#muteIn', 'あふれ'); await p.press('#muteIn', 'Enter');
    if (!(await p.locator('#toast').textContent()).includes('100件まで') || await p.evaluate(() => muted.length) !== 100) ng('limit');
    // 登録・解除・「元に戻す」で記事の一覧の高さが変わっても、見ている欄は動かない（スマホは欄が一覧の下）。
    // Safari のようにブラウザ任せの位置合わせがない場合（none）も確かめる
    const word = await p.evaluate(() => { localStorage.setItem('muteWords', '[]'); localStorage.setItem('muteSources', '[]'); return latest.filter(i => !i.en && !i.p).flatMap(i => [...titleWords(i.t)])[0]; });
    for (const anchor of ['auto', 'none']) {
      await p.reload(); await p.waitForSelector('.hero');
      await p.addStyleTag({ content: `* { overflow-anchor:${anchor} !important; }` });
      for (const [form, attr, v] of [['#muteForm', 'data-unmute', word], ['#muteSrcForm', 'data-unmutesrc', src]]) {
        await p.evaluate(f => document.querySelector(f).scrollIntoView({ block: 'center' }), form); await p.waitForTimeout(200);
        const st = () => p.evaluate(f => [document.querySelector(f).getBoundingClientRect().top, document.querySelector('main').offsetHeight], form);
        const s = [await st()], chip = p.locator(`[${attr}="${v}"]`), step = async f => { await f(); await p.waitForTimeout(300); s.push(await st()); };
        if (form === '#muteForm') await p.fill('#muteIn', v); else await p.selectOption('#muteSrcIn', v);
        await step(() => p.locator(form + ' button').click());
        await step(() => chip.click());
        await step(() => undo.click());
        await step(() => chip.click());
        console.log(`[${name}] ${form} (${anchor}) top/main:`, s.map(a => a.map(Math.round).join('/')).join(' '));
        if (s.some(a => Math.abs(a[0] - s[0][0]) > 2)) ng(`${form} moved (${anchor})`);
        if (name === 'mobile' && s[1][1] === s[0][1]) ng(`${form}: main height did not change, nothing tested`);
      }
    }
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: unmute ${errors} errors` : 'OK: unmute');
  process.exit(errors ? 1 : 0);
})();
