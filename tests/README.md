# Launch Pad tests

`t_launchpad.js` runs about 55 checks in headless Chrome (Playwright). It covers both pilot states (with and without a pilot on the device), hostile saves, sharing, preview tags, 28 phone and tablet layouts, reduce-motion, axe-core accessibility, page weight, and adding a fake fourth game.

## Set-up

Serve a copy of the live address from one folder, so the games and Launch Pad share storage the way they do on GitHub Pages:

```
site/
  index.html, launchpad.js, games.json, manifest.webmanifest, fonts/, icons/, img/   (this repo)
  online-config.js            <- copy of tests/test-config.js (points at the mock)
  sky-spangled/index.html     <- python3 ../sky-spangled/src/build.py index.html --online
  sky-spangled/online-config.js, dust-devil-mx/online-config.js, operation-bot-nap/online-config.js  <- tests/test-config.js too
  dust-devil-mx/index.html    <- python3 ../dust-devil-mx/src/build.py index.html --online
  operation-bot-nap/index.html <- python3 ../operation-bot-nap/src/build.py index.html --online
```

Clone `arcade-online` next to the game repos so their builds find `online_core.js`. Then start:

```
RULES=site/sky-spangled/firestore.rules node ../arcade-online/kit/mockfb.js 9150 &
(cd site && python3 -m http.server 9170 --bind 127.0.0.1 &)
npm i axe-core            # once, anywhere on the require path
LP_SITE=$PWD/site node tests/t_launchpad.js
```

Screenshots, `weight.txt` and `report.json` go to `$LP_OUT` (default `/home/user/out`).
