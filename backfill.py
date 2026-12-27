#!/usr/bin/env python3
"""Collect prices from before the site existed. Only needs to run once.

MTGJSON only has the last 90 days, so older prices come from two free archives:

  TCGCSV (https://tcgcsv.com)  TCGplayer market prices since 8 February 2024
  pcwoods/mtg-card-prices      a copy of MTGJSON's prices at all three shops,
  on Hugging Face              22 June to 20 September 2026

It writes old-prices.zip, with one price a week in the same format as
site/data/h/. build.py adds these to the site's history. If the file is already there,
only the missing weeks are fetched.

    pip install ijson pyarrow        (7-Zip is also needed)
    python backfill.py --source cache
"""
import argparse
import collections
import datetime as dt
import gzip
import json
import shutil
import subprocess
import tempfile
import time
import urllib.error
import zipfile
from pathlib import Path

import ijson
import pyarrow.compute as pc
import pyarrow.parquet as pq

from build import EPOCH, FINISHES, PROVIDERS, STALE_DAYS, day_number, drop_wrong, fetch, read_rates

ARCHIVE = "https://tcgcsv.com/archive/tcgplayer/prices-{}.ppmd.7z"
MAGIC = "1"     # TCGplayer's category number for Magic
PARQUET = ("https://huggingface.co/datasets/pcwoods/mtg-card-prices/resolve/"
           "f2541bc914c823275ae3648dd6e6fca6fb0238f5/price_history.parquet")
FIRST = day_number("2024-02-08")
ALL_SHOPS_FROM, ALL_SHOPS_TO = day_number("2026-06-22"), day_number("2026-09-20")
PAUSE = 10      # seconds between downloads, to go easy on TCGCSV
THROTTLED = 660 # it blocks for ten minutes when asked too often
SPIKE = 5       # a lone price this many times off both neighbours is a mistake


def iso(day):
    return (EPOCH + dt.timedelta(day)).isoformat()


def read_ids(path):
    """Which cards each TCGplayer product stands for: {product: [(short id, etched)]}."""
    products = collections.defaultdict(list)
    with gzip.open(path, "rb") as f:
        for uuid, c in ijson.kvitems(f, "data"):
            if c.get("side") not in (None, "a"):
                continue
            ids, short = c.get("identifiers") or {}, uuid.replace("-", "")[:12]
            if "tcgplayerProductId" in ids:
                products[int(ids["tcgplayerProductId"])].append((short, False))
            if "tcgplayerEtchedProductId" in ids:
                products[int(ids["tcgplayerEtchedProductId"])].append((short, True))
    return products


def tcgcsv_day(day, products, folder):
    """TCGplayer's market prices on one day: {key: price}."""
    archive, out = folder / "day.7z", folder / "day"
    time.sleep(PAUSE)
    try:
        fetch(ARCHIVE.format(iso(day)), archive)
    except urllib.error.HTTPError as e:
        if e.code != 429:
            raise
        print("Asked to slow down, so waiting", THROTTLED, "seconds", flush=True)
        time.sleep(THROTTLED)
        fetch(ARCHIVE.format(iso(day)), archive)    # a second refusal ends the run
    shutil.rmtree(out, ignore_errors=True)
    subprocess.run(["7z", "x", "-y", f"-o{out}", str(archive), f"{iso(day)}/{MAGIC}/*"],
                   check=True, stdout=subprocess.DEVNULL)
    prices = {}
    for path in (out / iso(day) / MAGIC).glob("*/prices"):
        for row in json.loads(path.read_text(encoding="utf-8"))["results"]:
            if not row.get("marketPrice"):
                continue
            foil = row["subTypeName"] == "Foil"
            for short, etched in products.get(row["productId"], ()):
                prices[f"{short}-{'e' if etched else 'f' if foil else 'n'}"] = row["marketPrice"]
    return prices


def all_shops(path, days):
    """Prices at all three shops on some days: {key: {shop: {day: price}}}."""
    # Take the last price up to three days before, as build.py does.
    near = {iso(d - back): (d, back) for d in days for back in range(STALE_DAYS + 1)}
    shops = {provider: s for s, provider, _ in PROVIDERS}
    best, found = {}, collections.defaultdict(lambda: collections.defaultdict(dict))
    columns = ["uuid", "medium", "provider", "list_type", "finish", "date", "price"]
    for batch in pq.ParquetFile(path).iter_batches(1 << 20, columns=columns):
        dates = pc.cast(batch.column("date"), "string")
        keep = [i for i, d in enumerate(dates.to_pylist()) if d and d[:10] in near]
        if not keep:
            continue
        for r in batch.take(keep).to_pylist():
            shop = shops.get(r["provider"].lower().replace(" ", ""))
            finish = FINISHES.get(r["finish"].lower())
            if not shop or not finish or not r["price"] or r["medium"] != "paper" or r["list_type"] != "retail":
                continue
            day, back = near[str(r["date"])[:10]]
            key = r["uuid"].replace("-", "")[:12] + "-" + finish
            if back <= best.get((key, shop, day), 99):
                best[key, shop, day] = back
                found[key][shop][day] = r["price"]
    return found


def read_saved(path):
    """What an earlier run collected: {key: {shop: {day: price}}}."""
    items = collections.defaultdict(lambda: collections.defaultdict(dict))
    if path.exists():
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                for key, entry in json.loads(z.read(name)).items():
                    for shop in entry.keys() - {"d"}:
                        items[key][shop] = {d: p for d, p in zip(entry["d"], entry[shop]) if p is not None}
    return items


def drop_spikes(days):
    """Remove single prices far from both neighbours, which agree with each other."""
    order = sorted(days)
    wrong = [d for a, d, b in zip(order, order[1:], order[2:])
             if max(days[a] / days[b], days[b] / days[a]) < 2
             and all(max(days[d] / days[o], days[o] / days[d]) >= SPIKE for o in (a, b))]
    for d in wrong:
        del days[d]
    return len(wrong)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--source", type=Path, default=Path("cache"), help="folder with build.py's downloads")
    p.add_argument("--out", type=Path, default=Path("old-prices.zip"))
    a = p.parse_args()

    products = read_ids(a.source / "AllIdentifiers.json.gz")
    print(len(products), "TCGplayer products", flush=True)
    weeks = range(FIRST, ALL_SHOPS_TO + 1, 7)
    late = [d for d in weeks if d >= ALL_SHOPS_FROM]
    items = read_saved(a.out)
    have = {d for shops in items.values() for days in shops.values() for d in days}
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        if not have.issuperset(late):
            fetch(PARQUET, tmp / "all.parquet")
            for key, shops in all_shops(tmp / "all.parquet", late).items():
                for shop, days in shops.items():
                    items[key][shop].update(days)
            print("Prices with all shops,", iso(late[0]), "to", iso(late[-1]), flush=True)

            # Both archives should agree on a day that they share.
            both = [(p, items[k]["tcg"][late[-1]]) for k, p in tcgcsv_day(late[-1], products, tmp).items()
                    if late[-1] in items.get(k, {}).get("tcg", {})]
            same = sum(abs(x - y) <= max(.02, .1 * y) for x, y in both)
            print(f"{same} of {len(both)} TCGplayer prices agree on {iso(late[-1])}", flush=True)
            if not both or same < .9 * len(both):
                raise SystemExit("The two archives disagree, so the products are matched wrongly.")

        for day in weeks:
            if day in have or day in late:
                continue
            prices = tcgcsv_day(day, products, tmp)
            for key, price in prices.items():
                items[key]["tcg"][day] = price
            print(iso(day), len(prices), flush=True)

    rates, wrong = read_rates(a.source / "ecb.xml"), 0
    shards = collections.defaultdict(dict)
    for key, shops in items.items():
        shops = {s: d for s, d in shops.items() if d}
        wrong += len(drop_wrong(shops, rates))
        wrong += sum(drop_spikes(d) for d in shops.values())
        days = sorted(set().union(*shops.values()))
        if days:
            shards[key[:3]][key] = {"d": days, **{s: [v.get(d) for d in days] for s, v in shops.items()}}
    with zipfile.ZipFile(a.out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name in sorted(shards):
            z.writestr(name + ".json", json.dumps(shards[name], separators=(",", ":")))
    print(f"Left out {wrong} wrong prices. Wrote {sum(map(len, shards.values()))} cards, "
          f"{a.out.stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
