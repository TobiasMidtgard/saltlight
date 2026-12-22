/* Screens, input and layout. The rules live in engine.js, sharing in net.js. */
(() => {
  const E = Engine, C = E.C, $ = s => document.querySelector(s), app = $('#app');
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const load = (k, d = null) => { try { const v = JSON.parse(localStorage.getItem('sl.' + k)); return v === null ? d : v; } catch (e) { return d; } };
  const save = (k, v) => { try { v === null ? localStorage.removeItem('sl.' + k) : localStorage.setItem('sl.' + k, JSON.stringify(v)); } catch (e) { } };
  const COLORS = ['#c2313f', '#1f827d', '#6b47a6', '#a8660c', '#437a3f', '#3d5fa8'];
  const BOTS = ['Lady Saffron', 'Governor Plum', 'Duke Barley', 'Madame Quill', 'General Thistle'];
  document.title = GAME_NAME;
  // Cards changed in the editor, by id. A running game carries its own copy, and an online table uses the host's.
  let edits = {}; { const raw = load('cards', {}); for (const id of Object.keys(raw && typeof raw === 'object' ? raw : {})) { const d = E.isId(id) && E.cleanCard(id, raw[id]); if (d) edits[id] = d; } }
  const myDefs = () => Object.keys(edits).length ? JSON.stringify(edits) : '';
  const inForce = () => E.use(G && G.s && ['game', 'cover', 'end'].includes(view) ? G.s.defs : table && table.g && view === 'lobby' ? table.g.defs : myDefs());

  let G = null;          // the running game: { mode:'local'|'online', s, ... }
  let view = 'home';     // home | setup | online | lobby | cover | game | end
  let sel = null;        // { z:'hand', i } or { z:'market', id }
  let picks = [];        // chosen indexes for the current decision
  let hist = [];         // earlier states of this turn that revealed nothing new
  let endArmed = false, touch = matchMedia('(hover: none)').matches, lastHand = '', lastTurnSeen = -1, table = null;
  inForce();

  // ---- small pieces ----------------------------------------------------------
  const I = Art.icon, picture = id => Art.card(C[id].art || id);
  function chips(id) {
    const c = C[id], out = [];
    if (c.k !== 'decree') { return `<span class="kd">${KIND[c.k]}</span>`; }
    for (const [op, n] of c.do || []) { const m = { cards: 'card', orders: 'order', coins: 'coin', trades: 'trade', renown: 'light', favour: 'favour', heat: 'heat' }[op]; if (m) out.push([I(m), '+' + n]); }
    return out.length ? `<span class="chips">${out.map(([a, b]) => `<i>${a} ${b}</i>`).join('')}</span>` : '';
  }
  // long single words may break on narrow cards
  const soft = n => n.replace(/([A-Za-z]{5,6})(?=[a-z]{4})/, '$1\u00ad');
  const seasonNow = () => G && G.s && G.s.t && view === 'game' ? E.season(G.s) : null;
  const seasonLine = c => { const t = c.when; return t ? `<span class="tdl${seasonNow() === t[0] ? ' now' : ''}">${I(t[0])} ${E.SEASON_NAME[t[0]]}: ${t[1]}</span>` : ''; };
  const splitLine = id => { const l = C[id].split && C[C[id].split]; return l ? `<span class="spl">Split pile: ${l.n} lies under this card. Its copies come up when these run out.</span>` : ''; };
  const textOf = id => C[id].t + seasonLine(C[id]) + splitLine(id);
  const price = id => G && G.s && G.s.t && view === 'game' ? E.cost(G.s, id) : C[id].c;   // some cards make others cheaper
  const KIND = { money: 'Money', points: 'Points', decree: 'Decree', tape: 'Junk' };
  // money and points cards carry their value as a large badge on the picture
  const value = id => { const c = C[id]; if (c.k === 'decree') return ''; const m = c.k === 'money', n = m ? (seasonNow() ? E.coinOf(G.s, id) : c.coin) : c.per ? '?' : c.light; return `<span class="val">${I(m ? 'coin' : 'light')}${n}</span>`; };
  const setName = id => C[id].x ? ' · ' + E.SETS[C[id].x].n : '';
  const meta = id => `${KIND[C[id].k]}${C[id].trouble ? ', trouble' : ''} · costs ${C[id].c}${setName(id)}`;
  const kb = o => o.key != null ? `<kbd class="kb" aria-hidden="true">${o.key}</kbd>` : '';   // shown while Ctrl, Shift or Alt is held
  function card(id, o = {}) {
    const c = C[id], full = o.w >= 150 && o.tall, cls = ['card', c.k, 'x-' + (c.x || 'base'), c.trouble ? 'trouble' : '', ...(o.cls || [])];
    if (o.live && c.when && c.when[0] === seasonNow()) cls.push('tdon');
    const label = `${c.n}, ${meta(id)}${o.count != null ? ', ' + o.count + ' left' : ''}. ${c.t}`;
    return `<button class="${cls.join(' ')}" style="--w:${o.w || 100}" ${o.attr || ''} aria-label="${esc(label)}"><span class="art">${picture(id)}</span>${value(id)}<span class="cost">${price(id)}</span>${o.count != null ? `<span class="count">${o.count}</span>` : ''}<span class="bd"><b>${soft(c.n)}</b>${o.under ? `<span class="und">then ${o.under}</span>` : ''}${full ? `<span class="tx">${textOf(id)}</span>` : (o.w || 100) >= 84 ? chips(id) : ''}</span>${kb(o)}</button>`;
  }
  // a wide, low tile for the money and points shelves on small screens
  function slab(id, o) { return `<button class="slab ${C[id].k} ${o.cls.join(' ')}" ${o.attr} aria-label="${esc(`${C[id].n}, ${meta(id)}, ${o.count} left. ${C[id].t}`)}"><span class="art">${picture(id)}</span><span class="nm"><b>${id === 'tape' ? '' : C[id].n}</b><span>${id === 'tape' ? '' : value(id)}<small>×${o.count}</small></span></span><span class="cost">${price(id)}</span>${kb(o)}</button>`; }
  const dot = (i, name) => `<span class="dot" style="background:${COLORS[i % 6]}">${esc((name || '?').trim()[0] || '?').toUpperCase()}</span>`;
  let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2600); }
  function sheet(html) { const e = $('#sheet'); if (!html) { e.hidden = true; e.innerHTML = ''; return; } e.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`; e.hidden = false; const b = e.querySelector('button,input'); b && b.focus({ preventScroll: true }); }
  const sheetHead = t => `<div class="head"><h2>${t}</h2><button class="icb" data-a="close" aria-label="Close">${I('x')}</button></div>`;
  const me = () => { let m = load('me'); if (!m || !/^[0-9a-f]{16}$/.test(m.id)) { m = { id: Net.id(), name: '' }; save('me', m); } return m; };

  // ---- menus -----------------------------------------------------------------
  const go = v => { view = v; sel = null; picks = []; render(); };
  function home() {
    const loc = load('local'), on = load('online');
    return `<div class="menu home">${Art.scene()}<div class="in"><h1>${GAME_NAME}</h1><p>Rule your corner of a vast empire. Send decrees, fill your markets and win more renown than your friends.</p>${Net.inClaude() ? "<claude-share></claude-share>" : ""}</div>
      <div class="in acts">${loc && !loc.s.over ? `<button class="btn sun" data-a="resume">Continue your game</button>` : ''}${on ? `<button class="btn sun" data-a="rejoin">Back to table ${esc(on.code)}</button>` : ''}
      <button class="btn go" data-a="setup">Play on this device</button><button class="btn" data-a="online">Play online with friends</button><div class="row"><button class="btn" data-a="editor">Card editor</button><button class="btn" data-a="help">How to play</button></div></div></div>`;
  }
  if ((load('local') || { s: {} }).s.ver !== 3) { save('local', null); save('active', null); }
  let S = load('setup') || { seats: [{ name: '', bot: false }, { name: '', bot: false }], market: E.PRESETS[0].m, preset: 0, sets: ['base'] };
  if (!Array.isArray(S.sets)) S.sets = ['base'];
  S.market = (S.market || []).filter(id => E.CREW.includes(id)); if (S.market.length !== 10) { S.market = E.PRESETS[0].m; S.preset = 0; }
  const botName = seats => BOTS.find(n => !seats.some(x => x.name === n)) || 'Computer';
  const setsHere = () => Object.entries(E.SETS).filter(([k]) => E.CREW.some(id => E.setOf(id) === k));
  function marketPicker(m, preset, sets, can = true) {
    sets = Array.isArray(sets) ? sets : ['base'];
    return `${can ? `<h3>Sets to play with</h3><div class="sets">${setsHere().map(([k, x]) => `<button class="set s-${k}${sets.includes(k) ? ' on' : ''}" data-a="set" data-id="${k}" aria-pressed="${sets.includes(k)}"><span class="sp">${Art.card(Art.setPic[k])}</span><span><b>${x.n}</b><small>${x.d}</small></span></button>`).join('')}</div>` : ''}
      <h3>Market cards</h3>${can ? `<div class="pills"><button class="pill${preset === -1 ? ' on' : ''}" data-a="mix">Deal a new mix</button></div><p class="note">Ten cards from the sets you chose. Tap one to read or swap it. Or pick a ready-made market:</p><div class="pills">${E.PRESETS.map((p, i) => `<button class="pill${preset === i ? ' on' : ''}" data-a="preset" data-i="${i}">${p.n}</button>`).join('')}</div>${preset >= 0 ? `<p class="note">${E.PRESETS[preset].d}.</p>` : ''}` : ''}
      <div class="mix">${m.map(id => card(id, { w: mixW(), attr: `data-a="mixcard" data-id="${id}"` })).join('')}</div>`;
  }
  const mixW = () => { const w = Math.min(innerWidth, 46 * rem()) - 2.2 * rem() - 1.6 * rem() - 4; const n = innerWidth <= 330 ? 3 : 5; return Math.floor((w - (n - 1) * .4 * rem()) / n); };
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
  function setup() {
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel"><div class="head"><h2>Who’s playing?</h2><button class="icb" data-a="home" aria-label="Back">${I('x')}</button></div>
      <p class="note">People take turns on this device. Hands stay covered while you pass it on.</p>
      ${S.seats.map((p, i) => `<div class="seat">${dot(i, p.bot ? p.name : p.name || String(i + 1))}${p.bot ? `<span style="flex:1;font-weight:600">${esc(p.name)} <span class="note">(computer)</span></span>` : `<input id="seat${i}" data-seat="${i}" maxlength="14" placeholder="Player ${i + 1}" value="${esc(p.name)}" aria-label="Name of player ${i + 1}" autocomplete="off">`}<button class="icb" data-a="unseat" data-i="${i}" aria-label="Remove" ${S.seats.length < 3 && !p.bot ? 'disabled style="opacity:.25"' : ''}>${I('x')}</button></div>`).join('')}
      <div class="pills">${S.seats.length < 6 ? `<button class="pill" data-a="addp">Add a person</button><button class="pill" data-a="addb">Add a computer player</button>` : ''}</div>
      ${marketPicker(S.market, S.preset, S.sets)}
      <div class="foot"><button class="btn go" data-a="start">Start the game</button></div></div></div></div>`;
  }
  function online() {
    const h = Net.clean(location.hash), c = h.length === 8 ? h : '';
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel"><div class="head"><h2>${c ? 'Join the table' : 'Play online'}</h2><button class="icb" data-a="home" aria-label="Back">${I('x')}</button></div>
      ${Net.inClaude() ? '<p class="note">On this page, friends need to be signed in to Claude and invited to edit it.</p>' : ''}
      <h3>Your name</h3><input id="myname" maxlength="14" value="${esc(me().name)}" placeholder="What should friends see?" autocomplete="nickname">
      <h3>Game code</h3><form id="joinf" class="seat"><input id="code" maxlength="12" value="${esc(c)}" placeholder="8 letters and numbers" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Game code"><button class="btn ${c ? 'go' : ''}" data-a="join">Join</button></form>
      <p class="err" id="oerr" role="alert"></p>
      ${c ? '' : `<h3>No code yet?</h3><button class="btn go" style="width:100%" data-a="create">Start a new table</button>`}</div></div></div>`;
  }
  const people = () => Object.values(table.p).filter(p => !p.left).sort((a, b) => a.t - b.t).slice(0, 6);
  const link = () => Net.inClaude() ? '' : location.href.split('#')[0] + '#' + table.code;
  function lobby() {
    const g = table.g, host = g && g.host === me().id, ps = people(), n = ps.length + (g ? g.bots : 0);
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel"><div class="head"><h2>Your table</h2><button class="icb" data-a="leave" aria-label="Leave">${I('x')}</button></div>
      <p>Friends join with ${link() ? 'the link, or with' : ''} this code:</p><div class="code">${esc(table.code)}</div>
      <div class="pills">${link() ? `<button class="pill on" data-a="share">${navigator.share ? 'Send the link' : 'Copy the link'}</button>` : `<button class="pill on" data-a="copycode">Copy the code</button>`}</div>
      <h3>At the table</h3>${g ? '' : `<p>${table.up ? 'Looking for the table…' : 'Connecting…'}</p><p class="note">If this takes long, check the code and that the person who made the table has it open.</p>`}
      ${ps.map((p, i) => `<div class="seat">${dot(i, p.name)}<b>${esc(p.name)}</b>${p.id === me().id ? '<span class="note">you</span>' : ''}</div>`).join('')}
      ${g ? Array.from({ length: Math.min(g.bots, 6 - ps.length) }, (_, i) => `<div class="seat">${dot(ps.length + i, BOTS[i])}<span style="flex:1">${BOTS[i]} <span class="note">(computer)</span></span></div>`).join('') : ''}
      ${host ? `<div class="pills"><button class="pill" data-a="bots" data-n="1" ${n >= 6 ? 'disabled' : ''}>Add a computer player</button>${g.bots ? '<button class="pill" data-a="bots" data-n="-1">Remove one</button>' : ''}</div>` : ''}
      ${g ? marketPicker(g.market, g.preset, g.sets, host) : ''}
      ${g && g.defs ? `<p class="note">This table plays with the host’s own cards from the card editor.</p>` : ''}
      <div class="foot">${host ? `<button class="btn go" data-a="ostart" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'Waiting for a friend' : `Start with ${n} houses`}</button>` : g ? '<p><b>Waiting for the host to start.</b></p>' : ''}</div></div></div></div>`;
  }

  // ---- game screen -------------------------------------------------------------
  const humans = s => s.pl.filter(p => !p.bot).length;
  const viewer = () => { const s = G.s; if (G.mode === 'online') return s.pl.findIndex(p => p.id === G.seat); return humans(s) === 1 ? s.pl.findIndex(p => !p.bot) : s.over ? s.turn : E.driver(s); };
  // true when this device has something to decide: its own turn, a turn played for someone else, or a question from another player's card
  const myTurn = () => !G.s.over && viewer() === E.driver(G.s) && !G.s.pl[viewer()].bot;
  const shown = () => myTurn() ? E.decider(G.s) : viewer();   // whose hand is on the table
  const reach = s => s.t.coins + E.handCoins(s);
  const buyable = (s, id) => !s.ask && s.t.trades > 0 && E.avail(s, id) && reach(s) >= E.cost(s, id);
  function logLines(n = 60) {
    const s = G.s; let rd = 0, out = [];
    for (const l of s.log) { if (l.r !== rd) { rd = l.r; out.push(`<div class="line rd">Round ${rd}</div>`); } out.push(`<div class="line"><b style="color:${COLORS[l.p % 6]}">${esc(s.pl[l.p].name)}</b> ${esc(l.t)}</div>`); }
    return out.slice(-n).join('') || '<p class="note">Nothing has happened yet.</p>';
  }
  function recap(v) {   // what the others did since this player's last turn
    const s = G.s, from = s.turns - s.pl.length, by = {};
    for (const l of s.log) if (l.n > from && (l.n < s.turns || l.p !== s.turn) && (l.p !== v || /^(loses|takes a Red Tape|is safe)/.test(l.t))) (by[l.p] = by[l.p] || []).push(l.t);
    return Object.entries(by).map(([p, t]) => [+p, t]);
  }
  function feed() {
    const s = G.s, v = viewer();
    if (!myTurn()) { const l = s.log.filter(x => x.n === s.turns).slice(-2); return l.length ? l.map(x => `${esc(s.pl[x.p].name)} ${esc(x.t)}`).join(' · ') : `${esc(s.pl[E.driver(s)].name)} is thinking`; }
    const own = s.log.filter(x => x.n === s.turns).slice(-2); if (own.length) return own.map(x => `${x.p === v ? 'You' : esc(s.pl[x.p].name)}: ${esc(x.t)}`).join(' · ');
    const r = recap(v).map(([p, t]) => `${p === v ? 'You' : esc(s.pl[p].name)}: ${esc(t.filter(x => /buys|loses|takes|Renown|mountain/.test(x)).join(', ') || t[t.length - 1])}`); return r.join(' · ') || 'Your turn. Play decrees, then go to market.';
  }
  function layout() {
    const W = app.clientWidth - (parseFloat(getComputedStyle(app).paddingLeft) + parseFloat(getComputedStyle(app).paddingRight)), H = app.clientHeight - (parseFloat(getComputedStyle(app).paddingTop) + parseFloat(getComputedStyle(app).paddingBottom)), r = rem();
    const mode = W > H * 1.15 && H < 31 * r ? 'short' : W >= 56 * r && W > H * 1.05 ? 'wide' : 'portrait';
    return { W, H, r, mode };
  }
  // the largest card width that shows n cards of this shape in a box without scrolling
  function fit(W, H, n, ratio, gap, min, max) {
    let best = 0, cols = 1;
    for (let c = 1; c <= n; c++) { const rows = Math.ceil(n / c), w = Math.min((W - gap * (c - 1)) / c, ((H - gap * (rows - 1)) / rows) / ratio, max); if (w > best + .5) { best = w; cols = c; } }
    if (best >= min * .87) return { w: Math.floor(best), cols, scroll: false };
    cols = Math.max(1, Math.floor((W + gap) / (min + gap))); return { w: Math.floor(Math.min(max, (W - gap * (cols - 1)) / cols)), cols, scroll: true };
  }
  const TILE = 1.16;
  function game() {
    const s = G.s, v = viewer(), mine = myTurn(), L = layout(), own = shown(), hand = own >= 0 ? s.pl[own].hand : [], a = mine ? s.ask : null, t = s.t;
    const crewIds = s.order.slice(7).filter(id => !(s.under || {})[id]).map(id => E.topOf(s, id)), MONEY = E.BASE.slice(0, 3), POINTS = E.BASE.slice(3);
    const hasSet = x => s.order.concat('farmhand', s.pl.flatMap(E.owned)).some(id => E.touches(C[id], x)), crewStep = t.phase === 'decree';
    const active = s.pl[s.turn], td = E.season(s);
    const handH = L.mode === 'short' ? 0 : L.mode === 'wide' ? Math.min(L.H * .27, 26 * L.r) : Math.min(L.H * .25, L.W * .5, 22 * L.r);
    const hw = Math.round(Math.max(L.H < 26 * L.r ? 58 : 76, (handH - 20) / 1.36));
    let act;
    if (a) {
      const n = picks.length, ok = a.type === 'hand' && n >= a.min && n <= a.max;
      act = `<div class="ask">${E.decider(s) !== s.turn ? `<small>${esc(active.name)} played ${esc(E.art(s.t.cur || 'farmhand'))}</small>` : s.t.ctrl != null ? `<small>Playing for ${esc(active.name)}</small>` : ''}${esc(a.text)}</div>${a.type === 'hand' ? `<button class="btn go" data-a="confirm" ${ok ? '' : 'disabled'}>${n ? `${a.verb}${a.max > 1 ? ' ' + n : ''}` : a.min ? 'Choose' : a.then === 'cycle' ? 'Discard none' : 'Skip'}</button>` : ''}${hist.length ? `<button class="icb" data-a="undo" aria-label="Undo">${I('undo')}</button>` : ''}`;
    } else {
      const hc = mine ? E.handCoins(s) : 0;
      act = `<div class="res" title="Orders, trades and coins"><span class="${t.orders ? '' : 'zero'}">${I('order')} ${t.orders}<small> ${t.orders === 1 ? 'order' : 'orders'}</small></span><span class="${t.trades ? '' : 'zero'}">${I('trade')} ${t.trades}<small> ${t.trades === 1 ? 'trade' : 'trades'}</small></span><span class="${t.coins ? '' : 'zero'}">${I('coin')} ${t.coins}</span>${hasSet('court') ? `<span class="${active.fav ? '' : 'zero'}" title="Favours">${I('favour')} ${active.fav}</span>` : ''}${own >= 0 && s.pl[own].hold.length ? `<span title="Your caravan">${I('hold')} ${s.pl[own].hold.length}</span>` : ''}${mine && s.t.ctrl != null ? `<em>For ${esc(active.name)}</em>` : ''}</div>`
        + (mine ? `${hist.length ? `<button class="icb" data-a="undo" aria-label="Undo">${I('undo')}</button>` : ''}${crewStep ? `<button class="btn go" data-a="tomarket">To market${hc ? ` <span class="plus">${I('coin')} +${hc}</span>` : ''}</button>` : `${hc ? `<button class="btn sun" data-a="money" aria-label="Play all money for ${hc} coins">${I('coin')} +${hc}</button>` : ''}<button class="btn go" data-a="end">${endArmed ? 'End without buying' : 'End turn'}</button>`}`
          : `<div style="font-weight:600;line-height:1.15;text-align:right">${v < 0 ? 'Watching ' : 'Waiting for '}${esc(s.pl[E.driver(s)].name)}</div>`);
    }
    const RANK = { decree: 0, money: 1, points: 2, tape: 3 };
    const handCards = hand.map((id, i) => [id, i]).sort((x, y) => RANK[C[x[0]].k] - RANK[C[y[0]].k] || C[y[0]].c - C[x[0]].c || x[1] - y[1]).map(([id, i], k, arr) => {
      const cls = []; if (k && RANK[C[arr[k - 1][0]].k] !== RANK[C[id].k]) cls.push('grp'); if (a) { if (a.type === 'hand') { const can = !a.only || a.only.includes(i); if (picks.includes(i)) cls.push('sel'); else if (can) cls.push('can'); else cls.push('dim'); } }
      else if (mine) { if (sel && sel.z === 'hand' && sel.i === i) cls.push('sel'); else if (E.canPlay(s, i) && C[id].k === 'decree') cls.push('can'); else if (C[id].k === 'decree' || C[id].k === 'tape') cls.push('dim'); }
      return [id, cls, `data-a="hand" data-i="${i}" data-id="${id}"`];
    });
    app.innerHTML = `<div class="game ${L.mode}${L.mode === 'wide' || L.W > 34 * L.r && L.mode !== 'short' ? '' : ' slim'}${L.H < 26 * L.r ? ' low' : ''}${L.mode === 'portrait' && L.H < 34 * L.r ? ' roll' : ''}"><div class="land ${hasSet('season') ? td : 'spring'}"></div>
      <div class="top"><button class="icb" data-a="menu" aria-label="Menu">${I('menu')}</button>${hasSet('season') ? `<button class="tide" data-a="season">${I(td)}<span>${E.SEASON_NAME[td]}<small>Round ${s.round}${s.last ? ', the last' : `<span class="nx">, then ${E.SEASON_NAME[E.nextSeason(s)].toLowerCase()}</span>`}</small></span></button>` : `<span class="tide"><span>Round ${s.round}${s.last ? '<small>The last one</small>' : ''}</span></span>`}
        ${hasSet('fire') ? `<button class="tide heat" data-a="heatinfo" aria-label="Heat at ${s.heat} of ${E.ERUPT}">${I('heat')}<span>${s.heat}/${E.ERUPT}<small>Heat</small></span></button>` : ''}<div class="mates">${s.pl.map((p, i) => i === v && G.mode === 'local' && humans(s) > 1 && s.pl.length > 3 ? '' : `<span class="mate${i === s.turn ? ' on' : ''}">${dot(i, p.name)}<span>${i === v ? 'You' : esc(p.name)}<small>${E.owned(p).length} cards${p.light ? ` · ${p.light} Renown` : ''}${hasSet('court') ? ` · ${p.fav} fav.` : ''}</small></span></span>`).join('')}</div></div>
      <button class="feed" data-a="log">${feed()}</button>
      <div class="supply"><section class="shelf money" aria-label="Money"><h3>Money<kbd class="hint">Ctrl</kbd></h3><div></div></section><section class="shelf points" aria-label="Points"><h3>Points<kbd class="hint">Shift</kbd></h3><div></div></section><section class="market" aria-label="Market"></section></div>
      <div class="played" style="min-height:${Math.round(Math.max(34, Math.min(64, L.H * .05)) * .7 + 6)}px"><span class="steps"><i class="${crewStep ? 'on' : ''}">1 Decrees</i><i class="${crewStep ? '' : 'on'}">2 Market</i></span>${active.play.slice(-24).map(id => card(id, { w: Math.round(Math.max(34, Math.min(64, L.H * .05))), attr: `data-a="info" data-id="${id}"` })).join('')}</div>
      <div class="bar">${act}</div><div class="hand"></div>
      <aside class="side"><p class="keys">Hold <kbd>Ctrl</kbd> for money, <kbd>Shift</kbd> for points or <kbd>Alt</kbd> for the market. Then press a number to buy.</p><h3>Chronicle</h3>${logLines(40)}</aside></div>`;
    const M = app.querySelector('.market'), Hn = app.querySelector('.hand');
    const box = e => { const c = getComputedStyle(e); return [e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), e.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)]; };
    // hand first: its height decides how much room the market gets
    if (L.mode === 'short') { const [w, h] = box(Hn), f = fit(w, h, Math.max(hand.length, 4), 1.36, 6, 62, 190); Hn.innerHTML = handCards.map(([id, cls, attr]) => card(id, { w: f.w, tall: 1, live: 1, cls, attr })).join(''); }
    else {
      const [w] = box(Hn), n = hand.length, gaps = handCards.filter(x => x[1].includes('grp')).length * 10, step = n > 1 ? Math.max(Math.min(hw + 6, (w - hw - gaps) / (n - 1)), Math.min(46, hw * .5)) : hw;
      Hn.style.setProperty('--ov', Math.floor(step - hw) + 'px'); Hn.style.minHeight = Math.round(hw * 1.36 + 22) + 'px';
      Hn.innerHTML = handCards.map(([id, cls, attr]) => card(id, { w: hw, tall: 1, live: 1, cls, attr })).join('');
    }
    const key = s.turns + ':' + hand.length; if (lastHand && +lastHand.split(':')[1] < hand.length || lastHand.split(':')[0] !== String(s.turns)) { const from = lastHand.split(':')[0] === String(s.turns) ? +lastHand.split(':')[1] : 0; [...Hn.children].forEach((e, i) => { if (i >= from) { e.classList.add('new'); e.style.animationDelay = (i - from) * 45 + 'ms'; } }); } lastHand = key;
    const KEYS = {}; G.keys = { money: MONEY, points: POINTS.filter(id => id !== 'tape'), market: crewIds };
    for (const ids of Object.values(G.keys)) ids.forEach((id, i) => { KEYS[id] = (i + 1) % 10; });
    const state = id => {
      const cls = [], n = s.pile[id], low = E.lowerOf(s, id); if (!n) cls.push('out');
      if (sel && sel.z === 'market' && sel.id === id) cls.push('sel');
      else if (a) { if (a.type === 'market' && a.ids.includes(id)) cls.push('can'); else cls.push('dim'); }
      else if (mine && id !== 'tape' && buyable(s, id)) { if (C[id].c > 0) cls.push('can'); } else cls.push('dim');
      if (G.pop === id) cls.push('pop');
      return { cls, count: n, under: low && n && C[low].n, attr: `data-a="market" data-id="${id}"`, key: KEYS[id] };
    };
    const tile = (id, w) => card(id, { w, live: 1, ...state(id) }).replace('style="', `style="height:${Math.floor(w * TILE)}px;`);
    // money and points get shelves of their own, away from the ten market piles
    const [sm, sp] = [...app.querySelectorAll('.shelf > div')];
    if (L.mode === 'wide') { const h = sm.clientHeight, w = Math.floor(Math.min(((h - 18) / 4) / TILE, 12 * L.r)); sm.innerHTML = MONEY.map(id => tile(id, w)).join(''); sp.innerHTML = POINTS.map(id => tile(id, w)).join(''); }
    else { sm.innerHTML = MONEY.map(id => slab(id, state(id))).join(''); sp.innerHTML = POINTS.map(id => slab(id, state(id))).join(''); }
    const [mw, mh] = box(M), f = fit(mw, mh, crewIds.length, TILE, 6, 66, 18 * L.r);
    M.style.gridTemplateColumns = `repeat(${f.cols},${f.w}px)`; M.classList.toggle('scroll', f.scroll); M.innerHTML = crewIds.map(id => tile(id, f.w)).join('');
    const sc = app.querySelector('.roll .supply') || M; sc.scrollTop = G.scroll || 0; sc.onscroll = () => { G.scroll = sc.scrollTop; }; G.pop = null;
    app.firstElementChild.insertAdjacentHTML('beforeend', peek(a, mine));
    const pk = $('#peek'); if (pk) {
      const bar = app.querySelector('.bar').getBoundingClientRect(), g = app.firstElementChild.getBoundingClientRect();
      if (sel && sel.z === 'market') { if (L.mode === 'short') { pk.style.left = '55%'; pk.style.bottom = '.5rem'; } else pk.style.bottom = '.5rem'; }
      else if (L.mode === 'short') { pk.style.right = '47%'; pk.style.bottom = '.5rem'; }
      else { pk.style.bottom = g.bottom - bar.top + 6 + 'px'; if (L.mode === 'wide') pk.style.right = app.querySelector('.side').offsetWidth + 10 + 'px'; }
    }
    paintMark();
    const seen = s.turns + (E.decider(s) === s.turn ? '' : 'x' + s.log.length);
    if (mine && lastTurnSeen !== seen) { const back = String(lastTurnSeen).split('x')[0] === String(s.turns) && !seen.includes('x'); lastTurnSeen = seen; if (back) return; if (G.mode === 'online' || humans(s) === 1) { app.firstElementChild.insertAdjacentHTML('beforeend', `<div class="turn"><b>${seen.includes('x') ? 'Your choice' : s.t.ctrl != null ? 'Play for ' + esc(active.name) : 'Your turn'}</b></div>`); try { G.mode === 'online' && navigator.vibrate && navigator.vibrate(60); } catch (e) { } } }
  }
  function peek(a, mine) {
    const s = G.s;
    if (a && a.type === 'choice') return `<div id="peek" class="stack"><div class="p">${esc(a.text)}</div><div class="opts">${a.options.map((o, i) => `<button class="optb${picks.includes(i) ? ' on' : ''}" data-a="opt" data-i="${i}">${a.icons ? I(a.icons[i]) + ' ' : ''}${esc(o)}</button>`).join('')}</div>${a.max > 1 ? `<button class="btn go" data-a="confirm" ${picks.length === a.max ? '' : 'disabled'}>Confirm</button>` : ''}</div>`;
    if (a && a.type === 'pick') { const w = Math.max(74, Math.min(130, layout().W * .2)); return `<div id="peek" class="stack"><div class="p">${esc(a.text)}</div><div class="opts">${a.cards.map((id, i) => card(id, { w, cls: picks.includes(i) ? ['sel'] : a.only && !a.only.includes(i) ? ['dim'] : [], attr: `data-a="pick" data-i="${i}" data-id="${id}"` })).join('')}</div><button class="btn go" data-a="confirm" ${picks.length >= a.min && picks.length <= a.max ? '' : 'disabled'}>${!picks.length && !a.min ? 'Skip' : a.verb || `Take ${a.max > 1 ? picks.length : 'it'}`}</button></div>`; }
    if (!sel) return '';
    const id = sel.z === 'hand' ? s.pl[shown()].hand[sel.i] : sel.id; if (!id) return '';
    let b = '', why = '';
    if (sel.z === 'hand') { if (mine && !a && E.canPlay(s, sel.i)) b = `<button class="btn go" data-a="play">Play</button>`; else if (mine && !a) why = C[id].k === 'decree' ? noCrew(s) : 'This card can’t be played. It counts at the end.'; }
    else if (mine && a) { if (a.type === 'market' && a.ids.includes(id)) b = `<button class="btn go" data-a="taken">${a.verb || 'Take it'}</button>`; }
    else if (mine) { if (buyable(s, id)) b = `<button class="btn go" data-a="buy">Buy for ${price(id)}</button>`; else why = whyNot(s, id); }
    return `<div id="peek"><div class="mini">${picture(id)}</div><div class="txt"><h3>${C[id].n}</h3><div class="meta">${meta(id)}</div>${textOf(id)}${why ? `<div class="note">${why}</div>` : ''}<div class="btns">${b}<button class="btn" data-a="unsel">Close</button></div></div></div>`;
  }
  const noCrew = s => s.t.phase === 'market' ? 'Decrees are played before you go to market.' : 'No orders left this turn.';
  const whyNot = (s, id) => !E.avail(s, id) ? 'None left.' : !s.t.trades ? 'No trades left this turn.' : `You need ${price(id) - reach(s)} more ${price(id) - reach(s) === 1 ? 'coin' : 'coins'}.`;
  function cover() {
    const s = G.s, d = E.driver(s), p = s.pl[d], other = E.decider(s) !== s.turn, r = other || d !== s.turn ? [] : recap(s.turn), note = other ? `${esc(s.pl[s.turn].name)} played ${esc(E.art(s.t.cur || 'farmhand'))}, and it needs a choice from ${d === E.decider(s) ? 'you' : esc(s.pl[E.decider(s)].name)}.` : d !== s.turn ? `You play this turn for ${esc(s.pl[s.turn].name)}.` : '';
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel" style="max-width:32rem"><p style="margin:0">Pass the device to</p><h2 style="font-size:2.4rem;color:${COLORS[d % 6]}">${esc(p.name)}</h2>${note ? `<p>${note}</p>` : ''}
      ${r.length ? `<h3>Since your last turn</h3>${r.map(([i, t]) => `<div class="line"><b style="color:${COLORS[i % 6]}">${i === s.turn ? 'You' : esc(s.pl[i].name)}</b> ${esc(t.join(', '))}</div>`).join('')}` : ''}
      <div class="foot"><button class="btn go" data-a="uncover">${d === E.decider(s) ? 'Show my hand' : 'Show their hand'}</button></div></div></div></div>`;
  }
  function end() {
    const s = G.s, r = s.result, v = G.mode === 'online' || humans(s) === 1 ? viewer() : -1, w = r.filter(x => x.place === 1);
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel"><h2>${w.length > 1 ? 'A shared win' : w[0].i === v ? 'You win!' : esc(s.pl[w[0].i].name) + ' wins!'}</h2>
      ${r.map(x => { const p = s.pl[x.i], n = {}; E.owned(p).forEach(id => { if (C[id].k === 'points' || C[id].k === 'tape') n[id] = (n[id] || 0) + 1; }); return `<div class="score${x.place === 1 ? ' win' : ''}">${dot(x.i, p.name)}<b style="font-size:1.15rem">${esc(p.name)}</b><span class="big">${I('light')} ${x.light}</span><small>${Object.entries(n).map(([id, k]) => `${k} × ${C[id].n}`).concat(p.light ? [`${p.light} from play`] : []).join(', ') || 'No points cards'} · ${x.cards} cards</small></div>`; }).join('')}
      <p class="note">Ties go to the smaller deck.</p>
      <div class="foot">${G.trial ? '<button class="btn go" data-a="quit">Back to the card</button>' : `<button class="btn go" data-a="again">${G.mode === 'online' ? 'Back to the table for another' : 'Play again'}</button><button class="btn" data-a="quit">Main menu</button>`}</div></div></div></div>`;
  }

  function render() {
    inForce();
    document.documentElement.style.fontSize = Math.max(innerWidth < 330 || innerHeight < 330 ? 14 : 16, 16 * Math.min(innerWidth / 1440, innerHeight / 900)) + 'px';
    const f = document.activeElement, fk = f && f.dataset && f.dataset.a ? `[data-a="${f.dataset.a}"]${f.dataset.i ? `[data-i="${f.dataset.i}"]` : ''}${f.dataset.id ? `[data-id="${f.dataset.id}"]` : ''}${f.dataset.p ? `[data-p="${f.dataset.p}"]` : ''}${f.dataset.n ? `[data-n="${f.dataset.n}"]` : ''}` : f && f.id && f.tagName === 'INPUT' ? '#' + f.id : null, val = f && f.tagName === 'INPUT' ? f.value : null;
    const top = app.firstElementChild ? app.firstElementChild.scrollTop : 0, was = app.dataset.v;
    if (view === 'game') game(); else app.innerHTML = { home, setup, online, lobby, cover, end, editor: ED.list, edit: ED.form }[view]();
    app.dataset.v = view; if (was === view && view !== 'game') app.firstElementChild.scrollTop = top;
    const sc = $('#scene'); if (sc && innerWidth / innerHeight < .95) sc.setAttribute('viewBox', '322 0 556 900');
    $('#tip').hidden = true;
    if (fk && was === view) { const e = app.querySelector(fk); if (e) { e.focus({ preventScroll: true }); if (val !== null) e.value = val; } }
  }

  // ---- changing the game -------------------------------------------------------
  const secret = s => JSON.stringify([s.rng, s.turns, s.pl.map(p => p.deck), s.ask && s.ask.type === 'pick', s.log.filter(l => / (shows|turns over|finds) |^(shows|turns over|finds) /.test(l.t)).length]);
  function commit(n) { G.s = n; if (G.trial) return; if (G.mode === 'local') { save('local', { s: n }); save('active', !n.over); } else { table.g = { ...table.g, v: table.g.v + 1, w: me().id, s: n }; put('g', table.g); } }
  function put(k, d) { return table.net.put(k, d).catch(e => toast(e && e.code === 'invalid_argument' ? 'This page is view-only for you, so your move wasn’t shared.' : 'Couldn’t reach the table. Your move may not have been sent.')); }
  function move(x) {
    const s = G.s; let n = E.act(s, x); if (!n) return false;
    if (x.a === 'buy') G.pop = x.id;
    if (secret(n) === secret(s)) hist.push(s); else hist = [];
    sel = null; picks = []; endArmed = false; $('#tip').hidden = true;
    const passed = n.turns !== s.turns || n.over, done = E.runBots(n), handed = !done.over && E.driver(done) !== E.driver(s);
    if (passed || handed || done !== n) hist = []; if (passed) G.scroll = 0;
    commit(done); settle(passed || handed); return true;
  }
  function settle(passed) {
    if (G.s.over) return go('end');
    if (passed && G.mode === 'local' && humans(G.s) > 1) return go('cover');
    view = 'game'; render();
  }
  function buy(id) { if (E.canBuy(G.s, id)) return move({ a: 'buy', id }); const n = E.act(G.s, { a: 'money' }); if (n && E.canBuy(n, id)) { const h = hist.concat(G.s); G.s = n; move({ a: 'buy', id }); hist = h; render(); return true; } if (n && n.ask && buyable(G.s, id)) { move({ a: 'money' }); toast('One of your money cards needs a choice first.'); return true; } toast(whyNot(G.s, id)); return false; }
  // the edited cards that this game needs, taken from the ones in force
  function only(market) { let d = {}; try { d = JSON.parse(table ? table.g.defs || '{}' : myDefs() || '{}'); } catch (e) { } const o = {}; const ids = [...E.FIXED, ...market, ...market.map(id => C[id].split).filter(id => id && C[id])];
    if (ids.some(id => E.touches(C[id], 'side'))) return JSON.stringify(d);   // a card from outside the market can be any card
    for (const id of ids) if (d[id]) o[id] = d[id]; return Object.keys(o).length ? JSON.stringify(o) : ''; }
  function begin(players, market) {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] | 0;
    return E.runBots(E.create({ players, market, seed, defs: only(market) }));
  }
  const reset = () => { hist = []; sel = null; picks = []; endArmed = false; lastHand = ''; lastTurnSeen = -1; };
  function startLocal() {
    save('setup', S); reset(); const used = [];
    const players = S.seats.map((p, i) => { let n = p.name.trim() || `Player ${i + 1}`; while (used.includes(n)) n += ' 2'; used.push(n); return { id: String(i), name: n, bot: p.bot }; });
    G = { mode: 'local', s: begin(players, S.market) }; commit(G.s); settle(true);
  }

  // ---- online tables -------------------------------------------------------------
  const oerr = e => ({ signin: 'Sign in to Claude to play online from this page.', readonly: 'You can look at this page but not play online on it. Ask its owner to invite you as an editor.', insecure: 'Online play needs a secure (https) address.' }[e.message] || 'Couldn’t connect. Check your internet and try again.');
  async function sit(code, create) {
    const m = me(); if (table) leave(false);
    const T = table = { code, g: null, p: {}, up: false, net: null };
    const on = (k, d) => {
      if (table !== T || !d || typeof d !== 'object') return;
      if (k === 'g') { if (typeof (d.defs || '') !== 'string' || !Array.isArray(d.market) || (d.s && d.s.ver !== 3)) return; E.use(d.defs); const ok = d.market.every(id => E.CREW.includes(id)); inForce(); if (!ok) return; const old = T.g; T.g = d; if (d.s) incoming(old); else if (view === 'lobby' || view === 'end' || view === 'game') { G = null; reset(); go('lobby'); } }
      else { T.p[k.slice(2)] = { ...d, id: k.slice(2), name: String(d.name || 'Friend').slice(0, 14) }; if (view === 'lobby') render(); }
    };
    T.net = await Net.open(code, on, up => { if (table !== T) return; const was = T.up; T.up = up; if (view === 'lobby') render(); else if (view === 'game' && was && !up) toast('Connection lost. Trying again…'); else if (view === 'game' && !was && up && T.told) toast('Connected again.'); T.told = true; });
    if (table !== T) return T.net.stop();
    save('online', { code }); try { history.replaceState(null, '', '#' + code); } catch (e) { location.hash = code; }
    const seat = { v: Date.now(), t: Date.now(), name: m.name }; T.p[m.id] = { ...seat, id: m.id };
    if (create) { T.g = { v: 1, w: m.id, host: m.id, market: S.market, preset: S.preset, sets: S.sets, bots: 0, defs: myDefs() }; put('g', T.g); }
    if (T.g && T.g.s) incoming(null); else go('lobby');
    put('p-' + m.id, seat);
  }
  function incoming(old) {
    const s = table.g.s, seat = load('seat.' + table.code) || me().id;
    const fresh = !G || G.mode !== 'online' || !old || !old.s;
    if (fresh) { reset(); G = { mode: 'online', s, seat }; if (!s.over && !s.pl.some(p => p.id === seat)) askSeat(); }
    else { if (G.s.turns !== s.turns) reset(); else { hist = []; picks = []; sel = null; } G.s = s; }
    settle(false);
  }
  function askSeat() { const s = table.g.s; sheet(`${sheetHead('Which house are you?')}<p>This game has already started. If you were in it on another device, pick your house. Otherwise you can watch.</p><div class="list">${s.pl.map((p, i) => p.bot ? '' : `<button class="btn" data-a="claim" data-id="${esc(p.id)}">${dot(i, p.name)} ${esc(p.name)}</button>`).join('')}</div><button class="btn ghost" data-a="close">Just watch</button>`); }
  function lobbyChange(ch) { table.g = { ...table.g, ...ch, v: table.g.v + 1, w: me().id }; put('g', table.g); render(); }
  function leave(forget = true) { if (!table) return; const m = me(); if (forget) { if (table.net && table.g && !table.g.s) { const T = table; T.net.put('p-' + m.id, { v: Date.now(), t: 0, name: m.name, left: true }).catch(() => { }).then(() => setTimeout(() => T.net.stop(), 400)); } else table.net && table.net.stop(); save('online', null); } else table.net && table.net.stop(); table = null; G = null; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } }
  async function enter(code, create) {
    const name = ($('#myname') ? $('#myname').value : me().name).trim().slice(0, 14);
    const err = t => { const e = $('#oerr'); if (e) e.textContent = t; else toast(t); };
    if (!name) { err('Add your name first.'); $('#myname') && $('#myname').focus(); return; }
    if (code.length !== 8) return err('Game codes have 8 letters and numbers.');
    save('me', { ...me(), name }); err('Connecting…');
    try { await sit(code, create); } catch (e) { table = null; if (view !== 'online') go('online'); err(oerr(e)); }
  }

  // ---- help and menus -------------------------------------------------------------
  const withLower = ids => [...new Set(ids.flatMap(id => C[id].split && C[C[id].split] ? [id, C[id].split] : [id]))];
  const gallery = ids => `<div class="gal">${ids.map(id => `<div class="gi"><div class="mini">${picture(id)}</div><div><b>${C[id].n}</b><div class="meta">${meta(id)}</div>${textOf(id)}</div></div>`).join('')}</div>`;
  const help = () => sheet(`${sheetHead('How to play')}
    <p>You each start with the same 10 cards. Buy better ones, draw them again later, and own the most <b>Renown</b> when the game ends.</p>
    <h3>Your turn</h3><p>You have 5 cards, 1 order and 1 trade.</p>
    <p><b>1. Decrees.</b> ${I('order')} Each order lets you play one decree for its effect. Some give you more orders.</p>
    <p><b>2. Market.</b> ${I('coin')} Play your money cards. ${I('trade')} Each trade lets you buy one card. It goes to your discard pile. Once you go to market you can’t play more decrees.</p>
    <p><b>3. Clean up.</b> Everything you played or held is discarded, then you draw 5 new cards. When your deck runs out, your discard pile is shuffled into a new one.</p>
    <h3>Three kinds of cards</h3><p><b class="tag money">Money</b> pays for things. <b class="tag points">Points</b> give Renown at the end but do nothing in your hand, so don’t buy them too early. <b class="tag decree">Decrees</b> do everything else, and each game has 10 market piles, which can also hold special money and points cards.</p>
    <h3>Words to know</h3><p><b>Banish</b>: remove a card from the game. Banishing weak cards makes your deck better.<br><b>Take</b>: gain a card without paying or using a trade.<br><b>Trouble</b> cards bother every other house.</p>
    <h3>The expansions</h3><p><b>Desert Caravans.</b> ${I('hold')} Pack cards in your caravan and they join your hand at the start of your next turn.<br><b>Fire Mountain.</b> ${I('heat')} Everyone shares one volcano. Whoever raises its heat to ${E.ERUPT} gets 3 coins, every other house loses 2 cards from hand (never below 3), and the heat starts again at 0.<br><b>Court of Masks.</b> ${I('favour')} Collect favours, keep them between turns, and spend them when a card lets you.</p>
    <h3>Your own cards</h3><p>Open the card editor from the main menu to change any card or make new ones. Cards can hold conditions, choices, steps for other houses, extra turns and split piles. In an online game everyone plays with the cards of the person who made the table. Cards you make can also get a season bonus. If a game has one, the season turns every round: spring, harvest, winter.</p>
    <h3>Quick buy with a keyboard</h3><p>Hold <kbd>Ctrl</kbd> to mark money, <kbd>Shift</kbd> to mark points or <kbd>Alt</kbd> to mark the market. Each pile shows a number. Press it, or click the pile, to buy the card straight away. 0 is the tenth pile. Any money you need is played for you, and Undo takes it back.</p>
    <h3>The end</h3><p>When the Great Wonders run out, or any 3 piles do (4 with 5 or 6 players), the round is finished so everyone gets the same number of turns. Most Renown wins.</p>
    <h3>Money</h3>${gallery(E.BASE.slice(0, 3))}<h3>Points</h3>${gallery(E.BASE.slice(3))}
    ${setsHere().map(([x]) => `<h3>${E.SETS[x].n}</h3><p class="note">${E.SETS[x].d}.</p>${gallery((x === 'base' ? ['farmhand'] : []).concat(E.sortMarket(E.CREW.filter(id => E.setOf(id) === x))))}`).join('')}`);
  function menu() {
    const s = G.s, away = G.mode === 'online' && !s.over && !myTurn() && viewer() >= 0;
    sheet(`${sheetHead(GAME_NAME)}<div class="list"><button class="btn" data-a="mycards">My cards</button><button class="btn" data-a="cards">Cards in this game</button><button class="btn" data-a="log">Chronicle</button><button class="btn" data-a="help">How to play</button>
      ${G.mode === 'online' ? `<button class="btn" data-a="${link() ? 'share' : 'copycode'}">Invite or rejoin: ${esc(table.code)}</button>` : ''}${away ? `<button class="btn" data-a="standin">Let the computer decide for ${esc(s.pl[E.driver(s)].name)}</button>` : ''}
      <button class="btn" data-a="quit">${G.trial ? 'Back to the card' : G.mode === 'online' ? 'Leave the table' : 'Main menu (your game is saved)'}</button></div>`);
  }
  function mycards() {
    const p = G.s.pl[viewer()]; if (!p) return; const n = a => { const m = {}; a.forEach(id => m[id] = (m[id] || 0) + 1); return Object.entries(m).sort((x, y) => C[y[0]].c - C[x[0]].c).map(([id, k]) => `<div class="line"><b>${k}</b> × ${C[id].n}</div>`).join('') || '<p class="note">None</p>'; };
    sheet(`${sheetHead('My cards')}<p>${E.owned(p).length} cards worth ${E.lightOf(p)} Renown so far. ${p.deck.length} are waiting in your deck.</p><h3>Everything you own</h3>${n(E.owned(p))}<h3>In your discard pile</h3>${n(p.disc)}`);
  }
  async function copy(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch (e) { toast(t); } }
  async function share() { const url = link(); if (navigator.share) { try { return await navigator.share({ title: GAME_NAME, text: `Join my ${GAME_NAME} table. The code is ${table.code}.`, url }); } catch (e) { if (e.name === 'AbortError') return; } } copy(url, 'Link copied.'); }

  // ---- card editor -------------------------------------------------------------------
  const ED = CardEditor({ E, I, esc, card, sheet, sheetHead, toast, copy, seasonLine, picture, rem, go, render, view: () => view,
    edits: () => edits,
    // a practice table with the card in hand; nothing about it is saved
    trial: (id, d) => {
      const defs = JSON.stringify({ ...edits, [id]: d }); if (table) leave(false); E.use(defs);
      const fixed = E.FIXED.includes(id), rest = E.randomMarket(['base', ...(fixed || E.setOf(id) === 'mine' ? [] : [E.setOf(id)])]).filter(x => x !== id && x !== C[id].split), market = fixed ? rest : [id, ...rest.slice(0, 9)];
      const players = [{ id: '0', name: 'You' }, { id: '1', name: BOTS[0], bot: true }, { id: '2', name: BOTS[1], bot: true }];
      let s, seed = Date.now() | 0; do s = E.create({ players, market, seed: seed++, defs }); while (s.turn !== 0);
      s.pl[0].hand[0] = id; s.pl[0].deck.push(id); s.t.phase = 'decree'; s.t.orders = 3; s.t.trades = 2; s.t.coins = 10;
      reset(); G = { mode: 'local', trial: true, s }; settle(false); toast('Practice table: the card is in your hand, with 3 orders and 10 coins.');
    },
    store: e => {
      edits = e; save('cards', e); if (!table) G = null; inForce();
      const bad = S.market.some(id => !E.CREW.includes(id)); if (bad) { S.market = E.PRESETS[0].m; S.preset = 0; } if (S.sets.some(k => !setsHere().some(x => x[0] === k))) S.sets = ['base']; save('setup', S);
    } });

  // ---- input -----------------------------------------------------------------------
  const toggle = (i, max) => { if (picks.includes(i)) picks = picks.filter(x => x !== i); else if (max === 1) picks = [i]; else if (picks.length < max) picks.push(i); };
  const mk = () => view === 'lobby' ? { m: table.g.market, sets: table.g.sets || ['base'], set: (market, preset, sets) => lobbyChange({ market, preset, ...(sets ? { sets } : {}) }) } : { m: S.market, sets: S.sets, set: (market, preset, sets) => { S.market = market; S.preset = preset; if (sets) S.sets = sets; save('setup', S); render(); } };
  const on = {
    home: () => go('home'), setup: () => go('setup'), online: () => go('online'), help, close: () => sheet(),
    resume: () => { const l = load('local'); reset(); save('active', true); G = { mode: 'local', s: l.s }; settle(true); },
    rejoin: () => enter(load('online').code), create: () => enter(Net.code(), true), join: () => enter(Net.clean($('#code').value)),
    addp: () => { S.seats.push({ name: '', bot: false }); render(); }, addb: () => { S.seats.push({ name: botName(S.seats), bot: true }); render(); },
    unseat: d => { if (S.seats.length > 2) S.seats.splice(d.i, 1); else S.seats[d.i] = { name: '', bot: false }; if (S.seats.every(x => x.bot)) S.seats[0] = { name: '', bot: false }; render(); },
    preset: d => { const m = E.PRESETS[d.i].m; mk().set(m, +d.i, [...new Set(m.map(E.setOf))]); }, mix: () => mk().set(E.randomMarket(mk().sets), -1),
    set: d => { let x = mk().sets.slice(); x = x.includes(d.id) ? x.filter(k => k !== d.id) : x.concat(d.id); if (!x.length) return toast('Keep at least one set.'); mk().set(E.randomMarket(x), -1, x); },
    mixcard: d => { const can = view !== 'lobby' || table.g.host === me().id; sheet(`${sheetHead(C[d.id].n)}<div class="gi" style="font-size:1.05rem"><div class="mini" style="width:9rem">${Art.card(d.id)}</div><div><div class="meta">${meta(d.id)}</div>${textOf(d.id)}</div></div>${C[d.id].split && C[C[d.id].split] ? gallery([C[d.id].split]) : ''}${can ? `<div class="foot"><button class="btn go" data-a="swap" data-id="${d.id}">Swap for a random card</button>${view === 'setup' ? `<button class="btn" data-a="cardedit" data-id="${d.id}">Edit this card</button>` : ''}</div>${setsHere().map(([x]) => `<h3>${E.SETS[x].n}</h3><div class="pills">${E.sortMarket(E.CREW.filter(id => E.setOf(id) === x && !mk().m.includes(id))).map(id => `<button class="pill" data-a="swap" data-id="${d.id}" data-to="${id}">${C[id].n} (${C[id].c})</button>`).join('')}</div>`).join('')}` : ''}`); },
    swap: d => { const { m, set } = mk(), rest = E.CREW.filter(id => !m.includes(id) && mk().sets.includes(E.setOf(id))); if (!d.to && !rest.length) return; sheet(); set(E.sortMarket(m.map(id => id === d.id ? d.to || rest[Math.floor(Math.random() * rest.length)] : id)), -1); },
    ...ED.on, start: startLocal, uncover: () => go('game'),
    leave: () => { leave(); go('home'); }, share, copycode: () => copy(table.code, 'Code copied.'), bots: d => lobbyChange({ bots: Math.max(0, table.g.bots + +d.n) }),
    ostart: () => { const ps = people(); const pl = ps.map(p => ({ id: p.id, name: p.name })); for (let i = 0; i < table.g.bots && pl.length < 6; i++) pl.push({ id: 'bot' + i, name: BOTS[i], bot: true }); if (pl.length < 2) return; reset(); G = { mode: 'online', s: begin(pl, table.g.market), seat: me().id }; commit(G.s); settle(false); },
    claim: d => { save('seat.' + table.code, d.id); G.seat = d.id; sheet(); reset(); render(); },
    standin: () => { if (myTurn() || G.s.over) return sheet(); sheet(); commit(E.runBots(E.botTurn(G.s))); reset(); settle(false); },
    menu, mycards, cards: () => sheet(`${sheetHead('Cards in this game')}${gallery(G.s.order.slice(7).concat(G.s.order.slice(0, 7), 'farmhand'))}`), log: () => sheet(`${sheetHead('Chronicle')}${logLines(90)}`),
    season: () => toast(`Seasons go spring, harvest, winter. Next round: ${E.SEASON_NAME[E.nextSeason(G.s)].toLowerCase()}.`),
    quit: () => { sheet(); if (G && G.trial) { G = null; reset(); return go('edit'); } if (G && G.mode === 'online') { const over = G.s.over; const t = table.code; leave(over); if (!over) save('online', { code: t }); } else { save('active', null); if (G && G.s.over) save('local', null); } G = null; go('home'); },
    again: () => { if (G.mode === 'online') { if (table.g.s) { G = null; table.g = { v: table.g.v + 1, w: me().id, host: me().id, market: table.g.market, preset: table.g.preset, sets: table.g.sets, bots: table.g.bots, defs: table.g.defs }; put('g', table.g); } reset(); go('lobby'); } else { save('local', null); G = null; go('setup'); } },
    undo: () => { const p = hist.pop(); if (!p) return; const n = JSON.parse(JSON.stringify(p)); n.v = G.s.v + 1; sel = null; picks = []; endArmed = false; commit(n); render(); },
    money: () => move({ a: 'money' }), tomarket: () => move({ a: E.handCoins(G.s) ? 'money' : 'market' }), heatinfo: () => toast(`The heat is at ${G.s.heat}. Whoever raises it to ${E.ERUPT} gets 3 coins, and the other houses lose cards.`),
    end: () => { const s = G.s, can = s.t.trades > 0 && !s.t.bought.length && s.order.some(id => C[id].c >= 2 && buyable(s, id)); if (can && !endArmed) { endArmed = true; render(); return; } move({ a: 'end' }); },
    unsel: () => { sel = null; render(); }, play: () => move({ a: 'play', i: sel.i }), buy: () => buy(sel.id), taken: () => move({ a: 'answer', v: sel.id }),
    confirm: () => move({ a: 'answer', v: picks.slice() }),
    opt: d => { const a = G.s.ask; if (a.max === 1) return move({ a: 'answer', v: [+d.i] }); toggle(+d.i, a.max); render(); },
    pick: d => { const a = G.s.ask; if (a.only && !a.only.includes(+d.i)) return toast('You can’t afford that card.'); if (a.max === 1 && picks.includes(+d.i) && a.min) return on.confirm(); toggle(+d.i, a.max); render(); },
    info: d => sheet(`${sheetHead(C[d.id].n)}${gallery(withLower([d.id]))}`),
    hand: d => {
      const i = +d.i, a = myTurn() && G.s.ask;
      if (a) { if (a.type === 'hand' && (!a.only || a.only.includes(i))) { toggle(i, a.max); render(); } return; }
      if (myTurn() && E.canPlay(G.s, i) && (!touch || (sel && sel.z === 'hand' && sel.i === i))) return move({ a: 'play', i });
      sel = touch && !(sel && sel.z === 'hand' && sel.i === i) ? { z: 'hand', i } : null;
      if (!touch && myTurn()) toast(C[d.id].k === 'decree' ? noCrew(G.s) : 'This card can’t be played. It counts at the end.'); render();
    },
    market: d => {
      if (mark) return quick(d.id);
      const a = myTurn() && G.s.ask;
      if (!touch) { if (a) { if (a.type === 'market' && a.ids.includes(d.id)) move({ a: 'answer', v: d.id }); } else if (myTurn()) buyable(G.s, d.id) ? buy(d.id) : toast(whyNot(G.s, d.id)); return; }
      sel = sel && sel.z === 'market' && sel.id === d.id ? null : { z: 'market', id: d.id }; render();
    },
  };
  addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; if (touch) $('#tip').hidden = true; }, true);
  addEventListener('click', e => {
    if (e.target.id === 'sheet') return sheet();
    const b = e.target.closest('[data-a]'); if (!b) { if (view === 'game' && sel && !e.target.closest('#peek')) { sel = null; render(); } return; }
    if (b.disabled) return; if (b.closest('form')) e.preventDefault();
    if (e.detail === 0) touch = false;   // keyboard activation acts straight away, like a mouse
    if (b.closest('#sheet') && ['quit', 'share', 'copycode'].includes(b.dataset.a)) sheet();
    on[b.dataset.a](b.dataset);
  });
  addEventListener('submit', e => { e.preventDefault(); if (view === 'online') on.join(); });
  addEventListener('change', e => { if (view === 'edit' && e.target.dataset.p) ED.input(e.target, true); });
  addEventListener('input', e => { if (view === 'edit' && e.target.dataset.p && e.target.tagName !== 'SELECT' && e.target.type !== 'checkbox') return ED.input(e.target);  const i = e.target.dataset.seat; if (i) { S.seats[i].name = e.target.value; save('setup', S); } if (e.target.id === 'code') e.target.value = Net.clean(e.target.value); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#sheet').hidden) sheet(); else if (sel) { sel = null; render(); } $('#tip').hidden = true; } });
  // Hold Ctrl, Shift or Alt to mark a part of the table, then press a number to buy from it.
  let mark = null;
  function paintMark() { const g = app.querySelector('.game'); if (!g) return; for (const m of ['money', 'points', 'market']) g.classList.toggle('mark-' + m, mark === m); g.classList.toggle('marking', !!mark); }
  // Right Alt reports itself as Ctrl plus Alt on many European keyboards, so Alt is checked first
  function setMark(e) { const m = !e || view !== 'game' || !$('#sheet').hidden ? null : e.altKey || (e.getModifierState && e.getModifierState('AltGraph')) ? 'market' : e.shiftKey ? 'points' : e.ctrlKey ? 'money' : null; if (m !== mark) { mark = m; if (m) $('#tip').hidden = true; paintMark(); } }
  function quick(id) {
    if (!myTurn()) return toast('You can buy when it’s your turn.');
    const a = G.s.ask; if (!a) return buy(id);
    if (a.type === 'market' && a.ids.includes(id)) return move({ a: 'answer', v: id });
    toast(a.type === 'market' ? 'You can’t take that card now.' : 'Finish the choice in front of you first.');
  }
  addEventListener('keydown', e => {
    setMark(e); if (e.key === 'Alt' && view === 'game') e.preventDefault();   // keeps the browser menu from taking over
    const n = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || ''); if (!mark || !n) return;
    e.preventDefault(); if (e.repeat) return;
    const id = G.keys[mark][(+n[1] + 9) % 10]; if (id) quick(id);
  });
  addEventListener('keyup', e => { setMark(e); if (e.key === 'Alt' && view === 'game') e.preventDefault(); });
  addEventListener('blur', () => setMark(null));
  function tip(b) {
    const T = $('#tip'); if (!b || touch || mark) { T.hidden = true; return; } const id = b.dataset.id; if (!C[id]) return;
    T.innerHTML = `<h3>${C[id].n}</h3><div class="meta">${meta(id)}</div>${textOf(id)}`; T.hidden = false;
    const r = b.getBoundingClientRect(), t = T.getBoundingClientRect(); let x = r.left + r.width / 2 - t.width / 2, y = r.top - t.height - 10; if (y < 6) y = r.bottom + 10; if (y + t.height > innerHeight - 6) { y = Math.max(6, innerHeight - t.height - 6); x = r.right + 10 + t.width > innerWidth ? r.left - t.width - 10 : r.right + 10; }
    T.style.left = Math.max(6, Math.min(innerWidth - t.width - 6, x)) + 'px'; T.style.top = y + 'px';
  }
  addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { touch = false; tip(e.target.closest && e.target.closest('.card[data-id]')); } });
  addEventListener('focusin', e => { if (!touch && e.target.matches && e.target.matches('.card[data-id]:focus-visible')) tip(e.target); });
  let rt; const re = () => { clearTimeout(rt); rt = setTimeout(() => { if (view === 'home' || view === 'game' || !(document.activeElement && document.activeElement.tagName === 'INPUT')) render(); }, 60); };
  addEventListener('resize', re); addEventListener('orientationchange', re); if (window.visualViewport) visualViewport.addEventListener('resize', re);
  addEventListener('hashchange', () => { const c = Net.clean(location.hash); if (c.length === 8 && (!table || table.code !== c)) { if (table) leave(false); location.hash = c; go('online'); } });

  // ---- start: pick up where this device left off --------------------------------------
  const h = Net.clean(location.hash), last = load('online');
  if (h.length === 8) { view = 'online'; render(); if (last && last.code === h && me().name) enter(h); } else if (load('active') && load('local')) on.resume(); else render();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => view === 'game' && render());
})();
