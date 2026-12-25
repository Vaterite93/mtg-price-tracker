// Finds combos in a deck. combos.json is made by build.py from Commander Spellbook's list.
// Nothing here touches the page.

// One object for each combo: cards as numbers in `names`, needs and results as text.
export function readCombos(data){
  const all=data.combos.map(([id,cards,results,played=0,needs=[],lead=[],copies=0])=>
    ({id,cards,results:results.map(i=>data.results[i]),played,needs:needs.map(i=>data.needs[i]),lead,copies}));
  return{names:data.cards,all,wins:new Set(data.wins.map(i=>data.results[i]))};
}

// The combos a deck has, and those it is one card away from. A sideboard or maybeboard card is not in the deck.
// Combos that also need a kind of card, such as "a creature with haste", keep that in `needs`.
export function findCombos(rows,combos){
  const deck=rows.filter(r=>r.part!=='Sideboard'&&r.part!=='Maybeboard'),copies=new Map(),lead=new Set(deck.filter(r=>r.part==='Commander').map(r=>r.name));
  for(const r of deck)copies.set(r.name,(copies.get(r.name)??0)+r.qty);
  const have=combos.names.map(n=>copies.get(n)??0),leads=combos.names.map(n=>lead.has(n)),whole=[],near=new Map();
  for(const c of combos.all){
    let missing=-1,n=0;
    for(let i=0;i<c.cards.length&&n<2;i++)if(have[c.cards[i]]<(c.copies?.[i]??1)){missing=c.cards[i];n++}
    if(n>1||c.lead.some(i=>!leads[i]))continue;
    const found={...c,cards:c.cards.map(i=>combos.names[i])};
    if(!n)whole.push(found);
    else{const name=combos.names[missing];near.has(name)?near.get(name).push(found):near.set(name,[found])}
  }
  const best=(a,b)=>a.needs.length-b.needs.length||a.cards.length-b.cards.length||b.played-a.played;
  whole.sort(best);for(const list of near.values())list.sort(best);
  return{whole,near};
}
