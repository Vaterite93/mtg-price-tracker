// Win rates from the games that playgroups have saved. Nothing here touches the page.
// A game is {id, group, on, bracket, won, players}: "on" is a date such as 2026-12-25, "bracket" is 0 when it
// was not noted, and "won" is the winner's place in players, or -1 for a draw. A player is
// {uid, name, deck, deckId}. Guests have no uid, and deckId is only known for decks saved on this site.

// The names since Wizards' update of December 14, 2026.
export const BRACKETS={1:'Exhibition',2:'Battlecruiser',3:'Clash',4:'High-Power',5:'Unlimited'};
export const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();

// Latest first. A game that is still being saved has no time yet and counts as the latest that day.
export const latestFirst=games=>[...games].sort((a,b)=>b.on.localeCompare(a.on)||(b.at??Infinity)-(a.at??Infinity)||0);

// The same person in every game. Guests are only known by their name in one playgroup.
export const playerKey=(game,p)=>p.uid||`${game.group} ${fold(p.name)}`;

function tally(seats){
  const all=new Map();
  for(const{key,game,at,...about}of seats){
    const t=all.get(key)??all.set(key,{key,...about,games:0,won:0,even:0}).get(key);
    t.games++;t.won+=game.won===at;t.even+=1/game.players.length;
  }
  // rate is how often they won, even is how often they would have if every player had the same chance.
  return[...all.values()].map(t=>({...t,rate:t.won/t.games,even:t.even/t.games}));
}

export const playerStats=games=>tally(latestFirst(games).flatMap(game=>game.players.map((p,at)=>({key:playerKey(game,p),game,at,name:p.name,uid:p.uid}))));

// One row for each player's deck. A friend who saves a game only knows the deck's name, so a name that
// the same player has used for a saved deck counts as that deck. `mine` is the decks of the person `me`,
// as {id: {name}}, and has their names as they are now.
export function deckStats(games,me,mine){
  const known=new Map(),sorted=latestFirst(games);
  for(const g of[...sorted].reverse())for(const p of g.players)if(p.deckId)known.set(playerKey(g,p)+'\n'+fold(p.deck),p.deckId);
  for(const[id,d]of Object.entries(mine))known.set(me+'\n'+fold(d.name),id);
  return tally(sorted.flatMap(game=>game.players.map((p,at)=>{
    const who=playerKey(game,p),id=p.deckId||known.get(who+'\n'+fold(p.deck)),saved=p.uid===me?mine[id]:null;
    return{key:`${who}\n${id||fold(p.deck)}`,game,at,name:saved?.name??p.deck,player:p.name,uid:p.uid,deckId:saved?id:''};
  }).filter(s=>s.name)));
}

// The decks a player has used, latest first, to choose from when saving a game.
export function decksOf(games,key){
  const names=new Map();
  for(const g of latestFirst(games))for(const p of g.players)if(p.deck&&playerKey(g,p)===key&&!names.has(fold(p.deck)))names.set(fold(p.deck),p.deck);
  return[...names.values()];
}
