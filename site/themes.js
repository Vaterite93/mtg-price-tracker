// Turns a theme somebody types, such as "vampires that gain life", into searches at Scryfall. Nothing here
// touches the page.
//
// Most searches use Scryfall Tagger's tags: otag: is what players say a card does, art: what its picture shows.
// Scryfall skips a tag, type or keyword it doesn't know, so a search can try a word as all of them.

// The themes the page knows by name: [name, what people type, [heading, search], ...]. The words are written
// like fold() leaves them, without capitals. A heading's cards are the most played ones first.
const KNOWN=[
  ['Gaining life','lifegain,life gain,gain life,gaining life,gains life,life,healing,heal',['Rewards for gaining life','(otag:lifegain-matters or o:"whenever you gain life")'],['Ways to gain life','(otag:repeatable-lifegain or kw:lifelink)']],
  ['Draining life','drain,life drain,lifedrain,draining,life loss,lose life,group slug,pingers,ping,pinger',['Cards that drain or hurt every opponent','(otag:drain-life or otag:group-slug)'],['Rewards when opponents lose life','otag:opponent-life-loss-matters']],
  ['Sacrifice','sacrifice,sacrificing,sac,aristocrats,aristocrat,dying,death,death triggers,dies,creatures dying',['Rewards when creatures die','(otag:death-trigger or otag:your-sacrifice-matters)'],['Ways to sacrifice','otag:repeatable-sacrifice-outlet'],['Cards that come back or leave something behind','(otag:cheat-death-self or (otag:death-trigger-self o:token))']],
  ['Tokens','tokens,token,go wide,going wide,army,armies,swarm',['Rewards for having many creatures or tokens','(otag:synergy-token or otag:synergy-token-creature or o:"creatures you control get +")'],['Cards that make creature tokens','otag:repeatable-creature-tokens']],
  ['+1/+1 counters','+1/+1 counters,+1/+1 counter,+1/+1,+1 +1 counters,+1+1 counters,counters,plus one counters',['Rewards for counters','(otag:p1-p1-counters-matter or kw:proliferate)'],['Cards that hand out +1/+1 counters','otag:repeatable-p1-p1-counters']],
  ['Proliferate','proliferate',['Cards that proliferate','kw:proliferate'],['Cards that care about counters','otag:counters-matter']],
  ['-1/-1 counters','-1/-1 counters,-1/-1 counter,-1/-1,minus counters,wither',['Cards with -1/-1 counters','(o:"-1/-1 counter" or kw:wither)']],
  ['Graveyard','graveyard,graveyards,self mill,selfmill,recursion,dredge',['Rewards for a full graveyard','(otag:cards-in-graveyard-matter or otag:synergy-graveyard-cast)'],['Ways to fill your graveyard','otag:mill-self'],['Ways to use cards from it','(otag:repeatable-regrowth or otag:gives-castable-from-graveyard or otag:repeatable-reanimate)']],
  ['Bringing creatures back','reanimator,reanimate,reanimation,resurrect,resurrection,back from the dead',['Cards that bring creatures back','otag:reanimate-creature'],['Ways to get creatures into the graveyard','(otag:graveyard-fuel-creature or otag:discard-outlet)']],
  ['Mill','mill,milling,decking',['Cards that mill opponents','(otag:mill-opponent or otag:mill-any)'],['Rewards for milling','otag:synergy-mill']],
  ['Landfall and lands','landfall,lands,land,lands matter,extra lands',['Rewards when lands enter','otag:landfall'],['More lands each turn','(otag:multi-land-ramp or o:"additional land")'],['Cards that count your lands','otag:land-count-matters']],
  ['Mana ramp','ramp,mana ramp,big mana,mana',['Cards that give more mana','(otag:ramp or otag:adds-multiple-mana) -otag:spot-removal'],['What to spend it on','otag:bottomless-mana-sink']],
  ['Instants and sorceries','spellslinger,spell slinger,spells,spell,instants,instant,sorceries,sorcery,instants and sorceries,magecraft,prowess,wizardry,magic',['Rewards for casting them','(otag:synergy-instant or otag:synergy-sorcery)'],['Cards that copy them','(otag:copy-instant or otag:copy-sorcery)'],['Cheap ones that draw a card','otag:cantrip (t:instant or t:sorcery)']],
  ['Storm','storm',['Cards that count spells','(kw:storm or otag:storm-count-matters or otag:second-spell-matters)'],['Bursts of mana','otag:adds-multiple-mana (t:instant or t:sorcery)']],
  ['Artifacts','artifacts,artifact,machines,machine,affinity',['Rewards for artifacts','(otag:synergy-artifact or otag:artifact-count-matters)'],['Cards that make artifact tokens','otag:repeatable-artifact-tokens'],['Artifact creatures','t:artifact t:creature']],
  ['Enchantments','enchantments,enchantment,enchantress,constellation',['Rewards for enchantments','otag:synergy-enchantment'],['Enchantment creatures','t:enchantment t:creature']],
  ['Auras','auras,aura,enchanted creatures',['Rewards for Auras','otag:synergy-aura'],['Auras for your own creatures','t:aura (otag:evasion or otag:gives-hexproof or o:"enchanted creature gets +")']],
  ['Equipment','equipment,equipments,equip,swords,sword,weapons,weapon,armor',['Rewards for Equipment','otag:synergy-equipment'],['Equipment','t:equipment']],
  ['Voltron','voltron,one big creature,commander damage',['Equipment and Auras to put on it','(t:equipment or (t:aura o:"enchanted creature gets +"))'],['Ways to protect it','otag:protects-creature']],
  ['Vehicles','vehicles,vehicle,cars,racing,race,ships',['Rewards for Vehicles','otag:synergy-vehicle'],['Vehicles','t:vehicle']],
  ['Blinking','blink,blinking,flicker,flickering,etb,enters the battlefield,enter the battlefield',['Cards that blink creatures','(otag:flicker-creature or otag:blink)'],['Creatures worth blinking','t:creature o:"enters" (otag:pure-draw or otag:spot-removal or otag:tutor or otag:ramp)']],
  ['Attacking','attack,attacking,attacks,aggro,aggressive,combat,extra combat,extra combats,fast',['Rewards for attacking','otag:attacking-matters -otag:attacking-matters-self'],['Extra combats','o:"additional combat phase"'],['Haste for everyone','otag:gives-haste']],
  ['Big creatures','big creatures,big creature,large creatures,huge creatures,giant creatures,giant monsters,big monsters,monsters,monster,stompy,fatties,ferocious,power',['Rewards for high power','(o:"power 4 or greater" or o:"power 5 or greater" or o:"greatest power") -otag:spot-removal -otag:sweeper'],['Big creatures','t:creature pow>=6'],['Ways to get them out sooner','(otag:discount-creature or otag:sneak-attack or o:"creature spells you cast cost")']],
  ['High toughness','toughness,high toughness,defenders,defender,walls,wall,defense,defence',['Rewards for toughness and defenders','(o:"equal to its toughness" or o:"toughness greater than" or o:"greatest toughness" or otag:synergy-defender)'],['Creatures with defender','kw:defender']],
  ['Small creatures','small creatures,little creatures,tiny creatures,weenie,weenies,tiny',['Rewards for small creatures','(otag:synergy-low-power or o:"power 2 or less")'],['Cards that make them stronger','otag:anthem']],
  ['Flying','flying,flyers,fliers,flyer,flier,sky,air',['Rewards for flying','otag:synergy-flying'],['Creatures that fly','t:creature kw:flying'],['Cards that give flying','otag:gives-flying']],
  ['Unblockable creatures','unblockable,evasion,sneaky,sneaking,ninjutsu,combat damage',['Rewards for hitting a player','(otag:gives-saboteur or otag:curiosity or kw:ninjutsu)'],['Ways past blockers','(otag:gives-unblockable or otag:unblockable)']],
  ['Drawing cards','draw,card draw,drawing,drawing cards,draw cards,wheel,wheels',['Rewards for drawing','(otag:draw-matters or otag:second-draw-matters or otag:hand-size-matters)'],['Cards that keep drawing','otag:draw-engine'],['New hands for everyone','o:"each player" o:discards o:"draws seven cards"']],
  ['Discard','discard,discarding,hand attack,madness',['Cards that make opponents discard','(o:"opponent discards" or o:"player discards")'],['Rewards for discarding','(otag:opponent-discard-matters or otag:self-discard-matters)']],
  ['Counterspells and control','control,counterspells,counterspell,counter spells,counterspelling',['Counterspells','otag:counterspell'],['Board wipes','otag:sweeper'],['Removal','otag:spot-removal (t:instant or t:sorcery)']],
  ['Removal','removal,kill,killing,destroy,destruction',['Removal','otag:spot-removal (t:instant or t:sorcery)'],['Board wipes','otag:sweeper']],
  ['Board wipes','board wipes,board wipe,boardwipe,boardwipes,wraths,wrath,sweepers',['Board wipes','otag:sweeper']],
  ['Slowing opponents down','stax,tax,taxes,hatebears,prison,lock',['Cards that slow opponents down','(otag:hatebear or otag:tax or otag:rhystic)']],
  ['Burn','burn,direct damage,damage,fire,fireball,flames,flame',['Rewards for damage','(otag:synergy-burn or o:"noncombat damage" or o:"deals that much damage plus")'],['Burn','otag:burn-player'],['Damage to every opponent','otag:burn-player-each']],
  ['Copying and clones','copy,copies,copying,clone,clones,cloning,doppelganger,doppelgangers',['Cards that copy creatures','(otag:copy-creature or otag:clone)'],['Cards that copy spells','otag:copy-spell']],
  ['Stealing','steal,stealing,theft,thieves,thief,taking control,mind control,gain control',['Cards that take creatures','otag:theft-creature'],["Cards that cast opponents' spells",'otag:theft-cast'],['Rewards for stealing','otag:synergy-theft']],
  ['Group hug','group hug,grouphug,helping everyone,friendly,politics,political',['Cards that help everyone','(otag:group-hug or otag:selective-group-hug)']],
  ['Chaos','chaos,random,coin flip,coin flips,coins,coin,dice,die rolls,gambling,luck',['Coins and dice','(o:"flip a coin" or o:"roll a d" or otag:synergy-dice)'],['Anything can happen','(otag:chaos or o:"at random")']],
  ['Forcing attacks','goad,goading,force attacks,forced combat',['Cards that force attacks','(kw:goad or otag:force-attacker)'],['Rewards when opponents fight each other','otag:attacking-opponents-matters']],
  ['Planeswalkers','planeswalkers,planeswalker,superfriends,super friends',['Rewards for planeswalkers','otag:synergy-planeswalker'],['Planeswalkers','t:planeswalker']],
  ['Legendary creatures','legends,legendary,legend,historic',['Rewards for legendary cards','(otag:synergy-legendary or otag:synergy-historic)'],['Legendary creatures','t:legendary t:creature']],
  ['Poison','poison,infect,toxic,poisonous',['Poison','(kw:infect or kw:toxic or o:"poison counter")'],['Ways to add more','(kw:proliferate or otag:synergy-poison)']],
  ['Energy','energy,energy counters',['Cards with energy','o:{E}']],
  ['Treasure','treasure,treasures,gold,wealth,rich',['Rewards for Treasure','(otag:synergy-treasure or o:"whenever you sacrifice a treasure")'],['Cards that make Treasure','otag:repeatable-treasures']],
  ['Food','food,foods,cooking,eating,kitchen',['Rewards for Food','otag:synergy-food'],['Cards that make Food','o:"food token"']],
  ['Clues','clues,clue,investigate,detective work,mystery',['Rewards for Clues','(otag:synergy-clue or otag:synergy-investigate)'],['Cards that make Clues','(kw:investigate or o:"clue token")']],
  ['Cascade and discover','cascade,discover,free spells,cheating',['Cards with cascade or discover','(kw:cascade or kw:discover)'],['Other free spells','otag:free-cast-another']],
  ['Cards from exile','exile,cast from exile,impulse draw',['Rewards for casting from exile','otag:synergy-exile-cast'],['Cards that let you play from exile','otag:repeatable-impulsive-draw']],
  ['Extra turns','extra turns,extra turn,time,time travel,time warp',['Extra turns','otag:extra-turn'],['Tricks with time','(kw:suspend or otag:time-matters)']],
  ['Cycling','cycling,cycle',['Rewards for cycling','otag:synergy-cycling'],['Cards with cycling','kw:cycling']],
  ['Snow','snow,snowy,ice,icy,cold,frozen',['Rewards for snow','otag:synergy-snow'],['Snow cards','t:snow -t:basic']],
  ['Sagas','sagas,saga,stories',['Rewards for Sagas','(otag:synergy-saga or o:"lore counter" -t:saga)'],['Sagas','t:saga']],
  ['Curses','curses,curse,cursed',['Curses','(t:curse or otag:synergy-curse)']],
  ['Face-down creatures','morph,morphs,face down,face-down,manifest,disguise',['Rewards for face-down cards','otag:synergy-face-down'],['Creatures that enter face down','(kw:morph or kw:megamorph or kw:disguise or kw:manifest or kw:cloak or kw:"manifest dread")']],
  ['Hexproof and protection','hexproof,protection,protect,indestructible,ward',['Protection for your creatures','(otag:protects-all or otag:gives-hexproof or otag:gives-indestructible)']],
  ['Lifelink','lifelink',['Cards that give lifelink','otag:gives-lifelink'],['Creatures with lifelink','t:creature kw:lifelink'],['Rewards for gaining life','otag:lifegain-matters']],
  ['Untapping and tapping','untap,untapping,tap,tapping',['Rewards for tapping','otag:synergy-tapped'],['Cards that untap others','otag:untapper-creature']],
  ['Dungeons','dungeons,dungeon,initiative,venture,dungeons and dragons,dnd,d&d',['Dungeons','(kw:"venture into the dungeon" or o:"take the initiative" or o:"dungeon")']],
  ['The monarch','monarch,king,queen,royal,royalty,kings,queens,throne,crown',['The monarch','(o:"the monarch" or otag:monarch-matters)'],['Kings, queens and thrones','name:/\\b(king|queen|prince|princess|throne|crown)\\b/']],
  ['All five colors','five color,five colors,5 color,5 colors,rainbow,wubrg,multicolor,multicolored,gold cards',['Rewards for many colors','(otag:synergy-multicolor or kw:domain or kw:converge)'],['Lands and artifacts that make any color','(t:land or t:artifact) o:"mana of any color"']],
  ['Colorless','colorless',['Rewards for colorless cards','otag:synergy-colorless'],['Colorless cards','c=c -t:land']],
  ['Poor and cheap cards','budget,cheap',['Cheap and much played','usd<1 -t:basic']],
  ['Winning without fighting','alternate win,alternative win,alternate win condition,win condition,win conditions,wincon,wincons,win the game',['Cards that win the game','otag:alternate-win-condition']],

  // Looks and stories. Pictures come first here, because these are about how a deck looks.
  ['The sea','sea,ocean,oceans,water,underwater,sea creatures,sea monsters,sea monster,under the sea,deep sea,beach,marine',['Sea creatures','(t:kraken or t:leviathan or t:octopus or t:serpent or t:fish or t:whale or t:shark or t:crab or t:merfolk or t:turtle or t:jellyfish)'],['Cards that reward them','(otag:typal-sea-monster or otag:typal-proto-sea-monster or otag:typal-merfolk)'],['The sea in the picture','(art:ocean or art:underwater)',1]],
  ['Horror','horror movie,halloween,spooky,scary,creepy,haunted,ghosts,ghost,gothic,nightmares',['Scary creatures','(t:horror or t:spirit or t:zombie or t:vampire or t:werewolf or t:skeleton or t:nightmare or t:demon)'],['From the horror worlds of Innistrad and Duskmourn','(set:isd or set:dka or set:soi or set:emn or set:mid or set:vow or set:dsk) -t:basic not:reprint']],
  ['Undead','undead',['Undead creatures','(t:zombie or t:skeleton or t:vampire or t:spirit or t:wraith or t:specter)'],['Cards that reward them','(otag:typal-zombie or otag:typal-skeleton or otag:typal-vampire or otag:typal-spirit)'],['Cards that bring creatures back','otag:reanimate-creature']],
  ['Fairy tales','fairy tales,fairy tale,fairytale,fairytales,storybook,adventure,adventures',['Cards with adventures and what rewards them','(otag:synergy-adventure or t:adventure) -t:land'],['From Eldraine, the fairy tale world','(set:eld or set:woe) -t:basic not:reprint']],
  ['Forest and nature','forest,forests,nature,woods,jungle,plants,garden,trees,tree',['Plants and trees','(t:treefolk or t:plant or t:dryad or t:fungus)'],['Rewards for Forests','otag:synergy-forest -t:land'],['Forests in the picture','art:forest -t:basic',1]],
  ['Space','space,sci fi,scifi,science fiction,spaceships,spaceship,spacecraft,aliens,alien,stars',['Spacecraft, aliens and planets','(t:spacecraft or t:alien or t:planet or otag:synergy-spacecraft)'],['From the space set Edge of Eternities','set:eoe -t:basic not:reprint']],
  ['Ancient Egypt','egypt,egyptian,ancient egypt,desert,deserts,mummies,mummy,pyramids',['From Amonkhet, the Egyptian world','(set:akh or set:hou or set:akr) -t:basic not:reprint'],['Deserts and what rewards them','(t:desert or otag:synergy-desert)']],
  ['Greek myths','greek,greece,mythology,myths,greek mythology,greek myths',['From Theros, the Greek world','(set:ths or set:bng or set:jou or set:thb) -t:basic not:reprint'],['Gods','t:god']],
  ['Japan','japan,japanese,anime,samurais and ninjas',['Samurai and Ninjas','(t:samurai or t:ninja or otag:typal-samurai or otag:typal-ninja)'],['From Kamigawa, the Japanese world','(set:chk or set:bok or set:sok or set:neo) -t:basic not:reprint']],
  ['Vikings','vikings,viking,norse,norse mythology,ragnarok',['From Kaldheim, the Viking world','set:khm -t:basic not:reprint'],['Berserkers and warriors','(t:berserker or otag:typal-warrior)']],
  ['Cute animals','cute,cute animals,small animals,adorable,animals,animal,pets,pet,woodland animals',['Animals','(t:cat or t:dog or t:rabbit or t:squirrel or t:mouse or t:otter or t:fox or t:raccoon or t:frog or t:bird or t:hamster)'],['Cards that reward them','(otag:typal-cat or otag:typal-dog or otag:typal-rabbit or otag:typal-squirrel or otag:typal-mouse or otag:typal-otter or otag:typal-frog or otag:typal-bird)']],
  ['Steampunk','steampunk,inventors,inventor,inventions,gears,clockwork',['Inventors and their machines','(t:artificer or t:thopter or t:servo or t:construct)'],['From Kaladesh, the world of inventors','(set:kld or set:aer or set:drc) -t:basic not:reprint']],
  ['Crime','crime,crimes,criminals,mafia,gangsters,gangster,gang,mob,bandits,outlaws,outlaw,heist,western,wild west,cowboys,cowboy',['Outlaws and what rewards them','(otag:typal-outlaw or o:"commit a crime" or t:rogue or t:mercenary)'],['Criminals of New Capenna and Thunder Junction','(set:snc or set:otj) -t:basic not:reprint']],
  ['Books and learning','books,book,library,school,wizard school,students,harry potter,knowledge',['From Strixhaven, the school of magic','set:stx -t:basic not:reprint'],['Books','(t:book or name:book or name:library or name:tome or otag:tome)'],['Books in the picture','art:book -t:basic',1]],
  ['Heaven and light','holy,heaven,heavenly,light,divine,church,religion',['Angels and clerics','(t:angel or t:cleric)'],['Cards that reward them','(otag:typal-angel or otag:typal-cleric)']],
  ['Hell','hell,hellish,satan,satanic,evil,darkness,dark',['Demons, Devils and imps','(t:demon or t:devil or t:imp)'],['Cards that reward them','(otag:typal-demon or otag:typal-devil)'],['Deals with a price','otag:life-for-cards']],
];

// Words that say nothing about the theme.
const FILLER=new Set('a an the and or with of for in on my me i want deck decks theme themed themes tribal typal tribe kindred cards card that who which are is some about based style lots many all matter matters synergy build building commander edh to only from like & + , vs using use please'.split(' '));
const ODD={elf:'elves',dwarf:'dwarves',wolf:'wolves',werewolf:'werewolves',mouse:'mice',fish:'fish',sheep:'sheep',merfolk:'merfolk',samurai:'samurai',ox:'oxen',phoenix:'phoenixes',treefolk:'treefolk',eldrazi:'eldrazi',kithkin:'kithkin',hero:'heroes',octopus:'octopuses',cyclops:'cyclopes',homunculus:'homunculi',fungus:'fungi',myr:'myr',kor:'kor',moonfolk:'moonfolk'};
const LIKE={dino:'dinosaur',dinos:'dinosaur',kitty:'cat',kitties:'cat',kitten:'cat',kittens:'cat',puppy:'dog',puppies:'dog',fairy:'faerie',fairies:'faerie',mermaid:'merfolk',mermaids:'merfolk',bunny:'rabbit',bunnies:'rabbit',cthulhu:'eldrazi',robots:'robot',bugs:'insect',bug:'insect',devils:'devil',thopters:'thopter',witch:'warlock',witches:'warlock',superhero:'hero',superheroes:'hero',supervillain:'villain',supervillains:'villain',mage:'wizard',mages:'wizard',druidic:'druid',slimes:'ooze',slime:'ooze',mushroom:'fungus',mushrooms:'fungus',ape:'monkey',shroom:'fungus',lycanthrope:'werewolf',lycanthropes:'werewolf',serpents:'serpent',hedgehogs:'hedgehog'};
const cap=s=>s[0].toUpperCase()+s.slice(1);
const slug=s=>s.replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const plural=w=>ODD[w]??(/(s|x|ch|sh)$/.test(w)?w+'es':/[^aeiou]y$/.test(w)?w.slice(0,-1)+'ies':w+'s');

const known=new Map();
for(const[name,words,...parts]of KNOWN)for(const w of words.split(','))known.set(w,{name,parts:parts.map(([title,q,art])=>({title,q,art:!!art}))});

function tribe(kind){
  const low=kind.toLowerCase(),tag=slug(low),many=cap(plural(low));
  return{name:many,parts:[
    {title:`Cards that reward ${many}`,q:`(otag:typal-${tag} or o:"${many.toLowerCase()} you control" or o:"other ${many.toLowerCase()}")`},
    {title:many,q:`t:"${low}"`},
    {title:'Cards that help any creature type',q:'otag:typal-choose',any:true},
  ]};
}
// A word the page doesn't know: Scryfall gets to try it as a tag, a type, a keyword, and as a word on the card.
function other(text){
  const words=text.split(' ').map(one),tags=[...new Set([text,one(text)].map(slug))],name=cap(text);
  const any=make=>`(${words.map(make).join(' or ')})`;
  return{name,guess:true,parts:[
    {title:`${name} in what the card does`,q:`(${tags.flatMap(t=>[`otag:${t}`,`otag:synergy-${t}`,`otag:${t}-matters`,`kw:"${text}"`,`t:"${t.replace(/-/g,' ')}"`]).join(' or ')} or o:"${one(text)}")`},
    {title:`${name} in the name`,q:any(w=>`name:/\\b${w}/`)},
    {title:`${name} in the picture`,q:any(w=>'art:'+w)+' -t:basic',art:true},
  ]};
}
const one=w=>w.length<4||/(ss|us|is)$/.test(w)?w:/ies$/.test(w)?w.slice(0,-3)+'y':/(x|ch|sh|ss)es$/.test(w)?w.slice(0,-2):/s$/.test(w)?w.slice(0,-1):w;

// Every spelling of a creature type: {word: type}.
function spellings(types){
  const all=new Map();
  for(const t of types){const low=t.toLowerCase();all.set(low,t);all.set(plural(low),t);all.set(low+'s',t)}
  for(const[w,t]of Object.entries(LIKE)){const real=all.get(t);if(real)all.set(w,real)}
  return all;
}

// The themes in what somebody typed, at most three: [{name, parts: [{title, q, art, any}]}]. types: the creature
// types there are. Words that are no known theme are kept together as one of their own.
export function readTheme(typed,types){
  const kinds=spellings(types),words=typed.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']s?\b/g,'').replace(/[^a-z0-9+\-/&{} ]+/g,' ').trim().split(/\s+/).filter(Boolean);
  const out=[];let loose=[];
  const add=t=>{if(!out.some(o=>o.name===t.name))out.push(t)};
  const flush=()=>{const w=loose.map(x=>x.replace(/[^a-z0-9\-]/g,'').replace(/^-+|-+$/g,'')).filter(Boolean);if(w.length)add(other(w.slice(0,4).join(' ')));loose=[]};
  for(let i=0;i<words.length;){
    let hit=0;
    for(let n=Math.min(4,words.length-i);n&&!hit;n--){
      const w=words.slice(i,i+n).join(' '),kind=kinds.get(w),t=known.get(w)??(kind&&tribe(kind));
      if(t){flush();add(t);hit=n}
    }
    if(hit){i+=hit;continue}
    if(FILLER.has(words[i]))flush();else loose.push(words[i]);
    i++;
  }
  flush();
  return out.slice(0,3);
}

// What to search for, in the order to show it: [{title, q, art, lead}]. leads: whether to look for commanders too.
export function searches(themes,leads){
  const whole=t=>`(${t.parts.filter(p=>!p.any).map(p=>p.q).join(' or ')})`,every=themes.map(whole).join(' '),out=[];
  if(!themes.length)return out;
  if(leads)out.push({title:'Commanders for this theme',q:`is:commander ${every}`,lead:true});
  if(themes.length>1)out.push({title:themes.map(t=>t.name).join(' + '),q:every});
  // With several themes, only the first two parts of each, so that the page stays short.
  for(const t of themes)for(const p of themes.length>1?t.parts.filter(p=>!p.any).slice(0,2):t.parts)out.push(p);
  return out;
}

// The known theme or creature type closest to a misspelled word, or nothing.
export function meant(typed,types){
  const word=typed.trim().toLowerCase();if(word.length<4)return'';
  let best='',least=word.length>7?3:2;
  for(const w of[...known.keys(),...spellings(types).keys()]){
    if(w===word||Math.abs(w.length-word.length)>=least)continue;
    const d=distance(word,w);if(d<least){least=d;best=w}
  }
  return best;
}
function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i),before=[];
  for(let i=1;i<=a.length;i++){
    const next=[i];
    for(let j=1;j<=b.length;j++){
      next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]!==b[j-1]));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])next[j]=Math.min(next[j],before[j-2]+1);    // two letters swapped
    }
    before=row;row=next;
  }
  return row[b.length];
}
