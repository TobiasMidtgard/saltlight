const E=require('../engine.js');let R=0;const rand=()=>{R=(R*1103515245+12345)&0x7fffffff;return R/0x7fffffff};
const rmove=s=>{const p=E.me(s);if(s.ask){const a=s.ask;if(a.type=='market')return{a:'answer',v:a.ids[Math.floor(rand()*a.ids.length)]};
 let pool=a.only?a.only.slice():[...Array(a.type=='hand'?p.hand.length:a.type=='pick'?a.cards.length:a.options.length).keys()];const n=a.min+Math.floor(rand()*(a.max-a.min+1));const v=[];while(v.length<n&&pool.length)v.push(pool.splice(Math.floor(rand()*pool.length),1)[0]);return{a:'answer',v}}
 const o=[];p.hand.forEach((_,i)=>E.canPlay(s,i)&&o.push({a:'play',i}));s.order.forEach(id=>E.canBuy(s,id)&&id!='weed'&&o.push({a:'buy',id}));if(!o.length||rand()<.05)return{a:'end'};return o[Math.floor(rand()*o.length)]};
const total=s=>Object.values(s.pile).reduce((a,b)=>a+b,0)+s.sunk.length+s.pl.reduce((n,p)=>n+E.owned(p).length,0)+(s.ask&&s.ask.type=='pick'&&s.ask.then=='keep'?s.ask.cards.length:0);
let stats={bot:[],rnd:[]},wins={bot:0,rnd:0},sc=[],seen={},max=0,firstWin=0;
for(let g=0;g<+(process.argv[2]||150);g++){const n=2+g%5;const mk=E.randomMarket(rand);let s=E.create({players:[...Array(n)].map((_,i)=>({id:''+i,name:'P'+i,bot:1})),market:mk,seed:g*7919});const T=total(s);const mixed=g%3==0,allr=g%3==1;let st=0;
 while(!s.over){const r=allr||(mixed&&s.turn==0);const m=r?rmove(s):E.botMove(s);if(m.a=='play')seen[E.me(s).hand[m.i]]=1;const before=JSON.stringify(s);const x=E.act(s,m);if(JSON.stringify(s)!=before)throw'mutated';if(!x)throw new Error('illegal '+JSON.stringify([m,s.ask,E.me(s).hand]));if(total(x)!=T)throw new Error('card count '+JSON.stringify(m));if(x.t&&(x.t.orders<0||x.t.hauls<0))throw'neg';s=x;if(++st>20000||s.round>400){if(allr)break;throw new Error('long '+s.round)}}
 if(!s.over)continue;if(s.pl.some(p=>p.turns!=s.round))throw'unequal turns';max=Math.max(max,JSON.stringify(s).length);if(!mixed&&!allr){stats.bot.push(s.round);sc.push(s.result[0].light);if(s.result[0].i==s.first)firstWin+=0}else if(mixed){s.result[0].i==0?wins.rnd++:wins.bot++}}
const q=a=>{a.sort((x,y)=>x-y);return[.05,.25,.5,.75,.95].map(p=>a[Math.floor(p*a.length)])};
console.log('rounds',q(stats.bot),'winner light',q(sc),'bots vs random',wins,'max bytes',max);console.log('unplayed',E.CREW.filter(c=>!seen[c]));
for(const p of E.PRESETS)if(p.m.length!=10||p.m.some(x=>!E.CREW.includes(x)))throw p.n;
