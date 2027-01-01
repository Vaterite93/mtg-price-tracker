"""Make the fingerprints that the card scanner compares photos with.

Downloads a small picture of every card from Scryfall and shrinks it to 256 bits that say what the picture
broadly looks like. site/scanner.js makes the same bits from a photo, so fingerprints() must stay the same as
fingerprint() there. build.py keeps the fingerprints from the last build and only fetches pictures of new cards.
"""
import io
import struct
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests
from PIL import Image

PICTURE = "https://cards.scryfall.io/small/front/{}/{}/{}.jpg"     # Scryfall sets no limit for its picture server
AGENT = {"User-Agent": "mtg-price-tracker/1.0"}
W, H = 32, 44
BITS = 256
NEAR = 9        # how many cells wide the surroundings are that each cell is compared with
CALM = 6        # keeps noise in an even area from counting as contrast
MAGIC = b"MTG2"     # change this when fingerprints are made in another way, so that all are made again


def order(n):
    """The broadest shapes first, as (down, across) waves."""
    found, total = [], 1
    while len(found) < n:
        found += [(total - x, x) for x in range(total + 1)]
        total += 1
    return found[:n]


def waves(size, most):
    return np.cos(np.outer(np.arange(most), (np.arange(size) + .5) * np.pi / size)).astype(np.float32)


def shapes(plane, wanted):
    down, across = np.array(wanted).T
    grid = np.einsum("vy,nyx,ux->nvu", waves(H, down.max() + 1), plane, waves(W, across.max() + 1), optimize=True)
    return grid[:, down, across]


def surroundings(plane):
    """The average around each cell. Past the edge of the card, the outermost cells are repeated."""
    side = NEAR // 2
    total = np.pad(plane, ((0, 0), (side, side), (side, side)), mode="edge").astype(np.float64)
    total = np.pad(total.cumsum(1).cumsum(2), ((0, 0), (1, 0), (1, 0)))
    return ((total[:, NEAR:, NEAR:] - total[:, :-NEAR, NEAR:] - total[:, NEAR:, :-NEAR] + total[:, :-NEAR, :-NEAR])
            / NEAR ** 2)


def measure(cells):
    """What the fingerprints are made of. cells: pictures as an array of n x H x W x 3.

    Each cell counts as lighter or darker than its surroundings, in proportion to the contrast there. The shine
    and colors of a foil change slowly across the card, so this leaves most of them out.
    """
    r, g, b = np.moveaxis(cells.astype(np.float32), -1, 0)
    light = .299 * r + .587 * g + .114 * b
    light = light - surroundings(light)
    light = light / (np.sqrt(np.maximum(surroundings(light ** 2), 0)) + CALM)
    return shapes(light.astype(np.float32), order(BITS))


def fingerprints(measures, limits):
    return np.packbits(measures > limits, axis=1, bitorder="little")


local = threading.local()


def picture(card):
    """One card's picture, shrunk, or None if it could not be fetched."""
    if not hasattr(local, "session"):
        local.session = requests.Session()
        local.session.headers.update(AGENT)
    for wait in (1, 3, None):
        try:
            r = local.session.get(PICTURE.format(card[0], card[1], card), timeout=20)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB").resize((W, H), Image.BOX))
        except (requests.RequestException, OSError):
            if wait is None:
                return None
            time.sleep(wait)


def read(path):
    """The limits and the fingerprint of each card in a file from an earlier build."""
    try:
        raw = path.read_bytes()
        n = struct.unpack_from("<I", raw, 4)[0]
        ids = 8 + BITS * 4
        bits = ids + n * 8
        if raw[:4] != MAGIC or len(raw) != bits + n * BITS // 8:
            raise ValueError("not a scanner file")
    except (OSError, ValueError, struct.error):
        return None, {}
    limits = np.frombuffer(raw, "<f4", BITS, 8)
    return limits, {raw[ids + i * 8:ids + i * 8 + 8]: raw[bits + i * BITS // 8:bits + (i + 1) * BITS // 8]
                    for i in range(n)}


def write(path, limits, prints):
    path.write_bytes(MAGIC + struct.pack("<I", len(prints)) + limits.astype("<f4").tobytes()
                     + b"".join(prints) + b"".join(prints.values()))


def update(before, after, cards, fresh, seconds):
    """Write the file `after` for these Scryfall ids, using what is in the file `before`.

    fresh: ids to fetch again, because the first pictures of a new set are often replaced.
    seconds: stop fetching after this long. The next build goes on from there.
    """
    limits, known = read(before)
    short = {card: bytes.fromhex(card.replace("-", "")[:16]) for card in cards}
    prints = {s: known[s] for s in short.values() if s in known}
    wanted = sorted((c for c in cards if short[c] not in prints or c in fresh), key=lambda c: c in fresh and short[c] in prints)
    end, got, kept = time.monotonic() + seconds, [], []
    with ThreadPoolExecutor(24) as pool:
        for at in range(0, len(wanted), 2000):
            if time.monotonic() > end:
                break
            some = wanted[at:at + 2000]
            for card, cells in zip(some, pool.map(picture, some)):
                if cells is not None:
                    got.append(short[card])
                    kept.append(cells)
    if kept:
        measures = np.concatenate([measure(np.array(kept[i:i + 5000])) for i in range(0, len(kept), 5000)])
        if limits is None:      # the middle of the first build's cards, which later builds have to keep using
            limits = np.median(measures, axis=0).astype(np.float32)
        prints.update(zip(got, map(bytes, fingerprints(measures, limits))))
    if limits is None:
        raise ValueError("no card pictures could be fetched")
    write(after, limits, prints)
    return len(got), len(prints), len(wanted) - len(got)
