// Picks cheaper cards that do the same job as another card. build.py works out which cards are alike
// (alternatives.py) and writes alternatives.json. Here they are sorted by price, format and colors.
// The deck builder's similar cards are in the same form, spread over the files in data/alike.
// Nothing here touches the page.
const COLORS={W:'white',U:'blue',B:'black',R:'red',G:'green'};
const KINDS=['Land','Creature','Planeswalker','Battle','Instant','Sorcery','Artifact','Enchantment'];

// The number of the file with the cards similar to this one. The same as alike_file() in build.py.
const FILES=128;
export const fileOf=name=>[...name].reduce((n,c)=>(n*31+c.codePointAt(0))%FILES,0);

export function readAlternatives(data){
  const jobs=new Map(Object.entries(data.does).map(([name,all])=>[name,new Set(all)]));
  return{tagged:data.tagged,jobs:data.jobs.map(([label,worth])=>({label,worth})),does:name=>jobs.get(name)??new Set(),names:Object.keys(data.cards),
    // The cards like this one, the best first: [{name, like}], where like goes from 0 to 100.
    like(name){const all=data.cards[name]??[],out=[];for(let i=0;i<all.length;i+=2)out.push({name:data.names[all[i]],like:all[i+1]});return out}};
}

const front=i=>i.type.split(' // ')[0];
const kind=i=>KINDS.find(k=>new RegExp('\\b'+k+'\\b').test(front(i)))??'';
const isLand=i=>kind(i)==='Land';
const colorsOf=i=>new Set([...i.identity,...isLand(i)?[...i.makes].filter(c=>c!=='C'):[]]);
const lower=s=>s[0].toLowerCase()+s.slice(1);
const and=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a.at(-1):a[0]??'';
const article=s=>(/^[aeiou]/i.test(s)?'an ':'a ')+lower(s);

export const CLOSE=[[36,'Very close'],[26,'Close'],[0,'Similar idea']];
export const closeness=like=>CLOSE.find(([least])=>like>=least)[1];

// What two cards share and how the second one differs, as short texts. colors: whether to say which it needs.
export function compare(all,facts,name,other,colors=true){
  const a=facts.get(name),b=facts.get(other),mine=all.does(name),its=all.does(other),rare=k=>all.jobs[k].worth;
  const list=(from,keep)=>[...from].filter(keep).sort((x,y)=>rare(y)-rare(x)).map(k=>lower(all.jobs[k].label));
  const same=list(mine,k=>its.has(k)).slice(0,3),but=[];
  if(!a||!b)return{same,but};
  const [x,y]=[kind(a),kind(b)],more=b.mv-a.mv,extra=[...colorsOf(b)].filter(c=>!colorsOf(a).has(c)),less=[...colorsOf(a)].filter(c=>!colorsOf(b).has(c));
  if(x!=='Land'&&y!=='Land'&&more)but.push(`costs ${Math.abs(more)} ${more>0?'more':'less'} mana`);
  if(x!==y&&x&&y)but.push(`is ${article(y)}`);
  if(colors&&extra.length&&(!isLand(b)||!isLand(a)))but.push(`needs ${and(extra.map(c=>COLORS[c]))}`);
  if(isLand(a)&&isLand(b)&&less.length&&b.makes)but.push(`makes no ${and(less.map(c=>COLORS[c]))} mana`);
  const gone=list(mine,k=>!its.has(k)&&rare(k)>=.7).slice(0,2);
  if(gone.length&&mine.size>1)but.push(`lacks: ${gone.join(', ')}`);
  return{same,but};
}

// The alternatives to a card, as [{name, like, price, saves}].
//   price(name)   what a card costs now, or Infinity
//   from          the price to beat, or else what the card itself costs
//   most          the highest price allowed
//   allowed       whether a card may be used at all, given its name and facts
//   colors        'WU' to stay within some colors, '' or null to stay where the card itself fits, 'any' for all
//   type          true to keep only cards of the same type
//   sort          'like', 'price' or 'played'
//   bonus         how much better a card is for one deck, from 1
export function pick(all,facts,name,{price,from=price(name),most=Infinity,allowed=()=>true,colors=null,type=false,sort='like',bonus=()=>1}){
  const mine=facts.get(name);if(!mine)return[];
  const within=colors==='any'?null:colors!=null?new Set(colors):colorsOf(mine);
  const out=[];
  for(const{name:other,like}of all.like(name)){
    const i=facts.get(other);if(!i||!allowed(other,i))continue;
    if(within&&[...i.identity].some(c=>!within.has(c)))continue;
    if(type&&kind(i)!==kind(mine))continue;
    const p=price(other);if(!(p<from*.9&&p<=most))continue;
    out.push({name:other,like,price:p,saves:from-p,rank:like*bonus(other,i)});
  }
  const played=x=>facts.get(x.name).extra.rank??1e6;
  return out.sort(sort==='price'?(a,b)=>a.price-b.price||b.rank-a.rank:sort==='played'?(a,b)=>played(a)-played(b):(a,b)=>b.rank-a.rank);
}

// Which cards to swap so that a deck costs no more than a goal. rows is [{key, qty, price, keep, options}], where
// options come from pick() and keep is how much the deck needs the card itself, from 1. Returns {picks: Map of
// key to option, total}. The swaps that save the most for the least difference are made first.
export function plan(rows,total,goal){
  const picks=new Map(),used=new Set();
  const put=(r,o)=>{
    const was=picks.get(r.key);if(was)used.delete(was.name);
    picks.set(r.key,o);used.add(o.name);total-=r.qty*((was?.price??r.price)-o.price);
  };
  // First the closest card for each, then cheaper ones if that is not enough.
  for(const count of[1,3,Infinity]){
    while(total>goal+.004){
      let best=null;
      for(const r of rows){
        const now=picks.get(r.key)?.price??r.price;
        for(const o of r.options.filter(o=>!used.has(o.name)).slice(0,count)){
          const value=(now-o.price)*r.qty*(o.like/100)**1.5/r.keep;
          if(value>0&&(!best||value>best.value))best={r,o,value};
        }
      }
      if(!best)break;
      put(best.r,best.o);
    }
  }
  // Take back swaps that turned out not to be needed, the least alike first.
  for(const r of rows.filter(r=>picks.has(r.key)).sort((a,b)=>picks.get(a.key).like/a.keep-picks.get(b.key).like/b.keep)){
    const back=r.qty*(r.price-picks.get(r.key).price);
    if(total+back<=goal+.004){total+=back;picks.delete(r.key)}
  }
  return{picks,total};
}
