// Exact checks of the effects that involve other houses, extra turns and unusual piles.
const E=require('../engine.js');let n=0;const ok=(x,t,i)=>{n++;if(!x)throw new Error(t+' '+JSON.stringify(i))};
const M=['fields','auditor','iceroad','seeds','parade','bricks','mine','barge','maps'];
// a table where the card is in the first player's hand, with 9 orders
const deal=(card,extra={},players=3)=>{const defs=JSON.stringify({t0:{n:'Test',k:'decree',x:'mine',c:3,...card},...extra});let s,seed=1;do s=E.create({players:[...Array(players)].map((_,i)=>({id:''+i,name:'P'+i})),market:['t0',...M],seed:seed++,defs});while(s.turn!==0);s.pl[0].hand=['t0','salt','grain','stone','fields'];s.pl[1].hand=['grain','grain','stone','farmhand','salt'];s.pl[2].hand=['silk','stone','stone','grain','grain'];s.t.phase='decree';s.t.orders=9;s.t.coins=0;return s};
const go=(s,...xs)=>{for(const x of xs){const r=E.act(s,x);if(!r)throw new Error('refused '+JSON.stringify([x,s.ask]));s=r}return s};
const play={a:'play',i:0},ans=(...v)=>({a:'answer',v});let s;
// the victims choose, one after the other
s=go(deal({do:[['cards',1],['others','others','trouble',[['choose',1,[[['discard',1]],[['gain','tape','disc'],['nextCards',1]]]]]]]}),play);
ok(E.driver(s)===1&&s.turn===0,'next house is asked',s.ask);ok(!E.act(s,{a:'end'}),'the turn waits');s=go(s,ans(1));ok(s.pl[1].disc.includes('tape')&&E.driver(s)===2,'first victim',s.ask);s=go(s,ans(0));ok(s.ask.type==='hand'&&E.driver(s)===2,'second victim discards');s=go(s,ans(0));ok(s.pl[2].hand.length===4&&E.driver(s)===0&&!s.ask,'done');
// defence, reaction, gifts
s=deal({do:[['others','others','trouble',[['discardHand']]]]},{hounds:{n:'H',k:'decree',c:2,shield:1},seeds:{n:'S',k:'decree',c:3,react:[['cards',2]]}});s.pl[1].hand=['hounds','grain'];s.pl[2].hand=['seeds'];const deck=s.pl[2].deck.length;s=go(s,play);ok(s.pl[1].hand.length===2,'defended');ok(s.pl[2].hand.length===0&&s.pl[2].deck.length===deck-2,'reaction came first, then the trouble');
s=go(deal({do:[['others','next','gift',[['coins',2],['orders',1]]]]}),play);ok(s.t.coins===0&&s.pl[1].next.coins===2&&s.pl[1].next.orders===1&&!E.C.t0.trouble,'gift waits for their turn');
// everyone passes at once
s=go(deal({do:[['pass',1,'next']]}),play);ok(E.driver(s)===0,'you first');s=go(s,ans(0),ans(4),ans(0));ok(s.pl[1].hand.includes('salt')&&s.pl[2].hand.includes('salt')&&s.pl[0].hand.includes('silk')&&s.pl.every(p=>p.hand.length>=4),'cards moved',s.pl.map(p=>p.hand));
// a turn played for the next house, keeping what they buy
s=go(deal({do:[['control','you']]}),play,{a:'end'});ok(s.turn===1&&E.driver(s)===0&&s.t.extra,'you play for them');s=go(s,{a:'money'});const buy=s.order.find(id=>E.canBuy(s,id)&&id!=='tape'&&E.C[id].c>0),had=s.pl[0].disc.length;s=go(s,{a:'buy',id:buy});ok(s.pl[0].disc.length===had+1&&s.pl[0].disc.includes(buy),'you get the card');s=go(s,{a:'end'});ok(s.turn===1&&E.driver(s)===1&&!s.t.extra,'then their own turn');s=go(s,{a:'end'},{a:'end'});ok(s.turn===0&&s.round===2,'order kept');
// an extra turn, never two in a row
s=go(deal({do:[['extraTurn']]}),play,{a:'end'});ok(s.turn===0&&s.t.extra&&s.round===1,'extra turn');s.pl[0].hand=['t0'];s.t.orders=1;s.t.phase='decree';s=go(s,play,{a:'end'});ok(s.turn===1,'no endless turns');
// split pile
s=deal({do:[['thin']],split:'low1'},{low1:{n:'Low',k:'decree',x:'mine',c:1}});ok(s.pile.t0===5&&s.pile.low1===5&&!E.avail(s,'low1')&&E.topOf(s,'t0')==='t0','five over five',s.pile);s.t.coins=99;ok(!E.canBuy(s,'low1'),'lower half is hidden');for(let i=0;i<5;i++){s.pl[0].hand=['t0'];s.t.phase='decree';s.t.orders=1;s=go(s,play)}s.t.coins=9;ok(s.pile.t0===0&&E.canBuy(s,'low1')&&E.topOf(s,'t0')==='low1','lower half came up');
s.pile.fields=s.pile.auditor=0;s.t.phase='market';s=go(s,{a:'end'});ok(!s.last,'two empty piles and half a split pile don’t end the game');
// counting: empty piles, moved cards, repeats
const count={do:[['ifThen','empty','min',1,[['coins',3]],[['coins',1]]]]};s=go(deal(count),play);ok(s.t.coins===1,'none empty');s=deal(count);s.pile.barge=0;s=go(s,play);ok(s.t.coins===3,'one empty');
s=go(deal({do:[['banish',0,3,'none'],['each','moved',1,[['cards',1],['coins',1]]],['each','cost',1,[['trades',1]]]]}),play,ans(0,1));ok(s.t.coins===2&&s.pl[0].hand.length===4&&s.t.trades===1+3,'for every banished card, and for their cost',s.t);
s=go(deal({do:[['discardHand'],['ifThen','moved','min',4,[['nextCards',3],['nextTrades',1]],[]]]}),play,{a:'end'},{a:'end'},{a:'end'});ok(s.turn===0&&s.pl[0].hand.length===8&&s.t.trades===2,'carried into the next turn',s.pl[0].hand);
s=go(deal({do:[['later',[['coins',2],['may',[['cards',1]]]]]]}),play,{a:'end'},{a:'end'},{a:'end'});ok(s.t.coins===2&&s.ask&&s.ask.then==='may','a question at the start of a turn');s=go(s,ans(0));ok(s.pl[0].hand.length===6,'answered');
// digging
s=deal({do:[['dig',2,'points','hand']]});s.pl[0].deck=['grain','salt','stone','stone','silk','stone'];s=go(s,play);ok(s.pl[0].hand.length===6&&s.pl[0].disc.join()==='silk'&&s.pl[0].deck.length===3,'found two',s.pl[0]);
// outside the market
s=deal({do:[['bazaar',3,'free']]});ok(s.side.length>20&&!s.side.some(x=>s.order.includes(x)),'side deck');const first=s.side[0];s.t.coins=9;s=go(s,play);ok(s.ask.cards.length===3,'three shown');const all=s.side.length;s=go(s,ans(0));ok(s.pl[0].disc.includes(first)&&s.t.trades===1&&s.t.coins===9-E.C[first].c&&s.side.length===all-1,'bought',s.t);
s=deal({do:[['bazaar',3,'free']]});s.side.unshift('fort');s=go(s,play);ok(!E.act(s,ans(0)),'too dear with 3 coins');s=go(s,ans());ok(!s.ask,'skipped');
// prices, doubling, borrowing, showing
s=go(deal({do:[['cheaper',2],['coins',2],['double']]}),play);ok(E.cost(s,'barge')===3&&s.t.coins===4&&E.canBuy(s,'barge')&&E.cost(s,'grain')===0,'cheaper');s=go(s,{a:'buy',id:'barge'});ok(s.t.coins===1,'paid the lower price');
s=go(deal({do:[['borrow',5]]}),play);ok(!s.ask.ids.includes('t0'),'not itself');s=go(s,{a:'answer',v:'barge'});ok(s.pile.barge===10&&s.t.trades===2&&!s.pl[0].play.includes('barge'),'played from the market');
const show={do:[['challenge',[['coins',5]]]]};s=go(deal(show),play,ans(0));ok(s.t.coins===0,'they have a salt');s=go(deal(show),play,ans(3));ok(s.t.coins===5,'no copy');
// triggers
s=deal({buy:[['coins',1]],gain:[['others','others','gift',[['gain','salt','disc']]]],lost:[['cards',3]],do:[['burn']]});s.t.coins=3;s=go(s,{a:'buy',id:'t0'});ok(s.t.coins===1&&s.pl[1].disc.includes('salt')&&s.pl[2].disc.includes('salt'),'bought and got');s=go(deal({lost:[['cards',3]],do:[['burn']]}),play);ok(s.sunk.includes('t0')&&s.pl[0].hand.length===7,'banished');
console.log(n+' card checks passed');
