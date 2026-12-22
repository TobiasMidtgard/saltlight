/* The card editor: a list of every card, and a form that builds a card from the
   effects in engine.js. ui.js hands in the helpers it shares with the game. */
function CardEditor(X) {
  const { E, I, esc, sheet, sheetHead, toast, go, render } = X, FX = E.FX, C = E.C;
  let id = null, d = null, fresh = false, was = '', more = false;      // the card being edited, and how it looked when opened

  // ---- the list of cards -----------------------------------------------------------
  function list() {
    const ed = X.edits(), r = X.rem(), room = Math.min(innerWidth, 60 * r) - 4.1 * r - (innerWidth > 700 ? 16 : 0), cols = Math.max(innerWidth < 330 ? 2 : 3, Math.floor((room + .6 * r) / (9.6 * r))), w = Math.floor((room - (cols - 1) * .6 * r) / cols);
    const tile = k => `<div class="et">${X.card(k, { w, attr: `data-a="cardedit" data-id="${k}"` })}${ed[k] ? `<span class="mk">${E.BUILTIN[k] ? 'Edited' : 'Yours'}</span>` : ''}</div>`;
    const sec = (t, ids, note = '') => ids.length ? `<h3>${t}</h3>${note}<div class="eg" style="--tw:${w}px">${ids.map(tile).join('')}</div>` : '';
    const of = k => E.sortMarket(E.CREW.filter(c => E.setOf(c) === k));
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel wideish"><div class="head"><h2>Card editor</h2><button class="icb" data-a="home" aria-label="Back">${I('x')}</button></div>
      <p>Tap a card to change it, or make your own. New cards show up when you set up a game. A game that has already started keeps its cards.</p>
      <div class="pills"><button class="btn go" data-a="cardnew">New card</button><button class="btn" data-a="cardshare">Copy or load cards</button></div>
      ${sec(E.SETS.mine.n, of('mine'))}${sec('In every game', E.FIXED)}${Object.keys(E.SETS).filter(k => k !== 'mine').map(k => sec(E.SETS[k].n, of(k))).join('')}</div></div></div>`;
  }

  // ---- the form --------------------------------------------------------------------
  // data-p is the path of a value inside the card, such as do.1.2
  const at = path => String(path).split('.').reduce((o, k) => o == null ? o : o[k], d);
  const put = (path, v) => { const k = path.split('.'), last = k.pop(), o = k.reduce((o, x) => o[x], d); if (v === undefined) delete o[last]; else o[last] = v; };
  const step = (p, v, a, b, label) => `<span class="step" role="group" aria-label="${esc(label)}"><button data-a="cardstep" data-p="${p}" data-n="-1" data-lo="${a}" data-hi="${b}" ${v <= a ? 'disabled' : ''} aria-label="Less">−</button><output>${v}</output><button data-a="cardstep" data-p="${p}" data-n="1" data-lo="${a}" data-hi="${b}" ${v >= b ? 'disabled' : ''} aria-label="More">+</button></span>`;
  const pickOne = (p, v, opts, label) => `<select data-p="${p}" aria-label="${esc(label)}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const row = (label, body, note = '') => `<div class="fr"><span class="fl">${label}</span><span class="fc">${body}</span>${note ? `<small>${note}</small>` : ''}</div>`;
  // what each setting of an effect means, for those with more than one
  const NAMES = { banish: ['At least', 'At most', 'Bonus'], pack: ['At least', 'At most', 'Bonus'], take: ['Costing up to', 'Goes to', 'Type'], gain: ['Card', 'Goes to'], ifHeat: ['Heat at least'], spend: ['Favours'], swap: ['Extra cost'], cashIn: ['Costing up to'], twice: ['Costing up to'], drawTo: ['Hand size'], heatTake: ['Above the heat'], cycle: ['Extra cards'],
    ifThen: ['Check', 'Is', 'Number'], each: ['Count', 'For every'], choose: ['How many'], repeat: ['Times'], others: ['Who', 'Kind'], pass: ['Cards', 'Direction'], dig: ['How many', 'Look for', 'Goes to'], sift: ['How many', 'Keep', 'Then'], discardTo: ['Hand size'], salvage: ['Costing up to', 'Goes to'], borrow: ['Costing up to'], bazaar: ['Cards shown', 'Buying'], control: ['Cards'] };
  const NEST = { ifHeat: ['', 'Then', 'Otherwise'], ifThen: ['', '', '', 'Then', 'Otherwise'], spend: ['', 'To get'], others: ['', '', 'What they do'], later: ['Then'], may: ['If they say yes'], challenge: ['If they can’t match it'] };
  const WHERE = { disc: 'Discard pile', deck: 'Top of deck', hand: 'Hand' };
  const nests = f => f.p.includes('fx') || f.p.includes('opts');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  function effects(p, fx, depth = 0) {
    return `<div class="fx">${fx.map(([op, ...a], i) => {
      const f = FX[op], q = `${p}.${i}`;
      const ctl = f.p.map((s, j) => {
        const v = a[j], qq = `${q}.${j + 1}`, name = (NAMES[op] || [])[j] || 'Amount';
        if (s === 'fx') return `<div class="nest"><span class="fl">${(NEST[op] || [])[j] || 'Steps'}</span>${effects(qq, v, depth + 1)}</div>`;
        if (s === 'opts') return v.map((o, k) => `<div class="nest"><div class="ft"><span class="fl">Option ${k + 1}</span>${v.length > 2 ? `<button class="icb sm" data-a="cardopt" data-p="${qq}" data-i="${k}" aria-label="Remove option ${k + 1}">${I('x')}</button>` : ''}</div>${effects(`${qq}.${k}`, o, depth + 1)}</div>`).join('') + (v.length < 5 ? `<button class="pill" data-a="cardopt" data-p="${qq}">+ Another option</button>` : '');
        const body = s === 'card' ? pickOne(qq, v, E.BASE.map(k => [k, C[k].n]), name) : Array.isArray(s) ? step(qq, v, s[1], op === 'choose' ? a[1].length - 1 : s[2], name) : pickOne(qq, v, Object.keys(s).map(k => [k, s === E.WHERE ? WHERE[k] : cap(s[k])]), name);
        return `<label class="pm"><span>${name}</span>${body}</label>`;
      }).join('');
      return `<div class="fe${nests(f) ? ' deep' : ''}"><div class="ft"><b>${f.l}</b>${i ? `<button class="icb sm" data-a="cardfx" data-p="${p}" data-i="${i}" data-n="-1" aria-label="Move up">↑</button>` : ''}${i < fx.length - 1 ? `<button class="icb sm" data-a="cardfx" data-p="${p}" data-i="${i}" data-n="1" aria-label="Move down">↓</button>` : ''}<button class="icb sm" data-a="cardfx" data-p="${p}" data-i="${i}" data-n="0" aria-label="Remove ${esc(f.l)}">${I('x')}</button></div>${ctl ? `<div class="fp">${ctl}</div>` : ''}</div>`;
    }).join('')}${fx.length < 8 ? `<button class="addfx" data-a="cardadd" data-p="${p}" data-n="${depth}">+ Add a step</button>` : ''}</div>`;
  }
  // the list of steps to add, by group, with a search box
  function steps(p, depth) {
    const groups = {}; for (const [k, f] of Object.entries(FX)) if (depth < E.DEEP || !nests(f)) (groups[f.g] = groups[f.g] || []).push([k, f]);
    const first = ['Basics', 'Logic', 'Other houses'], names = [...first.filter(g => groups[g]), ...Object.keys(groups).filter(g => !first.includes(g))];
    const say = f => f.h || E.textOf([[Object.keys(FX).find(k => FX[k] === f), ...blank(f)]]);
    sheet(`${sheetHead('Add a step')}<input data-p="?" placeholder="Search" aria-label="Search the steps" autocomplete="off">${names.map(g => `<section class="sg"><h3>${g}</h3><div class="sl">${groups[g].map(([k, f]) => `<button data-a="cardput" data-p="${p}" data-id="${k}"><b>${f.l}</b><small>${esc(say(f))}</small></button>`).join('')}</div></section>`).join('')}`);
  }
  const blank = f => f.p.map(s => s === 'fx' ? [] : s === 'opts' ? [[], []] : s === 'card' ? 'salt' : Array.isArray(s) ? s[0] : Object.keys(s)[0]);
  // the card as it stands, with everything filled in, put in force so the normal card drawing can show it
  function look() { C[id] = E.finish(E.cleanCard(id, d)); return C[id]; }
  function preview() {
    const c = look(), auto = E.finish({ ...E.cleanCard(id, d), txt: undefined });
    return `${X.card(id, { w: innerWidth < 56 * X.rem() ? 128 : 230, attr: 'tabindex="-1" data-a="none"' })}<div class="pt"><b>${esc(c.n)}</b><p>${c.t}${X.seasonLine(c)}</p>${d.txt ? `<p class="note">What it really does: ${auto.t}</p>` : ''}</div>`;
  }
  const SEAS = [['', 'No season bonus'], ...E.SEASONS.map(s => [s, E.SEASON_NAME[s]])];
  function form() {
    const fixed = E.FIXED.includes(id), k = d.k, pv = preview();
    return `<div class="menu">${Art.scene()}<div class="wrap"><div class="panel wideish"><div class="head"><h2>${fresh ? 'New card' : 'Edit card'}</h2><button class="icb" data-a="cardback" aria-label="Back">${I('x')}</button></div>
      <div class="ed"><div class="pv" id="pv">${pv}</div><div class="fm">
      <label class="fr"><span class="fl">Name</span><input id="cname" data-p="n" maxlength="22" value="${esc(d.n)}" autocomplete="off"></label>
      ${fixed ? `<p class="note">This card is part of every game, so its type stays the same.</p>` : `<div class="seg" role="group" aria-label="Type">${[['decree', 'Decree'], ['money', 'Money'], ['points', 'Points']].map(([v, t]) => `<button class="pill${k === v ? ' on' : ''}" data-a="cardkind" data-id="${v}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>
      ${row('Set', pickOne('x', d.x || 'base', Object.keys(E.SETS).map(x => [x, E.SETS[x].n]), 'Set'))}`}
      ${row('Cost', step('c', d.c, 0, 15, 'Cost'))}
      ${row('Picture', `<button class="pic" data-a="cardpic" aria-label="Change the picture">${X.picture(id)}<span>Change</span></button>`)}
      ${k === 'money' ? row('Worth in coins', step('coin', d.coin || 0, 0, 12, 'Worth in coins')) + row('Season bonus', pickOne('scoin.0', d.scoin ? d.scoin[0] : '', SEAS, 'Season bonus') + (d.scoin ? ` worth ${step('scoin.1', d.scoin[1], 0, 12, 'Worth in that season')}` : ''))
        + row('Mountain bonus', pickOne('hot', String(d.hot || ''), [['', 'None'], ...[1, 2, 3, 4, 5].map(n => [String(n), `+1 coin per ${n} heat`])], 'Mountain bonus')) : ''}
      ${k === 'points' || k === 'tape' ? row('Renown at the end', step('light', d.light || 0, -5, 20, 'Renown')) + row('Renown for what you own', pickOne('of', d.per ? d.of : '', [['', 'None'], ...Object.entries(E.OF).map(([a, b]) => [a, 'For ' + b])], 'Counts') + (d.per ? ` 1 for every ${step('per', d.per, 1, 12, 'For every')}` : '')) : ''}
      ${k === 'money' || k === 'decree' ? `<h3>When you play it</h3>${effects('do', d.do || [])}` : ''}
      ${k === 'decree' ? `<h3>Season bonus</h3>${row('Season', pickOne('season.0', d.season ? d.season[0] : '', SEAS, 'Season'))}${d.season ? row('How it works', pickOne('season.2', String(d.season[2] || 0), [['0', 'Added to the normal effect'], ['1', 'Replaces the normal effect']], 'How it works')) + effects('season.1', d.season[1]) : ''}
      <h3>Defence</h3><label class="ck"><input type="checkbox" data-p="shield"${d.shield ? ' checked' : ''}><span>While this is in your hand, trouble can’t touch you</span></label>` : ''}
      ${k === 'tape' ? '' : `<button class="more" data-a="cardmore" aria-expanded="${more}"><b>Triggers${fixed ? '' : ' and split pile'}</b><small>When you buy, get or banish it${k === 'decree' ? ', and reactions' : ''}</small><span>${more ? '−' : '+'}</span></button>${more ? `
      <h3>When you buy it</h3>${effects('buy', d.buy)}
      <h3>When you get it, bought or taken</h3>${effects('gain', d.gain)}
      <h3>When you banish it</h3>${effects('lost', d.lost)}
      ${k === 'decree' ? `<h3>When another house plays trouble</h3><p class="note">Happens by itself while this card is in your hand, before the trouble does.</p>${effects('react', d.react)}` : ''}
      ${fixed ? '' : `<h3>Split pile</h3><p class="note">Pick a card to lie under this one. The pile then holds half as many of each, and the lower card comes up when these run out.</p>${row('Card underneath', pickOne('split', d.split || '', [['', 'None'], ...E.CREW.filter(x => x !== id).sort((x, y) => C[x].n.localeCompare(C[y].n)).map(x => [x, C[x].n])], 'Card underneath'))}`}` : ''}`}
      <h3>Your own wording</h3><textarea id="ctxt" data-p="txt" maxlength="400" rows="3" placeholder="Leave empty to use the text written from the effects">${esc(d.txt || '')}</textarea><p class="note">This only changes the words. The effects above decide what the card does.</p>
      <div class="foot"><button class="btn go" data-a="cardsave">Save card</button><button class="btn sun" data-a="cardtry">Try this card</button>${fresh ? '' : `<button class="btn" data-a="cardcopy">Make a copy</button>`}${X.edits()[id] ? `<button class="btn" data-a="cardreset">${E.BUILTIN[id] ? 'Back to the original' : 'Delete card'}</button>` : ''}</div>
      </div></div></div></div></div>`;
  }

  const clone = o => JSON.parse(JSON.stringify(o)), state = () => JSON.stringify(E.cleanCard(id, d));
  const LISTS = ['do', 'buy', 'gain', 'lost', 'react'];
  // C also holds what follows from the data; cleanCard keeps only the data itself
  function open(k, from) { id = k; d = clone(from); for (const f of LISTS) d[f] = d[f] || []; more = LISTS.slice(1).some(f => d[f].length) || !!d.split; was = fresh ? '' : state(); go('edit'); }
  const newId = () => { let k; do k = 'c' + Net.id().slice(0, 9); while (C[k]); return k; };
  const store = e => X.store(e);
  function keep() {
    if (!String(d.n).trim()) { toast('Give the card a name first.'); const n = document.querySelector('#cname'); n && n.focus(); return false; }
    if (!X.edits()[id] && Object.keys(X.edits()).length >= 120) { toast('You can have up to 120 changed cards.'); return false; }
    const o = { ...X.edits() }, c = E.cleanCard(id, d), orig = E.BUILTIN[id] && E.cleanCard(id, E.BUILTIN[id]);
    if (orig && JSON.stringify(c) === JSON.stringify(orig)) delete o[id]; else o[id] = c;
    store(o); toast('Card saved.'); return true;
  }
  const leave = () => { X.store(X.edits()); E.use('x'); go('editor'); };   // 'x' forces the saved cards back in force

  const on = {
    editor: () => go('editor'), none: () => { },
    cardedit: b => { sheet(); fresh = false; open(b.id, E.cleanCard(b.id, C[b.id])); },
    cardnew: () => { fresh = true; open(newId(), { n: 'New card', k: 'decree', x: 'mine', c: 3, art: 'xcrown', do: [['cards', 1], ['orders', 1]] }); },
    cardcopy: () => { const from = E.cleanCard(id, d); fresh = true; if (from.k === 'tape') { from.k = 'points'; } E.use('x'); X.store(X.edits()); open(newId(), { ...from, n: (from.n + ' copy').slice(0, 22), x: 'mine', art: from.art || id }); toast('This is a copy. Save it to keep it.'); },
    cardback: () => { if (state() === was) return leave(); sheet(`${sheetHead('Save this card?')}<p>You have changes that aren’t saved.</p><div class="foot"><button class="btn go" data-a="cardsave">Save card</button><button class="btn" data-a="carddrop">Don’t save</button></div>`); },
    carddrop: () => { sheet(); leave(); }, cardsave: () => { sheet(); if (keep()) leave(); },
    cardreset: () => sheet(E.BUILTIN[id] ? `${sheetHead('Back to the original?')}<p>Your changes to ${esc(E.BUILTIN[id].n)} are removed.</p><div class="foot"><button class="btn go" data-a="cardwipe">Use the original</button><button class="btn" data-a="close">Keep my changes</button></div>` : `${sheetHead('Delete this card?')}<p>It can’t be brought back.</p><div class="foot"><button class="btn go" data-a="cardwipe">Delete card</button><button class="btn" data-a="close">Keep it</button></div>`),
    cardwipe: () => { const o = { ...X.edits() }; delete o[id]; sheet(); store(o); leave(); },
    cardkind: b => { d.k = b.id; if (b.id === 'money' && !d.coin) d.coin = 2; if (b.id === 'points' && !d.light && !d.per) d.light = 2; if (b.id !== 'decree') delete d.season; render(); },
    cardstep: b => { const v = Math.max(+b.lo, Math.min(+b.hi, (+at(b.p) || 0) + +b.n)); put(b.p, v); const m = /^(.*)\.([12])$/.exec(b.p), e = m && at(m[1]); if (e && (e[0] === 'banish' || e[0] === 'pack') && e[1] > e[2]) e[m[2] === '1' ? 2 : 1] = v; render(); },
    cardfx: b => { const a = at(b.p), i = +b.i, n = +b.n; if (!n) a.splice(i, 1); else [a[i], a[i + n]] = [a[i + n], a[i]]; render(); },
    cardadd: b => steps(b.p, +b.n),
    cardput: b => { at(b.p).push([b.id, ...blank(FX[b.id])]); sheet(); render(); },
    cardopt: b => { const o = at(b.p); if (b.i == null) o.push([]); else o.splice(+b.i, 1); const e = at(b.p.replace(/\.\d+$/, '')); e[1] = Math.min(e[1], o.length - 1); render(); },
    cardmore: () => { more = !more; render(); },
    cardtry: () => X.trial(id, E.cleanCard(id, d)),
    cardpic: () => sheet(`${sheetHead('Pick a picture')}<div class="pics">${Art.all.map(k => `<button data-a="cardart" data-id="${k}" class="${(d.art || id) === k ? 'on' : ''}" aria-label="${esc(E.BUILTIN[k] ? E.BUILTIN[k].n : k.slice(1))}">${Art.card(k)}</button>`).join('')}</div>`),
    cardart: b => { if (b.id === id) delete d.art; else d.art = b.id; sheet(); render(); },
    cardshare: () => { const n = Object.keys(X.edits()).length; sheet(`${sheetHead('Copy or load cards')}<p>Friends who join your online table get your cards by themselves. Use this to move cards to another device or keep a copy.</p>${n ? `<div class="foot"><button class="btn go" data-a="cardout">Copy my ${n === 1 ? 'card' : n + ' cards'} as text</button></div>` : ''}<h3>Load cards</h3><textarea id="cardin" rows="4" placeholder="Paste card text here" aria-label="Card text"></textarea><p class="err" id="cerr" role="alert"></p><div class="foot"><button class="btn" data-a="cardload">Load these cards</button></div>`); },
    cardout: () => X.copy(JSON.stringify(X.edits()), 'Cards copied. Paste them somewhere safe.'),
    cardload: () => {
      let raw; try { raw = JSON.parse(document.querySelector('#cardin').value); } catch (e) { }
      const o = { ...X.edits() }; let n = 0;
      if (raw && typeof raw === 'object') for (const k of Object.keys(raw).slice(0, 120)) { const c = E.isId(k) && E.cleanCard(k, raw[k]); if (c && raw[k].n) { o[k] = c; n++; } }
      if (!n) { document.querySelector('#cerr').textContent = 'That doesn’t look like card text. Copy it again from the other device.'; return; }
      if (Object.keys(o).length > 120) { document.querySelector('#cerr').textContent = 'That would be more than 120 changed cards. Delete some first.'; return; }
      store(o); sheet(); toast(n === 1 ? '1 card loaded.' : `${n} cards loaded.`); render();
    },
  };

  // typing and choosing in the form
  function input(e, done) {
    const p = e.dataset.p, v = e.value;
    if (p === '?') { const q = v.trim().toLowerCase(); for (const g of document.querySelectorAll('.sg')) { let any = false; for (const x of g.querySelectorAll('button')) { x.hidden = !x.textContent.toLowerCase().includes(q); any = any || !x.hidden; } g.hidden = !any; } return; }
    if (p === 'n' || p === 'txt') { put(p, v); document.querySelector('#pv').innerHTML = preview(); return; }
    if (!done) return;
    if (p === 'shield') { if (e.checked) d.shield = 1; else delete d.shield; }
    else if (p === 'scoin.0') { if (v) d.scoin = [v, d.scoin ? d.scoin[1] : (d.coin || 0) + 1]; else delete d.scoin; }
    else if (p === 'season.0') { if (v) d.season = d.season ? [v, d.season[1], d.season[2]] : [v, [['cards', 1]], 0]; else delete d.season; }
    else if (p === 'season.2') d.season[2] = +v;
    else if (p === 'hot') { if (v) d.hot = +v; else delete d.hot; }
    else if (p === 'split') { if (v) d.split = v; else delete d.split; }
    else if (p === 'of') { if (v) { d.of = v; d.per = d.per || 3; } else { delete d.per; delete d.of; } }
    else put(p, v);
    render();
  }
  return { list, form, on, input };
}
