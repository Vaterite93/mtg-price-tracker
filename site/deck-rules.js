// What a deck may contain in each format, and the numbers about a deck. Nothing here touches the page.
// A deck is a list of rows: {qty, part, name, types, info}, where info comes from readFacts().

// size: exactly this many cards with the commander. min: at least this many in the main deck.
export const FORMATS={
  commander:{name:'Commander',size:100,copies:1,lead:'lead'},
  standard:{name:'Standard',min:60,copies:4,side:15},
  pioneer:{name:'Pioneer',min:60,copies:4,side:15},
  modern:{name:'Modern',min:60,copies:4,side:15},
  legacy:{name:'Legacy',min:60,copies:4,side:15},
  vintage:{name:'Vintage',min:60,copies:4,side:15},
  pauper:{name:'Pauper',min:60,copies:4,side:15},
  brawl:{name:'Brawl',size:100,copies:1,lead:'brawl'},
  standardbrawl:{name:'Standard Brawl',size:60,copies:1,lead:'brawl'},
  duel:{name:'Duel Commander',size:100,copies:1,lead:'lead'},
  predh:{name:'PreDH',size:100,copies:1,lead:'lead'},
  premodern:{name:'Premodern',min:60,copies:4,side:15},
};
export const COLORS={W:'White',U:'Blue',B:'Black',R:'Red',G:'Green',C:'Colorless'};

// decks.json as one object for each card name.
export function readFacts(data){
  return new Map(Object.entries(data.cards).map(([name,[cost,mv,identity,makes,legal,type,extra={}]])=>
    [name,{cost,mv,identity,makes,type,extra,legal:Object.fromEntries(data.formats.map((f,i)=>[f,data.legal[legal][i]]))}]));
}

const sum=(rows,f=()=>1)=>rows.reduce((t,r)=>t+r.qty*f(r),0);
const some=(a,n=3)=>a.length>n?`${a.slice(0,n).join(', ')} and ${a.length-n} more`:a.join(', ');
const isLand=r=>r.types.includes('L');
const counted=rows=>rows.filter(r=>r.part!=='Maybeboard');
const played=rows=>rows.filter(r=>r.part==='Main deck'||r.part==='Commander');

// Whether two cards can be commanders together.
export function canPair(a,b){
  const[x,y]=[a,b].map(r=>r.info?.extra.pair??'');
  if(!x||!y)return false;
  if(x.startsWith('with ')||y.startsWith('with '))return x==='with '+b.name||y==='with '+a.name;
  const both=[x,y].sort().join('+');
  return both==='background+choose a background'||both==="doctor+doctor's companion"||x===y&&!['background','choose a background','doctor',"doctor's companion"].includes(x);
}
// The colors a deck may use, or null when it has no commander.
export function identity(rows){
  const lead=rows.filter(r=>r.part==='Commander'&&r.info);
  return lead.length?[...'WUBRG'].filter(c=>lead.some(r=>r.info.identity.includes(c))).join(''):null;
}

// Everything that keeps a deck from being legal, as sentences. An unfinished deck is not an error, so its
// size is given apart.
export function check(rows,format){
  const f=FORMATS[format],errors=[];if(!f)return null;
  rows=counted(rows);
  const main=sum(played(rows)),side=sum(rows.filter(r=>r.part==='Sideboard')),lead=rows.filter(r=>r.part==='Commander');
  const names=new Map();for(const r of rows){const n=names.get(r.name);n?n.qty+=r.qty:names.set(r.name,{...r})}
  const cards=[...names.values()],known=cards.filter(r=>r.info),bad=new Set(),list=(a,text)=>{a.forEach(r=>bad.add(r.name));if(a.length)errors.push(text+some(a.map(r=>r.name))+'.')};
  list(known.filter(r=>r.info.legal[format]==='B'),`Banned in ${f.name}: `);
  list(known.filter(r=>r.info.legal[format]==='-'),`Not legal in ${f.name}: `);
  list(known.filter(r=>r.info.legal[format]==='R'&&r.qty>1),'Only one copy is allowed of ');
  const most=r=>{const m=r.info.extra.max;return m===0?Infinity:m??f.copies};
  list(known.filter(r=>r.qty>most(r)&&r.info.legal[format]!=='R'),f.copies===1?'More than one copy of ':`Too many copies of `);
  if(f.lead){
    const n=sum(lead);
    if(!n)errors.push('Choose a commander.');
    else{
      list(lead.filter(r=>r.info&&!r.info.extra[f.lead]&&!(r.info.extra.pair==='background'&&lead.length===2)),'Can\'t be a commander: ');
      if(n>2||n===2&&!(lead.length===2&&canPair(...lead)))errors.push('These cards can\'t be commanders together.');
      const colors=identity(rows);
      if(colors!=null)list(known.filter(r=>r.part!=='Commander'&&[...r.info.identity].some(c=>!colors.includes(c))),'Outside your commander\'s colors: ');
    }
  }
  if(f.side!=null&&side>f.side)errors.push(`The sideboard has ${side} cards. The most is ${f.side}.`);
  if(f.size&&main>f.size)errors.push(`The deck has ${main} cards. It must have exactly ${f.size}.`);
  const target=f.size??f.min;
  return{errors,bad,main,target,exact:!!f.size,left:Math.max(0,target-main)};
}

// The symbols in a mana cost, such as ['2','W','W/U'].
export const symbols=cost=>[...(cost||'').matchAll(/\{([^}]+)\}/g)].map(m=>m[1]);

// The chance of drawing at least one, or the average number, of some cards.
export function atLeast(want,copies,deck,draws){
  if(copies<want)return 0;
  const choose=(n,k)=>{let r=1;for(let i=0;i<k;i++)r*=(n-i)/(i+1);return r};
  let below=0;
  for(let k=0;k<want;k++)if(draws-k<=deck-copies)below+=choose(copies,k)*choose(deck-copies,draws-k)/choose(deck,draws);
  return 1-below;
}

// The commander counts for costs and colors, but is never drawn.
export function stats(rows){
  const all=played(rows),spells=all.filter(r=>!isLand(r)&&r.info),library=all.filter(r=>r.part!=='Commander');
  const curve=Array.from({length:8},()=>({permanents:0,others:0,names:[]}));
  for(const r of spells){
    const at=curve[Math.min(7,Math.floor(r.info.mv))];
    at[/[IS]/.test(r.types)&&!/[CPAEB]/.test(r.types)?'others':'permanents']+=r.qty;
    at.names.push(r.name);
  }
  const need={},make={};
  for(const c of Object.keys(COLORS)){
    need[c]=sum(all.filter(r=>r.info),r=>symbols(r.info.cost).filter(s=>s.split('/').includes(c)).length);
    make[c]={lands:sum(library.filter(r=>isLand(r)&&r.info?.makes.includes(c))),others:sum(library.filter(r=>!isLand(r)&&r.info?.makes.includes(c)))};
  }
  const mvs=sum(spells,r=>r.info.mv),n=sum(spells),lands=sum(library.filter(isLand)),deck=sum(library);
  return{curve,need,make,spells:n,lands,deck,average:n?mvs/n:null,averageAll:sum(all)?mvs/sum(all):null,
    changers:counted(rows).filter(r=>r.info?.extra.changer).map(r=>r.name),
    openingLands:deck>=7?7*lands/deck:null,twoToFour:deck>=7?atLeast(2,lands,deck,7)-atLeast(5,lands,deck,7):null};
}
