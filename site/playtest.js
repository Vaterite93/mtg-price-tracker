// A table to try a deck on: opening hands, mulligans and moving cards between zones. It knows no rules.
const ZONES={field:'Battlefield',hand:'Hand',command:'Command zone',grave:'Graveyard',exile:'Exile'};
const MOVES={field:'Battlefield',hand:'Hand',grave:'Graveyard',exile:'Exile',top:'Top of library',bottom:'Bottom of library',command:'Command zone'};
const shuffle=a=>{
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
};

// getDeck gives {library, command}, each a list of {name, img, land, qty}.
export function playtest(box,{getDeck,esc}){
  let g=null,next=0;
  const spread=a=>a.flatMap(c=>Array.from({length:c.qty},()=>({...c,id:++next,tapped:false,counters:0})));
  const draw=n=>g.hand.push(...g.library.splice(0,n));
  const find=id=>{for(const z of Object.keys(ZONES)){const at=g[z].findIndex(c=>c.id===id);if(at>=0)return{z,at,card:g[z][at]}}};
  function start(mulligans=0){
    const d=getDeck(),life=d.command.length?40:20;
    g={library:shuffle(spread(d.library)),hand:[],field:[],grave:[],exile:[],command:spread(d.command),turn:1,life,mulligans,picked:null,say:''};
    draw(7);
    if(mulligans)g.say=`Mulligan ${mulligans}. Put ${mulligans===1?'1 card':mulligans+' cards'} from your hand on the bottom of the library${d.command.length?', or one fewer if your group plays with a free mulligan':''}.`;
    show();
  }
  function move(id,to){
    const f=find(id);if(!f)return;
    g[f.z].splice(f.at,1);
    if(f.z==='field'&&to!=='field'){f.card.tapped=false;f.card.counters=0}
    if(to==='top')g.library.unshift(f.card);else if(to==='bottom')g.library.push(f.card);else g[to].push(f.card);
    g.picked=to in ZONES&&to!=='grave'&&to!=='exile'&&f.z!=='hand'?id:null;
    show();
  }
  const face=c=>`<button class="tcard${c.tapped?' tapped':''}" draggable="true" data-id="${c.id}" aria-pressed="${g.picked===c.id}" aria-label="${esc(c.name)}${c.tapped?', tapped':''}">${c.img?`<img src="${esc(c.img)}" alt="" draggable="false">`:''}<span>${esc(c.name)}</span>${c.counters?`<i>+${c.counters}</i>`:''}</button>`;
  function show(){
    const held=box.contains(document.activeElement)&&document.activeElement.dataset,p=g.picked&&find(g.picked);
    const zone=(z,cards)=>`<section class="zone z-${z}" data-zone="${z}" aria-label="${ZONES[z]}"><h3>${ZONES[z]} (${cards.length})</h3><div>${cards.map(face).join('')}</div></section>`;
    // Lands go in their own row at the front, the way most people lay them out.
    const field=[...g.field.filter(c=>!c.land),...g.field.filter(c=>c.land)];
    box.innerHTML=`<div class="tbar"><button class="btn main" data-do="new">New hand</button><button class="btn" data-do="mulligan">Mulligan</button><button class="btn" data-do="turn">Next turn</button><button class="btn" data-do="draw"${g.library.length?'':' disabled'}>Draw a card</button><button class="btn" data-do="shuffle">Shuffle library</button>
<span>Turn <b>${g.turn}</b></span><span>Library <b>${g.library.length}</b></span><span class="life"><button class="btn" data-do="less" aria-label="Lose 1 life">−</button>Life <b>${g.life}</b><button class="btn" data-do="more" aria-label="Gain 1 life">+</button></span></div>
<p class="sub" role="status">${esc(g.say)||'Press a card to choose what to do with it, or drag it. Double-click a card to play it or tap it.'}</p>
<div class="tpick"${p?'':' hidden'}>${p?`<b>${esc(p.card.name)}</b>${p.z==='field'?`<button class="btn" data-do="tap">${p.card.tapped?'Untap':'Tap'}</button><button class="btn" data-do="counter">+1 counter</button>`:''}${Object.entries(MOVES).filter(([z])=>z!==p.z&&(z!=='command'||p.card.leads)).map(([z,n])=>`<button class="btn" data-to="${z}">${z==='field'?'Play':n}</button>`).join('')}`:''}</div>
${zone('field',field)}${zone('hand',g.hand)}<div class="tside">${g.command.length||getDeck().command.length?zone('command',g.command):''}${zone('grave',g.grave)}${zone('exile',g.exile)}</div>`;
    if(held){const same=held.id?`[data-id="${held.id}"]`:held.do?`[data-do="${held.do}"]`:'';(same&&box.querySelector(same))?.focus({preventScroll:true})}
  }
  const tap=c=>{c.tapped=!c.tapped;show()};
  const main=id=>{const f=find(id);if(f?.z==='field')tap(f.card);else if(f?.z==='hand'||f?.z==='command')move(id,'field')};
  let last={id:0,at:0};    // each press draws the table again, so the browser never sees a double click
  box.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset;
    if(d.id){
      const id=+d.id,now=performance.now();
      if(e.detail&&last.id===id&&now-last.at<400){last={id:0,at:0};return main(id)}
      last={id,at:now};g.picked=g.picked===id?null:id;return show();
    }
    if(d.to)return move(g.picked,d.to);
    g.say='';
    if(d.do==='new')start();
    else if(d.do==='mulligan')start(g.mulligans+1);
    else if(d.do==='turn'){g.turn++;for(const c of g.field)c.tapped=false;draw(1);show()}
    else if(d.do==='draw'){draw(1);show()}
    else if(d.do==='shuffle'){shuffle(g.library);g.say='The library is shuffled.';show()}
    else if(d.do==='less'){g.life--;show()}
    else if(d.do==='more'){g.life++;show()}
    else if(d.do==='tap')tap(find(g.picked).card);
    else if(d.do==='counter'){find(g.picked).card.counters++;show()}
  };
  box.ondragstart=e=>{const c=e.target.closest('[data-id]');if(c)e.dataTransfer.setData('text/x-table',c.dataset.id)};
  box.ondragover=e=>{if(e.target.closest('[data-zone]')&&e.dataTransfer.types.includes('text/x-table'))e.preventDefault()};
  box.ondrop=e=>{const z=e.target.closest('[data-zone]'),id=+e.dataTransfer.getData('text/x-table');if(z&&id){e.preventDefault();if(find(id)?.z!==z.dataset.zone)move(id,z.dataset.zone)}};
  start();
}
