"""Find cards that do the same job as another card, for the budget alternatives and similar cards on the site.

Cards are compared on three things: the jobs they do (JOBS below), the words and short phrases in their rules
text, and the tags people gave them at Scryfall Tagger. Something few cards share counts for more than
something many do. What is alike is worked out here once a day. site/alternatives.js then picks from the
result by price, format and colors.
"""
import math
import re

import numpy as np

# What a card can be for: key, how much it counts, how the website says it, and how rules text writes it.
# The text is lower case, without reminder text, and has ~ for the card's own name.
JOBS = [
    ("sweep", 0.7, "Clears the board",
     r"(?:destroy|exile)s? (?:all|each) (?!cards?|graveyard|opponent)(?:other )?[^.]*(?:creatur"
     r"e|permanent|artifact|enchantment|planeswalker|land)|damage to each (?:other )?creature|a"
     r"ll (?:other )?creatures get -|creatures (?:your opponents|you don't) control get -|each "
     r"(?:player|opponent) sacrifices (?:all|\w+) [^.]*creatures|destroy the rest|choose [^.]*c"
     r"reatures?[^.]*destroy the"),
    ("sweepc", 1.2, "Clears creatures",
     r"(?:destroy|exile)s? (?:all|each) (?:other )?(?:[\w-]+ )?creatures?|damage to each (?:oth"
     r"er )?creature|all (?:other )?creatures get -|creatures (?:your opponents|you don't) cont"
     r"rol get -"),
    ("massbounce", 1.3, "Returns many permanents to hand",
     r"return (?:all|each) [^.]*(?:to (?:its|their) owners?'?s?'? hands?)|returns? (?:all|each)"
     r" [^.]*they (?:own|control) to"),
    ("bounce", 1, "Returns a permanent to hand",
     r"return (?:up to \w+ )?(?:other |another )?target (?!card)[^.]*(?<!graveyard )to (?:its|t"
     r"heir) owners?'?s?'? hands?"),
    ("kill", 1.1, "Removes a creature",
     r"(?:destroy|exile) (?:up to \w+ )?(?:other |another )?target (?:[\w-]+ ){0,3}(?:creature|"
     r"permanent)(?! cards?)(?![^.]*(?:you control|graveyard|return))|target creature gets -\w+"
     r"/-|its owner shuffles it|target creature[^.]*owner's library"),
    ("burn", 1, "Deals damage to any target",
     r"deals? (?:\w+|that much) damage (?:divided [^.]*)?(?:to|among) (?:any|up to|one,|target "
     r"creature)"),
    ("naturalize", 1, "Removes artifacts or enchantments",
     r"(?:destroy|exile) (?:up to \w+ )?target (?:[\w-]+ ){0,2}(?:artifact|enchantment|noncreat"
     r"ure permanent|nonland permanent|permanent)(?![^.]*(?:you control|return))"),
    ("massnat", 1, "Clears artifacts or enchantments",
     r"(?:destroy|exile) (?:all|each) (?:other )?(?:artifacts|enchantments|noncreature)"),
    ("landkill", 1, "Removes lands",
     r"destroy (?:all|up to \w+|target) (?:nonbasic )?lands?|sacrifices? (?:a|\w+) lands?(?= )"),
    ("counter", 1, "Counters a spell",
     r"counter (?:up to \w+ )?(?:target|that) (?:[\w-]+,? ){0,5}spell"),
    ("counterany", 1, "Counters any spell",
     r"counter target spell(?! with| if [^.]*mana value|[^.]*that targets)"),
    ("counternc", 1, "Counters a noncreature spell",
     r"counter target (?:noncreature|instant|sorcery|instant or sorcery|artifact|enchantment)[^"
     r".]* spell"),
    ("counterab", 1, "Counters an ability",
     r"counter target (?:[^.]*)abilit"),
    ("free", 1, "Can be cast for free",
     r"rather than pay (?:~'s|this spell's|its) mana cost|cast (?:~|this spell) without paying "
     r"its mana cost|if you control a commander, you may cast"),
    ("redirect", 1, "Changes a spell's target",
     r"(?:choose|change)s? (?:a |the |any )?(?:new )?targets?(?: or targets)?[^.]*(?:spell|abil"
     r"ity)"),
    ("copyspell", 1, "Copies spells",
     r"copy (?:target|that|each)[^.]*(?:spell|it)|copy (?:it|that spell)|when(?:ever)? you (?:n"
     r"ext )?cast [^.]*, copy"),
    ("tutorany", 1.3, "Finds any card",
     r"search your library for (?:a|two|up to \w+) cards?(?:,| and|\.| with)(?![^.]*graveyard)"),
    ("tutorgy", 1.2, "Puts a card from the library into the graveyard",
     r"search your library for [^.]*(?:into|in) (?:your|the) graveyard"),
    ("tutorc", 1.2, "Finds a creature",
     r"search your library(?: and/or graveyard)? for [^.]*(?:creature|legendary)[^.]* cards?"),
    ("tutorae", 1.2, "Finds an artifact or enchantment",
     r"search your library for [^.]*(?:artifact|enchantment|equipment|aura)[^.]* cards?"),
    ("tutoris", 1.2, "Finds an instant or sorcery",
     r"search your library for [^.]*(?:instant|sorcery)[^.]* card"),
    ("totop", 0.5, "Puts it on top of the library",
     r"search your library[^.]*(?:\.[^.]*)?(?:on top|card on top)"),
    ("tobf", 1, "Puts a creature straight onto the battlefield",
     r"search your library(?: and/or graveyard)? for [^.]*(?:creature|permanent)[^.]*(?:onto|on"
     r") the battlefield|put (?:a|that) [^.]*creature card[^.]*onto the battlefield"),
    ("landramp", 1, "Finds lands for the battlefield",
     r"search your library for [^.]*(?:land|forest|plains|island|swamp|mountain)[^.]*(?:onto|on"
     r") the battlefield"),
    ("landhand", 0.8, "Finds lands for the hand",
     r"search your library for [^.]*(?:land|forest|plains|island|swamp|mountain)[^.]*(?:hand)"),
    ("extraland", 1, "Extra land drops",
     r"play (?:an|two|up to \w+|any number of)? ?additional lands?|put (?:a|any number of) land"
     r" cards? from your hand onto"),
    ("rock", 1, "Makes mana",
     r"\{t\}[^.:]*:[^.]*\badds? "),
    ("manacount", 0.8, "Makes a lot of mana",
     r"adds? [^.]*(?:for each|equal to|an amount of)"),
    ("anycolor", 0.7, "Makes mana of any color",
     r"adds? [^.]*(?:any color|any one color|any combination|any type|chosen color)"),
    ("fastmana", 1, "Makes more mana than it costs now",
     r"^adds? |\badd \{\w\}\{\w\}\{\w\}|then add |\. add "),
    ("sacmana", 1, "Turns creatures into mana",
     r"sacrifice (?:a|another|an) creature[^.]*:[^.]*add"),
    ("mandouble", 1.3, "Multiplies mana",
     r"whenever [^.]*(?:tap|taps|tapped)[^.]*for mana[^.]*add|(?:twice|three times) (?:as much|"
     r"that much) of that mana|produces (?:twice|three)"),
    ("treasure", 1, "Makes Treasure",
     r"creates? [^.]*treasure"),
    ("oppdo", 1, "Rewards you for what opponents do",
     r"whenever (?:an opponent|a player|one or more opponents|another player)[^.]*(?:casts?|dra"
     r"ws?|attacks?|controls?|searches|plays?)"),
    ("tax", 1, "Makes opponents pay",
     r"unless (?:that player|they|he or she|its controller|any player|any opponent) pays?|spell"
     r"s [^.]*cost (?:\{\w+\}|an additional)[^.]*more to cast|can't attack you[^.]*unless"),
    ("drawengine", 1, "Draws cards again and again",
     r"(?:whenever|at the beginning of)[^.]*(?:, |may |you |then |and )(?:draw|put [^.]*into your hand)\b(?! step)|\{t\}[^.:]*:"
     r"[^.]*draws? (?!step)|^(?:pay \w+ life|\{\w+\}[^:.]*|sacrifice[^:.]*):[^.]*draws? "),
    ("drawmany", 1, "Draws several cards at once",
     r"draws? (?:two|three|four|five|six|seven|x|that many|cards equal) ?(?:additional )?(?:car"
     r"ds?)?"),
    ("upkeepdraw", 1, "Draws an extra card each turn",
     r"at the beginning of (?:your|each)[^.]*(?:upkeep|draw step|end step|main phase)[^.]*(?:\."
     r"[^.]*)?(?:draws?|into your hand)"),
    ("paylife", 0.6, "Trades life for cards",
     r"(?:lose|pay)s? (?:\w+|that much) life[^.]*(?:draw|hand)|draws?[^.]*(?:lose|pay)s? (?:\w+"
     r"|that much) life|(?:pay \w+ life|life equal)[^.]*(?:cast|draw|:)|hand[^.]*\. (?:you )?lo"
     r"se life equal"),
    ("wheel", 1, "Everyone gets a new hand",
     r"(?:each player|target player|each opponent) (?:discards? (?:their|his or her) hand|shuff"
     r"les? [^.]*hand)|discards? (?:their|your) hands?[^.]*(?:then )?draws?"),
    ("loot", 0.7, "Draws and discards",
     r"draws? [^.]*, then discards?|discard (?:a|\w+) cards?[^.]*draw"),
    ("impulse", 1, "Lets you play exiled cards",
     r"exiles? (?:the|that many)[^.]*top [^.]*(?:cards?|library)[^.]*(?:\.[^.]*)?(?:play|cast)|"
     r"exile cards? from the top"),
    ("topplay", 1, "Plays cards from the top of the library",
     r"(?:play|cast)[^.]*from the top of your library"),
    ("toplook", 1, "Rearranges the top of the library",
     r"look at the top [^.]* cards? of your library[^.]*(?:back|any order)|put them back in any"
     r" order"),
    ("drawpunish", 1, "Hurts opponents for drawing",
     r"(?:whenever|if) (?:an opponent|a player|each opponent) draws?[^.]*(?:loses?|damage)"),
    ("drawgain", 1, "Rewards you for drawing",
     r"whenever you draw"),
    ("drain", 1, "Drains life",
     r"(?:each|target|that|an) (?:opponent|player) loses? [^.]*life|damage to each opponent"),
    ("gainpay", 1, "Turns life gained into damage",
     r"whenever you gain life[^.]*(?:loses?|damage)"),
    ("losepay", 1.5, "Gains life when opponents lose it",
     r"whenever (?:an|one or more) opponents? loses? life[^.]*gain"),
    ("deathpay", 1, "Rewards you when creatures die",
     r"whenever [^.]*(?:creature|~)[^.]*\bdies\b"),
    ("sacout", 1, "Sacrifices creatures for value",
     r"sacrifice (?:a|another|an|\w+) (?:other )?(?:creature|permanent|artifact)s?[^.:]*:"),
    ("teamprotect", 1.2, "Protects your whole board",
     r"(?:permanents|creatures) you control (?:gain|have|phase|are)[^.]*(?:indestructible|hexpr"
     r"oof|protection|phase out|shroud|ward)|you control phase out|prevent all (?:combat )?dama"
     r"ge"),
    ("soloprotect", 1, "Protects one of your permanents",
     r"target (?:[\w-]+ )?(?:creature|permanent) you control[^.]*(?:gains?|phases?)[^.]*(?:hexp"
     r"roof|indestructible|protection|phases? out|shroud)|target creature gains? [^.]*(?:hexpro"
     r"of|indestructible|protection|shroud)"),
    ("equipprotect", 1.2, "Protects the creature that wears it",
     r"(?:equipped|enchanted) creature [^.]*(?:hexproof|shroud|indestructible|ward|protection|c"
     r"an't be the target)"),
    ("evasion", 0.6, "Makes a creature hard to block",
     r"(?:equipped|enchanted|target) creature [^.]*(?:can't be blocked|flying|menace|shadow|lan"
     r"dwalk)"),
    ("haste", 0.6, "Gives haste",
     r"(?:equipped creature|creatures you control|target creature)[^.]*haste"),
    ("overrun", 1, "Makes your whole team attack harder",
     r"creatures you control (?:get \+|gain|each get)[^.]*(?:\+[1-9x]/|trample|double strike)[^"
     r".]*until end of turn|until end of turn, (?:other )?creatures you control (?:get|gain|hav"
     r"e)"),
    ("anthem", 1, "Makes your creatures bigger",
     r"(?:other )?(?:[\w-]+ )?creatures? you control (?:get|have) \+[^.]*(?!until)$|creatures y"
     r"ou control get \+\d/\+\d(?![^.]*until)"),
    ("pump", 0.8, "Makes a creature bigger",
     r"(?:equipped|enchanted|target) creature (?:you control )?gets \+"),
    ("tokdouble", 1.3, "Doubles tokens",
     r"(?:twice that many|those tokens plus|an additional)[^.]*(?:tokens?|are created)|tokens? "
     r"would be created[^.]*(?:twice|plus|additional|instead)"),
    ("cntdouble", 1.2, "Doubles counters",
     r"counters? (?:would be|on )[^.]*(?:twice|plus one|plus an additional|that many plus)|doub"
     r"le the number of [^.]*counters"),
    ("counters", 0.8, "Adds +1/+1 counters",
     r"put [^.]*\+1/\+1 counters? on"),
    ("prolif", 1, "Proliferates",
     r"proliferate"),
    ("maketoken", 1, "Makes creature tokens",
     r"creates? [^.]*creature tokens?"),
    ("toktime", 1, "Makes tokens again and again",
     r"(?:whenever|at the beginning of)[^.]*creates? [^.]*creature tokens?"),
    ("reanimate", 1, "Brings creatures back to the battlefield",
     r"(?:return|put)s? [^.]*(?:creature|permanent) cards?[^.]*graveyard[^.]*(?:to|onto) the ba"
     r"ttlefield"),
    ("regrow", 1, "Returns cards from the graveyard to hand",
     r"return (?:up to \w+ )?(?:other |another )?(?:target|a|an|\w+) (?:target )?(?:[\w-]+,? ){"
     r"0,6}cards? [^.]*from your graveyard to your hand"),
    ("regrowany", 1, "Returns any card from the graveyard",
     r"return (?:up to \w+ )?(?:target|a) card from your graveyard to your hand"),
    ("gycast", 1, "Casts cards from the graveyard",
     r"(?:cast|play)[^.]*from your graveyard"),
    ("gyhate", 1, "Exiles graveyards",
     r"exile (?:all|each|target)[^.]*graveyards?(?!.{0,30}(?:cast|copy))|would be put into (?:a"
     r"|an opponent's) graveyard[^.]*exile it instead"),
    ("mill", 1, "Puts cards into graveyards",
     r"\bmills?\b"),
    ("blink", 1, "Blinks permanents",
     r"exile (?:up to \w+ )?(?:other |another |any number of )?(?:target )?[^.]*you (?:control|"
     r"own)[^.]*(?:\.[^.]*)?return (?:it|them|that card|those cards|the exiled)"),
    ("clone", 1, "Copies a permanent",
     r"(?:enters?|becomes?) [^.]*as a copy of|token that's a copy|becomes? a copy of|tokens tha"
     r"t are copies"),
    ("steal", 1, "Takes control of permanents",
     r"gains? control of (?!~)"),
    ("stealcast", 1, "Plays opponents' cards",
     r"exiles? the top card of (?:that|each|target) (?:player|opponent)[^.]*(?:\.[^.]*)?(?:cast"
     r"|play)|that player's library[^.]*(?:\.[^.]*)?(?:cast|play)"),
    ("extraturn", 1.4, "Takes extra turns",
     r"(?:extra|additional) turn"),
    ("extracombat", 1, "Extra attack steps",
     r"additional combat phase"),
    ("untap", 0.7, "Untaps permanents",
     r"untap (?:all|target|up to|two|another|each|it|that|equipped)"),
    ("hit", 0.8, "Rewards combat damage",
     r"deals? combat damage to (?:a|an|one or more) (?:player|opponent)"),
    ("etbpay", 1, "Rewards creatures entering",
     r"whenever (?:a|another|one or more) [^.]*creatures?[^.]* enters?"),
    ("landfall", 1, "Rewards playing lands",
     r"landfall|whenever (?:a|one or more|another) lands?[^.]* enters?"),
    ("castpay", 0.8, "Rewards casting spells",
     r"whenever you cast (?!~|this)"),
    ("artpay", 0.7, "Rewards artifacts",
     r"for each artifact|artifact spells?|artifacts? you control|whenever [^.]*artifact"),
    ("enchpay", 0.7, "Rewards enchantments",
     r"for each enchantment|enchantment spells?|enchantments? you control|whenever [^.]*enchant"
     r"ment"),
    ("cheaper", 1, "Makes spells cheaper",
     r"spells? [^.]*you cast[^.]*costs? [^.]*less"),
    ("uncounter", 0.6, "Stops counterspells",
     r"can't be countered"),
    ("cantcast", 1, "Limits what opponents can do",
     r"(?:players?|opponents?) can't (?:cast|play|draw|activate|search|gain)|can't cast (?:more"
     r"|spells)|enter(?:s)? tapped(?<=control enter tapped)|don't untap during"),
    ("discard", 1, "Makes opponents discard",
     r"(?:target|each|that) (?:player|opponent)s? (?:reveals (?:their|his or her) hand|discards"
     r")"),
    ("win", 0.8, "Wins the game",
     r"you win the game|(?:opponent|player) loses the game"),
    ("typemana", 1, "Mana of any color for one creature type",
     r"spend this mana only to cast (?:a |an )?[^.]*chosen type|creature type[^.]*\n?[^.]*mana"),
    ("tribal", 1, "Rewards one creature type",
     r"chosen type|choose a creature type"),
    ("hands", 0.6, "No maximum hand size",
     r"no maximum hand size"),
    ("lifegain", 0.6, "Gains life",
     r"you gain (?:\w+|that much|life)[^.]*life|you gain life"),
    ("fog", 1, "Prevents combat damage",
     r"prevent all combat damage"),
    ("copyetb", 1, "Triggers abilities again",
     r"triggers an additional time"),
    ("onlyopp", 0.5, "Only hits your opponents",
     r"(?:nonland permanents?|creatures?|permanents?) (?:you don't|your opponents) control"),
    ("commander", 0.3, "Uses your commander",
     r"\bcommanders?\b"),
]
JOBS = [(k, w, label, re.compile(p, re.M)) for k, w, label, p in JOBS]

# Finding a card is only the same job when it finds the same kind of card.
FINDS = {"tutorany": 1, "tutorc": 2, "tutorae": 3, "tutoris": 4, "landramp": 5, "landhand": 5, "tutorgy": 6}

LIKE = {"jobs": .6, "text": .3, "tags": .7}    # how much each comparison counts
EXTRA = .35         # 0 ignores what the other card does besides, .5 is an ordinary cosine
DEARER, FASTER = .4, .15    # how much a higher or lower mana value counts against a card
POPULAR = .65       # how much being played in Commander counts
KEEP, KEEP_LEGAL = 40, 10   # the best for each card, and the best that are legal in each format
KEEP_COLORS = 12    # the best outside the card's own colors, for decks that have more
WORST = .09         # leave out cards less alike than this...
FEW = 8             # ...but show this many when they are at least half as alike
# The similar cards in the deck builder can cost anything and must suit any deck, so they are kept another way: the
# best of all, the best for each format, and the best in Commander for each set of colors.
ALIKE, ALIKE_LEGAL, ALIKE_COLORS = 40, 10, 8

# Tags about the wording, the picture or the printing rather than what a card is for.
TRIVIA = re.compile(
    r"^(?:cycle|deprecated|unique|virtual|old|un|dnd|40k|color|digital|type-errata|name|tutored-by-name)\b"
    r"|^(?:activated|triggered)-ability|^(?:meme|alliteration|fun-ruling|front-card|vanity-card|uninspired|mix-and-match"
    r"|paper-compatible|potentially-black-border|aesthetic-counter|unprinted-token|out-of-color-token|offcolor-ability"
    r"|unnoted-tracked-information|faux-targeting|quadratic|exponential|intervening-if-clause|cast-check|drawback"
    r"|creature-ability-noncreature|self-replacement-effect|single-target-instant-sorcery|multiple-targets|evasion"
    r"|repeatable-crime|more-expensive-than-mv|cheaper-than-mv|multiple-bodies|delayed-trigger|cast-on-resolution)$")
RARE_TAG = 12       # a tag on fewer cards than this counts no more than one on this many

REMINDER = re.compile(r"\([^)]*\)")
SELF = re.compile(r"\bthis (?:creature|artifact|enchantment|land|equipment|aura|vehicle|saga|permanent)\b")
# What the owner of a removed card gets is a cost, not something the card is for.
CONSOLATION = re.compile(r"(?:its|that \w+'s|their) controllers? (?:may search|searches|creates?|gains?|draws?|may draw)[^.\n]*"
                         r"|(?:its|that \w+'s) owner (?:gains?|draws?|may draw)[^.\n]*")
BASICS = {"plains": "W", "island": "U", "swamp": "B", "mountain": "R", "forest": "G"}
NUMBERS = "one two three four five six seven eight nine ten twenty x".split()
SKIP = set("the a an of to it its that this and is are be in on at as with from for you your they them their his her "
           "then may if do does up any was were by those these which additional".split())
PLURAL = re.compile(r"(?<=[a-z]{3})(?<!s)(?<!u)s$|'s$|s'$")


def read(card):
    """The rules text of every face, in the form that JOBS and phrases() read."""
    text = card["text"]
    for name in card["names"]:
        text = text.replace(name, "~")
    text = CONSOLATION.sub("", SELF.sub("~", REMINDER.sub("", text).lower()))
    if "Overload" in card["keywords"]:
        text += "\n" + re.sub(r"\btarget\b", "each", text)
    return text


def phrases(text):
    """The single words, and the runs of two and three words, in each sentence."""
    text = re.sub(r"(?:\{[^}]+\})+", lambda m: " tap " if m[0] == "{t}" else " mana$ ", text)
    found = set()
    for sentence in re.split(r"[.\n;:•—]", text):
        s = []
        for w in re.findall(r"[a-z~$][a-z'$-]*|[+-]?[\dx]+(?:/[+-]?[\dx]+)?", sentence):
            w = "#" if w[0] in "+-0123456789" or w in NUMBERS else PLURAL.sub("", w)
            if w not in SKIP:
                s.append(w)
        found.update((w,) for w in s if w not in "~#")
        found.update(zip(s, s[1:]))
        found.update(zip(s, s[1:], s[2:]))
    return found


def looks(text, card):
    """The keywords and creature types of a card, and its size when it does nothing else."""
    found = {("keyword", k) for k in card["keywords"]} | {(k,) for k in card["subtypes"]}
    if "Creature" in card["types"] and not text.strip():
        found |= {("no", "text"), ("power", card["power"]), ("toughness", card["toughness"])}
    return found


class Likeness:
    """How alike cards are in one respect, from the set of features each has."""

    def __init__(self, features, weight, rare=1):
        have = {}
        for i, found in enumerate(features):
            for x in found:
                have.setdefault(x, []).append(i)
        n = len(features)
        self.features = features
        self.worth = {x: (weight(x) * math.log(n / max(len(on), min(rare, n)))) ** 2 for x, on in have.items()}
        # A feature that only one card has can't be shared, but still says that the card is special.
        self.have = {x: np.array(on) for x, on in have.items() if len(on) > 1}
        self.size = np.array([sum(self.worth[x] for x in found) for found in features])

    def to(self, card):
        shared = np.zeros(len(self.size))
        for x in self.features[card]:
            if x in self.have:
                shared[self.have[x]] += self.worth[x]
        if not self.size[card]:
            return shared
        return shared / (self.size[card] ** (1 - EXTRA) * np.maximum(self.size, 1e-9) ** EXTRA)


def land_colors(card, text):
    """The colors a land makes, or that the lands it finds make."""
    if "Land" not in card["types"]:
        return frozenset()
    colors = set(card["makes"])
    if "search your library" in text:
        colors |= {c for basic, c in BASICS.items() if re.search(rf"\b{basic}\b", text)}
        if "basic land" in text:
            colors |= set("WUBRG")
    return frozenset(colors)


class Finder:
    """cards maps each name to what rules_of() in build.py returns, where legal is one letter for each format. tags maps names to the tags they have."""

    def __init__(self, cards, tags=None):
        self.names, facts = list(cards), list(cards.values())
        self.index = {n: i for i, n in enumerate(self.names)}
        texts = [read(c) for c in facts]
        weights = {k: w for k, w, _, _ in JOBS}
        self.jobs = [{k for k, _, _, p in JOBS if p.search(t)} for t in texts]
        self.compare = [
            (LIKE["jobs"], Likeness(self.jobs, weights.get)),
            (LIKE["text"], Likeness([phrases(t) | looks(t, c) for t, c in zip(texts, facts)],
                                    lambda x: (.5, .9, 1)[len(x) - 1])),
        ]
        if tags:
            self.compare.append((LIKE["tags"], Likeness([tags.get(n, set()) for n in self.names], lambda _: 1, RARE_TAG)))
        has = lambda *kinds: np.array([any(k in c["types"] for k in kinds) for c in facts])
        self.land, self.creature = has("Land"), has("Creature")
        self.spell, self.instant = has("Instant", "Sorcery"), has("Instant")
        self.mv = np.array([c["mv"] for c in facts], float)
        rank = np.array([c["rank"] or 12000 for c in facts], float)     # a new card has none yet
        self.popular = np.clip(1 - np.log(rank) / math.log(35000), 0, 1)
        self.identity = [frozenset(c["identity"]) for c in facts]
        self.colors = np.array([sum(1 << "WUBRG".index(x) for x in c) for c in self.identity])
        self.lands = [land_colors(c, t) for c, t in zip(facts, texts)]
        self.legal = np.array([[x == "L" or x == "R" for x in c["legal"]] for c in facts])
        self.playable = self.legal.any(axis=1)
        self.finds = np.array([[any(FINDS.get(j) == kind for j in jobs) for kind in range(1, 7)] for jobs in self.jobs])

    def rate(self, i):
        """How well each card replaces card i, from 0 to about 1."""
        total = score = 0
        for weight, likeness in self.compare:
            if likeness.size[i]:
                score = score + weight * likeness.to(i)
                total += weight
        score = score / total if total else np.zeros(len(self.names))
        times = np.log((self.mv + 1) / (self.mv[i] + 1))
        score = score * np.exp(-DEARER * np.maximum(times, 0) + FASTER * np.minimum(times, 0))
        if self.land[i]:
            want = self.lands[i]
            fit = np.array([(len(want & c) + .25) / (len(want) + .25) * .97 ** len(c - want) for c in self.lands])
            if len(want) > 1:   # a land with two or more colors is mostly wanted for them
                score = .35 * score + .3
            score = np.where(self.land, score * fit, score * .3)
        else:
            score = score * np.where(self.land, .4, 1) * np.where(self.spell == self.spell[i], 1, .8)
            if self.instant[i]:
                score = score * np.where(self.spell & ~self.instant, .88, 1)
            if not self.spell[i]:
                score = score * np.where(self.creature == self.creature[i], 1, .88)
        if self.finds[i].any():
            same = (self.finds & self.finds[i]).any(axis=1)
            anything = self.finds[:, 0] & ~self.finds[i, 4]     # finds any card, and the card is not for lands
            score = score * np.where(same, 1, np.where(anything, .8, .35))
        score = score * (1 - POPULAR + POPULAR * self.popular)
        score[i] = 0
        return score

    def best(self, score):
        """The cards that are alike enough, from the best down."""
        order = np.argsort(-score, kind="stable")
        order = order[:max(FEW, np.count_nonzero(score >= WORST))][:3000]
        return order[score[order] >= WORST / 2]

    def alike(self, i, score):
        """The most similar cards at any price, as (card, score) pairs from the best down. score is from rate(i)."""
        score = np.where(self.playable, score, 0)
        order = self.best(score)
        legal, colors = self.legal[order], self.colors[order]
        keep = np.zeros(len(order), bool)
        keep[:ALIKE] = True
        for f in range(legal.shape[1]):
            keep[np.flatnonzero(legal[:, f])[:ALIKE_LEGAL]] = True
        for deck in range(32):      # every set of the five colors
            keep[np.flatnonzero(legal[:, 0] & (colors & ~deck == 0))[:ALIKE_COLORS]] = True
        return [(int(j), float(score[j])) for j in order[keep]]

    def find(self, i, allowed, score):
        """The best replacements among the allowed cards, as (card, score) pairs from the best down."""
        score = np.where(allowed & self.playable, score, 0)
        order = self.best(score)
        colors = self.identity[i] | (self.lands[i] - {"C"})
        inside = np.array([self.identity[j] <= colors for j in order], bool)
        keep = set(order[inside][:KEEP]) | set(order[~inside][:KEEP_COLORS])
        for f in range(self.legal.shape[1]):    # so that every format the card is played in has some
            if self.legal[i, f]:
                keep.update(order[inside & self.legal[order, f]][:KEEP_LEGAL])
        return [(int(j), float(score[j])) for j in order if j in keep]
