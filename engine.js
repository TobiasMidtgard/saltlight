/* Saltlight rules engine. Pure data in, pure data out: no DOM, no clock.
   The whole game is one JSON state. Only the player whose turn it is ever has a
   decision to make, so a game can be passed around as a single document. */
const Engine = (() => {
  // kind: catch (money), beacon (points), crew (played with an order), weed (junk)
  const C = {
    sprat:    { n: 'Sprat', k: 'catch', c: 0, coin: 1, t: 'Worth 1 coin.' },
    mackerel: { n: 'Mackerel', k: 'catch', c: 3, coin: 2, t: 'Worth 2 coins.' },
    kingcrab: { n: 'King Crab', k: 'catch', c: 7, coin: 4, t: 'Worth 4 coins.' },
    buoy:     { n: 'Candle Buoy', k: 'beacon', c: 2, light: 1, t: '1 Light at the end of the game.' },
    lamp:     { n: 'Harbour Lamp', k: 'beacon', c: 5, light: 3, t: '3 Light at the end of the game.' },
    tower:    { n: 'Great Tower', k: 'beacon', c: 9, light: 7, t: '7 Light at the end of the game.' },
    weed:     { n: 'Tangleweed', k: 'weed', c: 0, light: -1, t: 'Clogs your deck. Costs you 1 Light at the end of the game.' },
    deckhand: { n: 'Deckhand', k: 'crew', c: 2, t: '+1 coin.', tide: ['low', '+1 more coin.'],
      do: [['coins', 1], ['tide', 'low', [['coins', 1]]]] },

    scout:    { n: 'Gull Scout', k: 'crew', c: 2, t: '+1 order. Look at the top 2 cards of your deck. Keep one in hand and discard the rest.', tide: ['high', 'Look at 4 instead.'],
      do: [['orders', 1], ['tide', 'high', [['peekKeep', 4]], [['peekKeep', 2]]]] },
    rockpool: { n: 'Rockpool', k: 'crew', c: 2, t: '+2 coins.', tide: ['low', '+2 cards.'],
      do: [['coins', 2], ['tide', 'low', [['cards', 2]]]] },
    knots:    { n: 'Knot Tier', k: 'crew', c: 2, t: 'Sink up to 2 cards from your hand.', tide: ['rising', '+1 coin for each card sunk.'],
      do: [['sinkHand', 0, 2, 'coinIfRising']] },
    foghorn:  { n: 'Foghorn', k: 'crew', c: 2, t: '+1 card, +1 order. While this is in your hand, other crews’ trouble cannot touch you.', shield: 1,
      do: [['cards', 1], ['orders', 1]] },
    bottle:   { n: 'Drift Bottle', k: 'crew', c: 2, t: '+1 order. Next turn: +2 cards.', do: [['orders', 1], ['next', 'cards', 2]] },
    ferry:    { n: 'Island Ferry', k: 'crew', c: 3, t: '+2 orders, +1 coin.', tide: ['high', '+1 card.'],
      do: [['orders', 2], ['coins', 1], ['tide', 'high', [['cards', 1]]]] },
    mender:   { n: 'Net Mender', k: 'crew', c: 3, t: 'Discard any number of cards, then draw that many plus one.', tide: ['low', '+1 order.'],
      do: [['tide', 'low', [['orders', 1]]], ['cycle', 1]] },
    rowboat:  { n: 'Rowboat', k: 'crew', c: 3, t: '+1 order, +2 cards. Then put a card from your hand on top of your deck.',
      do: [['orders', 1], ['cards', 2], ['topHand']] },
    gulls:    { n: 'Thieving Gulls', k: 'crew', c: 3, trouble: 1, t: '+1 coin. Each other crew turns over the top card of their deck. If it is a money card they discard it and you get +1 coin.',
      do: [['coins', 1], ['gulls']] },
    almanac:  { n: 'Tide Almanac', k: 'crew', c: 3, t: '+1 card, +1 order. Choose the tide. It counts as that tide for you until your turn ends.',
      do: [['cards', 1], ['orders', 1], ['setTide']] },
    fire:     { n: 'Signal Fire', k: 'crew', c: 3, t: '+1 order. +1 coin for each points card in your hand.', tide: ['high', '+2 coins for each instead.'],
      do: [['orders', 1], ['fire']] },
    smoke:    { n: 'Smokehouse', k: 'crew', c: 4, t: '+1 haul. The next 3 Sprats you play this turn are worth 1 extra coin each.',
      do: [['hauls', 1], ['sprats', 3]] },
    boatyard: { n: 'Boatyard', k: 'crew', c: 4, t: '+1 coin. Take a card costing up to 3.', tide: ['high', 'Up to 5 instead.'],
      do: [['coins', 1], ['tide', 'high', [['take', 5, 'disc']], [['take', 3, 'disc']]]] },
    bell:     { n: 'Diving Bell', k: 'crew', c: 4, t: '+1 order. Take a card from your discard pile into your hand.', tide: ['low', 'Take 2 instead.'],
      do: [['orders', 1], ['tide', 'low', [['fetch', 2]], [['fetch', 1]]]] },
    quay:     { n: 'Barter Quay', k: 'crew', c: 4, t: '+1 order. Return a card from your hand to the market. Take one costing up to 1 more into your hand.', tide: ['high', 'Up to 3 more instead.'],
      do: [['orders', 1], ['barter']] },
    wreck:    { n: 'Old Wreck', k: 'crew', c: 4, t: '+2 coins. You may sink this card to take one costing up to 5 and put it on top of your deck.',
      do: [['coins', 2], ['wreck']] },
    shoal:    { n: 'Silver Shoal', k: 'crew', c: 4, t: '+1 haul, +1 coin. Take a Mackerel.', tide: ['rising', 'Put it on top of your deck.'],
      do: [['hauls', 1], ['coins', 1], ['shoal']] },
    squall:   { n: 'Squall', k: 'crew', c: 4, trouble: 1, t: '+2 cards. Each other crew starts their next turn 1 coin down.', do: [['cards', 2], ['squall']] },
    puffins:  { n: 'Puffin Colony', k: 'beacon', c: 4, t: '1 Light for every 4 different cards you own.', per: 4 },
    longboat: { n: 'Longboat', k: 'crew', c: 5, t: '+3 cards.', tide: ['rising', '+1 order.'], do: [['cards', 3], ['tide', 'rising', [['orders', 1]]]] },
    fair:     { n: 'Harbour Fair', k: 'crew', c: 5, t: 'Choose two different ones: +2 cards, +2 orders, +2 coins, or +1 haul and sink a card.', do: [['fair']] },
    rats:     { n: 'Bilge Rats', k: 'crew', c: 5, trouble: 1, t: '+1 card, +1 coin. Each other crew takes a Tangleweed.', tide: ['rising', '+1 order.'],
      do: [['cards', 1], ['coins', 1], ['rats'], ['tide', 'rising', [['orders', 1]]]] },
    charts:   { n: 'Chart Room', k: 'crew', c: 5, t: '+1 order. Draw until you have 5 cards in hand.', tide: ['high', 'Draw until you have 6.'],
      do: [['orders', 1], ['tide', 'high', [['drawTo', 6]], [['drawTo', 5]]]] },
    oysters:  { n: 'Oyster Bed', k: 'catch', c: 5, coin: 2, lowcoin: 4, t: 'Worth 2 coins.', tide: ['low', 'Worth 4 coins.'] },
    keeper:   { n: 'Night Keeper', k: 'crew', c: 5, t: '+2 coins. Gain 1 Light straight away.', tide: ['rising', 'Gain 2 Light instead.'],
      do: [['coins', 2], ['tide', 'rising', [['light', 2]], [['light', 1]]]] },
    selkie:   { n: 'Selkie', k: 'crew', c: 5, t: 'Play a crew card costing up to 4 from your hand twice.', tide: ['high', 'It can cost any amount.'], do: [['twice']] },
    kraken:   { n: 'Kraken', k: 'crew', c: 6, trouble: 1, t: '+3 coins. Each other crew with 4 or more cards in hand discards one at random.', tide: ['high', '+1 card.'],
      do: [['coins', 3], ['kraken'], ['tide', 'high', [['cards', 1]]]] },
    // --- Below Deck: stow cards in your hold and start your next turn with them
    locker:   { n: 'Rope Locker', k: 'crew', x: 'deck', c: 2, t: '+1 card, +1 order. You may stow a card.', do: [['cards', 1], ['orders', 1], ['stow', 0, 1]] },
    ballast:  { n: 'Ballast Stones', k: 'crew', x: 'deck', c: 3, t: '+1 coin. Stow up to 2 cards. +1 coin for each.', do: [['coins', 1], ['stow', 0, 2, 'coin']] },
    cook:     { n: 'Galley Cook', k: 'crew', x: 'deck', c: 3, t: '+3 cards. Then stow 2 cards.', do: [['cards', 3], ['stow', 2, 2]] },
    bulkhead: { n: 'Bulkhead', k: 'crew', x: 'deck', c: 3, t: '+2 coins. Stow up to 2 cards. While your hold has cards in it, other crews’ trouble cannot touch you this round.', holdShield: 1, do: [['coins', 2], ['stow', 0, 2], ['guard']] },
    stowaway: { n: 'Stowaway', k: 'crew', x: 'deck', c: 4, t: '+2 coins. Next turn: +1 order and +1 coin.', do: [['coins', 2], ['next', 'orders', 1], ['next', 'coins', 1]] },
    crane:    { n: 'Cargo Crane', k: 'crew', x: 'deck', c: 4, t: '+1 coin. Put the top 3 cards of your deck into your hold.', do: [['coins', 1], ['load', 3]] },
    vault:    { n: 'Sunken Vault', k: 'beacon', x: 'deck', c: 5, per: 3, of: 'money', t: '1 Light for every 3 money cards you own, not counting Sprats.' },
    cask:     { n: 'Marked Cask', k: 'catch', x: 'deck', c: 5, coin: 2, t: 'Worth 2 coins. When you play it, put the top card of your deck into your hold.', do: [['load', 1]] },
    night:    { n: 'Night Shift', k: 'crew', x: 'deck', c: 5, t: '+1 card, +2 orders. You may stow up to 2 cards.', do: [['cards', 1], ['orders', 2], ['stow', 0, 2]] },
    quarter:  { n: 'Quartermaster', k: 'crew', x: 'deck', c: 5, t: '+1 card. Stow any number of cards, then draw that many.', do: [['cards', 1], ['stow', 0, 99, 'card']] },

    // --- Storm Season: everyone shares one storm. Whoever pushes it to 5 profits
    vane:     { n: 'Weather Vane', k: 'crew', x: 'storm', c: 2, t: '+1 card, +1 order. Storm +1.', do: [['cards', 1], ['orders', 1], ['storm', 1]] },
    glass:    { n: 'Barometer', k: 'crew', x: 'storm', c: 3, t: '+1 order. If the storm is at 3 or more, +2 cards. If not, +1 card and storm +1.', do: [['orders', 1], ['ifStorm', 3, [['cards', 2]], [['cards', 1], ['storm', 1]]]] },
    chaser:   { n: 'Cloud Chaser', k: 'crew', x: 'storm', c: 3, t: 'Storm +1. Then +1 coin for each step of the storm.', do: [['storm', 1], ['stormCoins']] },
    calm:     { n: 'Safe Anchorage', k: 'crew', x: 'storm', c: 3, t: '+1 card. Calm the storm to 0. +1 card for each step it drops.', do: [['cards', 1], ['calm']] },
    jar:      { n: 'Lightning Jar', k: 'catch', x: 'storm', c: 4, coin: 1, t: 'Worth 1 coin, and 1 more for every 2 steps of the storm.' },
    sail:     { n: 'Storm Sail', k: 'crew', x: 'storm', c: 4, t: '+3 cards. Storm +1. If the storm is then at 3 or more, +1 order.', do: [['cards', 3], ['storm', 1], ['ifStorm', 3, [['orders', 1]]]] },
    cove:     { n: 'Wreckers’ Cove', k: 'crew', x: 'storm', c: 4, t: '+1 coin. Take a card costing up to 2 more than the storm. Then storm +1.', do: [['coins', 1], ['stormTake'], ['storm', 1]] },
    shrine:   { n: 'Tempest Shrine', k: 'beacon', x: 'storm', c: 4, light: 2, t: '2 Light at the end of the game. When you buy this, storm +2.', buy: [['storm', 2]] },
    thunder:  { n: 'Thunderhead', k: 'crew', x: 'storm', c: 5, t: '+3 coins. Storm +2.', do: [['coins', 3], ['storm', 2]] },
    eye:      { n: 'Eye of the Storm', k: 'crew', x: 'storm', c: 6, t: '+2 cards, +2 orders. Storm +1.', do: [['cards', 2], ['orders', 2], ['storm', 1]] },

    // --- Harbour Favours: collect favours in town and call them in when it counts
    gossip:   { n: 'Dock Gossip', k: 'crew', x: 'town', c: 2, t: '+1 order, +1 favour.', tide: ['rising', '+1 card.'], do: [['orders', 1], ['favour', 1], ['tide', 'rising', [['cards', 1]]]] },
    debt:     { n: 'Old Debt', k: 'crew', x: 'town', c: 3, t: '+2 cards. You may spend 1 favour for +2 orders.', do: [['cards', 2], ['spend', 1, '+2 orders', [['orders', 2]]]] },
    clerk:    { n: 'Harbour Clerk', k: 'crew', x: 'town', c: 3, t: '+1 coin, +1 haul, +1 favour.', do: [['coins', 1], ['hauls', 1], ['favour', 1]] },
    crier:    { n: 'Town Crier', k: 'crew', x: 'town', c: 4, t: '+1 card, +1 order. You may spend 1 favour for +2 coins.', do: [['cards', 1], ['orders', 1], ['spend', 1, '+2 coins', [['coins', 2]]]] },
    petition: { n: 'Petition', k: 'crew', x: 'town', c: 4, t: '+1 coin. Sink up to 2 cards from your hand. +1 favour for each.', do: [['coins', 1], ['sinkHand', 0, 2, 'favour']] },
    purse:    { n: 'Guild Purse', k: 'catch', x: 'town', c: 4, coin: 1, t: 'Worth 1 coin. When you play it, +1 favour.', do: [['favour', 1]] },
    pilot:    { n: 'Bribed Pilot', k: 'crew', x: 'town', c: 4, trouble: 1, t: '+2 coins, +1 favour. Each other crew loses a favour. A crew with none discards the top card of their deck.', do: [['coins', 2], ['favour', 1], ['pilot']] },
    hall:     { n: 'Town Hall', k: 'beacon', x: 'town', c: 5, per: 2, of: 'favours', t: '1 Light for every 2 favours you have left, up to 4.' },
    broker:   { n: 'Ship Broker', k: 'crew', x: 'town', c: 5, t: '+2 coins. You may spend 2 favours to take a card costing up to 5.', do: [['coins', 2], ['spend', 2, 'take a card costing up to 5', [['take', 5, 'disc']]]] },
    feast:    { n: 'Mayor’s Feast', k: 'crew', x: 'town', c: 5, t: '+2 cards, +2 favours. You may spend 2 favours for +2 orders.', do: [['cards', 2], ['favour', 2], ['spend', 2, '+2 orders', [['orders', 2]]]] },
  };
  const SETS = {
    base: { n: 'Base set', d: 'The coast and its tides' },
    deck: { n: 'Below Deck', d: 'Stow cards and unload them next turn' },
    storm: { n: 'Storm Season', d: 'One shared storm, and a prize for breaking it' },
    town: { n: 'Harbour Favours', d: 'Collect favours and spend them at the right time' },
  };
  const setOf = id => C[id].x || 'base', STORM = 5;
  const BASE = ['sprat', 'mackerel', 'kingcrab', 'buoy', 'lamp', 'tower', 'weed'];
  const CREW = Object.keys(C).filter(id => !BASE.includes(id) && id !== 'deckhand');
  const TIDES = ['low', 'rising', 'high'];
  const TIDE_NAME = { low: 'Low tide', rising: 'Rising tide', high: 'High tide' };
  const PRESETS = [
    { n: 'First voyage', d: 'Friendly cards with no trouble', m: ['rockpool', 'knots', 'ferry', 'mender', 'fire', 'boatyard', 'shoal', 'longboat', 'charts', 'keeper'] },
    { n: 'Stormy water', d: 'Crews get in each other’s way', m: ['foghorn', 'scout', 'ferry', 'gulls', 'almanac', 'squall', 'smoke', 'rats', 'fair', 'kraken'] },
    { n: 'Deep water', d: 'Long chains and clever swaps', m: ['bottle', 'rowboat', 'ferry', 'almanac', 'bell', 'quay', 'wreck', 'puffins', 'selkie', 'oysters'] },
    { n: 'Packed hold', d: 'Below Deck with the base set', m: ['locker', 'cook', 'bulkhead', 'crane', 'vault', 'night', 'knots', 'ferry', 'boatyard', 'keeper'] },
    { n: 'Hurricane', d: 'Storm Season with the base set', m: ['vane', 'chaser', 'calm', 'jar', 'sail', 'eye', 'foghorn', 'ferry', 'shoal', 'fair'] },
    { n: 'Town politics', d: 'Harbour Favours with the base set', m: ['gossip', 'debt', 'crier', 'petition', 'hall', 'broker', 'pilot', 'rockpool', 'boatyard', 'longboat'] },
    { n: 'Everything afloat', d: 'A bit of every set', m: ['gossip', 'vane', 'ballast', 'chaser', 'clerk', 'crane', 'sail', 'night', 'broker', 'selkie'] },
  ];
  const HAND = 5;

  // small seeded generator kept in the state so every device agrees
  function rnd(s) { let a = (s.rng = (s.rng + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const clone = o => JSON.parse(JSON.stringify(o));
  // ten cards from the chosen sets: every set shows up, prices are spread out, and something gives extra orders
  function randomMarket(sets = ['base'], rand = Math.random) {
    const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    sets = Object.keys(SETS).filter(x => sets.includes(x)); if (!sets.length) sets = ['base'];
    const pool = mix(CREW.filter(id => sets.includes(setOf(id)))), out = [], each = Math.floor(10 / sets.length);
    const add = id => { if (id && out.length < 10 && !out.includes(id)) out.push(id); };
    add(pool.find(id => (C[id].do || []).some(o => o[0] === 'orders' && o[1] > 1)));
    for (const x of sets) for (const id of pool) if (setOf(id) === x && out.filter(y => setOf(y) === x).length < each) add(id);
    pool.forEach(add);
    if (!out.some(id => C[id].c === 5)) out[9] = pool.find(id => C[id].c === 5) || out[9];
    return sortMarket(out);
  }
  const sortMarket = m => m.slice().sort((a, b) => C[a].c - C[b].c || C[a].n.localeCompare(C[b].n));

  function create({ players, market, seed }) {
    const n = players.length;
    if (n < 2 || n > 6) throw Error('2 to 6 players');
    const beacons = n === 2 ? 8 : n <= 4 ? 12 : 15;
    const s = { ver: 2, v: 1, storm: 0, rng: seed | 0, order: [...BASE, ...sortMarket(market)], pile: {}, start: {}, sunk: [], turn: 0, round: 1, log: [], stack: [], ask: null, over: false, turns: 0 };
    for (const id of s.order) s.pile[id] = s.start[id] =
      id === 'sprat' ? 60 : id === 'mackerel' ? 40 : id === 'kingcrab' ? 30 : id === 'weed' ? 10 * (n - 1) : C[id].k === 'beacon' ? beacons : 10;
    s.pl = players.map(p => ({ id: p.id, name: p.name, bot: !!p.bot, deck: [], hand: [], disc: [], play: [], hold: [], fav: 0, safe: false, light: 0, next: { cards: 0, coins: 0, orders: 0 }, turns: 0 }));
    for (const p of s.pl) { p.deck = shuffle(s, [...Array(6).fill('sprat'), 'deckhand', 'deckhand', 'buoy', 'buoy']); draw(s, p, HAND); }
    s.turn = Math.floor(rnd(s) * n); s.first = s.turn;
    begin(s); return s;
  }
  const me = s => s.pl[s.turn];
  const roundTide = s => TIDES[(s.round - 1) % 3];
  const tide = s => (s.t && s.t.tide) || roundTide(s);
  const nextTide = s => TIDES[s.round % 3];
  function log(s, text, p = s.turn) { s.log.push({ p, r: s.round, n: s.turns, t: text }); if (s.log.length > 90) s.log.splice(0, s.log.length - 90); }
  function draw(s, p, n) { let got = 0; while (got < n) { if (!p.deck.length) { if (!p.disc.length) break; p.deck = shuffle(s, p.disc); p.disc = []; } p.hand.push(p.deck.pop()); got++; } return got; }
  function begin(s) {
    const p = me(s); s.turns++;
    s.t = { phase: 'crew', orders: 1, hauls: 1, coins: 0, sprats: 0, tide: null, played: [], bought: [] };
    p.safe = false;
    if (p.hold.length) { log(s, `unloads ${cards(p.hold.length)} from the hold`); p.hand.push(...p.hold); p.hold = []; }
    if (p.next.cards) { draw(s, p, p.next.cards); log(s, `starts with ${cards(p.next.cards)} extra`); }
    s.t.coins += p.next.coins; s.t.orders += p.next.orders; if (p.next.coins < 0) log(s, `starts ${-p.next.coins} coin${p.next.coins < -1 ? 's' : ''} down`);
    p.next = { cards: 0, coins: 0, orders: 0 }; phase(s);
  }
  // with nothing left to play, the turn moves on to the market by itself
  function phase(s) { if (s.t && !s.ask && s.t.phase === 'crew' && !(s.t.orders > 0 && me(s).hand.some(id => C[id].k === 'crew'))) s.t.phase = 'market'; }
  const cards = n => n + (n === 1 ? ' card' : ' cards');
  const coinOf = (s, id) => (C[id].lowcoin && tide(s) === 'low' ? C[id].lowcoin : C[id].coin || 0) + (id === 'jar' ? Math.floor(s.storm / 2) : 0) + (id === 'sprat' && s.t.sprats > 0 ? 1 : 0);
  function handCoins(s) { let sum = 0, sp = s.t.sprats; for (const id of me(s).hand) if (C[id].k === 'catch') { sum += coinOf(s, id); if (id === 'sprat') { if (sp <= 0 && s.t.sprats > 0) sum--; sp--; } } return sum; }

  function take(s, p, id, to = 'disc') {
    if (!s.pile[id]) return false;
    s.pile[id]--;
    if (to === 'hand') p.hand.push(id); else if (to === 'deck') p.deck.push(id); else p.disc.push(id);
    return true;
  }
  const others = s => s.pl.map((p, i) => [p, i]).filter(([, i]) => i !== s.turn);
  const shielded = p => p.hand.some(id => C[id].shield) || (p.safe && p.hold.length > 0);
  function trouble(s, fn) { for (const [p, i] of others(s)) if (shielded(p)) log(s, 'is safe from the trouble', i); else fn(p, i); }
  const affordable = (s, max) => s.order.filter(id => s.pile[id] > 0 && C[id].c <= max);

  // Each operation either finishes or sets s.ask and waits for an answer.
  const OPS = {
    cards: (s, p, [n]) => { draw(s, p, n); },
    orders: (s, p, [n]) => { s.t.orders += n; },
    hauls: (s, p, [n]) => { s.t.hauls += n; },
    coins: (s, p, [n]) => { s.t.coins += n; },
    light: (s, p, [n]) => { p.light += n; log(s, `gains ${n} Light`); },
    sprats: (s, p, [n]) => { s.t.sprats += n; },
    next: (s, p, [k, n]) => { p.next[k] += n; },
    drawTo: (s, p, [n]) => { draw(s, p, Math.max(0, n - p.hand.length)); },
    tide: (s, p, [t, a, b]) => { push(s, tide(s) === t ? a : b || []); },
    peekKeep: (s, p, [n]) => {
      const got = []; for (let i = 0; i < n; i++) { if (!p.deck.length) { if (!p.disc.length) break; p.deck = shuffle(s, p.disc); p.disc = []; } got.push(p.deck.pop()); }
      if (!got.length) return;
      s.ask = { type: 'pick', cards: got, min: 1, max: 1, text: 'Keep one card. The rest are discarded.', then: 'keep' };
    },
    sinkHand: (s, p, [min, max, extra]) => { if (p.hand.length) s.ask = { type: 'hand', min: Math.min(min, p.hand.length), max: Math.min(max, p.hand.length), text: max === 1 ? 'Choose a card to sink.' : `Choose up to ${max} cards to sink.`, verb: 'Sink', then: 'sink', extra }; },
    cycle: (s, p, [plus]) => { if (p.hand.length) s.ask = { type: 'hand', min: 0, max: p.hand.length, text: 'Choose any cards to discard. You draw that many plus one.', verb: 'Discard', then: 'cycle', plus }; else draw(s, p, plus); },
    topHand: (s, p) => { if (p.hand.length) s.ask = { type: 'hand', min: 1, max: 1, text: 'Choose a card to put on top of your deck.', verb: 'Put on deck', then: 'top' }; },
    gulls: s => trouble(s, (o, i) => {
      if (!o.deck.length) { o.deck = shuffle(s, o.disc); o.disc = []; } const id = o.deck.pop(); if (!id) return;
      if (C[id].k === 'catch') { o.disc.push(id); s.t.coins++; log(s, `loses ${art(id)} to the gulls`, i); } else { o.deck.push(id); log(s, `turns over ${art(id)}`, i); }
    }),
    setTide: s => { s.ask = { type: 'choice', options: TIDES.map(t => TIDE_NAME[t]), icons: TIDES, min: 1, max: 1, text: 'Choose the tide for the rest of your turn.', then: 'tide' }; },
    fire: (s, p) => { s.t.coins += p.hand.filter(id => C[id].k === 'beacon').length * (tide(s) === 'high' ? 2 : 1); },
    take: (s, p, [max, to]) => {
      const ids = affordable(s, max); if (ids.length) s.ask = { type: 'market', ids, text: `Take a card costing up to ${max}.`, then: 'take', to };
    },
    fetch: (s, p, [n]) => { if (p.disc.length) { n = Math.min(n, p.disc.length); s.ask = { type: 'pick', cards: p.disc.slice(), min: n, max: n, text: n === 1 ? 'Take a card from your discard pile.' : `Take ${n} cards from your discard pile.`, then: 'fetch' }; } },
    barter: (s, p) => { if (p.hand.length) s.ask = { type: 'hand', min: 0, max: 1, text: 'Choose a card to return to the market.', verb: 'Return', then: 'barter', only: p.hand.map((id, i) => id in s.pile ? i : -1).filter(i => i >= 0) }; if (s.ask && !s.ask.only.length) s.ask = null; },
    wreck: (s, p) => { if (p.play.includes('wreck') && affordable(s, 5).length) s.ask = { type: 'choice', options: ['Sink the Old Wreck', 'Keep it'], min: 1, max: 1, text: 'Sink this card to take one costing up to 5?', then: 'wreck' }; },
    shoal: (s, p) => { if (take(s, p, 'mackerel', tide(s) === 'rising' ? 'deck' : 'disc')) log(s, 'takes a Mackerel'); },
    squall: s => trouble(s, (o) => { o.next.coins = Math.max(-2, o.next.coins - 1); }),
    rats: s => trouble(s, (o, i) => { if (take(s, o, 'weed')) log(s, 'takes a Tangleweed', i); }),
    kraken: s => trouble(s, (o, i) => { if (o.hand.length >= 4) { const [id] = o.hand.splice(Math.floor(rnd(s) * o.hand.length), 1); o.disc.push(id); log(s, `loses ${art(id)} to the Kraken`, i); } }),
    // expansions
    stow: (s, p, [min, max, extra]) => { const h = p.hand.length; if (h) s.ask = { type: 'hand', min: Math.min(min, h), max: Math.min(max, h), text: max > 9 ? 'Choose any cards to stow for next turn. You draw that many.' : min ? `Choose ${cards(Math.min(min, h))} to stow for next turn.` : `Stow up to ${cards(max)} for next turn.`, verb: 'Stow', then: 'stow', extra }; },
    load: (s, p, [n]) => { const h = p.hand; p.hand = []; draw(s, p, n); p.hold.push(...p.hand); p.hand = h; },
    guard: (s, p) => { p.safe = true; },
    storm: (s, p, [n]) => {
      s.storm += n; if (s.storm < STORM) return;
      s.storm = 0; s.t.coins += 3; log(s, 'breaks the storm for 3 coins');
      trouble(s, (o, i) => { const lost = []; for (let k = 0; k < 2 && o.hand.length > 3; k++) lost.push(...o.hand.splice(Math.floor(rnd(s) * o.hand.length), 1)); o.disc.push(...lost); if (lost.length) log(s, `loses ${lost.map(art).join(' and ')} to the storm`, i); });
    },
    ifStorm: (s, p, [n, a, b]) => { push(s, s.storm >= n ? a : b || []); },
    stormCoins: s => { s.t.coins += s.storm; },
    calm: (s, p) => { const n = s.storm; s.storm = 0; draw(s, p, n); if (n) log(s, 'calms the storm'); },
    stormTake: s => { push(s, [['take', s.storm + 2, 'disc']]); },
    favour: (s, p, [n]) => { p.fav += n; },
    spend: (s, p, [n, what, ops]) => { if (p.fav >= n) s.ask = { type: 'choice', options: [`Spend ${n}`, 'Save them'], min: 1, max: 1, text: `Spend ${n} of your ${p.fav} favour${p.fav === 1 ? '' : 's'}: ${what}?`, then: 'spend', n, ops }; },
    pilot: s => trouble(s, (o, i) => { if (o.fav > 0) { o.fav--; log(s, 'loses a favour', i); } else { if (!o.deck.length) { o.deck = shuffle(s, o.disc); o.disc = []; } const id = o.deck.pop(); if (id) { o.disc.push(id); log(s, `loses ${art(id)} from their deck`, i); } } }),
    fair: s => { s.ask = { type: 'choice', options: ['+2 cards', '+2 orders', '+2 coins', '+1 haul and sink a card'], min: 2, max: 2, text: 'Choose two.', then: 'fair' }; },
    twice: (s, p) => { const only = p.hand.map((id, i) => C[id].k === 'crew' && (C[id].c <= 4 || tide(s) === 'high') ? i : -1).filter(i => i >= 0); if (only.length) s.ask = { type: 'hand', min: 0, max: 1, only, text: 'Choose a crew card to play twice.', verb: 'Play twice', then: 'twice' }; },
  };
  const art = id => (/^[AEIOU]/.test(C[id].n) ? 'an ' : 'a ') + C[id].n;
  const pull = (arr, idx) => idx.slice().sort((a, b) => b - a).map(i => arr.splice(i, 1)[0]).reverse();
  const THEN = {
    keep: (s, p, a, ids) => { p.hand.push(a.cards[ids[0]]); a.cards.forEach((id, i) => { if (i !== ids[0]) p.disc.push(id); }); },
    sink: (s, p, a, ids) => { const g = pull(p.hand, ids); s.sunk.push(...g); if (g.length) log(s, `sinks ${g.map(art).join(' and ')}`); if (a.extra === 'coinIfRising' && tide(s) === 'rising') s.t.coins += g.length; if (a.extra === 'favour') p.fav += g.length; },
    stow: (s, p, a, ids) => { p.hold.push(...pull(p.hand, ids)); if (a.extra === 'coin') s.t.coins += ids.length; if (a.extra === 'card') draw(s, p, ids.length); },
    spend: (s, p, a, ids) => { if (ids[0]) return; p.fav -= a.n; log(s, `spends ${a.n} favour${a.n > 1 ? 's' : ''}`); push(s, a.ops); },
    cycle: (s, p, a, ids) => { p.disc.push(...pull(p.hand, ids)); draw(s, p, ids.length + a.plus); },
    top: (s, p, a, ids) => { p.deck.push(...pull(p.hand, ids)); },
    tide: (s, p, a, ids) => { s.t.tide = TIDES[ids[0]]; log(s, `calls ${TIDE_NAME[s.t.tide].toLowerCase()}`); },
    take: (s, p, a, id) => { take(s, p, id, a.to); log(s, `takes ${art(id)}`); },
    fetch: (s, p, a, ids) => { p.hand.push(...pull(p.disc, ids)); },
    barter: (s, p, a, ids) => {
      if (!ids.length) return; const [id] = pull(p.hand, ids); s.pile[id]++; const max = C[id].c + (tide(s) === 'high' ? 3 : 1);
      log(s, `returns ${art(id)}`); s.ask = { type: 'market', ids: affordable(s, max), text: `Take a card costing up to ${max} into your hand.`, then: 'take', to: 'hand' };
    },
    wreck: (s, p, a, ids) => { if (ids[0] !== 0) return; p.play.splice(p.play.lastIndexOf('wreck'), 1); s.sunk.push('wreck'); log(s, 'sinks an Old Wreck'); s.ask = { type: 'market', ids: affordable(s, 5), text: 'Take a card costing up to 5. It goes on top of your deck.', then: 'take', to: 'deck' }; },
    fair: (s, p, a, ids) => { push(s, ids.slice().sort().flatMap(i => [[['cards', 2]], [['orders', 2]], [['coins', 2]], [['hauls', 1], ['sinkHand', 1, 1]]][i])); },
    twice: (s, p, a, ids) => { if (!ids.length) return; const [id] = pull(p.hand, ids); p.play.push(id); s.t.played.push(id); log(s, `plays ${art(id)} twice`); push(s, [...C[id].do, ...C[id].do]); },
  };
  function push(s, ops) { s.stack.unshift(...clone(ops)); }
  function run(s) { let guard = 0; while (!s.ask && s.stack.length) { if (++guard > 500) throw Error('runaway effect'); const [op, ...args] = s.stack.shift(); OPS[op](s, me(s), args); } }

  function valid(s, a, ans) {
    if (a.type === 'market') return a.ids.includes(ans);
    if (!Array.isArray(ans) || new Set(ans).size !== ans.length || ans.length < a.min || ans.length > a.max) return false;
    const n = a.type === 'hand' ? me(s).hand.length : a.type === 'pick' ? a.cards.length : a.options.length;
    return ans.every(i => Number.isInteger(i) && i >= 0 && i < n && (!a.only || a.only.includes(i)));
  }
  const canPlay = (s, i) => { const id = me(s).hand[i]; if (!id || s.ask || s.over) return false; return C[id].k === 'catch' || (C[id].k === 'crew' && s.t.orders > 0 && s.t.phase === 'crew'); };
  const canBuy = (s, id) => !s.ask && !s.over && s.t.hauls > 0 && s.pile[id] > 0 && s.t.coins >= C[id].c;

  /* act(state, action) returns a new state, or null if the action is not allowed.
     Actions: {a:'play',i} {a:'catch'} {a:'market'} {a:'buy',id} {a:'answer',v} {a:'end'}
     A turn has two steps: crew cards first, then money and buying. The first money played or card bought starts the second. */
  function act(s0, x) {
    if (s0.over) return null;
    const s = clone(s0), p = me(s);
    if (x.a === 'answer') {
      if (!s.ask || !valid(s, s.ask, x.v)) return null;
      const a = s.ask; s.ask = null; THEN[a.then](s, p, a, x.v); run(s);
    } else if (s.ask) return null;
    else if (x.a === 'play') {
      if (!canPlay(s, x.i)) return null;
      const id = p.hand[x.i];
      if (C[id].k === 'catch') { s.t.phase = 'market'; playCatch(s, p, x.i); }
      else { p.hand.splice(x.i, 1); p.play.push(id); s.t.played.push(id); s.t.orders--; log(s, `plays ${art(id)}`); push(s, C[id].do); run(s); }
    } else if (x.a === 'catch') {
      if (!p.hand.some(id => C[id].k === 'catch')) return null;
      s.t.phase = 'market'; for (let i = p.hand.length - 1; i >= 0; i--) if (C[p.hand[i]].k === 'catch') playCatch(s, p, i);
    } else if (x.a === 'market') { if (s.t.phase !== 'crew') return null; s.t.phase = 'market'; }
    else if (x.a === 'buy') {
      if (!canBuy(s, x.id)) return null;
      s.t.coins -= C[x.id].c; s.t.hauls--; take(s, p, x.id); s.t.bought.push(x.id); log(s, `buys ${art(x.id)}`); s.t.phase = 'market'; if (C[x.id].buy) { push(s, C[x.id].buy); run(s); }
    } else if (x.a === 'end') endTurn(s);
    else return null;
    phase(s); s.v++; return s;
  }
  function playCatch(s, p, i) { const [id] = p.hand.splice(i, 1); s.t.coins += coinOf(s, id); if (id === 'sprat' && s.t.sprats > 0) s.t.sprats--; p.play.push(id); if (C[id].do) { push(s, C[id].do); run(s); } }
  function endTurn(s) {
    const p = me(s); p.turns++;
    if (!s.t.bought.length) log(s, 'buys nothing');
    p.disc.push(...p.play, ...p.hand); p.play = []; p.hand = []; draw(s, p, HAND);
    const empty = s.order.filter(id => s.pile[id] === 0).length;
    if (!s.last && (s.pile.tower === 0 || empty >= (s.pl.length > 4 ? 4 : 3))) { s.last = true; log(s, 'brings on the last round'); }
    s.turn = (s.turn + 1) % s.pl.length;
    if (s.turn === s.first) { if (s.last) { s.over = true; s.t = null; s.result = score(s); return; } s.round++; }
    begin(s);
  }
  const owned = p => [...p.hold, ...p.deck, ...p.hand, ...p.disc, ...p.play];
  function lightOf(p) {
    const all = owned(p), n = { money: all.filter(id => C[id].k === 'catch' && id !== 'sprat').length, favours: Math.min(8, p.fav), kinds: new Set(all).size };
    return p.light + all.reduce((sum, id) => sum + (C[id].light || 0) + (C[id].per ? Math.floor(n[C[id].of || 'kinds'] / C[id].per) : 0), 0);
  }
  function score(s) {
    const r = s.pl.map((p, i) => ({ i, light: lightOf(p), beacons: owned(p).filter(id => C[id].k === 'beacon').length, cards: owned(p).length }));
    r.sort((a, b) => b.light - a.light || a.cards - b.cards);   // ties go to the leaner deck
    r.forEach((x, k) => { x.place = k && r[k - 1].light === x.light && r[k - 1].cards === x.cards ? r[k - 1].place : k + 1; });
    return r;
  }

  // ---- computer players -----------------------------------------------------
  const PRI = { almanac: 80, foghorn: 78, bottle: 77, scout: 76, ferry: 90, charts: 40, rowboat: 74, bell: 60, fire: 62, quay: 45, selkie: 70, longboat: 38, rats: 37, squall: 34, fair: 39, kraken: 36, keeper: 35, shoal: 30, boatyard: 24, wreck: 28, rockpool: 27, smoke: 26, gulls: 25, mender: 18, knots: 29, deckhand: 10 };
  const LIKE = { rats: 9, kraken: 9, keeper: 9, longboat: 8, fair: 8, charts: 7, selkie: 6, oysters: 8, squall: 6.5, shoal: 6, wreck: 5.5, ferry: 4.5, knots: 5, gulls: 4, scout: 3, rockpool: 4.5, bottle: 4, almanac: 3, rowboat: 4, foghorn: 3, fire: 2, smoke: 4, boatyard: 3.5, bell: 2.5, quay: 4, mender: 3, mackerel: 5.2, kingcrab: 11, deckhand: 0.5, sprat: 0, buoy: 0.2, lamp: 0.4, puffins: 0.3, tower: 20, weed: -9 };
  const pri = id => PRI[id] || (() => { const o = (C[id].do || []).filter(x => x[0] === 'orders').reduce((n, x) => n + x[1], 0); return o > 1 ? 85 : o ? 72 : 20 + C[id].c * 3; })();
  function want(s, id) {
    const p = me(s), all = owned(p), have = all.filter(x => x === id).length, left = s.pile.tower;
    let v = id in LIKE ? LIKE[id] : C[id].k === 'beacon' ? .4 : C[id].c * 1.45;
    const late = s.last || left <= Math.ceil(s.start.tower / 3) || s.turns / s.pl.length > 16;
    if (late) { if (id === 'lamp') v = 12; if (['puffins', 'vault', 'hall', 'shrine'].includes(id)) v = 9; if (id === 'buoy') v = left <= 2 || s.last ? 6 : 1; }
    if (C[id].k === 'crew') { const n = all.filter(x => C[x].k === 'crew').length; v -= have * 1.6 + Math.max(0, n - all.length * 0.4) * 1.2; if (late) v -= 4; }
    if (id === 'tower' && s.turns / s.pl.length < 5) v = 7;
    return v;
  }
  const junk = id => id === 'weed' ? 0 : id === 'sprat' ? 2 : id === 'buoy' ? 1 : id === 'deckhand' ? 3 : 4 + C[id].c;
  const best = (s, ids) => ids.slice().sort((a, b) => want(s, b) - want(s, a))[0];
  function botAnswer(s) {
    const a = s.ask, p = me(s), idx = p.hand.map((_, i) => i);
    if (a.type === 'market') return best(s, a.ids);
    if (a.type === 'choice') {
      if (a.then === 'tide') return [tide(s) === 'rising' ? 1 : p.hand.some(id => (C[id].tide || [])[0] === 'low') ? 0 : 2];
      if (a.then === 'spend') return [0];
      if (a.then === 'wreck') return [s.turns / s.pl.length > 6 ? 0 : 1];
      return p.hand.some(id => C[id].k === 'crew') ? [0, 1] : [0, 2];
    }
    if (a.type === 'pick') return a.cards.map((id, i) => i).sort((x, y) => val(a.cards[y]) - val(a.cards[x])).slice(0, a.max);
    const by = idx.slice().sort((x, y) => junk(p.hand[x]) - junk(p.hand[y]));
    switch (a.then) {
      case 'sink': return by.filter(i => junk(p.hand[i]) <= 2 && (p.hand[i] !== 'buoy' || !s.last)).slice(0, a.max).concat(by).filter((x, i, r) => r.indexOf(x) === i).slice(0, Math.max(a.min, Math.min(a.max, by.filter(i => junk(p.hand[i]) <= 2).length)));
      case 'stow': { const crew = idx.filter(i => C[p.hand[i]].k === 'crew' && s.t.orders < 1).slice(0, a.max); return a.extra === 'card' ? idx.filter(i => junk(p.hand[i]) <= 1 || (C[p.hand[i]].k === 'crew' && s.t.orders < 1)) : crew.concat(by.filter(i => !crew.includes(i))).slice(0, Math.max(a.min, crew.length)); }
      case 'cycle': return idx.filter(i => ['beacon', 'weed'].includes(C[p.hand[i]].k) || (C[p.hand[i]].k === 'crew' && s.t.orders < 1));
      case 'top': return [idx.slice().sort((x, y) => (C[p.hand[y]].k === 'crew' && s.t.orders < 1 ? 1 : 0) - (C[p.hand[x]].k === 'crew' && s.t.orders < 1 ? 1 : 0) || junk(p.hand[x]) - junk(p.hand[y]))[0]];
      case 'barter': { const i = by.find(i => a.only.includes(i) && junk(p.hand[i]) <= 4); return i === undefined ? [] : [i]; }
      case 'twice': return [a.only.slice().sort((x, y) => (PRI[p.hand[y]] < 60 ? C[p.hand[y]].c : 0) - (PRI[p.hand[x]] < 60 ? C[p.hand[x]].c : 0))[0]];
    }
    return idx.slice(0, a.min);
  }
  const val = id => C[id].k === 'crew' ? 3 + C[id].c : C[id].k === 'catch' ? 2 + C[id].c : -1;
  function botMove(s) {
    if (s.ask) return { a: 'answer', v: botAnswer(s) };
    const p = me(s);
    if (s.t.orders > 0 && s.t.phase === 'crew') {
      const o = p.hand.map((id, i) => [id, i]).filter(([id]) => C[id].k === 'crew' && (id !== 'knots' || p.hand.some(x => junk(x) <= 2))).sort((a, b) => pri(b[0]) - pri(a[0]));
      if (o.length) return { a: 'play', i: o[0][1] };
    }
    if (p.hand.some(id => C[id].k === 'catch')) return { a: 'catch' };
    const ids = s.order.filter(id => canBuy(s, id) && want(s, id) > 0.9);
    if (ids.length) return { a: 'buy', id: best(s, ids) };
    return { a: 'end' };
  }
  // Plays the current turn to its end. Used for computer players and to stand in for someone who left.
  function botTurn(s) { const t = s.turns; let g = 0; while (!s.over && s.turns === t) { const n = act(s, g++ > 200 ? { a: 'end' } : botMove(s)); if (!n) throw Error('bot made an illegal move'); s = n; } return s; }
  function runBots(s) { while (!s.over && me(s).bot) s = botTurn(s); return s; }

  return { C, SETS, setOf, STORM, BASE, CREW, TIDES, TIDE_NAME, PRESETS, create, act, canPlay, canBuy, coinOf, handCoins, tide, roundTide, nextTide, me, randomMarket, sortMarket, lightOf, owned, botMove, botTurn, runBots, valid, art };
})();
if (typeof module !== 'undefined') module.exports = Engine;
