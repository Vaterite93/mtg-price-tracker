# Magic card price tracker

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
| `site/index.html` | The whole website |
| `site/login-config.js` | Which Firebase project handles login |
| `firestore.rules` | Who can read and change saved watch lists |
| `make_sample.py` | Writes made-up data for testing |
| `.github/workflows/update.yml` | Runs the daily update and publishes the site |

- **Prices** come from MTGJSON, which has 90 days of history from all three shops.
  Each build keeps older days too, thinned to one price a week, for up to 5 years.
- **Which cards are listed:** every card with a current price at one or more of the
  shops, whatever its rarity. For a smaller, faster site, leave out cheap cards
  with `python build.py --min-usd 5`.
- **Cheap cards**, under $1 at every shop, keep a shorter history: daily for 40
  days, then weekly for a year. This keeps the site under GitHub Pages' size limit.
- **Wrong prices** are left out. A shop's price is dropped when it is 10 or more
  times off the other shops, or suddenly jumps while they stay still. The limits
  are the `WRONG_` settings in `build.py`.
- **Foils** and etched cards are listed separately from the nonfoil version.
- **Versions** such as extended art, showcase and borderless come from MTGJSON's
  card details. A card can be more than one. Retro frame means the pre-2003 frame
  in a set released since, and special foil means surge, textured and similar.
- **Currency** conversion uses the European Central Bank's daily rate.
- **Login** uses Google sign-in through Firebase. The watch list is stored in
  Firestore and follows the person to every device where they sign in.
- **Profiles** without login each have their own watch list. They are saved in the visitor's own
  browser, with no password, so they don't follow you to another device or browser,
  and clearing the browser's site data deletes them.

## What the prices mean

Cardmarket is its price trend in EUR, TCGplayer is its market price in USD and
Card Kingdom is its retail price in USD. They are updated daily, not live.

Before you make money from the site, check the terms of MTGJSON, the three shops
and the Wizards of the Coast Fan Content Policy.
