// The Rules page: short explanations of Magic's rules, in our own words. Nothing here touches the page.
// When Wizards publishes new rules, compare the rule numbers below with them and change CHECKED.
const CHECKED='November 6, 2026';
const OFFICIAL='https://magic.wizards.com/en/rules';

// The order in which continuous effects apply (rules 613.1 to 613.4): layer, what it covers, details, example.
const LAYERS=[
  ['1a','Copying','Copy effects, and permanents merged by mutate.','Clone enters as a copy of another creature.'],
  ['1b','Face-down cards','A face-down creature is a 2/2 with no name, color or abilities unless something says otherwise.','A creature cast with morph.'],
  ['2','Control','Who controls the permanent.','Control Magic takes a creature.'],
  ['3','Text','Changes to the words on a card.','Mind Bend swaps one color word for another.'],
  ['4','Types','Card types, subtypes and supertypes. A land that is turned into a basic land type also loses its printed abilities here.','Blood Moon makes nonbasic lands Mountains.'],
  ['5','Colors','What color something is.','Painter’s Servant gives everything a chosen color.'],
  ['6','Abilities','Gaining and losing abilities, including keyword counters.','A flying counter, or “loses all abilities”.'],
  ['7a','Power and toughness that a card defines itself','The * in the corner of a card.','Tarmogoyf counts card types in graveyards.'],
  ['7b','Setting power and toughness','Effects that give a specific number or change the base power and toughness.','Turn to Frog makes a creature 1/1.'],
  ['7c','Raising and lowering','Effects such as +1/+1 and −2/−2, and +1/+1 and −1/−1 counters.','Glorious Anthem and Giant Growth.'],
  ['7d','Switching','Power and toughness trade places, always last.','Twisted Image.'],
];

const TURN=[
  ['Beginning phase',[
    ['Untap','Your phased-out permanents return, then you untap your permanents. Nobody can cast spells or activate abilities.'],
    ['Upkeep','“At the beginning of your upkeep” abilities trigger.'],
    ['Draw','You draw a card. In a two-player game, whoever goes first skips this on their first turn.']]],
  ['First main phase',[
    ['Main','Play a land and cast any kind of spell. You can play one land each turn, in either main phase.']]],
  ['Combat phase',[
    ['Beginning of combat','The last chance to tap a creature before it can attack.'],
    ['Declare attackers','You choose all attackers at once, and they tap unless they have vigilance.'],
    ['Declare blockers','The defending player chooses all blockers at once.'],
    ['Combat damage','All creatures deal damage at the same time. With first strike or double strike in the fight, there are two of these steps.'],
    ['End of combat','“At end of combat” abilities trigger.']]],
  ['Second main phase',[
    ['Main','The same as the first. You can play a land here if you haven’t yet this turn.']]],
  ['Ending phase',[
    ['End step','“At the beginning of the end step” abilities trigger. The last normal chance to cast instants this turn.'],
    ['Cleanup','You discard down to your maximum hand size, normally seven. Then damage wears off and “until end of turn” effects end, at the same time. Nobody can act unless something triggers.']]],
];

const KEYWORDS=[
  ['Deathtouch','Any amount of damage it deals to a creature is enough to destroy it.'],
  ['Defender','It can’t attack.'],
  ['Double strike','It deals combat damage twice, in the first-strike step and in the regular one.'],
  ['First strike','It deals combat damage before creatures without first strike or double strike.'],
  ['Flash','You can cast it any time you could cast an instant.'],
  ['Flying','Only creatures with flying or reach can block it.'],
  ['Haste','It can attack and use abilities with the tap symbol the turn it comes under your control.'],
  ['Hexproof','Your opponents can’t target it.'],
  ['Indestructible','Damage and “destroy” don’t destroy it. It still dies with 0 toughness, and it can be sacrificed or exiled.'],
  ['Lifelink','When it deals damage, you gain that much life as well.'],
  ['Menace','It can’t be blocked except by two or more creatures.'],
  ['Protection','Protection from red, for example: red sources can’t damage it, enchant or equip it, block it or target it.'],
  ['Prowess','It gets +1/+1 until end of turn whenever you cast a noncreature spell.'],
  ['Reach','It can block creatures with flying.'],
  ['Trample','Combat damage beyond what is lethal to its blockers can go to the player it attacks.'],
  ['Vigilance','Attacking doesn’t cause it to tap.'],
  ['Ward','When an opponent targets it, their spell or ability is countered unless they pay the ward cost.'],
];

const list=(tag,items)=>`<${tag}>${items.map(i=>`<li>${i}</li>`).join('')}</${tag}>`;
const terms=rows=>`<dl>${rows.map(([name,text])=>`<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')}</dl>`;
const example=(title,...lines)=>`<div class="eg"><h4>Example: ${title}</h4>${lines.map(l=>`<p>${l}</p>`).join('')}</div>`;

// Address, title, rule numbers, text.
const TOPICS=[
  ['layers','Layers','613',`
<p>When several effects change the same card, they don’t simply apply in the order they were played. They apply layer by layer, from the top of this list to the bottom.</p>
<ol class="layers">${LAYERS.map(([n,name,text,eg])=>`<li><b class="no">${n}</b><div><h4>${name}</h4><p>${text}</p></div><p class="ex">${eg}</p></li>`).join('')}</ol>
<h4>Two effects in the same layer</h4>
${list('ol',[
  'In layers 2 to 6, abilities that define the card itself, such as “this card is all colors”, apply first.',
  '<b>Timestamps:</b> then the older effect applies first, so the newest one wins. A permanent’s effect counts from when it entered, a spell’s from when it resolved, and an Aura or Equipment from when it was last attached.',
  '<b>Dependency:</b> if one effect would change what another applies to, what it does or whether it exists at all, the other one waits for it, whatever their age. If they depend on each other in a circle, go back to timestamps.',
])}
<p>An effect that does several things applies each part in its own layer. Once it has started to apply, the rest still applies, even if the ability it came from is removed on the way.</p>
${example('Turn to Frog on a creature with a counter',
  'You have a 2/2 with a +1/+1 counter, and Glorious Anthem gives your creatures +1/+1, so it is 4/4. An opponent casts Turn to Frog on it: it loses all abilities and becomes a blue Frog with base power and toughness 1/1.',
  'The type changes in layer 4, the color in 5 and the abilities in 6. Layer 7b sets it to 1/1, and 7c then adds the counter and the Anthem. The result is a <b>3/3</b>, even though Turn to Frog came last.')}
${example('Blood Moon and Urborg',
  'Urborg, Tomb of Yawgmoth makes every land a Swamp as well. Blood Moon makes nonbasic lands Mountains, and Urborg is one. Both work in layer 4.',
  'Blood Moon would take away Urborg’s ability, so Urborg’s effect depends on Blood Moon and waits. After Blood Moon there is no Urborg effect left. The other lands <b>don’t become Swamps</b>, whichever card came first.')}
${example('Pumping a switched creature',
  'You switch the power and toughness of a 1/3, so it is 3/1. Then you give it +2/+0.',
  'The +2/+0 applies in 7c, before the switch in 7d. It becomes 3/3 first and is then switched, so it is still <b>3/3</b>, not 5/1.')}`],
  ['turn','Parts of a turn','500 to 514',`
<p>Every turn has these five phases. Before the game moves on to the next step or phase, all players must pass in a row while the stack is empty.</p>
${TURN.map(([phase,steps])=>`<h4>${phase}</h4>${terms(steps)}`).join('')}`],
  ['stack','The stack and priority','117, 405 and 608',`
<p>Spells and abilities wait on the stack before they happen. The last one added happens first.</p>
${list('ul',[
  'You can only act when you have <b>priority</b>. The player whose turn it is gets it first in almost every step, and again after each spell or ability resolves.',
  'After casting a spell or activating an ability you keep priority, so you can add another before anyone responds.',
  'When all players pass in a row, the top item resolves. Then players can respond again before the next one does.',
  'Creatures, sorceries, artifacts, enchantments and planeswalkers can normally only be cast in your own main phase, while the stack is empty. Instants can be cast whenever you have priority.',
  'Playing a land and tapping for mana don’t use the stack, so nobody can respond to them.',
  'An ability on the stack is independent of its source. Destroying the creature doesn’t stop it.',
  'If all of its targets have become illegal, a spell or ability does nothing. If only some have, it still does what it can to the others.',
])}
${example('responding to a pump spell',
  'You cast Giant Growth on your 2/2. Your opponent responds with Lightning Bolt. The Bolt resolves first and kills the 2/2, and Giant Growth then has no legal target.')}`],
  ['casting','Casting a spell','601',`
<p>These steps happen in order. Nobody can respond until the last one is done.</p>
${list('ol',[
  'Put the card on the stack.',
  'Choose modes, the value of X, and any other or extra costs, such as kicker.',
  'Choose targets.',
  'Decide how to split damage or counters, if the spell divides them.',
  'Work out the total cost: the mana cost or the other cost you chose, plus increases, minus reductions. It is then locked in.',
  'Tap for mana.',
  'Pay all the costs. The spell is now cast, and abilities that trigger on casting it trigger.',
])}
<p>The mana value doesn’t change when you pay more or less. On the stack, X counts as the number you chose. Everywhere else X is 0.</p>`],
  ['triggers','Triggered abilities','603',`
<p>They start with “when”, “whenever” or “at”, and go on the stack the next time a player would get priority.</p>
${list('ul',[
  'If several players’ abilities trigger at once, the player whose turn it is puts theirs on the stack first, then the others in turn order. Because the last one in happens first, the player whose turn it is sees theirs resolve <b>last</b>.',
  'You choose the order of your own.',
  'With “When something happens, if …”, the condition is checked twice: when it would trigger and again when it resolves. It must be true both times.',
  'Abilities that trigger when a creature dies look back at the board just before. Creatures that die together see each other die.',
])}`],
  ['combat','Combat and damage','506 to 511',`
${list('ul',[
  'A creature can’t attack unless you have controlled it since your turn began, or it has haste. It can block right away.',
  'Only untapped creatures can attack or block. Tapping a creature after it has blocked doesn’t stop its damage.',
  'Once blocked, an attacker stays blocked. If its blocker is removed it deals no damage to the player, unless it has trample.',
  'When several creatures block one attacker, the attacking player divides the damage between them freely as damage is dealt. The old rule about lining up blockers in an order was removed in November 2024.',
  '<b>Trample:</b> assign lethal damage to every blocker first, counting damage they already have. The rest can go to the player.',
  '<b>Trample with deathtouch:</b> 1 damage counts as lethal for each blocker.',
  'Combat damage doesn’t use the stack. Pump or save your creatures in the declare blockers step, before damage.',
])}
${example('a 6/6 with trample',
  'It is blocked by a 2/2 and a 3/3. It must assign at least 2 and 3, and the last 1 can go to the player. With deathtouch as well, it needs only 1 for each blocker, and 4 can go to the player.')}`],
  ['checks','What the game checks by itself','704',`
<p>These are called state-based actions. The game checks them each time a player would get priority, and does all that apply at once. They don’t use the stack, so nobody can respond.</p>
${list('ul',[
  'A player loses with 0 or less life, with 10 or more poison counters, or after trying to draw from an empty library.',
  'A creature with 0 or less toughness goes to the graveyard. Indestructible doesn’t help.',
  'A creature is destroyed when its damage is as high as its toughness, or when a source with deathtouch has damaged it.',
  'A planeswalker with no loyalty goes to the graveyard. So does a battle with no defense, once its own triggered ability is off the stack.',
  '<b>Legend rule:</b> if you control two legendary permanents with the same name, you keep one of your choice and the other goes to the graveyard. Your opponent can have their own.',
  'An Aura that isn’t attached to something legal goes to the graveyard. Equipment stays on the battlefield, unattached.',
  '+1/+1 and −1/−1 counters on the same permanent remove each other in pairs.',
  'A token that has left the battlefield stops existing.',
  'A Saga is sacrificed after its final chapter ability has left the stack.',
])}`],
  ['replacement','Replacement effects','614 to 616',`
<p>These change an event as it happens. Look for “instead”, “skip”, “enters with” and “enters tapped”. They don’t use the stack, and they must be in place before the event. Preventing damage works the same way.</p>
<p>When several could change the same event, the affected player chooses the order. For a permanent, that is whoever controls it. Each effect applies only once to an event. Some must be chosen before the rest:</p>
${list('ol',[
  'A spell or ability that replaces part of its own effect.',
  'Effects that change who controls something as it enters.',
  'Effects that make it enter as a copy.',
  'Effects that make it enter with its back face up.',
  'All others, in any order.',
])}
${example('Hardened Scales and Doubling Season',
  'You put one +1/+1 counter on your creature. Hardened Scales adds one more, and Doubling Season doubles the number. You control the creature, so you choose: Scales first gives <b>4</b> counters, and Doubling Season first gives 3.')}`],
  ['start','Starting a game','103',`
${list('ul',[
  'Each player starts with 20 life, or 40 in Commander, and draws seven cards.',
  '<b>Mulligan:</b> if you don’t like your hand, shuffle it in and draw seven again. When you keep, put one card on the bottom of your library for each mulligan you took.',
  'With more than two players, the first mulligan is free.',
  'In a two-player game, whoever goes first doesn’t draw on their first turn. With more players, everyone draws, except the first team in Two-Headed Giant.',
])}`],
  ['commander','Commander','903',`
${list('ul',[
  'The deck has exactly 100 cards with the commander, and only one of each card except basic lands.',
  'The commander is a legendary creature, a legendary Vehicle or Spacecraft with power and toughness, or a card that says it can be your commander.',
  '<b>Color identity:</b> every color in a card’s mana cost and rules text must also be on your commander. A hybrid symbol counts as both of its colors. Reminder text doesn’t count.',
  '<b>Commander tax:</b> casting it from the command zone costs 2 more mana for each time you have already cast it from there this game.',
  '<b>Commander damage:</b> a player who has been dealt 21 or more combat damage by the same commander loses. Each commander is counted separately.',
  'If your commander goes to the graveyard or exile, you may then move it to the command zone. It did die, so abilities that trigger on that still do. If it would go to your hand or library, you may put it in the command zone instead.',
])}`],
  ['keywords','Common keywords','702',terms(KEYWORDS)],
];

export const rulesPage=()=>`<h2>Rules</h2>
<p class="lede">A short overview of the rules that come up most at the table. It leaves out rare exceptions. The rule numbers point to Wizards’ <a href="${OFFICIAL}">Comprehensive Rules</a>, which decide when something here is unclear.</p>
<div class="rcols"><nav aria-label="Rules topics">${TOPICS.map(([id,name])=>`<a href="#rules-${id}">${name}</a>`).join('')}</nav>
<div>${TOPICS.map(([id,name,no,text])=>`<section id="rules-${id}" aria-labelledby="rh-${id}"><h3 id="rh-${id}">${name}</h3><p class="sub">Rule${/ /.test(no)?'s':''} ${no}</p>${text}</section>`).join('')}
<p class="sub">Checked against the official rules of ${CHECKED}.</p></div></div>`;
