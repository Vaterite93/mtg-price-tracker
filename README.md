# Vaterite Deck of Many Things

A website that compares Magic: The Gathering prices at Cardmarket, TCGplayer and
Card Kingdom, for cards of every rarity. It rebuilds itself once a day and needs
no server or database.

## Run it on your computer

You need Python 3.10 or newer.

    pip install -r requirements.txt
    python build.py
    python -m http.server 8000 -d site

Open http://localhost:8000. `build.py` downloads several large files, so the
first run takes a while.

To try the site with made-up data instead:

    python make_sample.py
    python build.py --source sample --sample

Delete `site/data` before switching from sample data to real data.

## Put it online with GitHub Pages

1. Create a **public** GitHub repository and push this folder to its `main` branch.
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Open the Actions tab, choose **Update prices** and press **Run workflow**.

It then updates every day. GitHub pauses scheduled workflows in public
repositories after 60 days without activity; re-enable it from the Actions tab.

## Set up login

1. Create a project in the Firebase console.
2. Under Authentication, turn on Google as a sign-in method.
3. Create a Firestore database in production mode and publish the rules from
   `firestore.rules`.
4. Under Authentication, Settings, Authorized domains, add `localhost` and the
   address of the site, such as `yourname.github.io`.
5. Register a web app and put its `firebaseConfig` in `site/login-config.js`.

## How it works

| File | Job |
|---|---|
| `build.py` | Downloads the data, filters it and writes `site/data/` |
| `backfill.py` | Collected the older prices, once |
| `site/index.html` | The whole website |
| `site/login-config.js` | Which Firebase project handles login |
| `firestore.rules` | Who can read and change saved watch lists and decks |
| `make_sample.py` | Writes made-up data for testing |
| `.github/workflows/update.yml` | Runs the daily update and publishes the site |

- **Prices** come from MTGJSON, which has 90 days of history from all three shops.
  Each build keeps older days too, thinned to one price a week, for up to 5 years.
- **Which cards are listed:** every card with a current price at one or more of the
  shops, whatever its rarity. For a smaller, faster site, leave out cheap cards
  with `python build.py --min-usd 5`.
- **Cheap cards**, under $1 at every shop, keep 40 days of daily prices instead of
  90. After that, every card has one price a week.
- **Older prices** come from `old-prices.zip`, which `backfill.py` made and
  `build.py` downloads once from this repository's releases. It has TCGplayer prices
  from February 2024, from [TCGCSV](https://tcgcsv.com), and prices at all three
  shops from June 2026, from a
  [copy of MTGJSON's prices](https://huggingface.co/datasets/pcwoods/mtg-card-prices).
  There are no free Cardmarket or Card Kingdom prices from before that, so the
  changes over 1, 2 and 3 years only use TCGplayer until the site has collected its own.
- **Wrong prices** are left out. A shop's price is dropped when it is 10 or more
  times off the other shops, or suddenly jumps while they stay still. The limits
  are the `WRONG_` settings in `build.py`.
  Changes over 90 days or more also skip a price 100 or more times off today's.
- **Shops** can be ticked on and off above the card list. The list then leaves out cards
  without a price at the ticked shops, and works out the highest price, gap, change and
  trend from those shops only. The card window follows it too. Decks always compare all three.
- **Trend** is worked out in the browser from the average change across the ticked shops. A
  card is spiking at 10% or more over 7 days, and otherwise trending at 10% or more over
  30 days. A card that is neither but moved 10% or more over 90 days is trending
  slow. The limit is `MOVED` in `site/index.html`.
- **Foils** and etched cards are listed separately from the nonfoil version.
- **Versions** such as extended art, showcase and borderless come from MTGJSON's
  card details. A card can be more than one. Retro frame means the pre-2003 frame
  in a set released since, and special foil means surge, textured and similar.
- **Decks:** paste a deck list on the Decks page to see what it costs at each shop,
  and when each card is bought where it is cheapest. A line with a set code and number
  is priced as that version, and `*F*` means foil. Other lines use the cheapest version,
  leaving out tokens, art cards, oversized cards and gold-bordered or anniversary
  replicas. The sideboard is counted and the maybeboard is not. Only the text of the
  list is saved, so the totals follow the daily prices.
- **Deck builder:** on a deck's own page, cards can be searched for, added, counted up and down
  and tagged. The search goes from the visitor's browser straight to
  [Scryfall](https://scryfall.com/docs/syntax), so its filters such as `t:instant c:red` work.
  Each change edits one line of the saved deck list, so "Edit as text" always shows the same deck.
- **Tags:** card types come from MTGJSON through `build.py` and can group the deck. A card with
  several types is grouped under the first one in `TYPES` in `site/index.html`. Custom tags are
  kept in the deck list as `#Ramp` after the card, the way Moxfield writes them, so they are
  included when a deck is made public and need no change to `firestore.rules`.
- **Who can see a deck:** decks in an account are private unless their owner makes them
  public, which `firestore.rules` enforces. A public deck has a copy in the `shared`
  collection that anyone can view, on the Public decks page or by its link, without the
  owner's name. Making it private or deleting it removes the copy. To take down someone
  else's public deck, delete its document from `shared` in the Firebase console. Decks
  made without signing in are saved in that browser, where anyone using it can see them.
- **Booster boxes:** the average value of the cards in a Play Booster box, for each set since
  Murders at Karlov Manor. Each card's price is multiplied by how often it is in a pack, using
  the pack contents and box sizes in MTGJSON's set files. A box topper counts towards the
  box when it has one. Other kinds of booster are left out.
- **What a box costs** is Cardmarket's price trend, TCGplayer's market price (through TCGCSV) and
  Card Kingdom's retail price. Cards under $1 are left out of the value unless the visitor picks
  every card, because they add up to a lot but are hard to sell. The boxes can be shown for one
  shop, and pressing a set lists its cards with their prices, pull rates and share of the value. When one can't be downloaded, the box shows no price for that shop that day.
- **Currency** conversion uses the European Central Bank's daily rate.
- **Login** uses Google sign-in through Firebase. The watch list and decks are stored
  in Firestore and follow the person to every device where they sign in.
- **Profiles** without login each have their own watch list and decks. They are saved in the visitor's own
  browser, with no password, so they don't follow you to another device or browser,
  and clearing the browser's site data deletes them.

## What the prices mean

Cardmarket is its price trend in EUR, TCGplayer is its market price in USD and
Card Kingdom is its retail price in USD. They are updated daily, not live.

Before you make money from the site, check the terms of MTGJSON, the three shops
and the Wizards of the Coast Fan Content Policy.
