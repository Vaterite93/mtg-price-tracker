# Gemstone Caverns

A website that compares Magic: The Gathering prices at Cardmarket and
TCGplayer, for cards of every rarity. It rebuilds itself once a day and needs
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
2. Under Authentication, turn on Google and Email/Password as sign-in methods.
   Leave "Email link" off, because the site doesn't use it.
3. Create a Firestore database in production mode and publish the rules from
   `firestore.rules`.
4. Under Authentication, Settings, Authorized domains, add `localhost` and the
   address of the site, such as `yourname.github.io`.
5. Register a web app and put its `firebaseConfig` in `site/login-config.js`.

## How it works

| File | Job |
|---|---|
| `build.py` | Downloads the data, filters it and writes `site/data/` |
| `alternatives.py` | Works out which cards do the same job |
| `backfill.py` | Collected the older prices, once |
| `site/index.html` | The website |
| `site/deck-rules.js` | What each format allows, and the deck statistics |
| `site/playtest.js` | The table for trying out a deck |
| `site/recommend.js` | Which cards to recommend for a deck |
| `site/themes.js` | Turns a typed theme into card searches |
| `site/alternatives.js` | Picks cheaper or similar cards by price, format and colors |
| `site/combos.js` | Finds the combos in a deck |
| `site/games.js` | Works out the win rates |
| `site/rules.js` | The text of the Rules page |
| `site/collection.js` | Reads and writes collection files, and adds up what a collection is worth |
| `site/scanner.js` | Finds the card in a photo and which card it is; `scan-worker.js` runs it beside the page |
| `scan_data.py` | Makes the fingerprints of all card pictures that the scanner compares with |
| `site/login-config.js` | Which Firebase project handles login |
| `firestore.rules` | Who can read and change saved watch lists, decks and games |
| `secure.py` | Makes browsers refuse code that isn't the site's own, when the site is published |
| `requirements.lock` | The exact packages that the daily update installs |
| `make_sample.py` | Writes made-up data for testing |
| `.github/workflows/update.yml` | Runs the daily update and publishes the site |

- **Prices** come from MTGJSON, which has 90 days of history from both shops.
  Each build keeps older days too, thinned to one price a week, for up to 5 years.
- **Which cards are listed:** every card with a current price at one or more of the
  shops, whatever its rarity. For a smaller, faster site, leave out cheap cards
  with `python build.py --min-usd 5`.
- **Cheap cards**, under $1 at every shop, keep 40 days of daily prices instead of
  90. After that, every card has one price a week.
- **Older prices** come from `old-prices.zip`, which `backfill.py` made and
  `build.py` downloads once from this repository's releases. It has TCGplayer prices
  from February 2024, from [TCGCSV](https://tcgcsv.com), and Cardmarket's too
  from June 2026, from a
  [copy of MTGJSON's prices](https://huggingface.co/datasets/pcwoods/mtg-card-prices).
  There are no free Cardmarket prices from before that, so the
  changes over 1, 2 and 3 years only use TCGplayer until the site has collected its own.
- **Wrong prices** are left out. A shop's price is dropped when it is 10 or more
  times off the other shops, or suddenly jumps while they stay still. Two prices that disagree don't show which
  is wrong, so `build.py` also reads Card Kingdom's prices for this check. They are not saved or shown. The limits
  are the `WRONG_` settings in `build.py`.
  Changes over 90 days or more also skip a price 100 or more times off today's.
- **Shops** can be ticked on and off above the card list. The list then leaves out cards
  without a price at the ticked shops, and works out the highest price, gap, change and
  trend from those shops only. The same choice is on the Decks and Budget finder pages,
  where every lowest price comes from the ticked shops, and in the card window. Booster boxes have their own.
- **Trend** is worked out in the browser from the average change across the ticked shops. A
  card is spiking at 10% or more over 7 days, and otherwise trending at 10% or more over
  30 days. A card that is neither but moved 10% or more over 90 days is trending
  slow. The limit is `MOVED` in `site/index.html`.
- **Foils** and etched cards are listed separately from the nonfoil version.
- **Versions** such as extended art, showcase and borderless come from MTGJSON's
  card details. A card can be more than one. Retro frame means the pre-2003 frame
  in a set released since, and special foil means surge, textured and similar.
- **Decks:** a deck shows what it costs at each shop,
  and when each card is bought where it is cheapest. A line with a set code and number
  is priced as that version, and `*F*` means foil. Other lines use the cheapest version,
  leaving out tokens, art cards, oversized cards and gold-bordered or anniversary
  replicas. The sideboard is counted and the maybeboard is shown but not counted. Only the text of the
  list is saved, so the totals follow the daily prices.
- **Price when the deck was made:** what a deck costs when it is made is saved with it, and the deck pages show how far it is
  from today's price. The saved price follows the changes for a day after the first card, so a deck can be built card by card,
  and then stays. After that, new cards count in today's price only, and the page says that the cards have changed. A deck
  from before this has a button for saving today's price. It is saved for every choice of shops, with that day's exchange
  rates, so it still compares like with like after those are changed. Public decks don't include it.
- **Basic lands** can be left out of what decks cost, with a tick box on the deck pages. Snow-covered ones and Wastes count as basic.
- **Cheapest listings** is another tick box there. It replaces Cardmarket's price trend and TCGplayer's market price with the
  lowest price a copy is for sale at, in any condition and without shipping. Cardmarket's come from the daily price guide file
  that it publishes, and TCGplayer's from [TCGCSV](https://tcgcsv.com). `build.py` writes them to `listings.json`, in the same
  order as the cards, and leaves out a listing under a tenth of what every shop asks (`WRONG_SHOP`). When one shop's file can't
  be downloaded, that shop shows its usual price. The other pages always use the usual prices.
- **TCGCSV** has one file per set, about 460. It asks sites not to download the same day twice, so the result is kept in
  `cache/tcgplayer.json`, and the daily update carries that file along with the price history.
- **Deck builder:** New deck opens a page for building it. Cards are found through
  [Scryfall](https://scryfall.com/docs/syntax), straight from the visitor's browser, so its filters
  such as `t:instant c:red` work. The deck can be shown as stacks, pictures, a list or prices, and
  cards can be dragged between its parts. Each change edits one line of the saved deck list, so
  "Edit as text" always shows the same deck. Cards in the search that are already in the deck have a check mark and
  the number of copies. Add still works on them, for decks with more than one copy.
- **What a deck list holds:** custom tags are kept as `#Ramp` after the card, the way Moxfield writes
  them. The format is the line `// Format: Commander`, and each line of the description starts with
  `//>`. Everything is in the one text, so public decks include it and `firestore.rules` does not need
  to change.
- **Card text:** the window of a card shows its Oracle text, the current official wording, for every face of the
  card. `build.py` takes it from MTGJSON and saves it beside the card's price history, in `data/h`.
- **Formats, statistics and playtest:** `build.py` writes `decks.json` with each card's cost, colors,
  legality and Game Changer status from MTGJSON. The rules for deck size, copies and commanders are
  in `site/deck-rules.js`. The playtest table is `site/playtest.js` and knows no card rules.
- **Recommendations:** `build.py` marks what each card does (ramp, tokens, +1/+1 counters and so on)
  by searching its rules text, in `DOES`. `site/recommend.js` finds what stands out in the deck and picks
  legal cards that share it, the most played in Commander first (MTGJSON's `edhrecRank`). It is a rule
  of thumb: a card with unusual wording can be missed.
- **By theme** in the deck builder suggests cards for a theme the visitor types, such as "vampires that gain life".
  `site/themes.js` knows about 80 themes and what people call them (`KNOWN`), and every creature type. It turns them into
  searches that the browser sends to Scryfall, mostly with the tags from Scryfall Tagger. Other words are looked for in the
  tags, rules text, names and pictures. Add a theme there when a common one is missing.
- **EDHREC:** both of those tabs link to [EDHREC](https://edhrec.com)'s pages for the deck's commander and themes. They are
  only links, made in `site/edhrec.js`. EDHREC has no public API, and its [terms](https://edhrec.com/terms) don't allow
  automated searches or showing its lists elsewhere. A theme without a page there gets no link; add it to `SAME` or `PAGES`.
- **Budget alternatives:** every card worth $0.50 or more gets a list of cheaper cards that do the same job. They
  are on the Budget finder page, in the window of each card, and under Cheaper swaps in a deck. `alternatives.py` compares
  what cards do (the patterns in `JOBS`), the wording of their rules text and the tags players gave them at
  [Scryfall Tagger](https://tagger.scryfall.com), where something few cards share counts for more. If the tags can't be
  downloaded, it uses the other two. A higher mana value, another card type and being little played in Commander count against a card. For lands,
  the colors they make matter most. `build.py` writes the result to `alternatives.json` each day, and
  `site/alternatives.js` sorts it by price, format and colors.
- **Similar cards** in the deck builder finds cards with an effect like any other card's, at any price. The matching is the
  same as for the budget alternatives. `build.py` writes the result for every card to the 128 files in `data/alike`, and
  the page reads only the file it needs. Each card keeps its best matches for every format and set of colors.
- **Cheaper swaps** can bring a deck down to an amount. It makes the swaps that save the most for the least difference,
  keeps the commander and avoids breaking up combos, and nothing changes until the visitor presses the button.
- **Impossible prices:** a printing that only one shop lists, at less than a tenth of the card's other printings, is not
  used for decks and alternatives. Cardmarket has a few, such as 0.02 for a Summer Magic card.
- **Banned cards, Game Changers and combos** are named at the top of each deck, and when a new card brings
  one in. Banned cards and Game Changers come from MTGJSON. Combos come from
  [Commander Spellbook](https://commanderspellbook.com)'s daily file, as their
  [API guide](https://github.com/SpaceCowMedia/commander-spellbook-backend/blob/master/docs/api.md)
  asks, and must keep the credit and links to them. Only infinite and game-winning combos are kept, in
  `combos.json`. If the file can't be downloaded, the combos from the last build stay.
- **Who can see a deck:** decks in an account are private unless their owner makes them
  public, which `firestore.rules` enforces. A public deck has a copy in the `shared`
  collection that anyone can view, on the Public decks page or by its link, without the
  owner's name. Whose it is stands in the `sharers` collection, which only the owner can read. Making it private or deleting it removes the copy. To take down someone
  else's public deck, delete its document from `shared` in the Firebase console. Decks
  made without signing in are saved in that browser, where anyone using it can see them.
- **Games:** people who are signed in form a playgroup, which friends join with an invite link. Any member
  can save a game: the date, the Commander bracket, who played which deck and who won. Members can correct
  each other's games, but only the person who saved a game and the group's owner can delete it. Friends
  without an account can be typed in by name.
- **Win rates** are worked out in the browser by `site/games.js`. A draw counts as a game nobody won. A deck
  keeps its games when it is renamed, and a deck name typed by a friend counts for the player's saved deck
  with that name. The bracket names are from Wizards' update of December 14, 2026.
- **Who can see games:** only the members of the playgroup, which `firestore.rules` enforces. They are stored
  as `groups/{id}/games`. Members see each other's player name and deck names, never the email address or the
  deck list. Removing a member also changes the invite link. **After changing `firestore.rules`, publish it in
  the Firebase console**, because the daily update doesn't do that.
- **Booster boxes:** the average value of the cards in a Play Booster box, for each set since
  Murders at Karlov Manor. Each card's price is multiplied by how often it is in a pack, using
  the pack contents and box sizes in MTGJSON's set files. A box topper counts towards the
  box when it has one. Other kinds of booster are left out.
- **What a box costs** is Cardmarket's price trend and TCGplayer's market price (through TCGCSV).
  Cards under $1 are left out of the value unless the visitor picks
  every card, because they add up to a lot but are hard to sell. The boxes can be shown for one
  shop, and pressing a set lists its cards with their prices, pull rates and share of the value. When one can't be downloaded, the box shows no price for that shop that day.
- **Rules:** the Rules page is a short overview in our own words, all in `site/rules.js`. Wizards updates the official
  rules with most sets. When they change something the page covers, change the text and the date in `CHECKED`.
- **Currency** conversion uses the European Central Bank's daily rate.
- **Login** goes through Firebase, with Google or with an email address and password. Firebase keeps the
  passwords and sends the emails for confirming an address and choosing a new password; their text is under
  Authentication, Templates in the Firebase console. The watch list and decks are stored
  in Firestore and follow the person to every device where they sign in.
- **Profiles** without login each have their own watch list and decks. They are saved in the visitor's own
  browser, with no password, so they don't follow you to another device or browser,
  and clearing the browser's site data deletes them.

- **Safety net:** `secure.py` adds a Content-Security-Policy to the published page. When the site needs a new outside
  address, add it to `POLICY` there, or browsers will block it. The local copy has no policy.
- **Packages:** the daily update installs exactly what `requirements.lock` lists. To update them, run
  `uv pip compile requirements.txt --universal --python-version 3.13 --generate-hashes -o requirements.lock`.

## What the prices mean

Cardmarket is its price trend in EUR and TCGplayer is its market price in USD. They are updated daily, not live.

Before you make money from the site, check the terms of MTGJSON, TCGCSV, the shops
and the Wizards of the Coast Fan Content Policy.
- **Collection:** people who are signed in can keep track of the cards they own, on the Collection page. It is saved as
  `cards` in `profiles/{user id}`, which `firestore.rules` lets nobody else read, so the rules didn't change. Like all saved
  data, whoever runs the Firebase project can see it in the console. It holds 10,000 different cards, because a Firestore
  document has a size limit. Lists and CSV files from Moxfield, ManaBox, Archidekt and Deckbox can be imported.
  **Price change since** picks how far back its price changes go, from 7 days to 3 years. The total only compares
  cards that have a price from then, and says how many when some don't.
- **Wish list:** the cards a person wants to get, beside the collection. It is saved as `wish` in the same profile, so it is
  just as private and the rules didn't change. It holds 1,000 different cards, each in one version. **Got it** moves a copy to the collection. It
  is separate from the watch list on the Market page, which only follows prices and has no number of copies.
- **Owned cards in decks:** the deck builder marks the cards that are in the collection, in the deck, the card search,
  recommendations, combos and cheaper swaps, and shows what the rest of the deck costs. Any version of a card counts, but not
  tokens or art cards. Copies are not reserved, so one Sol Ring counts in every deck. Cards without a price today can't be matched.
  The tick box "Mark cards I own" on the deck page turns all of it off, and the browser remembers the choice.
- **Card scanner:** `build.py` fetches Scryfall's small picture of every card and `scan_data.py` shrinks each to a fingerprint
  of 256 bits, in `data/scan.bin`. The browser looks for the card's edges in the camera picture, makes the same fingerprint
  and picks the nearest. Pictures never leave the device. Each build keeps the fingerprints it has and only fetches new cards,
  and cards from the last 30 days again. A fingerprint holds how each part of the card
  differs from what is around it, not its color or brightness, so that the shine of foils matters little. If how it is
  made changes, it has to change in both files together with `MAGIC`, and the next build then makes all of them again. Printings with the same picture look alike to the scanner, so the visitor picks
  the version, and foil is a tick box. The camera needs an `https` address, or `localhost`.
