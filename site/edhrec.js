// Links to EDHREC's pages for a commander, a theme, or both. Only links: EDHREC's terms don't allow other sites
// to look things up there by program or to show its lists. Nothing here touches the page.
import{plural}from'./themes.js';
const HOME='https://edhrec.com/';

// What our themes (THEMES in recommend.js, KNOWN in themes.js) are called at EDHREC. Those left out have no page there.
const SAME={
  'counterspells':'counterspells','+1/+1 counters':'plus-1-plus-1-counters','proliferate and extra counters':'proliferate','making tokens':'tokens','more from tokens':'tokens',
  'creatures dying':'aristocrats','gaining life':'lifegain','rewards for gaining life':'lifegain','blinking':'blink','enters the battlefield':'etb',
  'lands entering':'landfall','instants and sorceries':'spellslinger','enchantments':'enchantress','equipment and auras':'voltron','discarding':'discard',
  'hurting each opponent':'group-slug','poison':'infect','attacking':'attack-triggers','copying':'clones','taking control':'theft','legendary cards':'legends',
  'draining life':'lifedrain','-1/-1 counters':'minus-1-minus-1-counters','bringing creatures back':'reanimator','landfall and lands':'landfall','mana ramp':'ramp',
  'big creatures':'stompy','high toughness':'toughness-matters','small creatures':'weenies','unblockable creatures':'unblockable','drawing cards':'card-draw',
  'counterspells and control':'control','slowing opponents down':'stax','copying and clones':'clones','stealing':'theft','forcing attacks':'forced-combat',
  'legendary creatures':'legends','cascade and discover':'cascade','cards from exile':'exile','face-down creatures':'morph','untapping and tapping':'tap-untap',
  'dungeons':'dungeon','the monarch':'monarch','all five colors':'multicolor-matters','the sea':'sea-creatures','fairy tales':'adventures','crime':'outlaws','pegasuses':'pegasi','kavus':'kavu',
};
// Themes and creature types with a page under the same name, as listed on edhrec.com/tags in January 2027.
const PAGES=new Set(`tokens artifacts sacrifice graveyard mill storm auras equipment voltron vehicles flying burn discard chaos group-hug planeswalkers energy treasure food clues
extra-turns cycling snow sagas curses proliferate
affinity amass anthems banding battles birthing-pod blood bounce cantrips connive convoke deathtouch delirium descend devoid devotion donate dredge earthbending enrage evoke exalted
exploit explore fight firebending flash flashback foretell guildgates haste heroic hellbent improvise incubate indestructible kicker landwalk madness menace miracle modular mutate myriad
ninjutsu offspring party phasing pillow-fort populate prowess reach rooms scry shrines skulk suspend surveil topdeck towns voting warp wheels
advisors allies angels apes archers artificers assassins astartes atogs avatars barbarians bards bats bears beasts berserkers birds borg cats cephalids clerics constructs crabs crocodiles
cybermen daleks demons detectives devils dinosaurs dogs dragons drakes druids dwarves elders eldrazi elementals elephants elves faeries foxes fractals frogs fungi giants gnomes goats goblins gods
golems gorgons griffins halflings heroes hippos horrors horses humans hydras illusions insects kavu kithkin klingons knights kor lhurgoyfs lizards merfolk mercenaries mice minions minotaurs monkeys monks mounts
moonfolk mutants myr necrons nightmares ninjas nobles officers ogres oozes orcs otters phoenixes phyrexians pirates plants rabbits raccoons rats rebels robots rogues samurai saprolings satyrs
scarecrows servos shades shamans shapeshifters sharks skeletons slivers snakes soldiers spacecraft specters sphinxes spiders spirits squirrels symbiotes thopters time-lords treefolk
turtles tyranids unicorns vampires villains warriors werewolves whales wizards wolves wraiths wurms zombies`.split(/\s+/));

const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' ').replace(/[^a-z0-9 \/-]/g,'').replace(/[ \/-]+/g,'-').replace(/^-|-$/g,'');
const front=name=>name.split(' // ')[0];

// recommend.js calls a creature type "Goblin cards". EDHREC calls it Goblins.
const kind=theme=>/ cards$/.test(theme)?theme.replace(/\S+ cards$/,w=>{const many=plural(w.slice(0,-6).toLowerCase());return many[0].toUpperCase()+many.slice(1)}):theme;
// The theme's name in EDHREC's addresses, or '' when it has no page there.
export function tag(theme){
  const low=kind(theme).toLowerCase();
  return SAME[low]??(PAGES.has(slug(low))?slug(low):'');
}
// A pair has one page: the Background comes last, the Doctor first, and other pairs go by the alphabet.
// leads: [{name, pair}], where pair is what build.py's pairing() found.
function pairSlug(leads){
  const late=l=>l.pair==='background'||l.pair==="doctor's companion"?1:0;
  return leads.map(l=>({late:late(l),s:slug(front(l.name))})).sort((a,b)=>a.late-b.late||(a.s<b.s?-1:1)).map(l=>l.s).join('-');
}
export const commanderPage=(leads,theme='')=>`${HOME}commanders/${pairSlug(leads)}${theme&&'/'+theme}`;
export const themePage=theme=>`${HOME}tags/${theme}`;

// The links for a deck, as lines: [{about, links: [{text, url}]}]. themes: names of themes. both: also the themes' own
// pages beside a commander's.
export function links(leads,themes,both){
  const out=[],seen=new Set();
  const tags=themes.map(name=>({text:kind(name),tag:tag(name)})).filter(t=>t.tag&&!seen.has(t.tag)&&seen.add(t.tag));
  if(leads.length)out.push({about:leads.map(l=>front(l.name)).join(' + '),links:[{text:'All themes',url:commanderPage(leads)},...tags.map(t=>({text:t.text,url:commanderPage(leads,t.tag)}))]});
  if(tags.length&&(!leads.length||both))out.push({about:'Any commander',links:tags.map(t=>({text:t.text,url:themePage(t.tag)}))});
  return out;
}
