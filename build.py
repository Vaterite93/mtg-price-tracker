#!/usr/bin/env python3
"""Build the price data for the site.

Downloads MTGJSON's daily files, keeps every printing that has a price at one
or more shops, and writes small JSON files to site/data/.

    python build.py                    download today's data and build
    python build.py --source DIR       build from files already in DIR
"""
import argparse
import datetime as dt
import functools
import gzip
import itertools
import json
import re
import shutil
import statistics
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import ijson
import numpy as np

import alternatives
import scan_data

ROOT = Path(__file__).resolve().parent
MTGJSON = "https://mtgjson.com/api/v5/"
ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
FILES = {
    "AllPrices.json.gz": MTGJSON + "AllPrices.json.gz",
    "AllIdentifiers.json.gz": MTGJSON + "AllIdentifiers.json.gz",
    "SetList.json.gz": MTGJSON + "SetList.json.gz",
    "CardTypes.json": MTGJSON + "CardTypes.json",
    "ecb.xml": ECB,
}

# Prices from before the site existed, collected once by backfill.py.
OLD_PRICES = "old-prices.zip"
OLD_PRICES_URL = ("https://github.com/Vaterite93/mtg-price-tracker/releases/download/"
                  "old-prices/" + OLD_PRICES)

# Every known combo, from Commander Spellbook. Their API guide asks sites to use this file, credit them
# and link back: https://github.com/SpaceCowMedia/commander-spellbook-backend/blob/master/docs/api.md
COMBOS = "variants.json.gz"
COMBOS_URL = "https://json.commanderspellbook.com/" + COMBOS

# What players say each card does, from Scryfall's community tagging project. The list of files says where
# today's file is. The budget alternatives work without it, but are less exact.
TAGS = "oracle-tags.jsonl.gz"
TAG_FILES = "https://api.scryfall.com/bulk-data"

# What is in a Play Booster, from one MTGJSON file per set. They began with Karlov Manor.
SET_DIR = "sets"
PLAY_SINCE = "2024-02-01"

# What copies are for sale for, and what the booster boxes cost. MTGJSON has neither.
CM_GUIDE = "cardmarket-guide.json"
CM_GUIDE_URL = "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json"
# TCGCSV copies TCGplayer's prices once a day, in one file per set. It asks sites not to fetch the same day
# twice, to pause between files and to say which program is asking: https://tcgcsv.com/docs
TCG_PRICES = "tcgplayer.json"
TCGCSV = "https://tcgcsv.com/"
TCG_PAUSE = .15       # seconds
TCG_MISSES = 10       # give up when more sets than this fail
PLAY_TYPES = {"core", "expansion", "masters", "draft_innovation"}

# Order matters: the website reads price arrays in this order.
SHOPS = [("cm", "cardmarket", "EUR"), ("tcg", "tcgplayer", "USD")]
# Not on the website. With only two prices that disagree, nothing shows which one is wrong, so
# Card Kingdom's are read to find the wrong ones and then thrown away.
WITNESS = ("ck", "cardkingdom", "USD")
PROVIDERS = [*SHOPS, WITNESS]
FINISHES = {"normal": "n", "foil": "f", "etched": "e"}
LINKS = {
    ("cm", "n"): ["cardmarket"], ("cm", "f"): ["cardmarket"], ("cm", "e"): ["cardmarket"],
    ("tcg", "n"): ["tcgplayer"], ("tcg", "f"): ["tcgplayer"],
    ("tcg", "e"): ["tcgplayerEtched", "tcgplayer"],
}

# Foils with their own look. Any promo type ending in "foil" counts too.
SPECIAL_FOILS = {"textured", "doublerainbow", "stepandcompleat", "oilslick", "gilded"}
# One letter for each card type. The website names them and groups decks by them.
TYPES = {"Land": "L", "Creature": "C", "Planeswalker": "P", "Battle": "B", "Instant": "I",
         "Sorcery": "S", "Artifact": "A", "Enchantment": "E"}
# Formats the deck builder can check, by their names in MTGJSON. site/deck-rules.js has their rules.
FORMATS = ["commander", "standard", "pioneer", "modern", "legacy", "vintage", "pauper",
           "brawl", "standardbrawl", "duel", "predh", "premodern"]
MODERN_FRAME = "2003-07-28"     # Eighth Edition; an older frame after this is a retro frame

STALE_DAYS = 3        # a price older than this no longer counts as current
RECENT_DAYS = 30      # keep a card this long after it falls under the minimum
DAILY_DAYS = 90       # daily history up to here, one point a week before that
MAX_DAYS = 5 * 365

# Most cards cost very little, so they get fewer daily prices. This keeps the
# build within a normal PC's memory.
CHEAP_USD = 1         # cheap means under this at every shop
CHEAP_DAILY_DAYS = 40 # must stay above 33, which the 30-day change needs

SPANS = [90, 180, 365, 730, 1095]   # long changes, written to older.json
UNLIKELY = 100        # a price this many times off today's is a mistake, such as 0.03 for a Mox
SPAN_SLACK = 7        # older prices are weekly, so take the closest one this near

# A shop's price is sometimes far off, such as 0.02 at Cardmarket for a $120 card.
WRONG_SHOP = 10       # drop a price when it is this many times off every other shop
WRONG_JUMP = 5        # or this many times off its own usual price...
CALM = 2              # ...while the other shops stayed within this of theirs
WRONG_MIN_USD = 2     # leave cards alone when every price is under this
USUAL_DAYS = 30       # "usual" is the median this many days either side

# Budget alternatives are looked for when a card costs at least this at its cheapest shop, and only
# among cards that cost less than this share of its price.
SWAP_USD = .5
SWAP_SHARE = .9
# The similar cards in the deck builder are for every card at any price. That is a lot, so they are spread over
# this many files and the website reads only the one it needs. site/alternatives.js has the same number.
ALIKE_FILES = 128
# Printings that share a name with a card but can't be played as it. The same as REPLICA in site/index.html.
REPLICA = re.compile(r"Art Series|Oversized|World Championship Decks|Collectors' Edition|30th Anniversary Edition"
                     r"|Pro Tour Collector Set|Tokens|Front Cards|Minigames")
LONE_PRICE = 10       # skip a printing only one shop lists when it is this many times cheaper than the others

# The card scanner needs a small picture of every card once. The first build fetches about 107,000 in a few
# minutes, and later ones only the new cards and those of sets this new, whose pictures still get better.
SCAN_NEW_DAYS = 30
SCAN_SECONDS = 15 * 60

EPOCH = dt.date(1970, 1, 1)


@functools.cache
def day_number(iso):
    return (dt.date.fromisoformat(iso) - EPOCH).days


def fetch(url, path, quiet=False):
    if not quiet:
        print("Downloading", url, flush=True)
    part = path.with_name(path.name + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "mtg-price-tracker/1.0", "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=120) as r, open(part, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)
    part.replace(path)


def download(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        fetch(url, folder / name)
    if not (folder / OLD_PRICES).exists():      # these never change
        try:
            fetch(OLD_PRICES_URL, folder / OLD_PRICES)
        except urllib.error.HTTPError as e:
            print("Building without the older prices:", e)
    try:
        fetch(COMBOS_URL, folder / COMBOS)
    except OSError as e:    # the combos from the last build are kept
        print("No new combos:", e)
    try:
        fetch(TAG_FILES, folder / "scryfall-files.json")
        files = json.loads((folder / "scryfall-files.json").read_text(encoding="utf-8"))["data"]
        fetch(next(f["jsonl_download_uri"] for f in files if f["type"] == "oracle_tags"), folder / TAGS)
    except Exception as e:      # an older file is nearly as good
        print("No new card tags:", repr(e))
    (folder / SET_DIR).mkdir(exist_ok=True)
    with gzip.open(folder / "SetList.json.gz", "rt", encoding="utf-8") as f:
        set_list = json.load(f)["data"]
    for s in set_list:
        if s.get("type") in PLAY_TYPES and (s.get("releaseDate") or "") >= PLAY_SINCE:
            name = s["code"] + ".json.gz"
            try:
                fetch(MTGJSON + name, folder / SET_DIR / name)
            except OSError as e:    # the prices matter more than one set's boosters
                print("No new booster contents for", s["code"], e)
    try:
        fetch(CM_GUIDE_URL, folder / CM_GUIDE)
    except OSError as e:
        print("No listings from Cardmarket:", e)
        (folder / CM_GUIDE).unlink(missing_ok=True)     # an old price would look like today's
    try:
        download_tcgplayer(folder)
    except Exception as e:
        print("No listings from TCGplayer:", repr(e))
        (folder / TCG_PRICES).unlink(missing_ok=True)


def download_tcgplayer(folder):
    """Every Magic product at TCGplayer as {product: {finish: [cheapest listing, market price]}}, in one file."""
    def get(path):
        time.sleep(TCG_PAUSE)
        fetch(TCGCSV + path, part, quiet=True)
        text = part.read_text(encoding="utf-8")
        part.unlink()
        return text

    path = folder / TCG_PRICES
    part = folder / "tcgcsv.json"
    updated = get("last-updated.txt").strip()
    if path.exists() and json.loads(path.read_text(encoding="utf-8"))["updated"] == updated:
        print("Already have TCGplayer's listings of", updated)
        return
    groups = json.loads(get("tcgplayer/1/groups"))["results"]
    print("Downloading TCGplayer's listings for", len(groups), "sets", flush=True)
    products, missed = {}, 0
    for group in groups:
        try:
            rows = json.loads(get(f"tcgplayer/1/{group['groupId']}/prices"))["results"]
        except OSError as e:
            print("  not for", group["name"], e)
            missed += 1
            if missed > TCG_MISSES:
                raise
            continue
        for r in rows:
            finish = "f" if r["subTypeName"] == "Foil" else "n"
            products.setdefault(str(r["productId"]), {})[finish] = [r.get("lowPrice"), r.get("marketPrice")]
    path.write_text(json.dumps({"date": updated[:10], "updated": None if missed else updated,   # None: try again next time
                                "products": products}, separators=(",", ":")), encoding="utf-8")


def read_shop_files(folder):
    """The files with listings: Cardmarket's price guide by product, and what download_tcgplayer wrote."""
    def read(name, empty):
        path = folder / name
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else empty
    return read(CM_GUIDE, {"priceGuides": []}), read(TCG_PRICES, {"products": {}})


def add_box_prices(boosters, guide, tcg):
    """Add what each box costs at each shop, in the shop's own currency, in the order of SHOPS."""
    trend = {str(r["idProduct"]): r.get("trend") for r in guide["priceGuides"]}
    for b in boosters:
        ids = b.pop("ids")
        market = tcg["products"].get(ids.get("tcgplayerProductId"), {}).get("n", (None, None))[1]
        b["cost"] = [float(p) if p and float(p) > 0 else None for p in (trend.get(ids.get("mcmId")), market)]


def read_listings(guide, tcg):
    """The cheapest copy for sale, by product and finish, at each of SHOPS, and the day of each shop's file.

    It can be in any condition. MTGJSON has only Cardmarket's price trend and TCGplayer's market price.
    """
    cm = {(str(r["idProduct"]), finish): r[field] for r in guide["priceGuides"]
          for finish, field in (("n", "low"), ("f", "low-foil")) if r.get(field)}
    tcg_lows = {(product, finish): low for product, finishes in tcg["products"].items()
                for finish, (low, _) in finishes.items() if low}
    return [cm, tcg_lows], [guide.get("createdAt", "")[:10], tcg.get("date", "")]


def listing(listings, numbers, finish, currency, now, rates):
    """A card's cheapest listing at one shop, or None when the shops' prices show it to be a mistake."""
    # An etched card is a product of its own, which can have its price as either finish.
    price = next((p for number in numbers for f in ("fn" if finish == "e" else finish)
                  if (p := listings.get((number, f)))), None)
    usual = [p / rates[c] for p, (_, _, c) in zip(now, SHOPS) if p]
    if price and min(usual) >= WRONG_MIN_USD and price / rates[currency] * WRONG_SHOP < min(usual):
        return None
    return price


def read_rates(path):
    """Units of each currency per US dollar, from the ECB's euro rates."""
    per_eur = {"EUR": 1.0}
    for node in ET.parse(path).iter():
        if "currency" in node.attrib and "rate" in node.attrib:
            per_eur[node.attrib["currency"]] = float(node.attrib["rate"])
    return {c: per_eur[c] / per_eur["USD"] for c in ("USD", "EUR", "DKK")}


def at(days, target):
    """Price on a day, or up to three days before it."""
    for d in range(target, target - STALE_DAYS - 1, -1):
        if d in days:
            return days[d]
    return None


def usual(days, day):
    near = [p for d, p in days.items() if abs(d - day) <= USUAL_DAYS]
    return statistics.median(near) if near else None


def off(a, b):
    """How many times apart two prices are, whichever is higher."""
    return max(a / b, b / a)


def drop_wrong(shops, rates):
    """Remove prices that the other shops show to be wrong, and return which.

    Cardmarket is the least reliable, so one other shop is enough to rule its
    price out. TCGplayer and Card Kingdom need both others against them.
    """
    usd = {s: {d: p / rates[c] for d, p in shops[s].items()} for s, _, c in PROVIDERS if shops.get(s)}
    wrong = []
    for shop, mine in usd.items():
        others = [days for s, days in usd.items() if s != shop]
        needed = 1 if shop == "cm" else 2
        if len(others) < needed:
            continue
        jumpy = max(mine.values()) / min(mine.values()) >= WRONG_JUMP
        for day, price in mine.items():
            seen = [(p, days) for days in others if (p := at(days, day)) is not None]
            if len(seen) < needed:
                continue
            prices = [p for p, _ in seen]
            if max(price, *prices) < WRONG_MIN_USD:
                continue
            if price * WRONG_SHOP < min(prices) or price > WRONG_SHOP * max(prices):
                wrong.append((shop, day))
            elif (jumpy and off(price, usual(mine, day)) >= WRONG_JUMP
                  and all(off(p, usual(days, day)) < CALM for p, days in seen)):
                wrong.append((shop, day))
    for shop, day in wrong:
        del shops[shop][day]
        if not shops[shop]:
            del shops[shop]
    return wrong


def thin(shops, latest, rates):
    """The days to keep: every recent one, then one a week."""
    cheap = all(p / rates[c] < CHEAP_USD for s, _, c in SHOPS
                for d, p in shops.get(s, {}).items() if d > latest - DAILY_DAYS)
    daily = CHEAP_DAILY_DAYS if cheap else DAILY_DAYS
    out, weeks = [], set()
    for d in sorted(set().union(*shops.values()), reverse=True):
        if d < latest - MAX_DAYS:
            break
        if d > latest - daily:
            out.append(d)
        elif d // 7 not in weeks:
            weeks.add(d // 7)
            out.append(d)
    return out[::-1]


def read_prices(path, rates, min_usd):
    """Return {(uuid, finish): {shop: {day: price}}} for cards worth keeping,
    the (shop, day) pairs left out of each as wrong, and the latest day."""
    kept, dropped, latest = {}, {}, 0
    with gzip.open(path, "rb") as f:
        for uuid, formats in ijson.kvitems(f, "data", use_float=True):
            paper = formats.get("paper") or {}
            items = {}
            for shop, provider, currency in PROVIDERS:
                listing = paper.get(provider)
                if not listing:
                    continue
                if listing.get("currency", currency) != currency:
                    raise SystemExit(f"{provider} is now priced in {listing['currency']}, "
                                     f"expected {currency}. Update PROVIDERS in build.py.")
                for finish, points in (listing.get("retail") or {}).items():
                    if finish not in FINISHES or not points:
                        continue
                    days = {day_number(d): p for d, p in points.items() if p}
                    if days:
                        latest = max(latest, max(days))
                        items.setdefault(FINISHES[finish], {})[shop] = days
            for finish, shops in items.items():
                wrong = drop_wrong(shops, rates)
                shops.pop(WITNESS[0], None)
                if any(p / rates[c] >= min_usd
                       for s, _, c in SHOPS for p in shops.get(s, {}).values()):
                    # Thin now rather than at the end, to save memory.
                    days = set(thin(shops, max(map(max, shops.values())), rates))
                    kept[uuid, finish] = {s: v for s, all_days in shops.items()
                                          if (v := {d: p for d, p in all_days.items() if d in days})}
                    dropped[uuid, finish] = set(wrong)

    def recent(shops):
        return any(p / rates[c] >= min_usd
                   for s, _, c in SHOPS for d, p in shops.get(s, {}).items()
                   if d > latest - RECENT_DAYS)
    return {k: v for k, v in kept.items() if recent(v)}, dropped, latest


def versions(card, released):
    """One letter for each way a printing is special. The website names them."""
    frames, promos = set(card.get("frameEffects") or []), set(card.get("promoTypes") or [])
    found = {
        "x": "extendedart" in frames,
        "s": "showcase" in frames,
        "b": card.get("borderColor") == "borderless",
        "a": card.get("isFullArt") or "fullart" in frames,
        "t": card.get("isTextless"),
        "r": card.get("frameVersion") in ("1993", "1997") and released >= MODERN_FRAME,
        "z": "serialized" in promos,
        "p": card.get("isPromo"),
        "n": card.get("flavorName") or card.get("faceFlavorName"),
        "l": any(p in SPECIAL_FOILS or p.endswith("foil") or p.startswith("neonink") for p in promos),
    }
    return "".join(k for k, yes in found.items() if yes)


# What a card does or cares about, found in its rules text. The deck builder recommends cards that share
# these with the deck. site/recommend.js names them. The first five are jobs most decks need done.
DOES = {k: re.compile(v, re.M) for k, v in {
    "R": r"search your library for [^.]*\b(?:land|forest|plains|island|swamp|mountain)\b[^.]*battlefield"
         r"|creates? [^.]*treasure|spells you cast cost|play an additional land|adds? an additional",
    "D": r"(?:^|[.:,\n] ?|you (?:may )?|then |and |controller )draws? (?:a|an|one|two|three|four|five|six|seven|x|that many|cards) ?(?:additional )?cards?"
         r"|look at the top [^.]*\. [^.]*into your hand|exile the top [^.]*you may (?:play|cast)",
    "X": r"(?:destroy|exile) (?:up to \w+ )?(?:other )?target (?!card|player|opponent)(?!.{0,40}\b(?:you control|graveyard))"
         r"|deals? (?:x|\d+|that much) damage to (?:any|up to \w+|target)(?! (?:player|opponent))|return target (?:nonland |creature|spell)[^.]*owner's hand"
         r"|fights? |target creature gets -",
    "W": r"(?:destroy|exile) all |return all [^.]*owners?'s? hands?|all creatures get -|damage to each creature|each player sacrifices all",
    "T": r"search your library for (?:a|up to \w+|an?) (?!(?:basic|land|forest|plains|island|swamp|mountain))[^.]*card",
    "K": r"counter (?:up to \w+ )?target",
    "c": r"\+1/\+1 counter", "f": r"proliferate|number of counters|counters? on (?:it|them)[^.]*(?:twice|double|additional)",
    "t": r"creates? [^.]*\btokens?\b", "a": r"tokens? you control|creates? [^.]*tokens?[^.]*(?:twice|additional|instead)|populate",
    "s": r"sacrifice (?:a|an|another|two|three|x|any number of)\b", "y": r"whenever [^.]*\bdies\b|whenever you sacrifice",
    "g": r"from your graveyard|from a graveyard|cards? in your graveyard|flashback|escape|\bmills?\b|disturb|unearth|dredge",
    "l": r"you gain (?:x|\d+|that much|life)", "e": r"whenever you gain life|life you gained|gained life",
    "b": r"exile [^.]*you (?:control|own)[^.]*return (?:it|them|that card|those cards)[^.]*battlefield",
    "v": r"enters[^.]*, |enters(?: or |,)", "p": r"landfall|whenever a land (?:you control )?enters|additional land",
    "i": r"instant (?:and|or) sorcery|(?<!target )noncreature spell|magecraft|prowess|storm\b",
    "r": r"artifacts? you control|artifact spells?|affinity for artifacts|whenever [^.]*\bartifact|metalcraft|improvise",
    "n": r"enchantments? you control|enchantment spell|constellation|whenever [^.]*\benchantment",
    "q": r"\bequip(?:ped|ment)?\b|\bauras?\b|enchanted creature|is enchanted", "d": r"discards? (?:a|an|two|that|their|your|x|cards)",
    "o": r"each opponent (?:loses|sacrifices|discards)|damage to each opponent", "z": r"\bpoison|toxic|infect\b",
    "m": r"attacks|attacking creatures|combat damage to a player|additional combat", "u": r"copy (?:target|that|it)|\bcop(?:y|ies) of\b",
    "h": r"gain control of", "j": r"planeswalkers? you control|loyalty", "E": r"\{e\}", "L": r"legendary (?:creature|permanent|spell)s?",
}.items()}
WINS = re.compile(r"win the game|each opponent loses the game", re.I)
REMINDER = re.compile(r"\([^)]*\)")


def plurals(kind):
    """How rules text writes a creature type, one or many."""
    if kind.endswith("f") and kind != "Dwarf":
        many = kind[:-1] + "ves"
    elif kind == "Dwarf":
        many = "Dwarves"
    elif kind.endswith("y"):
        many = kind[:-1] + "ies"
    else:
        many = kind + "s"
    return kind, many


def does(card, kinds):
    """The letters from DOES that fit a card, and the creature types its text names.

    kinds maps every spelling of a creature type to its name.
    """
    text = REMINDER.sub("", (card.get("text") or "").replace(card.get("faceName") or card["name"], "this"))
    text = re.sub(r"[^.\n]*controller creates[^.]*", "", text)      # a token for someone else
    low = text.lower()
    found = {k for k, pattern in DOES.items() if pattern.search(low)}
    if "Land" in (card.get("types") or []):
        found -= {"R", "v"}
    elif card.get("producedMana") and re.search(r"\badds? ", low):     # not Treasure for an opponent
        found.add("R")
    named = {kinds[w] for w in re.findall(r"\b[A-Z][a-z'-]+", text) if w in kinds}
    return "".join(sorted(found)), sorted(named)


def pairing(card):
    """How a card can share the command zone with another one, or None."""
    text, subtypes = card.get("text") or "", card.get("subtypes") or []
    if m := re.search(r"^Partner with ([^\n(]+)", text, re.M):
        return "with " + m[1].strip()
    if m := re.search(r"^Partner—([^\n(]+)", text, re.M):
        return m[1].strip().lower()
    if re.search(r"^Partner\b", text, re.M):
        return "partner"
    if re.search(r"^Choose a Background", text, re.M):
        return "choose a background"
    if re.search(r"^Doctor.s companion", text, re.M):
        return "doctor's companion"
    if "Background" in subtypes:
        return "background"
    return "doctor" if subtypes == ["Time Lord", "Doctor"] else None


def deck_facts(card, kinds):
    """What the deck builder needs to know about a card: [mana cost, mana value, color identity,
    mana it makes, legality in each of FORMATS, type line, and what is unusual about it]."""
    legal = card.get("legalities") or {}
    leads = card.get("leadershipSkills") or {}
    text = card.get("text") or ""
    extra = {}
    if leads.get("commander"):
        extra["lead"] = 1
    if leads.get("brawl"):
        extra["brawl"] = 1
    if pair := pairing(card):
        extra["pair"] = pair
    if card.get("isGameChanger"):
        extra["changer"] = 1
    if m := re.search(r"A deck can have (?:any number|up to (\w+)) (?:of )?cards named", text):
        extra["max"] = {None: 0, "seven": 7, "nine": 9}.get(m[1], 0)    # 0 is any number
    if "Basic" in (card.get("supertypes") or []):
        extra["max"] = 0
    found, named = does(card, kinds)
    if found:
        extra["does"] = found
    if named:
        extra["names"] = named
    if card.get("edhrecRank"):
        extra["rank"] = card["edhrecRank"]
    return [card.get("manaCost") or "", card.get("manaValue") or 0,
            "".join(c for c in "WUBRG" if c in (card.get("colorIdentity") or [])),
            "".join(c for c in "WUBRGC" if c in (card.get("producedMana") or [])),
            "".join((legal.get(f) or "-")[0] for f in FORMATS), card.get("type") or "", extra]


def read_kinds(path):
    if not path.exists():       # made-up data has none
        return {}
    types = json.loads(path.read_text(encoding="utf-8"))["data"]
    return {word: kind for kind in types["creature"]["subTypes"] for word in plurals(kind)}


def rules_of(card):
    """What alternatives.py needs to know about one face of a card."""
    face = card.get("faceName") or card["name"]
    names = {face, face.split(",")[0]}
    return {"text": card.get("text") or "", "names": sorted(names, key=len, reverse=True),
            "keywords": card.get("keywords") or [], "types": card.get("types") or [],
            "subtypes": card.get("subtypes") or [], "power": card.get("power"), "toughness": card.get("toughness"),
            "makes": card.get("producedMana") or [], "identity": card.get("colorIdentity") or [],
            "mv": card.get("manaValue") or 0, "rank": card.get("edhrecRank"),
            "legal": [((card.get("legalities") or {}).get(f) or "-")[0] for f in FORMATS],
            "oracle": (card.get("identifiers") or {}).get("scryfallOracleId")}


def face_text(card):
    """What the card window shows of one face: name, mana cost, type, Oracle text, and power and toughness or the like."""
    stats = (f"{card['power']}/{card['toughness']}" if card.get("power") is not None else
             f"Loyalty {card['loyalty']}" if card.get("loyalty") else
             f"Defense {card['defense']}" if card.get("defense") else "")
    return [card.get("faceName") or card["name"], card.get("manaCost") or "", card.get("type") or "",
            card.get("text") or "", stats]


def products(ids):
    """The product numbers a card can have at each shop, by shop and finish, best first."""
    cm, tcg = ids.get("mcmId"), ids.get("tcgplayerProductId")
    # TCGplayer sells some foils, such as surge foils, as a product of their own.
    return {("cm", "n"): [cm], ("cm", "f"): [cm], ("cm", "e"): [cm],
            ("tcg", "n"): [tcg], ("tcg", "f"): [tcg, ids.get("tcgplayerAlternativeFoilProductId")],
            ("tcg", "e"): [ids.get("tcgplayerEtchedProductId", tcg)]}


def read_cards(path, wanted, released, kinds):
    """The printings with a price, and for each card name among them deck_facts and rules_of its faces."""
    cards, facts, halves, rules, backs, others = {}, {}, {}, {}, {}, {}
    with gzip.open(path, "rb") as f:
        for uuid, c in ijson.kvitems(f, "data", use_float=True):
            if c.get("side") not in (None, "a"):
                others[uuid] = c["side"], face_text(c)
            # The faces of a two-sided card share one price, so keep the front.
            if uuid in wanted and c.get("side") in (None, "a"):
                cards[uuid] = {
                    "name": c["name"], "set": c["setCode"], "number": c.get("number", ""),
                    "rarity": c.get("rarity", ""), "urls": c.get("purchaseUrls") or {},
                    "scryfall": (c.get("identifiers") or {}).get("scryfallId", ""),
                    "products": products(c.get("identifiers") or {}),
                    "versions": versions(c, released.get(c["setCode"], "")),
                    "types": "".join(k for t, k in TYPES.items() if t in (c.get("types") or [])),
                    "faces": [face_text(c)], "others": c.get("otherFaceIds") or [],
                }
                # Some printings, such as gold-bordered ones, are legal nowhere, so use the one that
                # is legal in the most formats.
                fact = deck_facts(c, kinds)
                if c["name"] not in facts or fact[4].count("-") < facts[c["name"]][4].count("-"):
                    facts[c["name"]] = fact
                    rules[c["name"]] = rules_of(c)
            elif c.get("side") == "b":
                backs.setdefault(c["name"], rules_of(c))
                if c.get("layout") in ("split", "aftermath"):
                    halves[c["name"]] = c.get("manaCost") or ""
    for c in cards.values():
        for _, face in sorted(others[u] for u in c.pop("others") if u in others):
            if face not in c["faces"]:      # some cards have the same front twice
                c["faces"].append(face)
        c["faces"] = [f for f in c["faces"] if f[2] != "Card"]      # art cards have no rules
    for name, cost in halves.items():
        if name in facts and cost:
            facts[name][0] += " // " + cost
    for name, back in backs.items():
        if name in rules:
            front = rules[name]
            front["text"] += "\n" + back["text"]
            front["names"] = sorted({*front["names"], *back["names"]}, key=len, reverse=True)
    return cards, facts, rules


def read_tags(path):
    """The tags of each card, by its Scryfall oracle id. A card also has the broader tags above its own."""
    try:
        with gzip.open(path, "rt", encoding="utf-8") as f:
            all_tags = {t["id"]: t for t in map(json.loads, f)}
        above = {}

        def names(tag):
            if tag not in above:
                above[tag] = set()      # so that a loop would end
                above[tag] = {all_tags[tag]["slug"]}.union(
                    *(names(p) for p in all_tags[tag]["parent_ids"] if p in all_tags))
            return above[tag]

        found = {}
        for tag, t in all_tags.items():
            useful = {n for n in names(tag) if not alternatives.TRIVIA.search(n)}
            if not alternatives.TRIVIA.search(t["slug"]):
                for card in t["taggings"]:
                    found.setdefault(card["oracle_id"], set()).update(useful)
        return found
    except Exception as e:      # the prices matter more
        print("Budget alternatives without card tags:", repr(e))
        return {}


def lowest_prices(rows, sets, rates):
    """What each card costs in USD where it is cheapest, leaving out what can't be played as it."""
    found = {}
    for row in rows:
        name, code, rarity, prices = row[1], row[2], row[4], row[7]
        if rarity and not REPLICA.search(sets.get(code, "")):
            usd = [p / rates[c] for p, (_, _, c) in zip(prices, SHOPS) if p]
            found.setdefault(name, []).append((min(usd), len(usd)))
    out = {}
    for name, all_prices in found.items():
        sure = min((p for p, shops in all_prices if shops > 1), default=0)
        out[name] = min(p for p, shops in all_prices if shops > 1 or p >= sure / LONE_PRICE)
    return out


def alike_file(name):
    """The number of the file with the cards similar to this one. The same as fileOf() in site/alternatives.js."""
    n = 0
    for c in name:
        n = (n * 31 + ord(c)) % ALIKE_FILES
    return n


def find_alternatives(rules, prices, tags):
    """What does the same job as each card: cheaper cards for those worth replacing, and the files of similar cards."""
    rules = {n: r for n, r in rules.items()
             if n in prices and len(set(n.split(" // "))) == len(n.split(" // "))}     # not two of the same front
    finder = alternatives.Finder(rules, {n: tags[r["oracle"]] for n, r in rules.items() if r["oracle"] in tags})
    usd = np.array([prices[n] for n in finder.names])
    cheaper, alike = {}, [{} for _ in range(ALIKE_FILES)]
    for i, name in enumerate(finder.names):
        score = finder.rate(i)
        if usd[i] >= SWAP_USD and (found := finder.find(i, usd < usd[i] * SWAP_SHARE, score)):
            cheaper[name] = found
        if found := finder.alike(i, score):
            alike[alike_file(name)][name] = found
    key = {job: n for n, (job, _, _, _) in enumerate(alternatives.JOBS)}

    def pack(lists):
        """Small numbered lists."""
        numbers = {}
        cards = {name: [x for j, score in found for x in (numbers.setdefault(j, len(numbers)), round(score * 100))]
                 for name, found in lists.items()}
        # The website says what two cards have in common, so it gets the jobs of every card named here.
        named = {finder.names[j]: n for j, n in numbers.items()}
        does = {n: sorted(key[j] for j in finder.jobs[finder.index[n]]) for n in {**named, **cards}}
        return {"jobs": [[label, worth] for _, worth, label, _ in alternatives.JOBS], "tagged": bool(tags),
                "names": list(named), "does": {n: d for n, d in does.items() if d}, "cards": cards}

    return pack(cheaper), [pack(lists) for lists in alike]


def read_combos(path, listed):
    """The infinite and game-winning combos made of cards on the site, as small numbered lists."""
    numbers = {"cards": {}, "results": {}, "needs": {}}

    def number(kind, name):
        return numbers[kind].setdefault(name, len(numbers[kind]))

    fronts = {n.split(" // ")[0]: n for n in listed}    # meld cards have both names on the site
    combos = []
    with gzip.open(path, "rb") as f:
        for v in ijson.items(f, "variants.item", use_float=True):
            if v["status"] != "OK":
                continue
            results = [p["feature"]["name"] for p in v["produces"]]
            results = [r for r in results if re.match("infinite ", r, re.I)] + [r for r in results if WINS.match(r)]
            uses = [(n if n in listed else fronts.get(n), u) for u in v["uses"] for n in [u["card"]["name"]]]
            if not results or not all(name for name, _ in uses):
                continue
            cards = [number("cards", name) for name, _ in uses]
            needs = [number("needs", t["template"]["name"]) for t in v["requires"]]
            lead = [c for c, (_, u) in zip(cards, uses) if u.get("mustBeCommander")]
            copies = [u.get("quantity") or 1 for _, u in uses]
            combo = [v["id"], cards, [number("results", r) for r in results], v.get("popularity") or 0,
                     needs, lead, copies if max(copies) > 1 else 0]
            while not combo[-1]:        # most combos end with nothing special
                combo.pop()
            combos.append(combo)
    if not combos:
        raise ValueError("no combos in the file")
    return {**{k: list(v) for k, v in numbers.items()},
            "wins": [i for r, i in numbers["results"].items() if WINS.match(r)], "combos": combos}


def average_pack(booster):
    """How many of each card a pack has on average, by (uuid, finish)."""
    # A pack is one of several mixes of sheets, and each sheet gives a number of cards.
    total = sum(b["weight"] for b in booster["boosters"])
    picks, cards = {}, {}
    for b in booster["boosters"]:
        for sheet, n in b["contents"].items():
            picks[sheet] = picks.get(sheet, 0) + n * b["weight"] / total
    for name, n in picks.items():
        sheet = booster["sheets"][name]
        weights = sum(sheet["cards"].values())
        for uuid, weight in sheet["cards"].items():
            key = uuid, "f" if sheet.get("foil") else "n"
            cards[key] = cards.get(key, 0) + n * weight / weights
    return cards


def read_boosters(folder):
    """Each set with Play Boosters: the cards in an average pack, and what is in a box."""
    found = []
    for path in sorted(folder.glob("*.json.gz")):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            data = json.load(f)["data"]
        packs = data.get("booster") or {}
        if "play" not in packs:
            continue
        products = data.get("sealedProduct") or []
        box = next((p for p in products
                    if p.get("category") == "booster_box" and p.get("subtype") == "play"), {})
        size, topper = 0, {}
        for part in (box.get("contents") or {}).get("sealed", []):
            # Some boxes also have one box topper, a pack of its own.
            if "topper" not in part["name"].lower():
                size += part["count"]
            elif "box-topper" in packs:
                topper = average_pack(packs["box-topper"])
        found.append({"set": data["code"], "name": data["name"], "date": data.get("releaseDate") or "",
                      "packs": size, "cards": average_pack(packs["play"]), "topper": topper,
                      "ids": box.get("identifiers") or {}})
    return found


def price_boosters(boosters, keys):
    """Point the boosters' cards at the cards on the website, and count those without a price."""
    def match(pack):
        cards, missing = {}, 0
        for (uuid, finish), n in pack.items():
            short = uuid.replace("-", "")[:12] + "-"
            # An etched card is on a foil sheet, but the shops list it as etched.
            key = next((short + f for f in (finish, "e") if short + f in keys), None)
            if key:
                cards[key] = cards.get(key, 0) + n
            else:
                missing += n
        return [[k, float(f"{n:.5g}")] for k, n in cards.items()], round(missing, 3)

    out = []
    for b in boosters:
        cards, missing = match(b["cards"])
        out.append({**b, "cards": cards, "missing": missing, "topper": match(b["topper"])[0]})
    return sorted(out, key=lambda b: b["date"], reverse=True)


def saved(data_dir, name):
    """One file of the previous build's history. Older builds did not compress it."""
    path = data_dir / "h" / f"{name}.json"
    if path.with_name(path.name + ".gz").exists():
        return json.loads(gzip.decompress(path.with_name(path.name + ".gz").read_bytes()))
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def merge(shops, before, wrong):
    """Carry over days that have dropped out of MTGJSON's 90-day window."""
    for shop, _, _ in SHOPS:
        now = shops.setdefault(shop, {})
        for day, price in zip(before["d"], before.get(shop, [])):
            if price is not None and (shop, day) not in wrong:
                now.setdefault(day, price)
        if not now:
            del shops[shop]


def change(days, latest, span):
    now, then = at(days, latest), at(days, latest - span)
    return round((now / then - 1) * 100, 1) if now and then else None


def retry(action, *args):
    """Windows and OneDrive can hold a file for a moment, so try for a while."""
    for wait in (0.5, 1, 2, 4, 8, None):
        try:
            return action(*args)
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def recover(data_dir):
    """Finish a swap that was interrupted, so the history is never skipped."""
    old = data_dir.with_name("data.old")
    if old.exists() and not data_dir.exists():
        retry(old.rename, data_dir)


def far_change(days, latest, span):
    """Change at one shop since a day long ago, if it has a price from around then."""
    now = at(days, latest)
    near = [d for d in days if abs(d - (latest - span)) <= SPAN_SLACK]
    if not now or not near:
        return None
    then = days[min(near, key=lambda d: abs(d - (latest - span)))]
    return round((now / then - 1) * 100, 1) if off(now, then) < UNLIKELY else None


def swap(new, data_dir):
    """Put the new data in place. The old data stays until that has worked."""
    old = data_dir.with_name("data.old")
    if old.exists():
        retry(shutil.rmtree, old)
    try:
        if data_dir.exists():
            retry(data_dir.rename, old)
        retry(new.rename, data_dir)
    except OSError as e:
        recover(data_dir)
        raise SystemExit(f"Could not replace {data_dir} ({e}). The previous data is kept; "
                         "close anything using that folder and run build.py again.")
    shutil.rmtree(old, ignore_errors=True)


def build(source, site, min_usd, sample):
    data_dir = site / "data"
    recover(data_dir)
    rates = read_rates(source / "ecb.xml")
    boosters = read_boosters(source / SET_DIR)
    guide, tcg = read_shop_files(source)
    add_box_prices(boosters, guide, tcg)
    print(f"{len(boosters)} sets with Play Boosters, "
          f"{sum(any(b['cost']) for b in boosters)} with a box price")
    listings, listed_on = read_listings(guide, tcg)
    del guide, tcg
    print("Reading prices", flush=True)
    prices, dropped, latest = read_prices(source / "AllPrices.json.gz", rates, min_usd)
    print(f"{len(prices)} prices to match with cards", flush=True)
    with gzip.open(source / "SetList.json.gz", "rt", encoding="utf-8") as f:
        set_list = json.load(f)["data"]
    sets = {s["code"]: s["name"] for s in set_list}
    released = {s["code"]: s.get("releaseDate") or "" for s in set_list}
    cards, facts, rules = read_cards(source / "AllIdentifiers.json.gz", {u for u, _ in prices}, released,
                                     read_kinds(source / "CardTypes.json"))

    items, info, wrong = {}, {}, {}
    for (uuid, finish), shops in prices.items():
        if uuid in cards:
            key = uuid.replace("-", "")[:12] + "-" + finish
            if key in items:
                raise SystemExit(f"Two cards share the short id {key}")
            items[key], info[key], wrong[key] = shops, cards[uuid], dropped[uuid, finish]

    del prices      # so that each card's prices are freed once they are written

    # Never replace a working site with a broken one.
    for shop, provider, _ in SHOPS:
        n = sum(at(s.get(shop, {}), latest) is not None for s in items.values())
        print(f"  {provider}: {n} current prices")
        if n == 0 and not sample:
            raise SystemExit(f"No current prices from {provider}; keeping the previous build.")

    new = site / "data.new"
    shutil.rmtree(new, ignore_errors=True)
    (new / "h").mkdir(parents=True)
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    rows, older, lows = [], {span: [] for span in SPANS}, [[] for _ in SHOPS]
    old_prices = zipfile.ZipFile(source / OLD_PRICES) if (source / OLD_PRICES).exists() else None
    old_names = set(old_prices.namelist()) if old_prices else set()
    for name, keys in itertools.groupby(sorted(items), key=lambda k: k[:3]):
        shard, history = {}, [saved(data_dir, name)]
        if f"{name}.json" in old_names:
            history.append(json.loads(old_prices.read(f"{name}.json")))
        for key in keys:
            shops, c, finish = items.pop(key), info[key], key[-1]
            for before in history:
                if key in before:
                    merge(shops, before[key], wrong[key])
            now = [at(shops.get(s, {}), latest) for s, _, _ in SHOPS]
            if not any(now):
                continue
            # A nonfoil copy is not a special foil, even when its foil twin is.
            special = c["versions"].replace("l", "") if finish == "n" else c["versions"]
            far = {}
            for span in SPANS:
                changes = [far_change(shops.get(s, {}), latest, span) for s, _, _ in SHOPS]
                far[span] = changes if any(x is not None for x in changes) else None
            rows.append([key, c["name"], c["set"], c["number"], c["rarity"], finish, c["scryfall"], now,
                         [change(shops.get(s, {}), latest, 7) for s, _, _ in SHOPS],
                         [change(shops.get(s, {}), latest, 30) for s, _, _ in SHOPS], special, far[90],
                         c["types"]])
            for low, at_shop, (s, _, currency) in zip(lows, listings, SHOPS):
                low.append(listing(at_shop, c["products"][s, finish], finish, currency, now, rates))
            for span in SPANS:
                older[span].append(far[span])
            days = thin(shops, latest, rates)
            entry = {"d": days, "u": {}, "t": c["faces"]}
            for s, _, _ in SHOPS:
                if s in shops:
                    entry[s] = [shops[s].get(d) for d in days]
                url = next((c["urls"][k] for k in LINKS[s, finish] if k in c["urls"]), None)
                if url:
                    entry["u"][s] = url
            shard[key] = entry
        if shard:
            (new / "h" / f"{name}.json.gz").write_bytes(
                gzip.compress(json.dumps(shard, **compact).encode("utf-8"), 6, mtime=0))
    if old_prices:
        old_prices.close()

    used = {r[2] for r in rows}
    (new / "index.json").write_text(json.dumps({
        "date": (EPOCH + dt.timedelta(latest)).isoformat(), "min": min_usd, "sample": sample,
        "rates": rates, "sets": {k: v for k, v in sets.items() if k in used}, "cards": rows,
    }, **compact), encoding="utf-8")
    # In the same order as "cards", and apart from them because most visits don't need it.
    (new / "older.json").write_text(json.dumps(older, **compact), encoding="utf-8")
    # Also in that order, for each shop. A shop without today's file is left out, and the website says so.
    for (_, provider, _), low in zip(SHOPS, lows):
        print(f"  {sum(p is not None for p in low)} cheapest listings at {provider}")
    (new / "listings.json").write_text(json.dumps({
        "prices": (EPOCH + dt.timedelta(latest)).isoformat(),
        "shops": {s: {"date": day, "low": low} for (s, _, _), day, low in zip(SHOPS, listed_on, lows) if any(low)},
    }, **compact), encoding="utf-8")
    # Only the deck pages need this. Cards share few combinations of formats, so those are numbered.
    listed = {r[1] for r in rows}
    legal = sorted({f[4] for n, f in facts.items() if n in listed})
    number = {s: i for i, s in enumerate(legal)}
    (new / "decks.json").write_text(json.dumps({
        "formats": FORMATS, "legal": legal,
        "cards": {n: [*f[:4], number[f[4]], *f[5:]] if f[6] else [*f[:4], number[f[4]], f[5]]
                  for n, f in facts.items() if n in listed},
    }, **compact), encoding="utf-8")
    try:
        (new / "combos.json").write_text(
            json.dumps(read_combos(source / COMBOS, listed), **compact), encoding="utf-8")
    except Exception as e:      # whatever is wrong with that file, the prices matter more
        print("Keeping the combos from the last build:", repr(e))
        if (data_dir / "combos.json").exists():
            shutil.copy(data_dir / "combos.json", new)
    print("Looking for budget alternatives and similar cards", flush=True)
    swaps, alike = find_alternatives({n: r for n, r in rules.items() if n in listed}, lowest_prices(rows, sets, rates),
                                     read_tags(source / TAGS))
    (new / "alternatives.json").write_text(json.dumps(swaps, **compact), encoding="utf-8")
    (new / "alike").mkdir()
    for n, part in enumerate(alike):
        (new / "alike" / f"{n}.json").write_text(json.dumps(part, **compact), encoding="utf-8")
    print(f"  for {len(swaps['cards'])} and {sum(len(part['cards']) for part in alike)} cards")
    (new / "boosters.json").write_text(
        json.dumps(price_boosters(boosters, {r[0] for r in rows}), **compact), encoding="utf-8")
    if not sample:
        print("Updating the card scanner", flush=True)
        since = (EPOCH + dt.timedelta(latest - SCAN_NEW_DAYS)).isoformat()
        pictures = list(dict.fromkeys(r[6] for r in rows if r[6]))
        try:
            got, total, left = scan_data.update(data_dir / "scan.bin", new / "scan.bin", pictures,
                                                {r[6] for r in rows if released.get(r[2], "") >= since}, SCAN_SECONDS)
            print(f"  {got} pictures fetched, {total} cards can be scanned, {left} could not be fetched")
        except Exception as e:      # the prices matter more than the scanner
            print("Keeping the scanner from the last build:", repr(e))
            if (data_dir / "scan.bin").exists():
                shutil.copy(data_dir / "scan.bin", new)
    swap(new, data_dir)
    print(f"Wrote {len(rows)} cards to {data_dir}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--source", type=Path, help="folder with files that are already downloaded")
    p.add_argument("--site", type=Path, default=ROOT / "site")
    p.add_argument("--min-usd", type=float, default=0.0,
                   help="leave out cards worth less than this at every shop")
    p.add_argument("--sample", action="store_true", help="mark the data as made up")
    a = p.parse_args()
    source = a.source or ROOT / "cache"
    if not a.source:
        download(source)
    build(source, a.site, a.min_usd, a.sample)


if __name__ == "__main__":
    sys.exit(main())
