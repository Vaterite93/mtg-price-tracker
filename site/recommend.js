// Which cards to recommend for a deck. build.py marks what each card does with letters (DOES), and a card
// is recommended when it shares what stands out in the deck, the most played cards first.
export const JOBS={
  R:{name:'Mana ramp',about:'ramp cards',aim:10},
  D:{name:'Card draw',about:'cards that draw',aim:10},
  X:{name:'Removal',about:'removal cards',aim:8},
  W:{name:'Board wipes',about:'board wipes',aim:3},
};
const THEMES={T:'Tutors',K:'Counterspells',c:'+1/+1 counters',f:'Proliferate and extra counters',t:'Making tokens',a:'More from tokens',s:'Sacrifice',y:'Creatures dying',
  g:'Graveyard',l:'Gaining life',e:'Rewards for gaining life',b:'Blinking',v:'Enters the battlefield',p:'Lands entering',i:'Instants and sorceries',r:'Artifacts',n:'Enchantments',
  q:'Equipment and Auras',d:'Discarding',o:'Hurting each opponent',z:'Poison',m:'Attacking',u:'Copying',h:'Taking control',j:'Planeswalkers',E:'Energy',L:'Legendary cards'};
// What goes well with a theme besides the theme itself.
const WITH={c:'f',f:'czjE',t:'asy',a:'t',s:'yt',y:'s',l:'e',e:'l',b:'v',z:'f',j:'f',E:'f',i:'uK'};
const does=i=>i.extra.does??'';
const kinds=i=>i.type.includes('Creature')||i.type.includes('Kindred')?(i.type.split(' // ')[0].split('—')[1]??'').trim().split(/\s+/).filter(Boolean):[];
const isLand=i=>/\bLand\b/.test(i.type.split(' // ')[0]);
const popular=i=>i.extra.rank?1-Math.log(i.extra.rank)/Math.log(35000):0;

// How common each theme is among cards people play.
let usual=null;
function base(facts){
  if(usual)return usual;
  const seen={};let n=0;
  for(const i of facts.values())if(i.extra.rank<8000&&!isLand(i)){n++;for(const k of does(i))seen[k]=(seen[k]??0)+1}
  return usual=Object.fromEntries(Object.keys(THEMES).map(k=>[k,(seen[k]??1)/n]));
}

// What stands out in a deck: {weights: {letter: weight}, tribes: {creature type: weight}}.
export function themes(rows,facts){
  const common=base(facts),deck=rows.filter(r=>(r.part==='Main deck'||r.part==='Commander')&&r.info&&!isLand(r.info));
  const n=deck.reduce((t,r)=>t+r.qty,0),lead=deck.filter(r=>r.part==='Commander'),weights={},tribes={};
  for(const k of Object.keys(THEMES)){
    const have=deck.reduce((t,r)=>t+(does(r.info).includes(k)?r.qty:0),0),led=lead.some(r=>does(r.info).includes(k));
    const w=Math.max(0,Math.log((have+1)/(n*common[k]+1)))+(led?1.2:0);
    if(w>.35&&(have>1||led))weights[k]=w;
  }
  for(const[k,w]of Object.entries({...weights}))for(const x of WITH[k]??'')weights[x]=Math.max(weights[x]??0,w*.6);
  const creatures=deck.filter(r=>r.types.includes('C')),many=creatures.reduce((t,r)=>t+r.qty,0),count={};
  for(const r of creatures)for(const k of kinds(r.info))count[k]=(count[k]??0)+r.qty;
  for(const[k,c]of Object.entries(count))if(c>=5&&c/many>=.4&&k!=='Human')tribes[k]=2.5*c/many;
  for(const r of lead)for(const k of r.info.extra.names??[])tribes[k]=Math.max(tribes[k]??0,2);
  return{weights,tribes};
}

// The best cards for the deck as sections: [{key, name, note, cards: [{name, why}]}].
// allowed says whether a card may be recommended at all.
export function recommend(rows,facts,{allowed,identity,commander}){
  const{weights,tribes}=themes(rows,facts),have=new Set(rows.map(r=>r.name)),fits=[],jobs={R:[],D:[],X:[],W:[]},lands=[];
  for(const[name,i]of facts){
    const[a,b]=name.split(' // ');
    if(have.has(name)||a===b||!i.extra.rank||!allowed(name,i))continue;
    const pop=popular(i);
    if(isLand(i)){
      const made=[...i.makes].filter(c=>!identity||identity.includes(c)).length;
      if(!i.type.startsWith('Basic')&&(identity?.length>1?made>1:made>0))lands.push({name,score:pop+made*.02,why:[]});
      continue;
    }
    const d=does(i),hits=[...d].filter(k=>weights[k]),tribe=Object.keys(tribes).filter(k=>kinds(i).includes(k)||i.extra.names?.includes(k));
    const match=(hits.reduce((t,k)=>t+weights[k],0)+tribe.reduce((t,k)=>t+tribes[k],0))/Math.sqrt(Math.max(2,[...d].filter(k=>THEMES[k]).length+tribe.length));
    const why=[...tribe.map(k=>`${k} cards`),...hits.sort((a,b)=>weights[b]-weights[a]).map(k=>THEMES[k])].slice(0,3);
    if(match>0)fits.push({name,score:match*pop,why});
    for(const k of Object.keys(jobs))if(d.includes(k))jobs[k].push({name,score:pop*(1+.35*match),why});
  }
  const top=a=>a.sort((x,y)=>y.score-x.score).slice(0,60),has=k=>rows.reduce((t,r)=>t+(r.part==='Main deck'&&r.info&&!isLand(r.info)&&does(r.info).includes(k)?r.qty:0),0);
  const out=fits.length?[{key:'fit',name:'Fits this deck',note:'',cards:top(fits)}]:[];
  for(const[k,j]of Object.entries(JOBS)){const n=has(k);out.push({key:k,name:j.name,short:commander&&n<j.aim,note:`The deck has ${n}.${commander?` Many Commander decks play about ${j.aim}.`:''}`,cards:top(jobs[k])})}
  if(lands.length)out.push({key:'L',name:'Lands',note:'',cards:top(lands)});
  const main=[...Object.keys(tribes).map(k=>[`${k} cards`,tribes[k]]),...Object.entries(weights).map(([k,w])=>[THEMES[k],w])].sort((a,b)=>b[1]-a[1]).slice(0,5).map(x=>x[0]);
  return{themes:main,sections:out};
}
