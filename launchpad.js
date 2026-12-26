/* ======================================================================
   Launch Pad: the dirtMXflight game picker.
   ----------------------------------------------------------------------
   - Draws one card per game from games.json (adding a game = one entry
     there plus one picture; see ADDING-A-GAME.md).
   - Greets a returning player by reading the pilot the games already
     saved in this browser. Every page under dirtmxflight.github.io shares
     localStorage, so the games' saves are visible here.
   - Shows each game's live Top 3 from the public Everyone board.

   Read-only by design. This page never writes localStorage, never signs
   anyone up, and never writes to the database. It reuses a game's saved
   device sign-in (refresh token) only to read the Everyone board, keeps
   the short-lived access token in memory, and throws it away with the
   tab. With no saved sign-in, the leader strips ask the visitor to play a
   race first, so a visit never creates an anonymous account.

   Firebase is reached over its plain REST interface (no SDK), using the
   same online-config.js values as the games (window.SKY_ONLINE).
   ====================================================================== */
'use strict';

const LP_VERSION = 'v6';   // keep in step with #ver in index.html and the top of CHANGELOG.md (tested)
const SITE_URL = 'https://dirtmxflight.github.io/';
const PUBLIC_BOARD = 'everyone';
const $ = id => document.getElementById(id);

/* ---------- the games' saved data on this address (read only) ----------
   Online saves hold the device sign-in and the pilots; game saves hold which
   pilot was playing last ("cur"). Launch Pad only ever calls getItem. */
const ONLINE_SAVES = ['skyspangled.online.v1', 'dustdevilmx.online.v1', 'operationbotnap.online.v1'];
const GAME_SAVES = ['skyspangled.v1', 'dustdevilmx.v1', 'operationbotnap.v0'];
// Newer games (made from arcade-online's starter template) name their saves in games.json: "saveId": "turbokart"
const SAVE_ID = /^[a-z0-9]{2,30}$/;

/* Pilot names are built only from these word lists. Copied exactly from
   online_core.js 1.1 (github.com/dirtMXflight/arcade-online); here they are
   used only to check that a name read from storage or the board is a real
   pilot name before it is shown. */
const NAME_TITLES = ['Captain', 'Major', 'Ace', 'Commander', 'Sky', 'Turbo', 'Super', 'Mega', 'Rocket', 'Admiral', 'Chief', 'Wing'];
const NAME_ADJ = ['Thunder', 'Lightning', 'Blazing', 'Cosmic', 'Golden', 'Silver', 'Stormy', 'Speedy', 'Lucky', 'Mighty', 'Rapid', 'Jolly', 'Brave',
  'Sneaky', 'Fuzzy', 'Daring', 'Zippy', 'Starry', 'Sunny', 'Frosty', 'Bouncy', 'Rusty', 'Shiny', 'Wild', 'Atomic', 'Electric', 'Giant', 'Tiny',
  'Crimson', 'Cobalt', 'Spicy', 'Happy', 'Noble', 'Swift', 'Clever', 'Loud', 'Turbo', 'Neon', 'Comet', 'Patriot'];
const NAME_NOUN = ['Eagle', 'Falcon', 'Hawk', 'Pickle', 'Taco', 'Bison', 'Mustang', 'Comet', 'Rocket', 'Panda', 'Badger', 'Otter', 'Moose',
  'Tornado', 'Meteor', 'Biscuit', 'Waffle', 'Pretzel', 'Cactus', 'Walrus', 'Narwhal', 'Yeti', 'Dragon', 'Wizard', 'Pilot', 'Jet', 'Glider',
  'Thunderbird', 'Raccoon', 'Armadillo', 'Pancake', 'Nugget', 'Sparrow', 'Condor', 'Lobster', 'Penguin', 'Gator', 'Coyote', 'Beaver', 'Banjo'];
const NAME_RE = new RegExp('^((' + NAME_TITLES.join('|') + ') )?(' + NAME_ADJ.join('|') + ') (' + NAME_NOUN.join('|') + ')( ([2-9]|[1-9][0-9]))?$');
const nameOk = n => typeof n === 'string' && n.length <= 40 && NAME_RE.test(n);
const pilotId = name => name.toLowerCase().replace(/ /g, '-');

/* Another page's save is untrusted input: cap sizes first, then keep only
   well-formed values (the same checks as olReadOther in online_core.js). */
function readJson(key) {
  try { const o = JSON.parse(localStorage.getItem(key) || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; }
  catch (_) { return null; }
}
function readOnlineSave(key) {
  const out = { auth: null, pilots: [] }, o = readJson(key);
  if (!o || !(typeof o.v === 'number' && o.v >= 2)) return out;
  const a = o.auth;
  if (a && typeof a === 'object' && typeof a.uid === 'string' && typeof a.refresh === 'string'
    && a.uid.length > 0 && a.uid.length <= 128 && a.refresh.length > 0 && a.refresh.length <= 4096) out.auth = { uid: a.uid, refresh: a.refresh };
  for (const p of Array.isArray(o.pilots) ? o.pilots.slice(0, 50) : []) {
    if (!p || typeof p !== 'object' || !nameOk(p.name) || p.id !== pilotId(p.name) || p.lost === true) continue;
    if (typeof p.gid !== 'string' || !/^[A-Za-z0-9]{16}$/.test(p.gid)) continue;   // same check as the games
    const boards = (Array.isArray(p.boards) ? p.boards.slice(0, 50) : [])
      .filter(b => b && typeof b.id === 'string' && /^[0-9a-f]{32}$/.test(b.id))
      .map(b => ({ id: b.id, name: String(typeof b.name === 'string' && b.name.trim() ? b.name : 'Special board').slice(0, 40) })).slice(0, 8);
    out.pilots.push({ id: p.id, name: p.name, boards });
  }
  return out;
}
/* Everything this device knows: the first usable sign-in, every pilot (boards
   merged across games), and which pilot played last. */
function readDevice(saveIds = []) {
  const saves = ONLINE_SAVES.concat(saveIds.map(id => id + '.online.v1')).map(readOnlineSave), pilots = new Map();
  for (const s of saves) for (const p of s.pilots) {
    const have = pilots.get(p.id);
    if (!have) pilots.set(p.id, { id: p.id, name: p.name, boards: p.boards.slice() });
    else for (const b of p.boards) if (!have.boards.some(x => x.id === b.id)) have.boards.push(b);
  }
  let cur = null;
  for (const key of GAME_SAVES.concat(saveIds.map(id => id + '.v1'))) {
    const g = readJson(key), n = g && typeof g.cur === 'string' ? g.cur : '';
    if (nameOk(n) && pilots.has(pilotId(n))) { cur = pilots.get(pilotId(n)); break; }
  }
  if (!cur && pilots.size) cur = pilots.values().next().value;
  const withAuth = saves.find(s => s.auth);
  return { auth: withAuth ? withAuth.auth : null, pilots: [...pilots.values()], cur };
}

/* ---------- games.json ---------- */
const HEX = /^#[0-9a-fA-F]{6}$/;
const SAFE_PATH = /^(\/[A-Za-z0-9._~\/-]*|https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~\/-]*)$/;   // site paths or plain https links only
const SAFE_IMG = /^img\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/;
/* Check one entry; anything malformed is skipped (with a console note) rather than drawn. */
function cleanGame(g) {
  if (!g || typeof g !== 'object') return null;
  const str = (v, max) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;
  const out = {
    id: typeof g.id === 'string' && /^[a-z0-9-]{1,40}$/.test(g.id) ? g.id : null,
    name: str(g.name, 40), tagline: str(g.tagline, 160) || '', status: g.status === 'live' ? 'live' : g.status === 'coming-soon' ? 'coming-soon' : null,
    link: typeof g.link === 'string' && SAFE_PATH.test(g.link) ? g.link : null,
    picture: typeof g.picture === 'string' && SAFE_IMG.test(g.picture) ? g.picture : null,
    pictureWebp: typeof g.pictureWebp === 'string' && SAFE_IMG.test(g.pictureWebp) ? g.pictureWebp : null,
    pictureAlt: str(g.pictureAlt, 200) || '',
    verb: str(g.verb, 12) || 'Play',
    saveId: typeof g.saveId === 'string' && SAVE_ID.test(g.saveId) ? g.saveId : null,
    colors: {}, leaders: null
  };
  if (!out.id || !out.name || !out.status) return null;
  if (out.status === 'live' && !out.link) return null;
  const c = g.colors && typeof g.colors === 'object' ? g.colors : {};
  for (const k of ['accent', 'dark', 'glow']) if (typeof c[k] === 'string' && HEX.test(c[k])) out.colors[k] = c[k];
  const L = g.leaders;
  if (L && typeof L === 'object' && Array.isArray(L.boards)) {            // one leader for each map, from any speed
    const boards = L.boards.slice(0, 36).map(b => b && typeof b === 'object' && MAP_ID.test(b.mapId) && Array.isArray(b.collections) ? { mapId: b.mapId, mapName: str(b.mapName, 40) || '', speed: str(b.speed, 20) || '', collections: cleanColls(b.collections) } : null).filter(b => b && b.collections.length);
    if (boards.length) out.leaders = { title: str(L.title, 30) || 'Top pilots', mapId: boards[0].mapId, mapName: '', speed: '', collections: [], boards };
  } else if (L && typeof L === 'object' && Array.isArray(L.collections)) {
    const colls = cleanColls(L.collections);
    if (colls.length) out.leaders = {
      title: str(L.title, 30) || 'Top pilots', mapId: typeof L.mapId === 'string' && /^[a-z0-9-]{1,30}$/.test(L.mapId) ? L.mapId : '',
      mapName: str(L.mapName, 40) || '', speed: str(L.speed, 20) || '', collections: colls
    };
  }
  if (out.leaders) out.leaders.points = L.score === 'points';
  return out;
}
const MAP_ID = /^[a-z0-9-]{1,30}$/;
const cleanColls = l => l.filter(x => typeof x === 'string' && /^[a-z0-9_]{1,60}$/.test(x)).slice(0, 4);
async function loadGames() {
  const r = await fetch('games.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('games.json ' + r.status);
  const j = await r.json(), list = Array.isArray(j && j.games) ? j.games : [];
  const out = [];
  for (const g of list.slice(0, 24)) {
    const c = cleanGame(g);
    if (c && !out.some(x => x.id === c.id)) out.push(c); else console.warn('Launch Pad: skipped a games.json entry', g && g.id);
  }
  return out;
}

/* ---------- colors: pick white or navy text, whichever reads better on the accent ---------- */
function lum(hex) {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const textOn = bg => contrast(bg, '#ffffff') >= contrast(bg, '#0a1530') ? '#ffffff' : '#0a1530';

/* ---------- small DOM helper (text only: nothing from data is ever parsed as HTML) ---------- */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'text') e.textContent = attrs[k];
    else if (k === 'style') for (const s in attrs.style) e.style.setProperty(s, attrs.style[s]);
    else e.setAttribute(k, attrs[k]);
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
const ICON = {
  play: 'M8 5v14l11-7z',
  flag: 'M5 3h2v18H5zM8 4h11l-2.5 4L19 12H8z',
  keys: 'M3 7h18v10H3zm2 2v2h2V9zm3 0v2h2V9zm3 0v2h2V9zm3 0v2h2V9zm3 0v2h2V9zM7 13v2h10v-2z',
  touch: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5z'
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  p.setAttribute('fill', 'currentColor'); p.setAttribute('d', ICON[name]); s.append(p);
  return s;
}

/* ---------- cards ---------- */
const beatLink = (g, map = g.leaders && g.leaders.mapId) => g.link + (map ? '?map=' + encodeURIComponent(map) : '');
function gameCard(g) {
  const style = {};
  if (g.colors.accent) { style['--g-accent'] = g.colors.accent; style['--btn-text'] = textOn(g.colors.accent); }
  if (g.colors.dark) style['--g-dark'] = g.colors.dark;
  if (g.colors.glow) style['--g-glow'] = g.colors.glow;
  const live = g.status === 'live';
  const pic = g.picture ? el('picture', null,
    g.pictureWebp ? el('source', { srcset: g.pictureWebp, type: 'image/webp' }) : null,
    el('img', { src: g.picture, alt: g.pictureAlt, width: '800', height: '450', loading: 'lazy', decoding: 'async' })) : null;
  const shot = el('div', { class: 'shot' }, pic, el('span', { class: 'badge' + (live ? ' live' : ''), text: live ? 'Live' : 'Coming soon' }));
  const body = el('div', { class: 'gbody' },
    el('h3', { text: g.name }),
    g.tagline ? el('p', { class: 'tag', text: g.tagline }) : null);
  if (live) {
    const play = el('a', { class: 'go play', href: g.link, 'aria-label': 'Play now: ' + g.name }, icon('play'), document.createTextNode('Play now'));
    body.append(play);
    if (g.leaders) body.append(leaderBox(g));
  }
  return el('li', { class: 'game reveal' + (live ? '' : ' soon'), id: 'game-' + g.id, style }, shot, body);
}
function soonCard() {
  return el('li', { class: 'game soon reveal', id: 'game-coming-soon' },
    el('div', { class: 'shot', 'aria-hidden': 'true' }, el('span', { text: '?' })),
    el('div', { class: 'gbody' },
      el('h3', { text: 'New game coming soon' }),
      el('p', { class: 'tag', text: 'The crew is building the next one right now. Check back soon!' })));
}

/* ---------- top pilots strip ---------- */
function leaderBox(g) {
  const L = g.leaders, where = L.boards ? (L.points ? 'Best' : 'Fastest') + ' on each map' : [L.mapName, L.speed].filter(Boolean).join(' · ');
  const box = el('div', { class: 'leaders', 'aria-live': 'polite', 'aria-busy': 'true' },
    el('h4', null, document.createTextNode(L.title), where ? el('small', { text: 'Everyone board · ' + where }) : null),
    el('ol', { 'aria-label': L.title + ' loading' }, el('li', { class: 'skel' }), el('li', { class: 'skel' }), el('li', { class: 'skel' })));
  box.dataset.game = g.id;
  return box;
}
const fmtTime = ms => { const s = ms / 1000, m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
/* Points games store a score upside down, as 3600000 minus the points, so the best is always the smallest number
   (see src/online.js in any template game). Here is the only place Launch Pad turns it back. */
const fmtScore = (L, t) => L.points ? (36e5 - t).toLocaleString('en-US') : fmtTime(t);
function showLeaders(g, state, rows, me) {
  const box = document.querySelector('.leaders[data-game="' + g.id + '"]'); if (!box) return;
  const L = g.leaders, thing = L.points ? 'score' : 'time', ol = box.querySelector('ol'), place = L.mapName || g.name;
  box.querySelectorAll('.note,.go').forEach(n => n.remove());
  ol.replaceChildren();
  ol.setAttribute('aria-label', L.title + (L.mapName ? ' on ' + L.mapName : ''));
  let note = '', map = L.mapId, btn = 'Beat the leader', btnLabel = 'Beat the leader on ' + place + ' in ' + g.name;
  if (state === 'ok' && rows.length) {
    rows.forEach((r, i) => {
      const mine = me && r.id === me.id;
      ol.append(el('li', { class: mine ? 'me' : '' },
        el('span', { class: 'rk', text: r.board ? '\u2605' : String(i + 1) }),
        el('span', { class: 'nm' }, document.createTextNode(r.n), mine ? el('em', { text: 'You!' }) : null, r.board ? el('small', { text: [r.board.mapName, r.board.speed].filter(Boolean).join(' · ') }) : null),
        el('span', { class: 'tm' }, document.createTextNode(fmtScore(L, r.t)), el('span', { class: 'sr', text: (L.points ? ' points' : '') + (r.ctl === 'touch' ? ', touch' : ', keyboard') }))));
    });
    if (L.boards) {                                                       // the button goes to a time someone else holds, then to a map nobody has done
      const rival = rows.find(r => !me || r.id !== me.id), open = L.boards.find(b => !rows.some(r => r.board.mapId === b.mapId)), to = rival ? rival.board : open || rows[0].board, on = ' on ' + to.mapName;
      map = to.mapId; btn = (rival ? 'Beat the leader' : open ? 'Set the first ' + thing : 'Defend your lead') + on; btnLabel = btn + ' in ' + g.name;
    } else if (me && rows[0].id === me.id) { btn = 'Defend your lead'; btnLabel = 'Defend your lead on ' + place + ' in ' + g.name; }
  } else {
    ol.hidden = true;
    note = state === 'ok' ? 'No ' + thing + 's' + (L.boards ? '' : ' on ' + place) + ' yet. Set the first one!'
      : state === 'locked' ? 'Play one round online on this device and the live ' + (L.boards ? 'leaders' : 'top 3') + ' show up here.'
      : 'The leaders couldn\'t load right now. The game still works!';
    if (state === 'ok') { btn = 'Set the first ' + thing; btnLabel = btn + ' on ' + place + ' in ' + g.name; }
    else if (state === 'locked') { btn = g.verb + ' ' + (L.boards ? L.boards[0].mapName : place); btnLabel = btn + ' in ' + g.name; }
  }
  if (!ol.hidden && !ol.children.length) ol.hidden = true;
  if (state === 'ok' && rows.length) ol.hidden = false;
  if (note) box.append(el('p', { class: 'note', text: note }));
  box.append(el('a', { class: 'go ghost', href: beatLink(g, map), 'aria-label': btnLabel }, icon('flag'), document.createTextNode(btn)));
  box.setAttribute('aria-busy', 'false');
}

/* ---------- Firebase REST, read only ---------- */
const CFG = window.SKY_ONLINE && typeof window.SKY_ONLINE === 'object' ? window.SKY_ONLINE : null;
const cfgVal = v => typeof v === 'string' && v.trim() !== '' && !/^PASTE/i.test(v.trim());
const onlineOn = () => !!(CFG && cfgVal(CFG.apiKey) && cfgVal(CFG.projectId));
const EMU = CFG && CFG.emulator && typeof CFG.emulator === 'object' ? CFG.emulator : null;   // local test servers only
const tokenUrl = () => (EMU ? EMU.auth + '/' : 'https://') + 'securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(CFG.apiKey);
const fsRoot = () => (EMU ? EMU.fs : 'https://firestore.googleapis.com') + '/v1/projects/' + encodeURIComponent(CFG.projectId) + '/databases/(default)/documents';
class NetErr extends Error { constructor(status) { super('HTTP ' + status); this.status = status; } }
async function postJson(url, headers, body) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers, body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' }); }
  catch (_) { throw new NetErr(0); }
  if (!r.ok) throw new NetErr(r.status);
  return r.json();
}
/* Trade the game's saved refresh token for a short-lived access token. Nothing is written back:
   the games keep their own copy, and Firebase refresh tokens stay valid when used. */
async function accessToken(auth) {
  const j = await postJson(tokenUrl(), { 'Content-Type': 'application/x-www-form-urlencoded' },
    'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refresh));
  if (!j || typeof j.id_token !== 'string') throw new NetErr(500);
  return j.id_token;
}
// the fastest few on one board collection (the same query the games' leaderboards run)
async function topTimes(token, coll, limit) {
  const body = { structuredQuery: { from: [{ collectionId: coll }], orderBy: [{ field: { fieldPath: 't' }, direction: 'ASCENDING' }], limit } };
  const j = await postJson(fsRoot() + '/boards/' + PUBLIC_BOARD + ':runQuery', { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, JSON.stringify(body));
  const out = [];
  for (const row of Array.isArray(j) ? j : []) {
    const d = row && row.document; if (!d || !d.fields) continue;
    const n = d.fields.n && d.fields.n.stringValue, tv = d.fields.t, t = tv ? Number(tv.integerValue !== undefined ? tv.integerValue : tv.doubleValue) : NaN;
    const id = String(d.name || '').split('/').pop();
    if (!nameOk(n) || id !== pilotId(n) || !Number.isFinite(t) || t <= 0 || t > 36e5) continue;   // show only well-formed rows
    out.push({ id, n, t, ctl: /_touch$/.test(coll) ? 'touch' : 'keys' });
  }
  return out;
}
/* The fastest player on each map. A map's hardest speed that has a time wins (games.json lists them easiest first). */
async function mapLeaders(token, boards) {
  const tops = await Promise.all(boards.map(async board => {
    const lists = await Promise.all(board.collections.map(c => topTimes(token, c, 1)));
    const r = lists.flat().sort((a, b) => a.t - b.t)[0]; return r ? Object.assign(r, { board }) : null;
  }));
  const byMap = new Map(); for (const r of tops) if (r) byMap.set(r.board.mapId, r);
  return [...byMap.values()].slice(-6);                                   // the newest six maps, so the card stays a sensible size
}
async function loadLeaders(games, device) {
  const withBoards = games.filter(g => g.status === 'live' && g.leaders);
  if (!withBoards.length) return;
  if (!onlineOn() || !device.auth) { withBoards.forEach(g => showLeaders(g, 'locked', [], device.cur)); return; }
  let token;
  try { token = await accessToken(device.auth); }
  catch (e) {
    // a network error is "couldn't load"; a refused token means the saved sign-in is gone: play a race to get a fresh one
    withBoards.forEach(g => showLeaders(g, e.status === 0 || e.status >= 500 ? 'error' : 'locked', [], device.cur));
    return;
  }
  await Promise.all(withBoards.map(async g => {
    try {
      if (g.leaders.boards) { showLeaders(g, 'ok', await mapLeaders(token, g.leaders.boards), device.cur); return; }
      const lists = await Promise.all(g.leaders.collections.map(c => topTimes(token, c, 3)));
      // keys and touch are separate boards in the games; here the strip shows the fastest of either, one row per pilot
      const best = new Map();
      for (const r of lists.flat()) if (!best.has(r.id) || best.get(r.id).t > r.t) best.set(r.id, r);
      showLeaders(g, 'ok', [...best.values()].sort((a, b) => a.t - b.t).slice(0, 3), device.cur);
    } catch (e) { showLeaders(g, 'error', [], device.cur); }
  }));
}

/* ---------- welcome back ---------- */
function showWelcome(device) {
  const me = device.cur; if (!me) return;
  $('pilotName').textContent = me.name;
  const chips = $('boards');
  chips.replaceChildren(el('li', { class: 'pub', text: 'Everyone' }), ...me.boards.map(b => el('li', { text: b.name })));
  const others = device.pilots.length - 1;
  $('boardsLine').textContent = (me.boards.length ? 'You\'re on ' + (me.boards.length + 1) + ' boards:' : 'You\'re on the Everyone board.')
    + (others > 0 ? ' (' + others + ' more pilot' + (others > 1 ? 's' : '') + ' on this device.)' : '');
  if (!me.boards.length) chips.hidden = true;
  $('welcome').hidden = false;
}

/* ---------- sharing ---------- */
function shareText(device, games) {
  const live = games.filter(g => g.status === 'live');
  const what = live.map(g => g.verb.toLowerCase() + ' ' + g.name).join(' or ');
  const who = device.cur ? device.cur.name + ' challenges you on Launch Pad!' : 'Race me on Launch Pad!';
  return who + (what ? ' ' + what.charAt(0).toUpperCase() + what.slice(1) + ', then try to beat my time.' : '');
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (_) {
    const ta = el('textarea', { readonly: '', 'aria-hidden': 'true', style: { position: 'fixed', left: '-9999px', top: '0' } });
    ta.value = t; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove(); return ok;
  }
}
function setupShare(device, games) {
  const text = shareText(device, games), status = $('shareStatus'), btn = $('textBtn');
  const say = m => { status.textContent = ''; requestAnimationFrame(() => { status.textContent = m; }); };
  btn.href = 'sms:?&body=' + encodeURIComponent(text + ' ' + SITE_URL);
  const touch = matchMedia('(pointer:coarse)').matches;
  btn.addEventListener('click', async e => {
    if (navigator.share) {
      e.preventDefault();
      try { await navigator.share({ title: 'Launch Pad', text, url: SITE_URL }); say('Sent! Now go set a time they can\'t beat.'); }
      catch (err) { if (err && err.name !== 'AbortError') say('Sharing didn\'t work here. Tap Copy link instead.'); }
    } else if (!touch) {
      // a computer with no share sheet and usually no texting app: copy the message instead
      e.preventDefault();
      say(await copyText(text + ' ' + SITE_URL) ? 'Message copied! Paste it into a text or chat.' : 'Tap Copy link and paste it into a text.');
    }   // phones without a share sheet follow the sms: link
  });
  $('copyBtn').addEventListener('click', async () => {
    say(await copyText(SITE_URL) ? 'Link copied!' : 'Copy this link: ' + SITE_URL);
  });
}

/* ---------- the arcade mix: the page's only colors come from the games ----------
   The hero stripe, "PAD", the rocket and the stars use every listed game's accent, in list order,
   padded with a few neutral arcade colors so there are always five. */
const FILL = ['#36d1ff', '#8b6cff', '#3ee07f', '#ffb020', '#ff4d6d'];
function applyPalette(games) {
  const accents = games.map(g => g.colors.accent).filter(Boolean).map(c => c.toLowerCase());
  const pal = [...new Set(accents.concat(FILL))].slice(0, 5);
  const root = document.documentElement.style;
  pal.forEach((c, i) => root.setProperty('--c' + (i + 1), c));
  root.setProperty('--mix', 'linear-gradient(90deg,' + pal.join(',') + ')');
  LP.palette = pal;
  return pal;
}

/* ---------- motion (all of it is skipped under reduce-motion) ---------- */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function makeStars(pal) {
  if (calm()) return;
  const sky = $('sky'); sky.replaceChildren();
  for (let i = 0; i < 18; i++) {
    const x = (i * 37 + 11) % 100, y = (i * 53 + 7) % 92, s = 8 + (i * 7) % 12;
    sky.append(el('i', { text: '\u2605', style: { left: x + '%', top: y + '%', 'font-size': s + 'px', color: i % 2 ? '#ffffff' : pal[i % pal.length], 'animation-delay': ((i * 0.37) % 3).toFixed(2) + 's' } }));
  }
}
function reveal() {
  const items = document.querySelectorAll('.reveal:not(.in)');
  if (calm() || !('IntersectionObserver' in window)) { items.forEach(n => n.classList.add('in')); return; }
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  items.forEach((n, i) => { n.style.transitionDelay = Math.min(i, 3) * 90 + 'ms'; io.observe(n); });
}

/* ---------- start ---------- */
const LP = { ready: false, games: [], device: null, error: null };   // read by the tests
async function start() {
  $('ver').textContent = 'Launch Pad ' + LP_VERSION;
  let device = LP.device = readDevice();
  showWelcome(device);
  let games = [];
  try { games = await loadGames(); }
  catch (e) { LP.error = String(e && e.message || e); console.warn('Launch Pad: could not load games.json', e); }
  LP.games = games;
  const ids = games.map(g => g.saveId).filter(Boolean);
  if (ids.length) {                                                       // someone may have played only the newer games
    const greeted = device.cur; device = LP.device = readDevice(ids);
    if (!greeted || device.pilots.length > 1) showWelcome(device);
  }
  makeStars(applyPalette(games));
  if (games.length) {
    const list = $('gameList');
    list.replaceChildren(...games.map(gameCard));
    // the "new game coming soon" card shows until there are three real games on the list
    if (games.filter(g => g.status === 'live').length < 3 && !games.some(g => g.status === 'coming-soon')) list.append(soonCard());
  }
  setupShare(device, games);
  reveal();
  await loadLeaders(games, device);
  LP.ready = true;
}
start();
