/* Saltlight rules engine. Pure data in, pure data out: no DOM, no clock.
   The whole game is one JSON state. Only one player at a time has a decision to make
   (see driver), so a game can be passed around as a single document.

   A card is plain data, so the card editor can change any of them:
     n name · k kind (money, points, decree, tape) · x set · c cost · art picture
     coin money value · scoin [season, value] · light renown · per/of renown for every so many
     do [effects] · season [when, effects, instead?] · buy [effects when bought] · shield · txt own wording */
const Engine = (() => {
  const SEASONS = ['spring', 'harvest', 'winter'];
  const SEASON_NAME = { spring: 'Spring', harvest: 'Harvest', winter: 'Winter' };
  const s_ = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  const art = id => (/^[AEIOU]/.test(C[id].n) ? 'an ' : 'a ') + C[id].n;

  // Every effect a card can have. p lists its settings, t writes its rules text.
  // Settings: [default, min, max], a list of choices, 'card' (a basic card), 'fx' (more effects)
  // or 'opts' (several lists of effects to choose between). h explains the harder ones in the editor.
  const WHERE = { disc: 'discard pile', deck: 'top of your deck', hand: 'your hand' };
  const TYPE = { money: 'money', points: 'points', decree: 'decrees' }, ANY = { any: 'any card', ...TYPE };
  const one = k => ({ any: 'card', money: 'money card', points: 'points card', decree: 'decree' })[k || 'any'];
  const to_ = w => w === 'disc' ? '' : w === 'deck' ? ' and put it on top of your deck' : ' into your hand';
  // Things a card can count: [words before the number, one, many, words after, how to count it]
  const COUNT = {
    empty:   ['there are', 'empty pile', 'empty piles', 'in the market', s => emptyPiles(s)],
    hand:    ['you have', 'card', 'cards', 'in hand', (s, p) => p.hand.length],
    hmoney:  ['you have', 'money card', 'money cards', 'in hand', (s, p) => kinds(p.hand, 'money')],
    hpoints: ['you have', 'points card', 'points cards', 'in hand', (s, p) => kinds(p.hand, 'points')],
    hdecree: ['you have', 'decree', 'decrees', 'in hand', (s, p) => kinds(p.hand, 'decree')],
    deck:    ['you have', 'card', 'cards', 'left in your deck', (s, p) => p.deck.length],
    disc:    ['you have', 'card', 'cards', 'in your discard pile', (s, p) => p.disc.length],
    own:     ['you own', 'card', 'cards', 'in total', (s, p) => owned(p).length],
    played:  ['there have been', 'decree', 'decrees', 'played this turn', s => kinds(s.t.played, 'decree')],
    same:    ['there have been', 'copy of this card', 'copies of this card', 'played this turn', s => s.t.played.filter(id => id === s.t.cur).length],
    partner: ['you have', 'card from the other half of this split pile', 'cards from the other half of this split pile', 'in play', (s, p) => p.play.filter(id => id !== s.t.cur && (C[id].split === s.t.cur || C[s.t.cur] && C[s.t.cur].split === id)).length],
    bought:  ['there have been', 'card', 'cards', 'bought this turn', s => s.t.bought.length],
    moved:   ['the step before moved', 'card', 'cards', '', s => s.t.moved || 0],
    cost:    ['the cards moved by the step before cost', 'coin', 'coins', 'together', s => s.t.cost || 0],
    coins:   ['you have', 'coin', 'coins', 'to spend', s => s.t.coins],
    orders:  ['you have', 'order', 'orders', 'left', s => s.t.orders],
    houses:  ['there are', 'house', 'houses', 'in the game', s => s.pl.length],
    round:   ['it is at', 'round', 'rounds', '', s => s.round],
    heat:    ['the mountain is at', 'step of heat', 'steps of heat', '', s => s.heat],
    favours: ['you have', 'favour', 'favours', '', (s, p) => p.fav],
    packed:  ['you have', 'card', 'cards', 'in your caravan', (s, p) => p.hold.length],
  };
  const SUBJ = { empty: 'empty market piles', hand: 'cards in hand', hmoney: 'money cards in hand', hpoints: 'points cards in hand', hdecree: 'decrees in hand', deck: 'cards left in your deck', disc: 'cards in your discard pile', own: 'all cards you own', played: 'decrees played this turn', same: 'copies of this card played this turn', partner: 'other half of the split pile in play', bought: 'cards bought this turn', moved: 'cards moved by the step before', cost: 'cost of the cards just moved', coins: 'coins to spend', orders: 'orders left', houses: 'houses in the game', round: 'the round number', heat: 'heat', favours: 'your favours', packed: 'cards in your caravan' };
  const CMP = { min: 'at least', max: 'at most', eq: 'exactly' };
  const TARGET = { others: 'each other house', next: 'the next house', prev: 'the previous house', all: 'every house, you too' };
  const kinds = (ids, k) => ids.filter(id => C[id].k === k).length;
  let THEM = false;   // true while writing the text of effects that happen to another house
  const FX = {
    cards:     { g: 'Basics', l: 'Draw cards', p: [[1, 1, 9]], t: n => `+${s_(n, 'card')}`, s: 1 },
    orders:    { g: 'Basics', l: 'Extra orders', p: [[1, 1, 9]], t: n => `+${s_(n, 'order')}`, s: 1 },
    trades:    { g: 'Basics', l: 'Extra trades', p: [[1, 1, 9]], t: n => `+${s_(n, 'trade')}`, s: 1 },
    coins:     { g: 'Basics', l: 'Coins', p: [[1, 1, 9]], t: n => `+${s_(n, 'coin')}`, s: 1 },
    renown:    { g: 'Basics', l: 'Gain Renown now', p: [[1, 1, 9]], t: n => `+${n} Renown`, s: 1 },
    drawTo:    { g: 'Your cards', l: 'Draw up to a hand size', p: [[5, 1, 12]], t: n => `Draw until you have ${s_(n, 'card')} in hand.` },
    peek:      { g: 'Your cards', l: 'Look at top cards, keep one', p: [[3, 2, 8]], t: n => `Look at the top ${n} cards of your deck. Keep one in hand and discard the rest.` },
    cycle:     { g: 'Your cards', l: 'Discard any, draw that many', p: [[0, 0, 5]], t: n => `Discard any number of cards, then draw that many${n ? ` plus ${n}` : ''}.` },
    discard:   { g: 'Your cards', l: 'Discard cards', p: [[1, 1, 5]], t: n => `Discard ${s_(n, 'card')}.` },
    topHand:   { g: 'Your cards', l: 'Put a hand card on your deck', p: [], t: () => 'Put a card from your hand on top of your deck.' },
    fetch:     { g: 'Your cards', l: 'Take back from your discard pile', p: [[1, 1, 5]], t: n => `Take ${n === 1 ? 'a card' : n + ' cards'} from your discard pile into your hand.` },
    twice:     { g: 'Your cards', l: 'Play a decree twice', p: [[4, 2, 99]], t: n => `Play a decree${n > 20 ? '' : ` costing up to ${n}`} from your hand twice.` },
    banish:    { g: 'Banish and take', l: 'Banish cards from hand', p: [[0, 0, 5], [2, 1, 9], { none: 'no bonus', coin: '+1 coin each', favour: '+1 favour each' }], t: (a, b, x) => `${a === b ? `Banish ${s_(b, 'card')}` : b === 1 ? 'You may banish a card' : `Banish up to ${s_(b, 'card')}`} from your hand.${{ coin: ' +1 coin for each.', favour: ' +1 favour for each.' }[x] || ''}` },
    take:      { g: 'Banish and take', l: 'Take a card from the market', p: [[3, 0, 15], WHERE, ANY], t: (n, w, k) => `Take a ${one(k)} costing up to ${n}${to_(w)}.` },
    gain:      { g: 'Banish and take', l: 'Take a basic card', p: ['card', WHERE], t: (id, w) => `Take ${art(id)}${to_(w)}.` },
    swap:      { g: 'Banish and take', l: 'Return a card, take a dearer one', p: [[1, 0, 6]], t: n => `Return a card from your hand to the market. Take one costing up to ${n} more into your hand.` },
    cashIn:    { g: 'Banish and take', l: 'Banish this card to take another', p: [[5, 0, 12]], t: n => `You may banish this card to take one costing up to ${n} and put it on top of your deck.` },
    perPoints: { g: 'Money', l: 'Coins for points cards in hand', p: [[1, 1, 4]], t: n => `+${s_(n, 'coin')} for each points card in your hand.` },
    grain:     { g: 'Money', l: 'Grain is worth more', p: [[3, 1, 9]], t: n => `The next ${n} Grain you play this turn are worth 1 extra coin each.` },
    chooseTwo: { g: 'Choices', l: 'Choose two rewards', p: [], t: () => 'Choose two different ones: +2 cards, +2 orders, +2 coins, or +1 trade and banish a card.' },
    setSeason: { g: 'Choices', l: 'Choose the season', p: [], t: () => 'Choose the season. It counts as that season for you until your turn ends.' },
    nextCards: { g: 'Next turn', l: 'More cards next turn', p: [[1, 1, 5]], t: n => `Next turn: +${s_(n, 'card')}.` },
    nextOrders:{ g: 'Next turn', l: 'More orders next turn', p: [[1, 1, 5]], t: n => `Next turn: +${s_(n, 'order')}.` },
    nextCoins: { g: 'Next turn', l: 'More coins next turn', p: [[1, 1, 5]], t: n => `Next turn: +${s_(n, 'coin')}.` },
    nextTrades:{ g: 'Next turn', l: 'More trades next turn', p: [[1, 1, 5]], t: n => `Next turn: +${s_(n, 'trade')}.` },
    later:     { g: 'Next turn', l: 'Do something next turn', p: ['fx'], h: 'The steps inside wait until your next turn starts.', t: a => `At the start of your next turn: ${sub(a)}` },
    extraTurn: { g: 'Next turn', l: 'Take an extra turn', p: [], h: 'Does nothing during an extra turn, so turns can’t go on forever.', t: () => 'Take an extra turn after this one, unless this is already an extra turn.' },
    control:   { g: 'Next turn', l: 'Play a turn for the next house', p: [{ you: 'you get the cards', them: 'they keep the cards' }], h: 'You see their hand and make every choice. Does nothing during an extra turn.', t: k => `After this turn, the next house takes an extra turn, and you play it for them. ${k === 'you' ? 'You get the cards they buy or take in it.' : 'They keep the cards they buy or take in it.'}` },
    ifThen:    { g: 'Logic', l: 'If something is true', p: [SUBJ, CMP, [1, 0, 30], 'fx', 'fx'], h: 'Checks a number, then does one thing or another.', t: (k, m, n, a, b) => `If ${n === 1 ? COUNT[k][0].replace('there are', 'there is').replace('have been', 'has been') : COUNT[k][0]} ${CMP[m]} ${n} ${COUNT[k][n === 1 ? 1 : 2]}${COUNT[k][3] ? ' ' + COUNT[k][3] : ''}: ${sub(a)}${b && b.length ? ` If not: ${sub(b)}` : ''}` },
    each:      { g: 'Logic', l: 'For every…', p: [SUBJ, [1, 1, 10], 'fx'], h: 'Counts something and repeats the steps that many times.', t: (k, n, a) => `For every ${n === 1 ? COUNT[k][1] : n + ' ' + COUNT[k][2]}${k === 'moved' ? ' the step before moved' : k === 'cost' ? ' the cards just moved cost' : COUNT[k][3] ? ' ' + COUNT[k][3] : ''}: ${sub(a)}` },
    choose:    { g: 'Logic', l: 'Choose between options', p: [[1, 1, 4], 'opts'], h: 'Each option can have several steps.', t: (n, o) => `Choose ${n === 1 ? 'one' : n}: ${o.map(a => (a.length ? sub(a) : 'nothing').replace(/\.$/, '')).join('; or ')}.` },
    may:       { g: 'Logic', l: 'You may…', p: ['fx'], h: 'The player can say no.', t: a => `You may do this: ${sub(a)}` },
    repeat:    { g: 'Logic', l: 'Repeat steps', p: [[2, 2, 5], 'fx'], t: (n, a) => `Do this ${n === 2 ? 'twice' : n + ' times'}: ${sub(a)}` },
    others:    { g: 'Other houses', l: 'Make other houses do something', p: [TARGET, { trouble: 'counts as trouble', gift: 'a gift, can’t be blocked' }, 'fx'], h: 'The steps inside happen to them, and they make the choices.', t: (w, x, a) => { const was = THEM; THEM = true; const z = textOf(a) || 'nothing yet.'; THEM = was; const q = { others: 'Each other house', next: 'The next house', prev: 'The previous house', all: 'Every house, you too,' }[w]; return `${q} does this: ${wrap(a, z)}`; } },
    pass:      { g: 'Other houses', l: 'Everyone passes cards', p: [[1, 1, 3], { next: 'to the next house', prev: 'to the previous house' }], h: 'Everyone chooses first, then all cards move at once.', t: (n, d) => `Every house, you too, passes ${n === 1 ? 'a card' : n + ' cards'} from hand to the ${d === 'prev' ? 'previous' : 'next'} house, all at once.` },
    challenge: { g: 'Other houses', l: 'Show a card they can’t match', p: ['fx'], h: 'The steps happen only if the next house has no copy of the card in hand.', t: a => `Show a card from your hand. If the next house has no copy of it in hand: ${sub(a)}` },
    dig:       { g: 'Your cards', l: 'Turn over cards until you find some', p: [[1, 1, 5], TYPE, WHERE], t: (n, k, w) => `Turn over cards from your deck until you find ${n === 1 ? 'a ' + one(k) : `${n} ${one(k)}s`}. Put ${n === 1 ? 'it' : 'them'} ${{ hand: 'into your hand', deck: 'on top of your deck', disc: 'in your discard pile' }[w]} and discard the rest.` },
    sift:      { g: 'Your cards', l: 'Turn over top cards, keep one type', p: [[3, 1, 8], TYPE, { disc: 'discard the rest', deck: 'put the rest back' }], t: (n, k, w) => `Turn over the top ${n === 1 ? 'card' : n + ' cards'} of your deck. Put every ${one(k)} into your hand and ${w === 'deck' ? 'put the rest back on top' : 'discard the rest'}.` },
    playTop:   { g: 'Your cards', l: 'Play the top card of your deck', p: [], t: () => 'Turn over the top card of your deck. If it is a decree, play it. If not, discard it.' },
    discardTo: { g: 'Your cards', l: 'Discard down to a hand size', p: [[3, 0, 9]], t: n => `Discard down to ${s_(n, 'card')} in hand.` },
    discardHand: { g: 'Your cards', l: 'Discard the whole hand', p: [], t: () => 'Discard your hand.' },
    banishTop: { g: 'Banish and take', l: 'Banish the top card of a deck', p: [], t: () => 'Banish the top card of your deck.' },
    burn:      { g: 'Banish and take', l: 'Banish this card', p: [], t: () => 'Banish this card.' },
    salvage:   { g: 'Banish and take', l: 'Take a banished card', p: [[5, 0, 15], WHERE], t: (n, w) => `Take a banished card costing up to ${n}${to_(w)}.` },
    borrow:    { g: 'Market', l: 'Play a decree straight from the market', p: [[4, 0, 15]], t: n => `Play a decree from the market costing up to ${n}. It stays in the market.` },
    bazaar:    { g: 'Market', l: 'Buy from outside this game', p: [[3, 1, 6], { free: 'without using a trade', trade: 'using a trade' }], h: 'Shows cards that aren’t in this game’s market.', t: (n, f) => `Look at ${s_(n, 'card')} from outside this game. You may buy one${f === 'free' ? ' without using a trade' : ', using a trade'}.` },
    cheaper:   { g: 'Market', l: 'Cards cost less this turn', p: [[1, 1, 5]], t: n => `Cards cost ${n} less this turn.` },
    thin:      { g: 'Market', l: 'Banish a copy from this card’s pile', p: [], h: 'Good for split piles: it brings the lower half closer.', t: () => 'Banish a copy of this card from its market pile.' },
    double:    { g: 'Money', l: 'Double your coins', p: [], t: () => 'Double the coins you have.' },
    raid:      { g: 'Trouble for others', x: 1, l: 'Raid their top card', p: [], t: () => 'Each other house turns over the top card of their deck. If it is money they discard it and you get +1 coin.' },
    mill:      { g: 'Trouble for others', x: 1, l: 'They discard their top card', p: [], t: () => 'Each other house discards the top card of their deck.' },
    levy:      { g: 'Trouble for others', x: 1, l: 'They start with fewer coins', p: [[1, 1, 2]], t: n => `Each other house starts their next turn ${s_(n, 'coin')} down.` },
    tape:      { g: 'Trouble for others', x: 1, l: 'They take Red Tape', p: [], t: () => 'Each other house takes a Red Tape.' },
    hit:       { g: 'Trouble for others', x: 1, l: 'They lose a random hand card', p: [], t: () => 'Each other house with 4 or more cards in hand discards one at random.' },
    pack:      { g: 'Desert Caravans', l: 'Pack hand cards for next turn', p: [[0, 0, 5], [2, 1, 99], { none: 'no bonus', coin: '+1 coin each', card: '+1 card each' }], t: (a, b, x) => `${a === b ? `Pack ${s_(b, 'card')}` : b > 20 ? 'Pack any number of cards' : a ? `Pack ${a} to ${b} cards` : `You may pack up to ${s_(b, 'card')}`}.${{ coin: ' +1 coin for each.', card: ' +1 card for each.' }[x] || ''}` },
    load:      { g: 'Desert Caravans', l: 'Pack cards from your deck', p: [[1, 1, 6]], t: n => `Pack the top ${n === 1 ? 'card' : n + ' cards'} of your deck.` },
    guard:     { g: 'Desert Caravans', l: 'Caravan keeps you safe', p: [], t: () => 'While your caravan has cards in it, trouble cannot touch you this round.' },
    heat:      { g: 'Fire Mountain', l: 'Raise the heat', p: [[1, 1, 5]], t: n => `Heat +${n}.` },
    ifHeat:    { g: 'Fire Mountain', l: 'If the mountain is hot', p: [[3, 1, 4], 'fx', 'fx'], t: (n, a, b) => `If the heat is at ${n} or more: ${sub(a)}${b && b.length ? ` If not: ${sub(b)}` : ''}` },
    heatCoins: { g: 'Fire Mountain', l: 'Coins for the heat', p: [], t: () => '+1 coin for each step of heat.' },
    cool:      { g: 'Fire Mountain', l: 'Cool the mountain, draw cards', p: [], t: () => 'Cool the mountain to 0. +1 card for each step it drops.' },
    heatTake:  { g: 'Fire Mountain', l: 'Take a card by heat', p: [[2, 0, 6]], t: n => `Take a card costing up to ${n} more than the heat.` },
    favour:    { g: 'Court of Masks', l: 'Gain favours', p: [[1, 1, 5]], t: n => `+${s_(n, 'favour')}`, s: 1 },
    spend:     { g: 'Court of Masks', l: 'Spend favours for more', p: [[1, 1, 5], 'fx'], t: (n, a) => `You may spend ${s_(n, 'favour')}: ${sub(a)}` },
    blackmail: { g: 'Court of Masks', x: 1, l: 'They lose a favour', p: [], t: () => 'Each other house loses a favour. A house with none discards the top card of their deck.' },
  };
  // several steps inside another effect go in brackets, so it is clear where it ends
  const wrap = (fx, x) => fx.length > 1 && /\. ./.test(x) ? `(${low(x).replace(/\.$/, '')}).` : low(x);
  const sub = fx => fx && fx.length ? wrap(fx, textOf(fx)) : 'nothing yet.';
  const low = t => t.charAt(0).toLowerCase() + t.slice(1);
  // short effects are joined with commas, longer ones are sentences
  function textOf(fx) {
    if (!fx || !fx.length) return '';
    let out = [], run = [];
    const flush = () => { if (run.length) out.push(run.join(', ') + '.'); run = []; };
    for (const [op, ...a] of fx || []) { const f = FX[op]; if (f.s) run.push(f.t(...a) + (THEM && ['coins', 'orders', 'trades'].includes(op) ? ' next turn' : '')); else { flush(); out.push(f.t(...a)); } }
    flush(); return out.join(' ');
  }

  const BUILTIN = {
    grain:    { n: 'Grain', k: 'money', c: 0, coin: 1 },
    salt:     { n: 'Salt', k: 'money', c: 3, coin: 2 },
    silk:     { n: 'Silk', k: 'money', c: 7, coin: 4 },
    stone:    { n: 'Milestone', k: 'points', c: 2, light: 1 },
    aqueduct: { n: 'Aqueduct', k: 'points', c: 5, light: 3 },
    wonder:   { n: 'Great Wonder', k: 'points', c: 9, light: 7 },
    tape:     { n: 'Red Tape', k: 'tape', c: 0, light: -1 },
    farmhand: { n: 'Farmhand', k: 'decree', c: 2, do: [['cards', 1], ['coins', 1]] },

    // --- The Heartland: the base set. Plain cards that always do the same thing
    falcon:   { n: 'Falcon Scout', k: 'decree', c: 2, do: [['orders', 1], ['peek', 3]] },
    fields:   { n: 'River Fields', k: 'decree', c: 2, do: [['coins', 2]] },
    auditor:  { n: 'Auditor', k: 'decree', c: 3, do: [['coins', 1], ['banish', 0, 2, 'none']] },
    hounds:   { n: 'Palace Hounds', k: 'decree', c: 2, shield: 1, do: [['cards', 1], ['orders', 1]] },
    pigeon:   { n: 'Courier Pigeon', k: 'decree', c: 2, do: [['cards', 2], ['discard', 1]] },
    iceroad:  { n: 'Ice Road', k: 'decree', c: 3, do: [['orders', 2], ['coins', 1]] },
    seeds:    { n: 'Seed Keeper', k: 'decree', c: 3, do: [['coins', 1], ['cycle', 0]] },
    surveyor: { n: 'Surveyor', k: 'decree', c: 3, do: [['orders', 1], ['cards', 2], ['topHand']] },
    riders:   { n: 'Tax Riders', k: 'decree', c: 3, do: [['coins', 2], ['mill']] },
    calendar: { n: 'Star Calendar', k: 'decree', c: 5, do: [['cards', 2], ['orders', 2], ['topHand']] },
    parade:   { n: 'Lantern Parade', k: 'decree', c: 4, do: [['orders', 1], ['trades', 1], ['coins', 2]] },
    granary:  { n: 'Granary', k: 'decree', c: 4, do: [['cards', 2], ['trades', 1]] },
    bricks:   { n: 'Brickworks', k: 'decree', c: 3, do: [['coins', 1], ['take', 3, 'disc']] },
    records:  { n: 'Hall of Records', k: 'decree', c: 4, do: [['orders', 1], ['fetch', 1]] },
    exchange: { n: 'Exchange House', k: 'decree', c: 4, do: [['orders', 1], ['swap', 1]] },
    fort:     { n: 'Crumbling Fort', k: 'decree', c: 4, do: [['coins', 2], ['cashIn', 5]] },
    mine:     { n: 'Salt Mine', k: 'decree', c: 4, do: [['trades', 1], ['coins', 1], ['gain', 'salt', 'disc']] },
    levy:     { n: 'Road Levy', k: 'decree', c: 4, do: [['cards', 1], ['coins', 2]] },
    mosaic:   { n: 'Great Mosaic', k: 'points', c: 5, light: 2, buy: [['gain', 'salt', 'disc']] },
    barge:    { n: 'River Barge', k: 'decree', c: 5, do: [['cards', 3], ['trades', 1]] },
    gates:    { n: 'Four Gates', k: 'decree', c: 6, do: [['cards', 1], ['orders', 1], ['coins', 2]] },
    pushers:  { n: 'Paper Pushers', k: 'decree', c: 5, do: [['cards', 1], ['coins', 1], ['tape']] },
    maps:     { n: 'Map Room', k: 'decree', c: 5, do: [['cards', 4], ['discard', 1]] },
    grove:    { n: 'Cherry Grove', k: 'money', c: 5, coin: 2, do: [['cards', 1]] },
    poet:     { n: 'Court Poet', k: 'decree', c: 5, do: [['cards', 2], ['coins', 1], ['banish', 0, 1, 'none']] },
    twins:    { n: 'Twin Regents', k: 'decree', c: 4, do: [['twice', 4]] },
    siege:    { n: 'Siege Tower', k: 'decree', c: 6, do: [['coins', 3], ['hit']] },

    // --- Desert Caravans: pack cards today and they arrive next turn
    saddle:   { n: 'Saddlebag', k: 'decree', x: 'desert', c: 2, do: [['cards', 1], ['orders', 1], ['pack', 0, 1, 'none']] },
    scales:   { n: 'Spice Scales', k: 'decree', x: 'desert', c: 3, do: [['coins', 1], ['pack', 0, 2, 'coin']] },
    cook:     { n: 'Camp Cook', k: 'decree', x: 'desert', c: 3, do: [['cards', 3], ['pack', 2, 2, 'none']] },
    camp:     { n: 'Walled Camp', k: 'decree', x: 'desert', c: 3, do: [['coins', 2], ['pack', 0, 2, 'none'], ['guard']] },
    guide:    { n: 'Desert Guide', k: 'decree', x: 'desert', c: 4, do: [['coins', 2], ['nextOrders', 1], ['nextCoins', 1]] },
    camels:   { n: 'Camel Train', k: 'decree', x: 'desert', c: 4, do: [['coins', 1], ['load', 3]] },
    palace:   { n: 'Buried Palace', k: 'points', x: 'desert', c: 5, per: 3, of: 'money' },
    amphora:  { n: 'Sealed Amphora', k: 'money', x: 'desert', c: 5, coin: 2, do: [['load', 1]] },
    march:    { n: 'Night March', k: 'decree', x: 'desert', c: 5, do: [['cards', 1], ['orders', 2], ['pack', 0, 2, 'none']] },
    master:   { n: 'Caravan Master', k: 'decree', x: 'desert', c: 5, do: [['cards', 1], ['pack', 0, 99, 'card']] },

    // --- Fire Mountain: everyone shares one volcano. Whoever wakes it profits
    ash:      { n: 'Ash Reader', k: 'decree', x: 'fire', c: 2, do: [['cards', 1], ['orders', 1], ['heat', 1]] },
    watcher:  { n: 'Smoke Watcher', k: 'decree', x: 'fire', c: 3, do: [['orders', 1], ['ifHeat', 3, [['cards', 2]], [['cards', 1], ['heat', 1]]]] },
    lava:     { n: 'Lava Miner', k: 'decree', x: 'fire', c: 3, do: [['heat', 1], ['heatCoins']] },
    rite:     { n: 'Cooling Rite', k: 'decree', x: 'fire', c: 3, do: [['cards', 1], ['cool']] },
    ember:    { n: 'Ember Glass', k: 'money', x: 'fire', c: 4, coin: 1, hot: 2 },
    drums:    { n: 'Ember Drums', k: 'decree', x: 'fire', c: 4, do: [['cards', 3], ['heat', 1], ['ifHeat', 3, [['orders', 1]], []]] },
    cinder:   { n: 'Cinder Bazaar', k: 'decree', x: 'fire', c: 4, do: [['coins', 1], ['heatTake', 2], ['heat', 1]] },
    crater:   { n: 'Crater Temple', k: 'points', x: 'fire', c: 4, light: 2, buy: [['heat', 2]] },
    wagon:    { n: 'Fire Wagon', k: 'decree', x: 'fire', c: 5, do: [['coins', 3], ['heat', 2]] },
    phoenix:  { n: 'Phoenix Nest', k: 'decree', x: 'fire', c: 6, do: [['cards', 2], ['orders', 2], ['heat', 1]] },

    // --- Court of Masks: collect favours at the palace and call them in when it counts
    whisper:  { n: 'Palace Whisper', k: 'decree', x: 'court', c: 3, do: [['cards', 1], ['orders', 1], ['favour', 1]] },
    promise:  { n: 'Old Promise', k: 'decree', x: 'court', c: 3, do: [['cards', 2], ['spend', 1, [['orders', 2]]]] },
    scribe:   { n: 'Court Scribe', k: 'decree', x: 'court', c: 3, do: [['coins', 1], ['trades', 1], ['favour', 1]] },
    herald:   { n: 'Masked Herald', k: 'decree', x: 'court', c: 4, do: [['cards', 1], ['orders', 1], ['spend', 1, [['coins', 2]]]] },
    petition: { n: 'Petition', k: 'decree', x: 'court', c: 4, do: [['coins', 1], ['banish', 0, 2, 'favour']] },
    purse:    { n: 'Perfumed Purse', k: 'money', x: 'court', c: 4, coin: 1, do: [['favour', 1]] },
    blackmail:{ n: 'Blackmailer', k: 'decree', x: 'court', c: 4, do: [['coins', 2], ['favour', 1], ['blackmail']] },
    mirrors:  { n: 'Hall of Mirrors', k: 'points', x: 'court', c: 5, per: 2, of: 'favours' },
    match:    { n: 'Matchmaker', k: 'decree', x: 'court', c: 5, do: [['coins', 2], ['spend', 2, [['take', 5, 'disc']]]] },
    banquet:  { n: 'Midnight Banquet', k: 'decree', x: 'court', c: 5, do: [['cards', 2], ['favour', 2], ['spend', 2, [['orders', 2]]]] },
  };
  const BASE = ['grain', 'salt', 'silk', 'stone', 'aqueduct', 'wonder', 'tape'], FIXED = [...BASE, 'farmhand'];
  const SETS = {
    base: { n: 'The Heartland', d: 'The base game: short, plain cards' },
    desert: { n: 'Desert Caravans', d: 'Pack cards today and unload them next turn' },
    fire: { n: 'Fire Mountain', d: 'One shared volcano, and a prize for waking it' },
    court: { n: 'Court of Masks', d: 'Collect favours and spend them at the right time' },
    mine: { n: 'Your cards', d: 'Cards you made in the card editor' },
  };
  const OF = { kinds: 'different cards', money: 'money cards', decrees: 'decrees', favours: 'favours' };

  // C holds the cards in force right now: the built-in ones plus any edits.
  // Edits travel inside a game as one string, so everyone at a table plays with the same cards.
  const C = {}, DEEP = 4; let inForce = null;
  const clean = (t, n) => String(t == null ? '' : t).replace(/[<>&"`]/g, '').replace(/'/g, '’').replace(/\s+/g, ' ').slice(0, n);
  const num = (v, a, b, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  let room = 0;   // how many more effects the card being cleaned may hold
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function cleanFx(list, depth = 0) {
    if (!Array.isArray(list) || depth > DEEP) return [];
    return list.slice(0, 8).filter(f => Array.isArray(f) && has(FX, f[0]) && room-- > 0).map(([op, ...a]) => {
      const out = FX[op].p.map((p, i) => p === 'fx' ? cleanFx(a[i], depth + 1) : p === 'opts' ? [0, 1, 2, 3, 4].slice(0, Array.isArray(a[i]) ? Math.max(2, a[i].length) : 2).map(k => cleanFx((a[i] || [])[k], depth + 1)) : p === 'card' ? (BASE.includes(a[i]) ? a[i] : 'salt') : Array.isArray(p) ? num(a[i], p[1], p[2], p[0]) : has(p, a[i]) ? a[i] : Object.keys(p)[0]);
      if ((op === 'banish' || op === 'pack') && out[0] > out[1]) out[0] = out[1];
      if (op === 'choose') out[0] = Math.min(out[0], out[1].length - 1);
      return [op, ...out];
    });
  }
  const isId = id => /^[a-z][a-z0-9]{1,15}$/.test(id) && !(id in Object.prototype);
  // Makes any card data safe and complete. Used for edits from this device and from other players alike.
  function cleanCard(id, d) {
    if (!d || typeof d !== 'object') return null; room = 80;
    const fixed = FIXED.includes(id), b = BUILTIN[id], k = fixed ? b.k : ['money', 'points', 'decree'].includes(d.k) ? d.k : 'decree';
    const o = { n: clean(d.n, 22).trim() || 'Unnamed card', k, c: num(d.c, 0, 15, 2) };
    if (typeof d.art === 'string' && isId(d.art)) o.art = d.art;
    if (!fixed) { const x = Object.prototype.hasOwnProperty.call(SETS, d.x) ? d.x : 'mine'; if (x !== 'base') o.x = x; }
    if (k === 'money') { o.coin = num(d.coin, 0, 12, 1); if (Array.isArray(d.scoin) && SEASONS.includes(d.scoin[0])) o.scoin = [d.scoin[0], num(d.scoin[1], 0, 12, 2)]; if (d.hot) o.hot = num(d.hot, 1, 5, 2); }
    if (k === 'points' || k === 'tape') { o.light = num(d.light, -5, 20, 0); if (d.per) { o.per = num(d.per, 1, 12, 3); o.of = OF[d.of] ? d.of : 'kinds'; } }
    if (k === 'money' || k === 'decree') { o.do = cleanFx(d.do); if (Array.isArray(d.season) && SEASONS.includes(d.season[0])) { const f = cleanFx(d.season[1]); if (f.length && k === 'decree') o.season = [d.season[0], f, d.season[2] ? 1 : 0]; } }
    if (k !== 'tape') { const f = cleanFx(d.buy); if (f.length) o.buy = f; for (const w of ['gain', 'lost']) { const g = cleanFx(d[w]); if (g.length) o[w] = g; } }
    if (k === 'decree') { const f = cleanFx(d.react); if (f.length) o.react = f; }
    if (!fixed && typeof d.split === 'string' && isId(d.split) && d.split !== id && !FIXED.includes(d.split)) o.split = d.split;
    if (k === 'decree' && d.shield) o.shield = 1;
    const t = clean(d.txt, 400).trim(); if (t) o.txt = t;
    return o;
  }
  // which shared rules a card touches: the volcano, favours or the caravan
  const touches = (d, set) => set === 'side' ? uses(d, op => op === 'bazaar') : uses(d, (op, a) => (set === 'fire' && a[0] === 'heat') || (set === 'court' && a[0] === 'favours')) || uses(d, op => !!SETS[set] && FX[op].g === SETS[set].n) || (set === 'fire' ? !!d.hot : set === 'season' ? !!(d.season || d.scoin || uses(d, op => op === 'setSeason')) : set === 'court' ? d.of === 'favours' || uses(d, op => op === 'banish') && JSON.stringify(d).includes('"favour"') : false);
  // visits every effect of a list, also the ones inside other effects
  const walk = (fx, f) => (fx || []).some(([op, ...a]) => f(op, a) || FX[op].p.some((p, i) => p === 'fx' ? walk(a[i], f) : p === 'opts' ? (a[i] || []).some(o => walk(o, f)) : false));
  const uses = (d, test) => [d.do, d.buy, d.gain, d.lost, d.react, d.season && d.season[1]].some(fx => walk(fx, test));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // fills in what follows from the data: rules text, season line, whether it is trouble
  function finish(d) {
    const o = { ...d, trouble: [d.do, d.season && d.season[1]].some(fx => walk(fx, (op, a) => FX[op].x || (op === 'others' && a[1] === 'trouble'))) }, t = [];
    if (d.k === 'money') t.push(`Worth ${s_(d.coin, 'coin')}${d.hot ? `, and 1 more for every ${d.hot === 1 ? 'step' : d.hot + ' steps'} of heat` : ''}.`);
    if (d.k === 'points') { if (d.light || !d.per) t.push(`${d.light} Renown at the end of the game.`); if (d.per) t.push(`${d.light ? 'Also ' : ''}1 Renown for every ${d.per === 1 ? '' : d.per + ' '}${d.per === 1 ? { kinds: 'different card', money: 'money card', decrees: 'decree', favours: 'favour' }[d.of] : OF[d.of]} you ${d.of === 'favours' ? 'have left, counting up to 8' : d.of === 'money' ? 'own, not counting Grain' : 'own'}.`); }
    if (d.k === 'tape') t.push(`Clogs your deck. ${d.light < 0 ? `Costs you ${-d.light} Renown` : `${d.light} Renown`} at the end of the game.`);
    const main = textOf(d.do); if (main) t.push(d.k === 'money' ? `When you play it: ${low(main)}` : main);
    if (d.shield) t.push('While this is in your hand, trouble cannot touch you.');
    if (d.react) t.push(`When another house plays trouble while this is in your hand: ${low(textOf(d.react))}`);
    if (d.buy) t.push(`When you buy this: ${low(textOf(d.buy))}`);
    if (d.gain) t.push(`When you get this: ${low(textOf(d.gain))}`);
    if (d.lost) t.push(`When you banish this: ${low(textOf(d.lost))}`);
    o.t = d.txt || t.join(' ') || 'Does nothing yet.';
    if (d.scoin) o.when = [d.scoin[0], `Worth ${s_(d.scoin[1], 'coin')}.`];
    if (d.season) { const [w, fx, instead] = d.season, diff = instead && (d.do || []).map(f => f[0]).join() === fx.map(f => f[0]).join() ? fx.filter(f => !d.do.some(g => same(f, g))) : fx; o.when = [w, instead ? 'Instead, ' + low(textOf(diff.length ? diff : fx)) : textOf(fx)]; }
    return o;
  }
  function use(str) {
    str = str || ''; if (str === inForce) return; inForce = str;
    let edits = {}; try { edits = JSON.parse(str || '{}') || {}; } catch (e) { }
    for (const id of Object.keys(C)) delete C[id];
    const all = { ...BUILTIN }; for (const id of Object.keys(edits).slice(0, 300)) { const d = isId(id) && cleanCard(id, edits[id]); if (d) all[id] = d; }
    for (const id of Object.keys(all)) C[id] = all[id];   // names first, because rules text may mention other cards
    for (const id of Object.keys(all)) C[id] = finish(all[id]);
  }
  use('');
  const crew = () => Object.keys(C).filter(id => !FIXED.includes(id));
  const lowers = () => new Set(Object.values(C).map(d => d.split).filter(Boolean));   // cards that sit under another one
  const setOf = id => C[id].x || 'base', ERUPT = 5;
  const PRESETS = [
    { n: 'First reign', d: 'Friendly cards with no trouble', m: ['fields', 'auditor', 'iceroad', 'seeds', 'parade', 'bricks', 'mine', 'barge', 'maps', 'poet'] },
    { n: 'Rival houses', d: 'Houses get in each other’s way', m: ['hounds', 'falcon', 'iceroad', 'riders', 'calendar', 'levy', 'granary', 'pushers', 'gates', 'siege'] },
    { n: 'Grand plans', d: 'Long chains and upgrades', m: ['pigeon', 'surveyor', 'iceroad', 'calendar', 'records', 'exchange', 'fort', 'mosaic', 'twins', 'grove'] },
    { n: 'Across the sands', d: 'Desert Caravans with the Heartland', m: ['saddle', 'cook', 'camp', 'camels', 'palace', 'march', 'auditor', 'iceroad', 'bricks', 'poet'] },
    { n: 'Restless mountain', d: 'Fire Mountain with the Heartland', m: ['ash', 'lava', 'rite', 'ember', 'drums', 'phoenix', 'hounds', 'iceroad', 'mine', 'gates'] },
    { n: 'Palace politics', d: 'Court of Masks with the Heartland', m: ['whisper', 'promise', 'herald', 'petition', 'mirrors', 'match', 'blackmail', 'fields', 'bricks', 'barge'] },
    { n: 'The whole empire', d: 'A bit of every set', m: ['whisper', 'ash', 'scales', 'lava', 'scribe', 'camels', 'drums', 'march', 'match', 'twins'] },
  ];
  const HAND = 5;

  // small seeded generator kept in the state so every device agrees
  function rnd(s) { let a = (s.rng = (s.rng + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const clone = o => JSON.parse(JSON.stringify(o));
  // ten cards from the chosen sets: every set shows up, prices are spread out, and something gives extra orders
  function randomMarket(sets = ['base'], rand = Math.random) {
    const CREW = crew();
    const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    sets = Object.keys(SETS).filter(x => sets.includes(x)); if (!sets.length) sets = ['base'];
    const under = lowers(), pool = mix(CREW.filter(id => sets.includes(setOf(id)) && !under.has(id))), out = [], each = Math.floor(10 / sets.length);
    const add = id => { if (id && out.length < 10 && !out.includes(id)) out.push(id); };
    add(pool.find(id => (C[id].do || []).some(o => o[0] === 'orders' && o[1] > 1)));
    for (const x of sets) for (const id of pool) if (setOf(id) === x && out.filter(y => setOf(y) === x).length < each) add(id);
    pool.forEach(add); if (out.length < 10) mix(CREW.filter(id => setOf(id) !== 'mine')).sort((a, b) => (setOf(a) !== 'base') - (setOf(b) !== 'base')).forEach(add);
    if (!out.some(id => C[id].c === 5)) out[9] = pool.find(id => C[id].c === 5) || out[9];
    return sortMarket(out);
  }
  const sortMarket = m => m.slice().sort((a, b) => C[a].c - C[b].c || C[a].n.localeCompare(C[b].n));

  function create({ players, market, seed, defs = '' }) {
    use(defs);
    const n = players.length;
    if (n < 2 || n > 6) throw Error('2 to 6 players');
    const beacons = n === 2 ? 8 : n <= 4 ? 12 : 15;
    const s = { ver: 3, v: 1, defs, heat: 0, rng: seed | 0, order: [...BASE, ...sortMarket(market)], pile: {}, start: {}, sunk: [], turn: 0, round: 1, log: [], stack: [], ask: null, over: false, turns: 0 };
    for (const id of s.order) s.pile[id] = s.start[id] =
      id === 'grain' ? 60 : id === 'salt' ? 40 : id === 'silk' ? 30 : id === 'tape' ? 10 * (n - 1) : C[id].k === 'points' ? beacons : 10;
    // a split pile holds two cards: the lower one can't be reached until the upper one runs out
    s.under = {}; for (const id of market) { const l = C[id].split; if (l && C[l] && !s.order.includes(l)) { s.order.push(l); s.under[l] = id; s.pile[id] = s.start[id] = Math.ceil(s.pile[id] / 2); s.pile[l] = s.start[l] = Math.ceil((C[l].k === 'points' ? beacons : 10) / 2); } }
    if ([...s.order, 'farmhand'].some(id => touches(C[id], 'side'))) { const under = lowers(); s.side = shuffle(s, crew().filter(id => !s.order.includes(id) && !under.has(id))); }
    s.pl = players.map(p => ({ id: p.id, name: p.name, bot: !!p.bot, deck: [], hand: [], disc: [], play: [], hold: [], fav: 0, safe: false, light: 0, next: { cards: 0, coins: 0, orders: 0, trades: 0 }, turns: 0 }));
    for (const p of s.pl) { p.deck = shuffle(s, [...Array(6).fill('grain'), 'farmhand', 'farmhand', 'stone', 'stone']); draw(s, p, HAND); }
    s.turn = Math.floor(rnd(s) * n); s.first = s.turn;
    begin(s); return s;
  }
  const me = s => s.pl[s.turn];
  // Whoever has to answer a question decides. When a turn is played for someone else, that is the player in control.
  const decider = s => s.ask && s.ask.w != null ? s.ask.w : s.turn;
  const driver = s => { const d = decider(s); return d === s.turn && s.t && s.t.ctrl != null ? s.t.ctrl : d; };
  let who = 0;        // the house the current effect belongs to
  const cost = (s, id) => Math.max(0, C[id].c - (s.t && s.t.less || 0));
  const lowerOf = (s, id) => Object.keys(s.under || {}).find(l => s.under[l] === id);
  const avail = (s, id) => s.pile[id] > 0 && !(s.under && s.under[id] && s.pile[s.under[id]] > 0);
  // the card on top of a market pile
  const topOf = (s, id) => { const l = lowerOf(s, id); return l && !s.pile[id] ? l : id; };
  const emptyPiles = s => s.order.filter(id => !(s.under && s.under[id]) && !s.pile[topOf(s, id)]).length;
  const season = s => (s.t && s.t.season) || SEASONS[(s.round - 1) % 3];
  const nextSeason = s => SEASONS[s.round % 3];
  function log(s, text, p = who) { s.log.push({ p, r: s.round, n: s.turns, t: text }); if (s.log.length > 90) s.log.splice(0, s.log.length - 90); }
  function draw(s, p, n) { let got = 0; while (got < n) { if (!p.deck.length) { if (!p.disc.length) break; p.deck = shuffle(s, p.disc); p.disc = []; } p.hand.push(p.deck.pop()); got++; } return got; }
  function begin(s, x) {
    const p = me(s); s.turns++; who = s.turn;
    s.t = { phase: 'decree', orders: 1, trades: 1, coins: 0, grain: 0, season: null, less: 0, moved: 0, cost: 0, played: [], bought: [], ...(x ? { extra: true } : {}), ...(x && x.ctrl != null ? { ctrl: x.ctrl, keep: x.keep } : {}) };
    if (x) log(s, x.ctrl != null ? `takes an extra turn, played by ${s.pl[x.ctrl].name}` : 'takes an extra turn');
    p.safe = false;
    if (p.hold.length) { log(s, `unloads ${cards(p.hold.length)} from the caravan`); p.hand.push(...p.hold); p.hold = []; }
    if (p.next.cards) { draw(s, p, p.next.cards); log(s, `starts with ${cards(p.next.cards)} extra`); }
    s.t.coins += p.next.coins; s.t.orders += p.next.orders; s.t.trades += p.next.trades || 0; if (p.next.coins < 0) log(s, `starts ${-p.next.coins} coin${p.next.coins < -1 ? 's' : ''} down`);
    p.next = { cards: 0, coins: 0, orders: 0, trades: 0 };
    if (p.later && p.later.length) { const l = p.later.flat(); p.later = []; push(s, l); run(s); }
    phase(s);
  }
  // with nothing left to play, the turn moves on to the market by itself
  function phase(s) { if (s.t && !s.ask && s.t.phase === 'decree' && !(s.t.orders > 0 && me(s).hand.some(id => C[id].k === 'decree'))) s.t.phase = 'market'; }
  const cards = n => n + (n === 1 ? ' card' : ' cards');
  const coinOf = (s, id) => (C[id].scoin && C[id].scoin[0] === season(s) ? C[id].scoin[1] : C[id].coin || 0) + (C[id].hot ? Math.floor(s.heat / C[id].hot) : 0) + (id === 'grain' && s.t.grain > 0 ? 1 : 0);
  function handCoins(s) { let sum = 0, sp = s.t.grain; for (const id of me(s).hand) if (C[id].k === 'money') { sum += coinOf(s, id); if (id === 'grain') { if (sp <= 0 && s.t.grain > 0) sum--; sp--; } } return sum; }

  // puts a card a player gets where it belongs; in a turn played for someone else it may go to the player in control
  function receive(s, p, id, to = 'disc') {
    if (s.t && s.t.keep && p === me(s)) { p = s.pl[s.t.ctrl]; to = 'disc'; log(s, `gets ${art(id)}`, s.t.ctrl); }
    if (to === 'hand') p.hand.push(id); else if (to === 'deck') p.deck.push(id); else p.disc.push(id);
    if (C[id].gain) push(s, C[id].gain, s.pl.indexOf(p));
  }
  function take(s, p, id, to) { if (!avail(s, id)) return false; s.pile[id]--; receive(s, p, id, to); return true; }
  // the top card of a deck, shuffling the discard pile in when it is empty
  function pop(s, p) { if (!p.deck.length) { p.deck = shuffle(s, p.disc); p.disc = []; } return p.deck.pop(); }
  // remembers what a step moved, for effects that count it
  const moved = (s, ids) => { s.t.moved = ids.length; s.t.cost = ids.reduce((n, id) => n + cost(s, id), 0); };
  function banished(s, p, ids) { s.sunk.push(...ids); moved(s, ids); if (ids.length) log(s, `banishes ${ids.map(art).join(' and ')}`, s.pl.indexOf(p)); for (const id of ids) if (C[id].lost) push(s, C[id].lost, s.pl.indexOf(p)); }
  // coins, orders and trades belong to the running turn; anyone else gets them on their next one
  const bank = (s, p, k, n) => { if (p === me(s)) s.t[k] = Math.min(999, s.t[k] + n); else p.next[k] = Math.min(99, (p.next[k] || 0) + n); };
  const others = s => s.pl.map((p, i) => [p, i]).filter(([, i]) => i !== who);
  const shielded = p => p.hand.some(id => C[id].shield) || (p.safe && p.hold.length > 0);
  function trouble(s, fn) { for (const [p, i] of others(s)) if (shielded(p)) log(s, 'is safe from the trouble', i); else fn(p, i); }
  const affordable = (s, max, k) => s.order.filter(id => avail(s, id) && cost(s, id) <= max && (!k || k === 'any' || C[id].k === k));

  // Each operation either finishes or sets s.ask and waits for an answer.
  const OPS = {
    cur: (s, p, [id]) => {
      s.t.cur = id; s.t.played.push(id);
      if (C[id].trouble) for (const [o, i] of others(s)) for (const h of o.hand.slice()) if (C[h].react) { log(s, `answers with ${art(h)}`, i); push(s, C[h].react, i); }
    },
    back: (s, p, [id]) => { s.t.cur = id; },
    cards: (s, p, [n]) => { draw(s, p, n); },
    orders: (s, p, [n]) => bank(s, p, 'orders', n),
    trades: (s, p, [n]) => bank(s, p, 'trades', n),
    coins: (s, p, [n]) => bank(s, p, 'coins', n),
    renown: (s, p, [n]) => { p.light += n; log(s, `gains ${n} Renown`); },
    grain: (s, p, [n]) => { s.t.grain += n; },
    nextTrades: (s, p, [n]) => { p.next.trades = (p.next.trades || 0) + n; }, nextCards: (s, p, [n]) => { p.next.cards += n; }, nextOrders: (s, p, [n]) => { p.next.orders += n; }, nextCoins: (s, p, [n]) => { p.next.coins += n; },
    drawTo: (s, p, [n]) => { draw(s, p, Math.max(0, n - p.hand.length)); },
    inSeason: (s, p, [w, a, c]) => { push(s, season(s) === w ? a : c || []); },
    // plays the money in hand one card at a time, so a money card may ask a question too
    playMoney: (s, p) => { const i = p.hand.findIndex(id => C[id].k === 'money'); if (i < 0) return; push(s, [['playMoney']]); playMoney(s, p, i); },
    peek: (s, p, [n]) => {
      const got = []; for (let i = 0; i < n; i++) { if (!p.deck.length) { if (!p.disc.length) break; p.deck = shuffle(s, p.disc); p.disc = []; } got.push(p.deck.pop()); }
      if (got.length) s.ask = { type: 'pick', cards: got, min: 1, max: 1, text: 'Keep one card. The rest are discarded.', then: 'keep' };
    },
    banish: (s, p, [min, max, extra]) => { moved(s, []); const h = p.hand.length; if (h) s.ask = { type: 'hand', min: Math.min(min, h), max: Math.min(max, h), text: max === 1 ? 'Choose a card to banish.' : `Choose ${min === max ? '' : 'up to '}${cards(max)} to banish.`, verb: 'Banish', then: 'banish', extra }; },
    discard: (s, p, [n]) => { moved(s, []); n = Math.min(n, p.hand.length); if (n) s.ask = { type: 'hand', min: n, max: n, text: `Choose ${cards(n)} to discard.`, verb: 'Discard', then: 'discard' }; },
    cycle: (s, p, [plus]) => { moved(s, []); if (p.hand.length) s.ask = { type: 'hand', min: 0, max: p.hand.length, text: `Choose any cards to discard. You draw that many${plus ? ` plus ${plus}` : ''}.`, verb: 'Discard', then: 'cycle', plus }; else draw(s, p, plus); },
    topHand: (s, p) => { if (p.hand.length) s.ask = { type: 'hand', min: 1, max: 1, text: 'Choose a card to put on top of your deck.', verb: 'Put on deck', then: 'top' }; },
    setSeason: s => { s.ask = { type: 'choice', options: SEASONS.map(t => SEASON_NAME[t]), icons: SEASONS, min: 1, max: 1, text: 'Choose the season for the rest of your turn.', then: 'season' }; },
    perPoints: (s, p, [n]) => { bank(s, p, 'coins', kinds(p.hand, 'points') * n); },
    take: (s, p, [max, to, k]) => { const ids = affordable(s, max, k); if (ids.length) s.ask = { type: 'market', ids, text: `Take a ${one(k)} costing up to ${max}${to === 'deck' ? '. It goes on top of your deck' : to === 'hand' ? ' into your hand' : ''}.`, then: 'take', to }; },
    gain: (s, p, [id, to]) => { if (take(s, p, id, to)) log(s, `takes ${art(id)}`); },
    fetch: (s, p, [n]) => { if (p.disc.length) { n = Math.min(n, p.disc.length); s.ask = { type: 'pick', cards: p.disc.slice(), min: n, max: n, text: n === 1 ? 'Take a card from your discard pile.' : `Take ${n} cards from your discard pile.`, then: 'fetch' }; } },
    swap: (s, p, [plus]) => { const only = p.hand.map((id, i) => id in s.pile ? i : -1).filter(i => i >= 0); if (only.length) s.ask = { type: 'hand', min: 0, max: 1, text: 'Choose a card to return to the market.', verb: 'Return', then: 'swap', only, plus }; },
    cashIn: (s, p, [n]) => { const id = s.t.cur; if (id && p.play.includes(id) && affordable(s, n).length) s.ask = { type: 'choice', options: ['Banish it', 'Keep it'], min: 1, max: 1, text: `Banish ${C[id].n} to take a card costing up to ${n}?`, then: 'cashIn', id, n }; },
    chooseTwo: s => { s.ask = { type: 'choice', options: ['+2 cards', '+2 orders', '+2 coins', '+1 trade and banish a card'], min: 2, max: 2, text: 'Choose two.', then: 'two' }; },
    twice: (s, p, [max]) => { const only = p.hand.map((id, i) => C[id].k === 'decree' && cost(s, id) <= max ? i : -1).filter(i => i >= 0); if (only.length) s.ask = { type: 'hand', min: 0, max: 1, only, text: 'Choose a decree to play twice.', verb: 'Play twice', then: 'twice' }; },
    mill: s => trouble(s, (o, i) => { if (!o.deck.length) { o.deck = shuffle(s, o.disc); o.disc = []; } const id = o.deck.pop(); if (id) { o.disc.push(id); log(s, `loses ${art(id)} from their deck`, i); } }),
    raid: s => trouble(s, (o, i) => {
      if (!o.deck.length) { o.deck = shuffle(s, o.disc); o.disc = []; } const id = o.deck.pop(); if (!id) return;
      if (C[id].k === 'money') { o.disc.push(id); bank(s, s.pl[who], 'coins', 1); log(s, `loses ${art(id)} to a raid`, i); } else { o.deck.push(id); log(s, `turns over ${art(id)}`, i); }
    }),
    levy: (s, p, [n]) => trouble(s, o => { o.next.coins = Math.max(-2, o.next.coins - n); }),
    tape: s => trouble(s, (o, i) => { if (take(s, o, 'tape')) log(s, `takes ${art('tape')}`, i); }),
    hit: s => trouble(s, (o, i) => { if (o.hand.length >= 4) { const [id] = o.hand.splice(Math.floor(rnd(s) * o.hand.length), 1); o.disc.push(id); log(s, `loses ${art(id)} from hand`, i); } }),
    pack: (s, p, [min, max, extra]) => { moved(s, []); const h = p.hand.length; if (h) s.ask = { type: 'hand', min: Math.min(min, h), max: Math.min(max, h), text: max > 9 ? 'Choose any cards to pack for next turn.' : min ? `Choose ${cards(Math.min(min, h))} to pack for next turn.` : `Pack up to ${cards(max)} for next turn.`, verb: 'Pack', then: 'pack', extra }; },
    load: (s, p, [n]) => { const h = p.hand; p.hand = []; draw(s, p, n); p.hold.push(...p.hand); p.hand = h; },
    guard: (s, p) => { p.safe = true; },
    heat: (s, p, [n]) => {
      s.heat += n; if (s.heat < ERUPT) return;
      s.heat = 0; bank(s, p, 'coins', 3); log(s, 'wakes the mountain and earns 3 coins');
      trouble(s, (o, i) => { const lost = []; for (let k = 0; k < 2 && o.hand.length > 3; k++) lost.push(...o.hand.splice(Math.floor(rnd(s) * o.hand.length), 1)); o.disc.push(...lost); if (lost.length) log(s, `loses ${lost.map(art).join(' and ')} to the eruption`, i); });
    },
    ifHeat: (s, p, [n, a, c]) => { push(s, s.heat >= n ? a : c || []); },
    heatCoins: (s, p) => bank(s, p, 'coins', s.heat),
    cool: (s, p) => { const n = s.heat; s.heat = 0; draw(s, p, n); if (n) log(s, 'cools the mountain'); },
    heatTake: (s, p, [n]) => { push(s, [['take', s.heat + n, 'disc']]); },
    favour: (s, p, [n]) => { p.fav += n; },
    // --- logic
    ifThen: (s, p, [k, m, n, a, b]) => { const v = COUNT[k][4](s, p); push(s, (m === 'min' ? v >= n : m === 'max' ? v <= n : v === n) ? a : b || []); },
    each: (s, p, [k, n, a]) => { const v = Math.min(30, Math.floor(COUNT[k][4](s, p) / n)); push(s, Array(Math.max(0, v)).fill(a).flat()); },
    choose: (s, p, [n, opts]) => { s.ask = { type: 'choice', options: opts.map(a => textOf(a) || 'Nothing.'), min: n, max: n, text: n === 1 ? 'Choose one.' : `Choose ${n}.`, then: 'choose', opts }; },
    may: (s, p, [a]) => { if (a.length) s.ask = { type: 'choice', options: ['Yes', 'No'], min: 1, max: 1, text: `Do you want to do this? ${textOf(a)}`, then: 'may', fx: a }; },
    repeat: (s, p, [n, a]) => { push(s, Array(n).fill(a).flat()); },
    later: (s, p, [a]) => { if (!p.later) p.later = []; if (p.later.length < 20) p.later.push(a); },
    // --- other houses, starting with the next one
    others: (s, p, [w, x, a]) => {
      const n = s.pl.length, from = who, all = s.pl.map((_, k) => (from + 1 + k) % n), go = w === 'next' ? [all[0]] : w === 'prev' ? [(from + n - 1) % n] : w === 'all' ? [from, ...all.slice(0, -1)] : all.slice(0, -1);
      for (const i of go.reverse()) if (x === 'trouble' && i !== from && shielded(s.pl[i])) log(s, 'is safe from the trouble', i); else push(s, a, i);
    },
    pass: (s, p, [n, d]) => { const k = s.pl.length; s.pass = {}; push(s, [['passed', d]]); for (let i = k - 1; i >= 0; i--) push(s, [['passPick', n, d]], (who + i) % k); },
    passPick: (s, p, [n, d]) => { n = Math.min(n, p.hand.length); const k = s.pl.length, to = s.pl[(who + (d === 'prev' ? k - 1 : 1)) % k].name; if (n) s.ask = { type: 'hand', min: n, max: n, text: `Choose ${n === 1 ? 'a card' : cards(n)} to pass to ${to}.`, verb: 'Pass', then: 'pass' }; },
    passed: (s, p, [d]) => { const k = s.pl.length; for (const i of Object.keys(s.pass || {})) s.pl[(+i + (d === 'prev' ? k - 1 : 1)) % k].hand.push(...s.pass[i]); s.pass = null; log(s, 'has every house pass cards'); },
    challenge: (s, p, [a]) => { if (p.hand.length) s.ask = { type: 'hand', min: 1, max: 1, text: 'Choose a card to show to the next house.', verb: 'Show', then: 'challenge', fx: a }; },
    // --- decks and hands
    dig: (s, p, [n, k, to]) => { const got = [], rest = []; while (got.length < n) { const id = pop(s, p); if (!id) break; (C[id].k === k ? got : rest).push(id); } p.disc.push(...rest); (to === 'hand' ? p.hand : to === 'deck' ? p.deck : p.disc).push(...got); moved(s, got); log(s, got.length ? `finds ${got.map(art).join(' and ')}` : 'finds nothing'); },
    sift: (s, p, [n, k, w]) => { const got = [], rest = []; for (let i = 0; i < n; i++) { const id = pop(s, p); if (!id) break; (C[id].k === k ? got : rest).push(id); } p.hand.push(...got); if (w === 'deck') p.deck.push(...rest.reverse()); else p.disc.push(...rest); moved(s, got); log(s, `turns over ${got.concat(rest).map(art).join(', ') || 'nothing'}`); },
    playTop: (s, p) => { const id = pop(s, p); if (!id) return; if (C[id].k === 'decree') { p.play.push(id); log(s, `plays ${art(id)} from their deck`); push(s, [...played(id), ['back', s.t.cur]]); } else { p.disc.push(id); log(s, `discards ${art(id)} from their deck`); } },
    discardTo: (s, p, [n]) => { moved(s, []); if (p.hand.length > n) push(s, [['discard', p.hand.length - n]]); },
    discardHand: (s, p) => { moved(s, p.hand); p.disc.push(...p.hand); p.hand = []; },
    banishTop: (s, p) => { const id = pop(s, p); banished(s, p, id ? [id] : []); },
    burn: (s, p) => { const i = p.play.lastIndexOf(s.t.cur); banished(s, p, i < 0 ? [] : p.play.splice(i, 1)); },
    salvage: (s, p, [n, to]) => { const cs = s.sunk.filter(id => cost(s, id) <= n); if (cs.length) s.ask = { type: 'pick', cards: cs, min: 1, max: 1, text: 'Take a banished card.', then: 'salvage', to }; },
    // --- market
    borrow: (s, p, [n]) => { s.t.lent = (s.t.lent || 0) + 1; const ids = affordable(s, n, 'decree').filter(id => id !== s.t.cur); if (ids.length && s.t.lent <= 10) s.ask = { type: 'market', ids, text: `Play a decree costing up to ${n}. It stays in the market.`, verb: 'Play it', then: 'borrow' }; },
    bazaar: (s, p, [n, f]) => {
      if (p !== me(s) || !s.side || !s.side.length || (f === 'trade' && s.t.trades < 1)) return;
      const cs = s.side.slice(0, n), have = s.t.coins + handCoins(s), only = cs.map((id, i) => cost(s, id) <= have ? i : -1).filter(i => i >= 0);
      s.ask = { type: 'pick', cards: cs, min: 0, max: 1, only, prices: 1, text: `You may buy one. You have ${have} coin${have === 1 ? '' : 's'}, counting the money in your hand.`, verb: 'Buy it', then: 'bazaar', f };
    },
    settle: (s, p, [f]) => { const id = (s.held || []).pop(); if (!id) return; if (s.t.coins < cost(s, id)) { s.side.push(id); return; } s.t.coins -= cost(s, id); if (f === 'trade') s.t.trades--; s.t.bought.push(id); log(s, `buys ${art(id)} from outside the market`); receive(s, p, id); if (C[id].buy) push(s, C[id].buy); },
    cheaper: (s, p, [n]) => { s.t.less = (s.t.less || 0) + n; },
    thin: s => { const id = s.t.cur; if (s.pile[id] > 0) { s.pile[id]--; s.sunk.push(id); log(s, `banishes ${art(id)} from the market`); } },
    double: (s, p) => { if (p === me(s)) s.t.coins = Math.min(999, s.t.coins * 2); },
    // --- extra turns
    extraTurn: s => { if (!s.t.extra && (s.queue || []).length < 3) s.queue = [...(s.queue || []), { p: who }]; },
    control: (s, p, [k]) => { if (!s.t.extra && (s.queue || []).length < 3) s.queue = [...(s.queue || []), { p: (who + 1) % s.pl.length, ctrl: who, keep: k === 'you' }]; },
    spend: (s, p, [n, fx]) => { if (p.fav >= n && fx.length) s.ask = { type: 'choice', options: [`Spend ${n}`, 'Save them'], min: 1, max: 1, text: `Spend ${n} of your ${p.fav} favour${p.fav === 1 ? '' : 's'}? ${textOf(fx)}`, then: 'spend', n, fx }; },
    blackmail: s => trouble(s, (o, i) => { if (o.fav > 0) { o.fav--; log(s, 'loses a favour', i); } else { if (!o.deck.length) { o.deck = shuffle(s, o.disc); o.disc = []; } const id = o.deck.pop(); if (id) { o.disc.push(id); log(s, `loses ${art(id)} from their deck`, i); } } }),
  };
  // everything that happens when a card is played, in order
  const played = id => { const d = C[id], w = d.season; return [['cur', id], ...(w && w[2] ? [['inSeason', w[0], w[1], d.do]] : [...(d.do || []), ...(w ? [['inSeason', w[0], w[1]]] : [])])]; };
  const pull = (arr, idx) => idx.slice().sort((a, b) => b - a).map(i => arr.splice(i, 1)[0]).reverse();
  const THEN = {
    keep: (s, p, a, ids) => { p.hand.push(a.cards[ids[0]]); a.cards.forEach((id, i) => { if (i !== ids[0]) p.disc.push(id); }); },
    banish: (s, p, a, ids) => { const g = pull(p.hand, ids); banished(s, p, g); if (a.extra === 'coin') bank(s, p, 'coins', g.length); if (a.extra === 'favour') p.fav += g.length; },
    discard: (s, p, a, ids) => { const g = pull(p.hand, ids); p.disc.push(...g); moved(s, g); },
    pack: (s, p, a, ids) => { const g = pull(p.hand, ids); p.hold.push(...g); moved(s, g); if (a.extra === 'coin') bank(s, p, 'coins', ids.length); if (a.extra === 'card') draw(s, p, ids.length); },
    spend: (s, p, a, ids) => { if (ids[0]) return; p.fav -= a.n; log(s, `spends ${a.n} favour${a.n > 1 ? 's' : ''}`); push(s, a.fx); },
    cycle: (s, p, a, ids) => { const g = pull(p.hand, ids); p.disc.push(...g); moved(s, g); draw(s, p, ids.length + a.plus); },
    top: (s, p, a, ids) => { p.deck.push(...pull(p.hand, ids)); },
    season: (s, p, a, ids) => { s.t.season = SEASONS[ids[0]]; log(s, `calls for ${SEASON_NAME[s.t.season].toLowerCase()}`); },
    take: (s, p, a, id) => { take(s, p, id, a.to); log(s, `takes ${art(id)}`); },
    fetch: (s, p, a, ids) => { p.hand.push(...pull(p.disc, ids)); },
    swap: (s, p, a, ids) => {
      if (!ids.length) return; const [id] = pull(p.hand, ids); s.pile[id]++; const max = cost(s, id) + a.plus;
      log(s, `returns ${art(id)}`); s.ask = { type: 'market', ids: affordable(s, max), text: `Take a card costing up to ${max} into your hand.`, then: 'take', to: 'hand' };
    },
    cashIn: (s, p, a, ids) => { const i = p.play.lastIndexOf(a.id); if (ids[0] !== 0 || i < 0) return; p.play.splice(i, 1); push(s, [['take', a.n, 'deck']]); banished(s, p, [a.id]); },
    two: (s, p, a, ids) => { push(s, ids.slice().sort().flatMap(i => [[['cards', 2]], [['orders', 2]], [['coins', 2]], [['trades', 1], ['banish', 1, 1, 'none']]][i])); },
    twice: (s, p, a, ids) => { if (!ids.length) return; const [id] = pull(p.hand, ids); p.play.push(id); log(s, `plays ${art(id)} twice`); push(s, [...played(id), ...played(id), ['back', s.t.cur]]); },
    choose: (s, p, a, ids) => { push(s, ids.slice().sort().flatMap(i => a.opts[i])); },
    may: (s, p, a, ids) => { if (ids[0] === 0) push(s, a.fx); },
    pass: (s, p, a, ids) => { s.pass = { ...(s.pass || {}), [who]: pull(p.hand, ids) }; },
    challenge: (s, p, a, ids) => { const id = p.hand[ids[0]], o = (who + 1) % s.pl.length, hit = s.pl[o].hand.includes(id); log(s, `shows ${art(id)}`); log(s, hit ? 'has one too' : 'has no copy', o); if (!hit) push(s, a.fx); },
    salvage: (s, p, a, ids) => { const id = a.cards[ids[0]]; s.sunk.splice(s.sunk.lastIndexOf(id), 1); receive(s, p, id, a.to); log(s, `takes ${art(id)} back`); },
    borrow: (s, p, a, id) => { log(s, `plays ${art(id)} from the market`); push(s, [...played(id), ['back', s.t.cur]]); },
    bazaar: (s, p, a, ids) => { const cs = s.side.splice(0, a.cards.length); s.held = [...(s.held || []), ...ids.map(i => cs[i])]; s.side.push(...cs.filter((_, i) => !ids.includes(i))); if (ids.length) push(s, [...(s.t.coins < cost(s, s.held[s.held.length - 1]) ? [['playMoney']] : []), ['settle', a.f]]); },
  };
  // the stack holds [house, effect, ...settings]
  function push(s, ops, w = who) { s.stack.unshift(...clone(ops).map(o => [w, ...o])); }
  function run(s) {
    let guard = 0;
    while (!s.ask && s.stack.length) {
      if (++guard > 3000 || s.stack.length > 20000) { s.stack = []; if (s.pass) OPS.passed(s, me(s), ['next']); if (s.held) s.side.push(...s.held.splice(0)); break; }   // a home-made card that never stops
      const [w, op, ...args] = s.stack.shift(); who = w; OPS[op](s, s.pl[w], args); if (s.ask) s.ask.w = w;
    }
    who = s.turn;
  }

  function valid(s, a, ans) {
    if (a.type === 'market') return a.ids.includes(ans);
    if (!Array.isArray(ans) || new Set(ans).size !== ans.length || ans.length < a.min || ans.length > a.max) return false;
    const n = a.type === 'hand' ? s.pl[decider(s)].hand.length : a.type === 'pick' ? a.cards.length : a.options.length;
    return ans.every(i => Number.isInteger(i) && i >= 0 && i < n && (!a.only || a.only.includes(i)));
  }
  const canPlay = (s, i) => { const id = me(s).hand[i]; if (!id || s.ask || s.over) return false; return C[id].k === 'money' || (C[id].k === 'decree' && s.t.orders > 0 && s.t.phase === 'decree'); };
  const canBuy = (s, id) => !s.ask && !s.over && s.t.trades > 0 && avail(s, id) && s.t.coins >= cost(s, id);

  /* act(state, action) returns a new state, or null if the action is not allowed.
     Actions: {a:'play',i} {a:'money'} {a:'market'} {a:'buy',id} {a:'answer',v} {a:'end'}
     A turn has two steps: decrees first, then money and buying. The first money played or card bought starts the second. */
  function act(s0, x) {
    use(s0.defs);
    if (s0.over) return null;
    const s = clone(s0), p = me(s); who = s.turn;
    s.stack = s.stack.map(x => typeof x[0] === 'string' ? [s.turn, ...x] : x);   // games saved by older versions
    if (x.a === 'answer') {
      if (!s.ask || !valid(s, s.ask, x.v)) return null;
      const a = s.ask, w = decider(s); s.ask = null; who = w; THEN[a.then](s, s.pl[w], a, x.v); if (s.ask) s.ask.w = w; run(s);
    } else if (s.ask) return null;
    else if (x.a === 'play') {
      if (!canPlay(s, x.i)) return null;
      const id = p.hand[x.i];
      if (C[id].k === 'money') { s.t.phase = 'market'; playMoney(s, p, x.i); run(s); }
      else { p.hand.splice(x.i, 1); p.play.push(id); s.t.orders--; log(s, `plays ${art(id)}`); push(s, played(id)); run(s); }
    } else if (x.a === 'money') {
      if (!p.hand.some(id => C[id].k === 'money')) return null;
      s.t.phase = 'market'; push(s, [['playMoney']]); run(s);
    } else if (x.a === 'market') { if (s.t.phase !== 'decree') return null; s.t.phase = 'market'; }
    else if (x.a === 'buy') {
      if (!canBuy(s, x.id)) return null;
      s.t.coins -= cost(s, x.id); s.t.trades--; s.t.bought.push(x.id); log(s, `buys ${art(x.id)}`); take(s, p, x.id); s.t.phase = 'market'; if (C[x.id].buy) push(s, C[x.id].buy); run(s);
    } else if (x.a === 'end') endTurn(s);
    else return null;
    phase(s); s.v++; return s;
  }
  function playMoney(s, p, i) { const [id] = p.hand.splice(i, 1); s.t.coins += coinOf(s, id); if (id === 'grain' && s.t.grain > 0) s.t.grain--; p.play.push(id); push(s, played(id)); }
  function endTurn(s) {
    const p = me(s); if (!s.t.extra) { p.turns++; s.norm = s.turn; }
    if (!s.t.bought.length) log(s, 'buys nothing');
    p.disc.push(...p.play, ...p.hand); p.play = []; p.hand = []; draw(s, p, HAND);
    if (!s.last && (s.pile.wonder === 0 || emptyPiles(s) >= (s.pl.length > 4 ? 4 : 3))) { s.last = true; log(s, 'brings on the last round'); }
    if ((s.queue || []).length) { const x = s.queue.shift(); s.turn = x.p; begin(s, x); return; }   // extra turns come before the next normal one
    s.turn = ((s.norm == null ? s.turn : s.norm) + 1) % s.pl.length;
    if (s.turn === s.first) { if (s.last) { s.over = true; s.t = null; s.result = score(s); return; } s.round++; }
    begin(s);
  }
  const owned = p => [...p.hold, ...p.deck, ...p.hand, ...p.disc, ...p.play];
  function lightOf(p) {
    const all = owned(p), n = { money: all.filter(id => C[id].k === 'money' && id !== 'grain').length, decrees: all.filter(id => C[id].k === 'decree').length, favours: Math.min(8, p.fav), kinds: new Set(all).size };
    return p.light + all.reduce((sum, id) => sum + (C[id].light || 0) + (C[id].per ? Math.floor(n[C[id].of] / C[id].per) : 0), 0);
  }
  function score(s) {
    const r = s.pl.map((p, i) => ({ i, light: lightOf(p), cards: owned(p).length }));
    r.sort((a, b) => b.light - a.light || a.cards - b.cards);   // ties go to the leaner deck
    r.forEach((x, k) => { x.place = k && r[k - 1].light === x.light && r[k - 1].cards === x.cards ? r[k - 1].place : k + 1; });
    return r;
  }

  // ---- computer players -----------------------------------------------------
  const W = { cards: 1.5, orders: 1.1, trades: .5, coins: 1.3, renown: 2, drawTo: .7, peek: .5, cycle: .7, fetch: 1.2, twice: .9, banish: 1, take: .75, gain: 1.6, swap: .8, cashIn: .3, perPoints: .7, grain: .5, chooseTwo: 5, nextCards: 1.1, nextOrders: .5, nextCoins: .9, raid: 1.4, mill: .6, levy: .9, tape: 2.6, hit: 1.6, pack: .5, load: 1.1, guard: .5, heat: .3, heatCoins: 1.5, cool: 1.3, heatTake: 1.5, favour: .7, spend: .8, blackmail: .8 };
  const G2 = { nextTrades: .4, extraTurn: 6, control: 5, playTop: 1.2, salvage: .6, borrow: 1, bazaar: 1.2, cheaper: 1.5, thin: .1, double: 2.5, dig: 1.6, sift: .6, pass: .2, banishTop: .2, discardHand: -3.5, burn: -1, discard: -.9 };
  // a rough value for a list of effects, seen from the house they happen to
  const worth = fx => (fx || []).reduce((v, [op, a, b, c, d]) => v + (
    op === 'spend' ? .5 * worth(b) : op === 'ifHeat' ? .5 * worth(b) + .4 : op === 'ifThen' ? .5 * worth(d) : op === 'each' ? 1.5 * worth(c) / b : op === 'repeat' ? a * worth(b)
    : op === 'choose' ? b.map(worth).sort((x, y) => y - x).slice(0, a).reduce((x, y) => x + y, 0) : op === 'may' ? Math.max(0, worth(a)) : op === 'later' ? .8 * worth(a) : op === 'challenge' ? .7 * worth(a)
    : op === 'others' ? (a === 'all' ? 0 : -.5) * worth(c) : op === 'gain' ? (a === 'tape' ? -3 : like(a) * .4) : op === 'discardTo' ? -.6 * Math.max(0, 5 - a)
    : (op in G2 ? G2[op] : W[op] || 0) * (['swap', 'banish', 'pack'].includes(op) ? 1.4 : typeof a === 'number' ? Math.min(a, 6) : 1)), 0);
  const LIKE = { tape: -9, grain: 0, salt: 5.2, silk: 11, stone: .2, aqueduct: .4, wonder: 20, farmhand: .5 };
  const like = id => { const d = C[id]; if (d.k === 'tape') return -9; if (d.k === 'points') return id in LIKE && !d.do ? LIKE[id] : .4; if (d.k === 'money') return id in LIKE && d.coin === BUILTIN[id].coin ? LIKE[id] : d.coin * 2.6 + (d.scoin ? 1.5 : 0) + (d.hot ? 1.5 : 0) + worth(d.do); return id === 'farmhand' ? .5 : worth(d.do) + (d.season ? .5 : 0) + (d.shield ? .6 : 0); };
  // play whatever gives orders back first, then the strongest card
  const pri = id => { const o = (C[id].do || []).filter(x => x[0] === 'orders').reduce((n, x) => n + x[1], 0); return (C[id].do || []).some(x => x[0] === 'twice') ? 70 : o > 1 ? 85 : o ? 72 : 10 + like(id) * 3; };
  function want(s, id) {
    const p = me(s), all = owned(p), have = all.filter(x => x === id).length, left = s.pile.wonder;
    let v = like(id);
    const late = s.last || left <= Math.ceil(s.start.wonder / 3) || s.turns / s.pl.length > 16;
    if (late) { if (C[id].k === 'points' && id !== 'wonder') v = id === 'stone' ? (left <= 2 || s.last ? 6 : 1) : id === 'aqueduct' ? 12 : 9; }
    if (C[id].k === 'decree') { const n = all.filter(x => C[x].k === 'decree').length; v -= have * 1.6 + Math.max(0, n - all.length * 0.4) * 1.2; if (late) v -= 4; }
    if (id === 'wonder' && s.turns / s.pl.length < 5) v = 7;
    return v;
  }
  const junk = id => id === 'tape' ? 0 : id === 'grain' ? 2 : id === 'stone' ? 1 : id === 'farmhand' ? 3 : 4 + C[id].c;
  const best = (s, ids) => ids.slice().sort((a, b) => want(s, b) - want(s, a))[0];
  // a home-made card can ask for any number of cards, so the answer is always trimmed or topped up to fit
  function botAnswer(s) {
    const a = s.ask, v = botPick(s); if (a.type === 'market') return v;
    const h = s.pl[decider(s)].hand, n = a.type === 'hand' ? h.length : a.type === 'pick' ? a.cards.length : a.options.length;
    const can = [...Array(n).keys()].filter(i => !a.only || a.only.includes(i)), out = [...new Set(v)].filter(i => can.includes(i)).slice(0, a.max);
    if (a.type === 'hand') can.sort((x, y) => junk(h[x]) - junk(h[y]));
    for (const i of can) if (out.length < a.min && !out.includes(i)) out.push(i);
    return out;
  }
  function botPick(s) {
    const a = s.ask, p = s.pl[decider(s)], idx = p.hand.map((_, i) => i);
    if (a.type === 'market') return best(s, a.ids);
    if (a.type === 'choice') {
      if (a.then === 'season') { const n = SEASONS.map(w => p.hand.filter(id => C[id].when && C[id].when[0] === w).length); return [n.indexOf(Math.max(...n))]; }
      if (a.then === 'spend') return [0];
      if (a.then === 'may') return [worth(a.fx) > 0 ? 0 : 1];
      if (a.then === 'choose') return a.opts.map((o, i) => i).sort((x, y) => worth(a.opts[y]) - worth(a.opts[x])).slice(0, a.max);
      if (a.then === 'cashIn') return [s.turns / s.pl.length > 6 ? 0 : 1];
      return p.hand.some(id => C[id].k === 'decree') ? [0, 1] : [0, 2];
    }
    if (a.then === 'bazaar') return a.only.filter(i => want(s, a.cards[i]) > 2.5).sort((x, y) => want(s, a.cards[y]) - want(s, a.cards[x])).slice(0, 1);
    if (a.type === 'pick') return a.cards.map((id, i) => i).sort((x, y) => val(a.cards[y]) - val(a.cards[x])).slice(0, a.max);
    const by = idx.slice().sort((x, y) => junk(p.hand[x]) - junk(p.hand[y]));
    switch (a.then) {
      case 'discard': case 'pass': return by.slice(0, a.min);
      case 'challenge': return by.slice(-1);
      case 'banish': return by.filter(i => junk(p.hand[i]) <= 2 && (p.hand[i] !== 'stone' || !s.last)).slice(0, a.max).concat(by).filter((x, i, r) => r.indexOf(x) === i).slice(0, Math.max(a.min, Math.min(a.max, by.filter(i => junk(p.hand[i]) <= 2).length)));
      case 'pack': { const crew = idx.filter(i => C[p.hand[i]].k === 'decree' && s.t.orders < 1).slice(0, a.max); return a.extra === 'card' ? idx.filter(i => junk(p.hand[i]) <= 1 || (C[p.hand[i]].k === 'decree' && s.t.orders < 1)) : crew.concat(by.filter(i => !crew.includes(i))).slice(0, Math.max(a.min, crew.length)); }
      case 'cycle': return idx.filter(i => ['points', 'tape'].includes(C[p.hand[i]].k) || (C[p.hand[i]].k === 'decree' && s.t.orders < 1));
      case 'top': return [idx.slice().sort((x, y) => (C[p.hand[y]].k === 'decree' && s.t.orders < 1 ? 1 : 0) - (C[p.hand[x]].k === 'decree' && s.t.orders < 1 ? 1 : 0) || junk(p.hand[x]) - junk(p.hand[y]))[0]];
      case 'swap': { const i = by.find(i => a.only.includes(i) && junk(p.hand[i]) <= 4); return i === undefined ? [] : [i]; }
      case 'twice': return [a.only.slice().sort((x, y) => (pri(p.hand[y]) < 60 ? 9 : 0) + like(p.hand[y]) - (pri(p.hand[x]) < 60 ? 9 : 0) - like(p.hand[x]))[0]];
    }
    return idx.slice(0, a.min);
  }
  const val = id => C[id].k === 'decree' ? 3 + C[id].c : C[id].k === 'money' ? 2 + C[id].c : -1;
  function botMove(s) {
    if (s.ask) return { a: 'answer', v: botAnswer(s) };
    const p = me(s);
    if (s.t.orders > 0 && s.t.phase === 'decree') {
      const o = p.hand.map((id, i) => [id, i]).filter(([id]) => C[id].k === 'decree' && (!(C[id].do || []).length || C[id].do[0][0] !== 'banish' || p.hand.some(x => junk(x) <= 2))).sort((a, b) => pri(b[0]) - pri(a[0]));
      if (o.length) return { a: 'play', i: o[0][1] };
    }
    if (p.hand.some(id => C[id].k === 'money')) return { a: 'money' };
    const ids = s.order.filter(id => canBuy(s, id) && want(s, id) > 0.9);
    if (ids.length) return { a: 'buy', id: best(s, ids) };
    return { a: 'end' };
  }
  // Lets the computer decide for whoever has to act, until that is someone else or the turn is over.
  function botTurn(s) { use(s.defs); const w = driver(s), t = s.turns; let g = 0; do { const n = act(s, g++ > 300 && !s.ask ? { a: 'end' } : botMove(s)); if (!n) throw Error('bot made an illegal move'); s = n; } while (!s.over && s.turns === t && driver(s) === w); return s; }
  function runBots(s) { use(s.defs); while (!s.over && s.pl[driver(s)].bot) s = botTurn(s); return s; }

  return { C, FX, SETS, SEASONS, SEASON_NAME, OF, WHERE, BUILTIN, BASE, FIXED, PRESETS, ERUPT, get CREW() { return crew(); },
    use, cleanCard, finish, uses, touches, walk, SUBJ, DEEP, decider, driver, cost, avail, lowerOf, topOf, lowers, isId, setOf, create, act, canPlay, canBuy, coinOf, handCoins, season, nextSeason, me, randomMarket, sortMarket, lightOf, owned, botMove, botTurn, runBots, valid, art, textOf };
})();
if (typeof module !== 'undefined') module.exports = Engine;
