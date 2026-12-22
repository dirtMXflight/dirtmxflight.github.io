# Launch Pad

The game picker for the dirtMXflight arcade. It shows every game, gets you playing in one tap, shows the live top 3 for each game, and has a big "Text a friend" button.

**Live:** https://dirtmxflight.github.io/

The games stay in their own repos and addresses:

| Game | Repo | Plays at |
|---|---|---|
| Sky Spangled | [sky-spangled](https://github.com/dirtMXflight/sky-spangled) | https://dirtmxflight.github.io/sky-spangled/ |
| Dust Devil MX | [dust-devil-mx](https://github.com/dirtMXflight/dust-devil-mx) | https://dirtmxflight.github.io/dust-devil-mx/ |

**To add a game, read [ADDING-A-GAME.md](ADDING-A-GAME.md).** It's one entry in `games.json` plus one picture.

## What's here

| Path | What it is |
|---|---|
| `index.html` | The page: markup and all of its CSS. A neutral dark arcade look with no colors of its own: each card wears its game's colors from `games.json`, and the hero, stripes and icon mix every game's accent |
| `launchpad.js` | Draws the cards from `games.json`, the welcome-back panel, the top 3 strips and sharing |
| `games.json` | The game list. The only file to edit when adding a game |
| `online-config.js` | The same Firebase settings as the games. Not secret: the database rules protect the data |
| `img/` | Card pictures (`.webp` and `.jpg`), the link preview `preview.jpg`, and the source screenshots in `img/src/` |
| `icons/`, `manifest.webmanifest` | App icon and "Add to Home Screen" settings |
| `fonts/` | Anton and Barlow Semi Condensed, the same fonts the games embed, served from this site |
| `tools/make_images.py` | Rebuilds the card pictures, preview image and icons from `img/src/` |
| `tests/` | Headless Chrome tests against the local Firebase mock (see `tests/README.md`) |

## How it uses the games' online data (read only)

Every page under `dirtmxflight.github.io` shares one browser storage. Launch Pad reads the games' saves (the `ONLINE_SAVES` list in `launchpad.js`, and `GAME_SAVES` for the last pilot played). It checks them as untrusted input, the same way the games check each other's saves.

- **Welcome back:** if a game saved a pilot on this device, the page greets them by name and shows their boards.
- **Top 3:** if a game saved a device sign-in, the page swaps it for a short-lived token, keeps the token in memory only, and reads the top 3 on the public Everyone board. It never writes storage or the database.
- **No pilot yet:** the strips say "play one round online" and link to the game. The page never creates an account, so a visit costs no sign-ups and no quota beyond the reads.

No database rules or `online_core.js` changes were needed.

## Follow-ups for the games' next releases

1. Read `?map=<id>` on load and open that map, so "Beat the leader" lands on the right map. Today the games ignore it and open normally.
2. Add a "More games" link back to Launch Pad in each game's menu.
3. Optional: if Launch Pad should ever show leaders before someone plays, it could sign up once under its own key for the games to import. That needs an `online_core.js` change in arcade-online and both games' tests passing.

## Privacy

Launch Pad stores nothing and uses no cookies or tracking. The only outside service it contacts is Google Firebase, which holds the leaderboards. They show only made-up player names and times.
