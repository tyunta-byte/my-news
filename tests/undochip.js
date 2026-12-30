// サイドバーの欄で × で消したものをキーボードで戻したあと、選択位置が戻した札・行へ移ることの確認：node tests/undochip.js http://localhost:8765/ [スクリーンショット保存先フォルダ]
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
    await p.goto(url); await p.waitForSelector('.hero');
    const v = await p.evaluate(() => {
      const srcs = [...new Set(latest.map(i => i.s))].slice(0, 3), h = latest.slice(0, 5).map(i => ({ l: i.l, t: i.t, s: i.s, at: new Date().toISOString() }));
      const set = (k, x) => localStorage.setItem(k, JSON.stringify(x));
      set('muteWords', ['zzza', 'zzzb', 'zzzc']); set('muteSources', ['テスト媒体あ', 'テスト媒体い', 'テスト媒体う']);
      setFav(srcs); set('savedSearches', [{ q: '語い' }, { q: '語ろ' }, { q: '語は' }]); set('history', h);
      return { srcs, h: h.map(x => x.l) }; });
    await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(300);
    const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); };
    const who = () => p.evaluate(() => document.activeElement.outerHTML.slice(0, 120));
    const at = (attr, w) => p.evaluate(([attr, w]) => { const a = document.activeElement, r = a.getBoundingClientRect();
      return a.getAttribute(attr) === w && a.matches(':focus-visible') && r.top >= 48 && r.bottom <= innerHeight; }, [attr, w]);
    const x = (box, attr, w) => p.locator(`${box} [${attr}="${w}"]`);
    const toastEnter = async () => { await key('Shift'); await p.locator('#toast.show button').focus(); await key('Enter'); };
    for (const [box, attr, list] of [['#muteList', 'data-unmute', ['zzza', 'zzzb', 'zzzc']], ['#muteSrcList', 'data-unmutesrc', ['テスト媒体あ', 'テスト媒体い', 'テスト媒体う']],
      ['#favSrcList', 'data-unfav', v.srcs], ['#saved', 'data-unsave', ['語い', '語ろ', '語は']], ['#hist', 'data-histdel', v.h]]) {
      for (const w of [list[1], list[list.length - 1]]) for (const how of ['z', 'Enter']) {
        await key('Shift'); await x(box, attr, w).focus(); await key('Enter');
        if (await x(box, attr, w).count()) ng(`${attr} not removed`);
        if (how === 'Enter') await p.evaluate(() => scrollTo(0, 0));  // 離れた所からでも見える所へ
        await (how === 'z' ? key('z') : toastEnter());
        if (!await at(attr, w)) ng(`${attr} ${how} → ${await who()}`);
      }
      if (shots && attr === 'data-unfav') await p.screenshot({ path: `${shots}/${name}-undochip.png` });
      // マウス・指で押したときは選択位置を付けない
      await p.evaluate(() => document.activeElement.blur());
      await x(box, attr, list[0]).click(); await p.locator('#toast.show button').click(); await p.waitForTimeout(100);
      if (await x(box, attr, list[0]).count() !== 1 || await at(attr, list[0])) ng(`${attr} mouse → ${await who()}`);
    }
    // 欄を折りたたんだあとに戻しても、エラーにならず画面も動かない
    await x('#muteList', 'data-unmute', 'zzza').click();
    await p.evaluate(() => { setFold($('#muteBox'), true); document.activeElement.blur(); scrollTo(0, 0); });
    await key('z');
    if (await x('#muteList', 'data-unmute', 'zzza').count() !== 1 || await p.evaluate(() => scrollY) !== 0) ng('folded box');
    await p.evaluate(() => setFold($('#muteBox'), false));
    // j/k で記事を選んでいて × をマウスで押したときは、z で戻しても記事の印のまま
    await p.evaluate(() => document.activeElement.blur()); await key('j');
    const kb = await p.evaluate(() => kbLink);
    await x('#saved', 'data-unsave', '語ろ').click(); await key('z');
    if (await x('#saved', 'data-unsave', '語ろ').count() !== 1 || await at('data-unsave', '語ろ') || await p.evaluate(() => kbLink) !== kb) ng(`j/k → ${await who()}`);
    // 検索結果の「★ 保存済み」から外したときは、サイドバーへ移らない
    await p.evaluate(() => document.querySelector('#saved [data-q="語ろ"]').click()); await p.waitForSelector('[data-save]');
    await key('Shift'); await p.locator('[data-save]').first().focus(); await key('Enter'); await toastEnter();
    if (await x('#saved', 'data-unsave', '語ろ').count() !== 1 || await p.evaluate(() => !!document.activeElement.closest('#saved'))) ng(`save button → ${await who()}`);
    console.log(`[${name}] undo chip: checked`);
    await c.close();
  }));
  await b.close();
  console.log(errors ? `NG: undochip ${errors} errors` : 'OK: undochip');
  process.exit(errors ? 1 : 0);
})();
