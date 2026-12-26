/* Launch Pad test suite (headless Chrome via Playwright, against the local Firebase mock).

   Set-up (see tests/README.md): one web server serves a copy of the live address:
     /                 Launch Pad (with tests/test-config.js as online-config.js)
     /sky-spangled/    Sky Spangled's web build   (python3 src/build.py index.html --online)
     /dust-devil-mx/   Dust Devil MX's web build
   all on one origin, so they share localStorage exactly as they do under dirtmxflight.github.io,
   plus sky-spangled/tests/mockfb.js on port 9150.

   Usage: node tests/t_launchpad.js            env: LP_BASE (default http://127.0.0.1:9170)
                                                     LP_SITE (folder the server serves, for the fake-game test)
                                                     LP_OUT  (screenshots and the JSON report)
   Prints PASS/FAIL per check and writes $LP_OUT/report.json. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');

const BASE = process.env.LP_BASE || 'http://127.0.0.1:9170';
const SITE = process.env.LP_SITE || '/home/user/build';
const OUT = process.env.LP_OUT || '/home/user/out';
const MOCK = 'http://127.0.0.1:9150';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
fs.mkdirSync(OUT, { recursive: true });

const results = [];   // { group, name, ok, extra }
let group = '';
function check(name, ok, extra) {
  results.push({ group, name, ok: !!ok, extra: ok ? '' : String(extra === undefined ? '' : JSON.stringify(extra)).slice(0, 500) });
  console.log((ok ? 'PASS ' : 'FAIL ') + group + ' | ' + name + (ok ? '' : '  ' + String(JSON.stringify(extra)).slice(0, 500)));
}
const get = url => new Promise((res, rej) => http.get(url, r => { let b = ''; r.on('data', c => b += c); r.on('end', () => res(b)); }).on('error', rej));
const ready = p => p.waitForFunction('typeof LP !== "undefined" && LP.ready', null, { timeout: 20000 });
const revealAll = p => p.evaluate("document.querySelectorAll('.reveal').forEach(n => n.classList.add('in')); document.getAnimations().forEach(a => { try { a.finish(); } catch (_) {} })");

/* A browser context = one device. Records page errors, failed requests and every network call. */
async function device(br, opts = {}) {
  const ctx = await br.newContext(Object.assign({ viewport: { width: 1280, height: 800 } }, opts));
  const page = await ctx.newPage();
  const log = { errors: [], requests: [] };
  page.on('pageerror', e => log.errors.push('PAGEERROR ' + e));
  // a refused request (e.g. a dead sign-in) logs "Failed to load resource" by itself: those are tracked as http4xx, not as page errors
  page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) log.errors.push('console: ' + m.text()); });
  page.on('response', r => { if (r.status() >= 400) (log.http4xx = log.http4xx || []).push(r.status() + ' ' + r.url()); });
  page.on('request', r => log.requests.push({ url: r.url(), method: r.method(), body: r.postData() || '' }));
  page.on('requestfailed', r => { if (!/favicon/.test(r.url())) log.errors.push('requestfailed ' + r.url() + ' ' + (r.failure() || {}).errorText); });
  return { ctx, page, log };
}
const storage = p => p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
const signUps = log => log.requests.filter(r => /accounts:signUp/.test(r.url)).length;
const writes = log => log.requests.filter(r => /:commit|:batchWrite|accounts:(update|delete)/.test(r.url) || (r.method === 'PATCH' || r.method === 'DELETE')).length;
const offsite = log => log.requests.filter(r => !r.url.startsWith(BASE) && !r.url.startsWith(MOCK) && !r.url.startsWith('data:'));

/* ---------- seed the mock: pilots claimed in the real games, with real times ---------- */
async function claimIn(page, gameUrl, words, timeColl, t, extra) {
  await page.goto(gameUrl); await page.waitForTimeout(1500);
  await page.evaluate("loopOn = false");
  await page.evaluate(([a, n, num]) => { pick.t = ''; pick.a = a; pick.n = n; pick.num = num; renderOnline(); }, words);
  await page.click('#olClaim'); await page.waitForTimeout(1200);
  return page.evaluate(async ([coll, t, extra]) => {
    const s = await anonSession(), me = curPilot();
    await fsCommit(s, [wCreate(P.time('everyone', coll, me.id), Object.assign({ n: me.name, g: me.gid, t, d: today(), v: 16 }, extra))]);
    return { id: me.id, name: me.name };
  }, [timeColl, t, extra]);
}

async function main() {
  const br = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await get(MOCK + '/__reset');
  const SKY = BASE + '/sky-spangled/index.html', DD = BASE + '/dust-devil-mx/index.html', NAP = BASE + '/operation-bot-nap/index.html';
  const skyT = { pen: 0, pl: 'racer' }, ddT = { pl: 'bike' };

  // other players' devices: their times fill the boards
  const seeded = [];
  for (const [w, sky, dd] of [[['Golden', 'Falcon', ''], 61200, 71000], [['Zippy', 'Narwhal', '7'], 58800, null], [['Frosty', 'Walrus', '12'], null, 66400], [['Cosmic', 'Taco', ''], 70100, 80400]]) {
    const d = await device(br);
    if (sky) seeded.push(await claimIn(d.page, SKY, w, 't_canyon_regular_' + (w[1] === 'Narwhal' ? 'touch' : 'keys'), sky, skyT));
    if (dd) {
      if (sky) {   // same device, same pilot: post a Dust Devil time from Dust Devil itself
        await d.page.goto(DD); await d.page.waitForTimeout(1500);
        await d.page.evaluate(async t => { const s = await anonSession(), me = curPilot(); await fsCommit(s, [wCreate(P.time('everyone', 'dd_pine_regular_keys', me.id), { n: me.name, g: me.gid, t, pl: 'bike', d: today(), v: 10 })]); }, dd);
      } else seeded.push(await claimIn(d.page, DD, w, 'dd_pine_regular_keys', dd, ddT));
    }
    if (sky && w[1] !== 'Taco') {   // the same pilot posts an Operation Bot Nap time from that game
      await d.page.goto(NAP); await d.page.waitForTimeout(1200);
      await d.page.evaluate(async ([c, t]) => { const s = await anonSession(), me = curPilot(); await fsCommit(s, [wCreate(P.time('everyone', c, me.id), { n: me.name, g: me.gid, t, d: today(), v: 1 })]); },
        ['bn_m1_spy_' + (w[1] === 'Narwhal' ? 'touch' : 'keys'), sky - 10000]);
      if (w[1] === 'Falcon') await d.page.evaluate(async () => { const s = await anonSession(), me = curPilot(); for (const [c, t] of [['bn_m2_spy_keys', 70000], ['bn_m2_soldier_keys', 90000], ['bn_m4_spy_touch', 80000], ['bn_m5_special_keys', 95000]]) await fsCommit(s, [wCreate(P.time('everyone', c, me.id), { n: me.name, g: me.gid, t, d: today(), v: 3 })]); });
    }
    await d.ctx.close();
  }
  const stats = JSON.parse(await get(MOCK + '/__stats'));
  group = 'Setup';
  check('seed: 4 pilots claimed and 11 times posted through the real games', seeded.length === 4 && !stats.denied.length, stats.denied);

  /* ---------- 1. a new visitor (no pilot on this device) ---------- */
  group = 'No pilot on device';
  {
    const { ctx, page, log } = await device(br);
    await page.goto(BASE + '/'); await ready(page);
    check('page loads with no errors', !log.errors.length, log.errors);
    check('no welcome panel', await page.isHidden('#welcome'));
    const cards = await page.$$eval('#gameList > li', ls => ls.map(l => l.id));
    check('cards drawn from games.json, no coming-soon card with three games', JSON.stringify(cards) === JSON.stringify(['game-sky-spangled', 'game-dust-devil-mx', 'game-operation-bot-nap']), cards);
    const notes = await page.$$eval('.leaders .note', n => n.map(x => x.textContent));
    check('leader strips ask to play a round first', notes.length === 3 && notes.every(t => /Play one round/.test(t)), notes);
    check('no sign-up: zero accounts:signUp calls', signUps(log) === 0, signUps(log));
    check('no calls to Firebase at all', !log.requests.some(r => /9150/.test(r.url)), log.requests.filter(r => /9150/.test(r.url)).map(r => r.url));
    check('localStorage still empty', Object.keys(await storage(page)).length === 0, await storage(page));
    check('nothing loaded from other sites', !offsite(log).length, offsite(log).map(r => r.url));
    const beat = await page.$$eval('.leaders a.go', as => as.map(a => a.getAttribute('href')));
    check('"race this map" links open the game on that map', JSON.stringify(beat) === JSON.stringify(['/sky-spangled/?map=canyon', '/dust-devil-mx/?map=pine', '/operation-bot-nap/?map=toystore']), beat);
    await revealAll(page); await page.screenshot({ path: OUT + '/desktop-no-pilot.png', fullPage: true });
    await ctx.close();
  }

  /* ---------- 2. a device that already has a pilot (claimed in Sky Spangled) ---------- */
  group = 'Pilot on device';
  {
    const { ctx, page, log } = await device(br);
    const me = await claimIn(page, SKY, ['Speedy', 'Pickle', '44'], 't_canyon_regular_keys', 55000, skyT);   // the fastest Sky time
    const before = await storage(page), n0 = log.requests.length;
    await page.goto(BASE + '/'); await ready(page);
    const lpLog = { requests: log.requests.slice(n0) };
    const lp404 = (log.http4xx || []).filter(u => u.startsWith('404 ' + BASE + '/') && !/sky-spangled|dust-devil-mx|operation-bot-nap/.test(u));
    check('page loads with no errors and no missing files', !log.errors.length && !lp404.length, log.errors.concat(lp404));
    check('greets the pilot by name', (await page.textContent('#welcomeTitle')).includes('Welcome back, ' + me.name), await page.textContent('#welcomeTitle'));
    const sky = await page.$$eval('#game-sky-spangled .leaders li', ls => ls.map(l => l.querySelector('.nm').textContent + ' ' + l.querySelector('.tm').textContent.split(',')[0]));
    check('Sky top 3 in time order, keys and touch merged', JSON.stringify(sky) === JSON.stringify(['Speedy Pickle 44You! 0:55.0', 'Zippy Narwhal 7 0:58.8', 'Golden Falcon 1:01.2']), sky);
    check('own row marked "You!" and button says Defend your lead', (await page.$$('#game-sky-spangled li.me')).length === 1 && /Defend/.test(await page.textContent('#game-sky-spangled .leaders a.go')));
    const dd = await page.$$eval('#game-dust-devil-mx .leaders li .nm', ls => ls.map(l => l.textContent));
    check('Dust Devil top 3 from the shared Everyone board', JSON.stringify(dd) === JSON.stringify(['Frosty Walrus 12', 'Golden Falcon', 'Cosmic Taco']), dd);
    const nap = await page.$$eval('#game-operation-bot-nap .leaders li', ls => ls.map(l => l.querySelector('.nm').firstChild.textContent + ' | ' + l.querySelector('small').textContent + ' | ' + l.querySelector('.tm').firstChild.textContent));
    check('Bot Nap: the fastest agent on each mission with a time, named, at the hardest difficulty done', JSON.stringify(nap) === JSON.stringify(['Zippy Narwhal 7 | Toy Store · Spy | 0:48.8', 'Golden Falcon | Ice Cream Shop · Soldier | 1:30.0', 'Golden Falcon | Fire Station · Spy | 1:20.0', 'Golden Falcon | Library · Special Forces | 1:35.0']), nap);
    const napGo = await page.$eval('#game-operation-bot-nap .leaders a.go', a => [a.textContent, a.getAttribute('href')]);
    check('Bot Nap: Beat the leader names its mission and opens it', napGo[0] === 'Beat the leader on Toy Store' && napGo[1] === '/operation-bot-nap/?map=toystore', napGo);
    check('only Cosmic Taco left out of Sky top 3 (4 times, 3 shown)', sky.length === 3);
    check('reused the saved sign-in: zero sign-ups', signUps(lpLog) === 0, signUps(lpLog));
    check('read only: no database writes', writes(lpLog) === 0, lpLog.requests.filter(r => /commit/.test(r.url)).map(r => r.url));
    check('localStorage byte-identical after the visit', JSON.stringify(await storage(page)) === JSON.stringify(before));
    check('1 token refresh + 28 small board reads (4 for the race games, 24 for the missions), nothing else online', lpLog.requests.filter(r => /9150/.test(r.url)).length === 29, lpLog.requests.filter(r => /9150/.test(r.url)).map(r => r.url.replace(MOCK, '')));
    await revealAll(page); await page.screenshot({ path: OUT + '/desktop-pilot.png', fullPage: true });

    // a special board joined in the game shows as a chip (board created by the moderator in the mock)
    await ctx.close();
  }

  /* ---------- 3. Dust Devil-only rider, a special board, and a second pilot on the device ---------- */
  group = 'Rider from Dust Devil only';
  {
    const { ctx, page, log } = await device(br);
    await claimIn(page, DD, ['Lucky', 'Badger', '9'], 'dd_pine_regular_touch', 90000, ddT);
    // fake a special board in the save, the way the game stores it (id = 32 hex), to check the chips
    await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('dustdevilmx.online.v1')); o.pilots[0].boards = [{ id: 'a'.repeat(32), name: 'Family' }]; localStorage.setItem('dustdevilmx.online.v1', JSON.stringify(o)); });
    const before = await storage(page);
    await page.goto(BASE + '/'); await ready(page);
    check('greets the Dust Devil rider', (await page.textContent('#pilotName')) === 'Lucky Badger 9');
    const chips = await page.$$eval('#boards li', l => l.map(x => x.textContent));
    check('shows which boards they are on', JSON.stringify(chips) === JSON.stringify(['Everyone', 'Family']), chips);
    check('no errors, nothing written', !log.errors.length && JSON.stringify(await storage(page)) === JSON.stringify(before), log.errors);
    await ctx.close();
  }

  /* ---------- 4. hostile or broken saves ---------- */
  group = 'Hostile saves';
  {
    const bad = [
      ['skyspangled.online.v1', '{not json'],
      ['skyspangled.online.v1', JSON.stringify({ v: 2, auth: { uid: 'x', refresh: 'y' }, pilots: [{ id: '<img src=x onerror=alert(1)>', name: '<img src=x onerror=alert(1)>', gid: 'a' }] })],
      ['skyspangled.online.v1', JSON.stringify({ v: 2, pilots: new Array(100000).fill({ id: 'brave-eagle', name: 'Brave Eagle', gid: 'x' }) })],
      ['skyspangled.online.v1', JSON.stringify({ v: 2, pilots: [{ id: 'bob-smith', name: 'Bob Smith' }] })],
      ['dustdevilmx.online.v1', JSON.stringify({ v: 1, auth: { uid: 'a', refresh: 'b' }, pilots: [{ id: 'brave-eagle', name: 'Brave Eagle' }] })],
      ['dustdevilmx.online.v1', JSON.stringify({ __proto__: { polluted: 1 }, v: 2, pilots: 'nope', auth: 7 })],
      ['skyspangled.v1', JSON.stringify({ cur: '<b>hi</b>' })],
      ['dustdevilmx.online.v1', '[]'], ['skyspangled.online.v1', 'null'], ['skyspangled.online.v1', '12345']
    ];
    let allOk = true; const why = [];
    for (const [k, v] of bad) {
      const { ctx, page, log } = await device(br);
      await page.goto(BASE + '/manifest.webmanifest');
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [k, v]);
      await page.goto(BASE + '/'); await ready(page);
      const shown = await page.isVisible('#welcome'), imgs = await page.$$eval('#welcome img, .leaders img', x => x.length);
      if (log.errors.length || shown || imgs || signUps(log)) { allOk = false; why.push({ k, v: v.slice(0, 60), errors: log.errors, shown }); }
      await ctx.close();
    }
    check('10 malformed saves: no errors, no greeting, no HTML injected, no sign-up', allOk, why);
    // a sign-in Firebase refuses: strips fall back to "play a race", still no sign-up
    const { ctx, page, log } = await device(br);
    await page.goto(BASE + '/manifest.webmanifest');
    await page.evaluate(() => localStorage.setItem('skyspangled.online.v1', JSON.stringify({ v: 2, auth: { uid: 'gone', refresh: 'ref_gone' }, pilots: [] })));
    await page.route('**/securetoken.googleapis.com/**', r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":{"message":"INVALID_REFRESH_TOKEN"}}' }));
    await page.goto(BASE + '/'); await ready(page);
    const notes = await page.$$eval('.leaders .note', n => n.map(x => x.textContent));
    check('refused sign-in: "play a race first", no sign-up, save untouched', notes.every(t => /Play one round/.test(t)) && !signUps(log)
      && (await storage(page))['skyspangled.online.v1'].includes('ref_gone'), notes);
    await page.unroute('**/securetoken.googleapis.com/**');
    await page.route('**/127.0.0.1:9150/**', r => r.abort());
    await page.reload(); await ready(page);
    const notes2 = await page.$$eval('.leaders .note', n => n.map(x => x.textContent));
    check('network down: friendly "couldn\'t load", cards still work', notes2.every(t => /couldn't load/.test(t)) && (await page.$$('.go.play')).length === 3, notes2);
    await ctx.close();
  }

  /* ---------- 5. sharing ---------- */
  group = 'Share';
  {
    // desktop, no share sheet: Text a friend copies the message, Copy link copies the link
    const { ctx, page, log } = await device(br, { permissions: ['clipboard-read', 'clipboard-write'] });
    await page.goto(BASE + '/'); await ready(page);
    const hasShare = await page.evaluate('!!navigator.share');
    await page.click('#textBtn'); await page.waitForTimeout(300);
    const clip1 = await page.evaluate('navigator.clipboard.readText()');
    check('desktop: Text a friend ' + (hasShare ? 'opens the share sheet' : 'copies the message (no share sheet here)'),
      hasShare || (/Launch Pad/.test(clip1) && clip1.includes('https://dirtmxflight.github.io/') && /copied/i.test(await page.textContent('#shareStatus'))), clip1);
    await page.click('#copyBtn'); await page.waitForTimeout(300);
    check('desktop: Copy link copies the link', (await page.evaluate('navigator.clipboard.readText()')) === 'https://dirtmxflight.github.io/' && /Link copied/.test(await page.textContent('#shareStatus')));
    check('no errors', !log.errors.length, log.errors);
    await ctx.close();
  }
  {
    // phone with a share sheet: navigator.share gets the title, a short message and the link
    const { ctx, page, log } = await device(br, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    await page.addInitScript(() => { window.__shared = []; navigator.share = d => { window.__shared.push(d); return Promise.resolve(); }; });
    await page.goto(BASE + '/'); await ready(page);
    await page.tap('#textBtn'); await page.waitForTimeout(300);
    const sh = await page.evaluate('window.__shared');
    check('phone: Text a friend opens the share sheet with the link', sh.length === 1 && sh[0].url === 'https://dirtmxflight.github.io/' && sh[0].title === 'Launch Pad' && sh[0].text.length < 140, sh);
    check('phone: message is short and fun', /Race me on Launch Pad!/.test(sh[0] && sh[0].text), sh[0]);
    await ctx.close();
  }
  {
    // phone with no share sheet: the button is an sms: link carrying the message and the link
    const { ctx, page } = await device(br, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.addInitScript(() => { try { delete Navigator.prototype.share; } catch (_) {} navigator.share = undefined; });
    await page.goto(BASE + '/'); await ready(page);
    const href = await page.getAttribute('#textBtn', 'href');
    check('phone without share sheet: sms: link with the message and link', /^sms:\?&body=/.test(href) && decodeURIComponent(href).includes('https://dirtmxflight.github.io/'), href);
    await ctx.close();
  }

  /* ---------- 6. link preview tags ---------- */
  group = 'Preview tags';
  {
    const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
    const meta = {}; for (const m of html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)) meta[m[1]] = m[2];
    const need = ['og:type', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'];
    check('all Open Graph and Twitter card tags present', need.every(k => meta[k]), need.filter(k => !meta[k]));
    check('og:image is an absolute https link on the site', /^https:\/\/dirtmxflight\.github\.io\/img\/preview\.jpg$/.test(meta['og:image']) && meta['twitter:image'] === meta['og:image']);
    check('twitter:card is summary_large_image', meta['twitter:card'] === 'summary_large_image');
    const top = (fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8').match(/^## (v\d+)/m) || [])[1], js = fs.readFileSync(path.join(SITE, 'launchpad.js'), 'utf8');
    check('the version matches in the changelog, the page and the script', js.includes("LP_VERSION = '" + top + "'") && html.includes('>Launch Pad ' + top + '<'), top);
    const names = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'games.json'), 'utf8')).games.map(g => g.name), priv = html.match(/<p id="privacy">([^<]*)</)[1];
    check('the privacy note names no single game, and every game is in the page itself', !names.some(n => priv.includes(n)) && names.every(n => html.includes('<h3>' + n + '</h3>')), priv);
    check('title <= 60 chars, description <= 160 chars', meta['og:title'].length <= 60 && meta['og:description'].length <= 160);
    const { ctx, page } = await device(br);
    await page.goto(BASE + '/img/preview.jpg');
    const dim = await page.evaluate('[document.images[0].naturalWidth, document.images[0].naturalHeight]');
    const kb = fs.statSync(path.join(SITE, 'img/preview.jpg')).size / 1024;
    check('preview image is 1200x630 and under 300 KB (' + kb.toFixed(0) + ' KB)', dim[0] === 1200 && dim[1] === 630 && kb < 300, dim);
    await ctx.close();
  }

  /* ---------- 7. phones and tablets, both orientations ---------- */
  group = 'Layout';
  {
    // the same sizes the games test with (Sky's t_phone/t_tablet), CSS pixels, portrait
    const SIZES = [
      ['iPhone SE', 375, 667, 2], ['iPhone 12 mini', 360, 780, 3], ['iPhone 14', 390, 844, 3], ['iPhone 15 Pro Max', 430, 932, 3],
      ['iPhone in Claude app', 390, 600, 3], ['Pixel 7', 412, 915, 2.6], ['Galaxy S8', 360, 740, 3], ['Galaxy S23 Ultra', 384, 824, 3.75],
      ['Galaxy Z Fold (folded)', 344, 882, 3], ['Moto G', 360, 800, 2],
      ['iPad mini', 744, 1133, 2], ['iPad Pro 12.9', 1024, 1366, 2], ['Galaxy Tab S8', 800, 1280, 2], ['Fire HD 10', 800, 1280, 1.5]];
    const fails = [];
    for (const [name, w, h, dpr] of SIZES) for (const land of [false, true]) {
      const vw = land ? h : w, vh = land ? w : h;
      const { ctx, page, log } = await device(br, { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: dpr });
      await page.goto(BASE + '/'); await ready(page); await revealAll(page);
      const r = await page.evaluate(() => {
        const W = document.documentElement.clientWidth, out = { sideways: document.documentElement.scrollWidth > W, small: [], off: [] };
        for (const e of document.querySelectorAll('a,button')) {
          const b = e.getBoundingClientRect(); if (!b.width || getComputedStyle(e).visibility === 'hidden') continue;
          if (e.classList.contains('skip')) continue;   // shown only on keyboard focus
          if (b.height < 44 || b.width < 44) out.small.push((e.id || e.className || e.textContent).slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
          if (b.right > W + 0.5 || b.left < -0.5) out.off.push(e.textContent.trim().slice(0, 30));
        }
        for (const e of document.querySelectorAll('h1,h2,h3,h4,p,li,img')) { const b = e.getBoundingClientRect(); if (b.width && (b.right > W + 0.5 || b.left < -0.5)) out.off.push(e.tagName + ':' + e.textContent.trim().slice(0, 30)); }
        return out;
      });
      const tag = name + (land ? ' landscape' : ' portrait') + ' ' + vw + 'x' + vh;
      if (r.sideways || r.small.length || r.off.length || log.errors.length) fails.push({ tag, r, errors: log.errors });
      if (['iPhone 14', 'iPad mini', 'iPhone in Claude app'].includes(name)) await page.screenshot({ path: OUT + '/layout-' + name.replace(/ /g, '_') + (land ? '-land' : '-port') + '.png' });
      await ctx.close();
    }
    const phones = SIZES.length - 4;
    check(phones + ' phones + 4 tablets x 2 orientations (' + SIZES.length * 2 + ' layouts): no sideways scroll, nothing off screen, taps >= 44 px', !fails.length, fails);
    // safe-area insets are in the CSS for the hero, sides and footer
    const css = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
    check('safe-area insets used (top, left, right, bottom) and viewport-fit=cover', ['safe-area-inset-top', 'safe-area-inset-left', 'safe-area-inset-right', 'safe-area-inset-bottom'].every(k => css.includes(k)) && css.includes('viewport-fit=cover'));
  }

  /* ---------- 8. reduce motion ---------- */
  group = 'Motion';
  {
    const { ctx, page } = await device(br, { reducedMotion: 'reduce' });
    await page.goto(BASE + '/'); await ready(page);
    const running = await page.evaluate("document.getAnimations().filter(a => a.playState === 'running').length");
    const hidden = await page.$$eval('.reveal', ns => ns.filter(n => getComputedStyle(n).opacity !== '1').length);
    const stars = await page.$$eval('#sky i', s => s.length);
    check('reduce-motion: no running animations, everything visible, no twinkling stars', running === 0 && hidden === 0 && stars === 0, { running, hidden, stars });
    await ctx.close();
    const d = await device(br);
    await d.page.goto(BASE + '/'); await ready(d.page);
    check('normal motion: animations run', (await d.page.evaluate("document.getAnimations().length")) > 3);
    await d.ctx.close();
  }

  /* ---------- 9. accessibility (axe-core) and keyboard ---------- */
  group = 'Accessibility';
  {
    const axe = require.resolve('axe-core/axe.min.js', { paths: [__dirname, process.cwd(), '/home/user/tools'] });
    for (const [label, opts, words] of [['desktop', {}, ['Shiny', 'Otter', '3']], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ['Noble', 'Moose', '5']]]) {
      const { ctx, page } = await device(br, opts);
      // with a pilot, so the welcome panel and leader rows are checked too
      await claimIn(page, SKY, words, 't_canyon_regular_keys', 99000, skyT);
      await page.goto(BASE + '/'); await ready(page); await revealAll(page);
      await page.addScriptTag({ path: axe });
      const res = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } }));
      const v = res.violations.map(x => x.id + ' (' + x.nodes.length + '): ' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', '));
      check('axe-core WCAG 2.1 AA + best practice, ' + label + ': ' + res.passes.length + ' rules pass, ' + res.violations.length + ' violations', !res.violations.length, v);
      await ctx.close();
    }
    const { ctx, page } = await device(br);
    await page.goto(BASE + '/'); await ready(page);
    const stops = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => { const e = document.activeElement; if (e === document.body) return null; const cs = getComputedStyle(e); return { t: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; }));
    }
    stops.splice(0, stops.length, ...stops.filter(Boolean));   // past the last link focus leaves the page (body): not a stop
    check('keyboard: Tab reaches skip link, buttons and cards, each with a visible focus ring', stops[0].t === 'Skip to the games' && stops.every(s => s.ring) && stops.some(s => /Play now: Sky Spangled/.test(s.t)), stops);
    const heads = await page.$$eval('h1,h2,h3,h4', h => h.map(x => x.tagName));
    check('one h1, real heading order', heads.filter(h => h === 'H1').length === 1 && heads[0] !== 'H3', heads);
    const alts = await page.$$eval('.shot img', i => i.map(x => x.alt));
    check('every game picture has alt text', alts.length === 3 && alts.every(a => a.length > 20), alts);
    await ctx.close();
  }

  /* ---------- 10. weight and speed ---------- */
  group = 'Weight';
  {
    const { ctx, page, log } = await device(br, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const sizes = new Map();
    page.on('response', async r => { try { if (r.url().startsWith(BASE)) sizes.set(r.url(), (await r.body()).length); } catch (_) {} });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    // "Fast 4G"-like: 9 Mbps down, 150 ms latency
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
    const t0 = Date.now();
    await page.goto(BASE + '/', { waitUntil: 'load' });
    const loadMs = Date.now() - t0;
    await ready(page); await page.waitForTimeout(500);
    const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0], p = performance.getEntriesByName('first-contentful-paint')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), fcp: p ? Math.round(p.startTime) : null }; });
    const total = [...sizes.values()].reduce((a, b) => a + b, 0);
    const list = [...sizes.entries()].map(([u, b]) => u.replace(BASE, '') + ' ' + (b / 1024).toFixed(1) + ' KB');
    fs.writeFileSync(OUT + '/weight.txt', list.join('\n') + '\nTOTAL ' + (total / 1024).toFixed(0) + ' KB, load ' + loadMs + ' ms, DCL ' + nav.dcl + ' ms, FCP ' + nav.fcp + ' ms (fast 4G)\n');
    check('first load under 400 KB on a phone (' + (total / 1024).toFixed(0) + ' KB, ' + sizes.size + ' files)', total < 400 * 1024, list);
    check('loads in under 2.5 s on fast 4G (load ' + loadMs + ' ms, first paint ' + nav.fcp + ' ms)', loadMs < 2500, nav);
    check('pictures served as WebP where supported', [...sizes.keys()].some(u => /\.webp$/.test(u)) && ![...sizes.keys()].some(u => /img\/(sky|dust|operation).*\.jpg$/.test(u)));
    check('no third-party requests, no errors', !offsite(log).length && !log.errors.length, offsite(log).map(r => r.url).concat(log.errors));
    await ctx.close();
  }

  /* ---------- 11. adding a game is one entry (fake fourth game, then put it back) ---------- */
  group = 'Add a game';
  {
    const file = path.join(SITE, 'games.json'), orig = fs.readFileSync(file, 'utf8'), j = JSON.parse(orig);
    fs.copyFileSync(path.join(SITE, 'img/sky-spangled.jpg'), path.join(SITE, 'img/test-kart.jpg'));
    j.games.push({ id: 'test-kart', name: 'Test Kart', tagline: 'A fake fourth game for the test.', link: '/test-kart/', picture: 'img/test-kart.jpg',
      pictureAlt: 'A test picture of a go-kart race for checking the card layout.', colors: { accent: '#3a78e0', dark: '#10243f', glow: '#f2c230' }, status: 'live', verb: 'Drive',
      saveId: 'testkart', leaders: { title: 'Top drivers', score: 'points', mapId: 'one', mapName: 'Map One', speed: 'Easy', collections: ['zz_m1_l1_keys', 'zz_m1_l1_touch'] } });
    try {
      fs.writeFileSync(file, JSON.stringify(j, null, 2));
      const { ctx, page, log } = await device(br);
      await page.goto(BASE + '/'); await ready(page);
      const cards = await page.$$eval('#gameList > li', ls => ls.map(l => l.id));
      check('fourth game drawn from games.json alone', JSON.stringify(cards) === JSON.stringify(['game-sky-spangled', 'game-dust-devil-mx', 'game-operation-bot-nap', 'game-test-kart']), cards);
      check('its Play button, picture and colors work', (await page.getAttribute('#game-test-kart .go.play', 'href')) === '/test-kart/'
        && (await page.$eval('#game-test-kart img', i => i.complete && i.naturalWidth > 0))
        && (await page.$eval('#game-test-kart', e => e.style.getPropertyValue('--g-accent'))) === '#3a78e0');
      check('share message names the new game', /Drive Test Kart/i.test(await page.evaluate('shareText(LP.device, LP.games)')));
      check('no errors', !log.errors.length, log.errors);
      await revealAll(page); await page.screenshot({ path: OUT + '/desktop-three-games.png', fullPage: true });
      await ctx.close();

      // a player who has only ever played the new game, and a leaderboard where the most points win
      const d = await device(br), me = await claimIn(d.page, SKY, ['Lucky', 'Otter', '9'], 't_canyon_regular_keys', 99000, skyT);
      await d.page.goto(BASE + '/tests-empty.txt').catch(() => {});
      await d.page.evaluate(() => { localStorage.setItem('testkart.online.v1', localStorage.getItem('skyspangled.online.v1')); localStorage.removeItem('skyspangled.online.v1'); localStorage.removeItem('skyspangled.v1'); });
      const row = (n, points) => ({ document: { name: 'x/' + n.toLowerCase().replace(/ /g, '-'), fields: { n: { stringValue: n }, t: { integerValue: String(3600000 - points) } } } });
      let empty = false;
      await d.page.route(/:runQuery/, r => { const c = JSON.parse(r.request().postData() || '{}'), id = c.structuredQuery && c.structuredQuery.from[0].collectionId;
        return /^zz_/.test(id) ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(empty ? [{}] : /keys$/.test(id) ? [row('Golden Falcon', 12500), row('Lucky Otter 9', 900)] : [row('Zippy Narwhal 7', 13001)]) }) : r.continue(); });
      await d.page.goto(BASE + '/'); await ready(d.page);
      check('says hi to someone who has only played the new game', (await d.page.isVisible('#welcome')) && (await d.page.textContent('#pilotName')) === me.name);
      const top = await d.page.$$eval('#game-test-kart .leaders li', ls => ls.map(l => l.querySelector('.nm').firstChild.data + ' ' + l.querySelector('.tm').firstChild.data));
      check('most points on top, shown as points', JSON.stringify(top) === JSON.stringify(['Zippy Narwhal 7 13,001', 'Golden Falcon 12,500', 'Lucky Otter 9 900']), top);
      check('the other games still show times', /\d:\d\d\.\d/.test(await d.page.textContent('#game-sky-spangled .leaders')));
      empty = true; await d.page.reload(); await ready(d.page);
      const box = await d.page.textContent('#game-test-kart .leaders');
      check('an empty points board talks about scores', /No scores on Map One yet/.test(box) && /Set the first score/.test(box), box);
      await d.ctx.close();
    } finally {
      fs.writeFileSync(file, orig); fs.unlinkSync(path.join(SITE, 'img/test-kart.jpg'));
    }
    check('fake game removed again (games.json restored)', fs.readFileSync(file, 'utf8') === orig);
  }

  await br.close();
  fs.writeFileSync(OUT + '/report.json', JSON.stringify(results, null, 2));
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
  process.exit(failed.length ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(2); });
