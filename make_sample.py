#!/usr/bin/env python3
"""Write made-up data in MTGJSON's file format, to try the site offline.

    python make_sample.py && python build.py --source sample --sample
"""
import datetime as dt
import gzip
import json
import random
import uuid
from pathlib import Path

rnd = random.Random(7)
RULES = ["Draw two cards.", "Destroy target creature.", "Counter target spell.", "{T}: Add {G}.",
         "Creatures you control get +1/+1.", "Whenever you gain life, draw a card.", "Destroy all creatures."]
OUT = Path(__file__).resolve().parent / "sample"
SETS = {"SM1": "Sample Set One", "SM2": "Sample Set Two", "SM3": "Sample Set Three"}
FIRST = ["Ashen", "Tidal", "Gilded", "Hollow", "Verdant", "Storm", "Ember", "Silent", "Ancient", "Mirror"]
LAST = ["Archivist", "Leviathan", "Causeway", "Reliquary", "Pact", "Cartographer", "Colossus", "Grove"]


def main():
    (OUT / "sets").mkdir(parents=True, exist_ok=True)
    today = dt.date.today()
    dates = [(today - dt.timedelta(i)).isoformat() for i in range(89, -1, -1)]
    names = [f"{a} {b}" for a in FIRST for b in LAST]
    rnd.shuffle(names)
    prices, cards, guide, listed = {}, {}, [], {}
    for i, name in enumerate(names[:64]):
        uid = str(uuid.UUID(int=rnd.getrandbits(128), version=4))
        color = rnd.choice("WUBRG")
        types = rnd.choice([["Land"], ["Creature"], ["Artifact", "Creature"], ["Instant"], ["Sorcery"], ["Enchantment"]])
        cards[uid] = {
            "name": name, "setCode": rnd.choice(list(SETS)), "number": str(i + 1),
            "rarity": rnd.choice(["rare", "mythic", "uncommon"]), "purchaseUrls": {},
            "types": types, "type": " ".join(types), **({"power": "2", "toughness": "3"} if "Creature" in types else {}),
            "identifiers": {"mcmId": str(i + 1), "tcgplayerProductId": str(i + 1)}, "text": rnd.choice(RULES), "manaCost": f"{{{i % 5}}}{{{color}}}", "manaValue": i % 5 + 1,
            "colorIdentity": [color], "legalities": {"commander": "Legal", "modern": rnd.choice(["Legal", "Banned"])},
        }
        base = rnd.lognormvariate(2.6, 0.9)
        paper = {}
        for provider, cur, factor in (("cardmarket", "EUR", .78), ("tcgplayer", "USD", 1), ("cardkingdom", "USD", 1.18)):
            if rnd.random() < .06:
                continue
            retail = {}
            for finish, mult in (("normal", 1), ("foil", 1.9)):
                if finish == "foil" and i % 4:
                    continue
                level, drift, pts = base * mult * factor * rnd.uniform(.85, 1.15), rnd.gauss(0, .003), {}
                step = rnd.randrange(20, 85)
                jump = rnd.choice([0, 0, 0, .25, -.18])
                for n, d in enumerate(dates):
                    level *= 1 + drift + rnd.gauss(0, .009) + (jump if n == step else 0)
                    pts[d] = round(level, 2)
                retail[finish] = pts
            paper[provider] = {"currency": cur, "retail": retail, "buylist": {}}
        prices[uid] = {"paper": paper}
        if retail := paper.get("cardmarket", {}).get("retail"):
            low = {field: round(retail[finish][dates[-1]] * rnd.uniform(.4, .95), 2)
                   for finish, field in (("normal", "low"), ("foil", "low-foil")) if finish in retail}
            guide.append({"idProduct": i + 1, **low})
        if retail := paper.get("tcgplayer", {}).get("retail"):
            listed[str(i + 1)] = {finish[0]: [round(days[dates[-1]] * rnd.uniform(.5, 1.05), 2), days[dates[-1]]]
                                  for finish, days in retail.items()}
    for fname, data in (("AllPrices", prices), ("AllIdentifiers", cards),
                        ("SetList", [{"code": k, "name": v} for k, v in SETS.items()])):
        with gzip.open(OUT / f"{fname}.json.gz", "wt", encoding="utf-8") as f:
            json.dump({"meta": {"date": today.isoformat()}, "data": data}, f)
    for code, name in SETS.items():
        mine = {u: c["rarity"] for u, c in cards.items() if c["setCode"] == code}
        sheet = lambda foil, **odds: {"foil": foil, "cards": {u: odds[r] for u, r in mine.items() if r in odds}}
        booster = {"boosters": [{"weight": 7, "contents": {"uncommon": 4, "rare": 1, "foil": 1}},
                                {"weight": 1, "contents": {"uncommon": 3, "rare": 2, "foil": 1}}],
                   "sheets": {"uncommon": sheet(False, uncommon=1), "rare": sheet(False, rare=2, mythic=1),
                              "foil": sheet(True, uncommon=8, rare=2, mythic=1)}}
        box = {"category": "booster_box", "subtype": "play", "contents": {"sealed": [{"count": 30, "name": "Play Booster Pack"}]},
               "identifiers": {"tcgplayerProductId": code}}
        listed[code] = {"n": [None, round(rnd.uniform(1500, 3500), 2)]}
        with gzip.open(OUT / "sets" / f"{code}.json.gz", "wt", encoding="utf-8") as f:
            json.dump({"data": {"code": code, "name": name, "releaseDate": today.isoformat(),
                                "booster": {"play": booster}, "sealedProduct": [box]}}, f)
    (OUT / "ecb.xml").write_text(
        '<Envelope><Cube><Cube><Cube currency="USD" rate="1.15"/>'
        '<Cube currency="DKK" rate="7.46"/></Cube></Cube></Envelope>')
    (OUT / "cardmarket-guide.json").write_text(json.dumps({"createdAt": today.isoformat(), "priceGuides": guide}))
    (OUT / "tcgplayer.json").write_text(json.dumps({"date": dates[-2], "products": listed}))
    print("Wrote", OUT)


if __name__ == "__main__":
    main()
