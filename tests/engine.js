const E=require('../engine.js');let R=1;const rand=()=>{R=(R+0x6D2B79F5)|0;let t=Math.imul(R^(R>>>15),1|R);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};
const rmove=s=>{const p=E.me(s);if(s.ask){const a=s.ask;if(a.type=='market')return{a:'answer',v:a.ids[Math.floor(rand()*a.ids.length)]};
 let pool=a.only?a.only.slice():[...Array(a.type=='hand'?p.hand.length:a.type=='pick'?a.cards.length:a.options.length).keys()];const n=a.min+Math.floor(rand()*(a.max-a.min+1));const v=[];while(v.length<n&&pool.length)v.push(pool.splice(Math.floor(rand()*pool.length),1)[0]);return{a:'answer',v}}
 const o=[];p.hand.forEach((_,i)=>E.canPlay(s,i)&&o.push({a:'play',i}));s.order.forEach(id=>E.canBuy(s,id)&&id!='tape'&&o.push({a:'buy',id}));if(!o.length||rand()<.05)return{a:'end'};return o[Math.floor(rand()*o.length)]};
const total=s=>Object.values(s.pile).reduce((a,b)=>a+b,0)+s.sunk.length+s.pl.reduce((n,p)=>n+E.owned(p).length,0)+(s.ask&&s.ask.type=='pick'&&s.ask.then=='keep'?s.ask.cards.length:0);
let stats={bot:[],rnd:[]},wins={bot:0,rnd:0},sc=[],seen={},max=0,firstWin=0;
for(let g=0;g<+(process.argv[2]||150);g++){const n=2+g%5;const mk=E.randomMarket([['base'],['base','desert'],['base','fire'],['base','court'],['desert','fire','court'],Object.keys(E.SETS)][Math.floor(g/3)%6],rand);let s=E.create({players:[...Array(n)].map((_,i)=>({id:''+i,name:'P'+i,bot:1})),market:mk,seed:g*7919});const T=total(s);const mixed=g%3==0,allr=g%3==1;let st=0;
 while(!s.over){const r=allr||(mixed&&s.turn==0);const m=r?rmove(s):E.botMove(s);if(m.a=='play')seen[E.me(s).hand[m.i]]=1;const before=JSON.stringify(s);const x=E.act(s,m);if(JSON.stringify(s)!=before)throw'mutated';if(!x)throw new Error('illegal '+JSON.stringify([m,s.ask,E.me(s).hand]));if(total(x)!=T)throw new Error('card count '+JSON.stringify(m));if(x.t&&(x.t.orders<0||x.t.trades<0))throw'neg';s=x;if(++st>20000||s.round>400){if(allr)break;throw new Error('long '+s.round)}}
 if(!s.over)continue;if(s.pl.some(p=>p.turns!=s.round))throw'unequal turns';max=Math.max(max,JSON.stringify(s).length);if(!mixed&&!allr){stats.bot.push(s.round);sc.push(s.result[0].light);if(s.result[0].i==s.first)firstWin+=0}else if(mixed){s.result[0].i==0?wins.rnd++:wins.bot++}}
const q=a=>{a.sort((x,y)=>x-y);return[.05,.25,.5,.75,.95].map(p=>a[Math.floor(p*a.length)])};
console.log('rounds',q(stats.bot),'winner light',q(sc),'bots vs random',wins,'max bytes',max);console.log('unplayed',E.CREW.filter(c=>!seen[c]));
for(const p of E.PRESETS)if(p.m.length!=10||p.m.some(x=>!E.CREW.includes(x)))throw p.n;

// home-made cards: random ones from every effect, played by computer players and at random
const any=a=>a[Math.floor(rand()*a.length)],fx=(n,d=0)=>[...Array(1+Math.floor(rand()*n))].map(()=>{const op=any(Object.keys(E.FX).filter(k=>d<2||!E.FX[k].p.includes('fx')));return[op,...E.FX[op].p.map(p=>p==='fx'?fx(2,d+1):p==='card'?any(E.BASE):Array.isArray(p)?p[1]+Math.floor(rand()*(Math.min(p[2],9)-p[1]+1)):any(Object.keys(p)))]});
let played=0;for(let g=0;g<+(process.argv[3]||60);g++){
  const defs={},ids=[...Array(10)].map((_,i)=>'home'+i);for(const id of ids){const k=any(['decree','decree','decree','money','points']);defs[id]={n:id,k,x:'mine',c:1+Math.floor(rand()*7),coin:2,light:1,per:any([0,2]),of:any(Object.keys(E.OF)),do:fx(4),buy:rand()<.3?fx(2):[],shield:rand()<.1,season:rand()<.4?[any(E.SEASONS),fx(2),any([0,1])]:null}}
  defs.farmhand={n:'Farmhand',c:2,do:fx(3)};const str=JSON.stringify(defs);
  for(const id of ids){E.use(str);const c=E.cleanCard(id,defs[id]);if(JSON.stringify(E.cleanCard(id,c))!==JSON.stringify(c))throw new Error('clean is not stable '+JSON.stringify([defs[id],c]));if(!E.C[id].t||/undefined|NaN/.test(E.C[id].t+(E.C[id].when||'')))throw new Error('text '+E.C[id].t)}
  let s=E.create({players:[0,1,2].map(i=>({id:''+i,name:'P'+i,bot:1})),market:ids,seed:g,defs:str}),st=0;const T=total(s);
  while(!s.over&&st++<2500){const m=s.turn===0?rmove(s):E.botMove(s),x=E.act(s,m);if(!x)throw new Error('illegal '+JSON.stringify([m,s.ask,E.me(s).hand,defs]));if(total(x)!==T)throw new Error('card count '+JSON.stringify([m,defs]));s=x}
  if(s.over)played++}
console.log('games with home-made cards',played,'finished');
E.use('{"grain":{"n":"<b>x</b>","coin":99,"k":"decree"},"__proto__":{"n":"x"},"Bad Id":{"n":"x"},"zz":5}');if(E.C.grain.coin!==12||E.C.grain.k!=='money'||/[<>]/.test(E.C.grain.n)||E.C.zz)throw 'unsafe card data';E.use('not json');if(E.C.grain.coin!==1)throw 'fallback';
