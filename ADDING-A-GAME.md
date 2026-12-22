# Adding a game to Launch Pad

Adding a game takes **one entry in `games.json` and one picture**. You don't change any code.

## Steps

A game made with `new_game.py` in [arcade-online](https://github.com/dirtMXflight/arcade-online) has its finished entry in its own README.

1. **Put the game live first.** It needs its own repo under `dirtMXflight` with GitHub Pages turned on, so it plays at `https://dirtmxflight.github.io/<repo>/`.
2. **Take the picture.** Capture one in-race screenshot of the game at 1280×720 (16:9) as a PNG. Name it after the game's id and save it as `img/src/<id>.png`, for example `img/src/turbo-kart.png`. See the checklist below.
3. **Make the web pictures.** From the repo root, run:
   ```
   python3 tools/make_images.py
   ```
   This writes `img/<id>.jpg` and `img/<id>.webp` (960×540) for the card. It also rebuilds `img/preview.jpg`, the link preview, from the first two live games.
4. **Add the entry** to the `games` list in `games.json`. Copy an existing entry and change it:
   ```json
   {
     "id": "turbo-kart",
     "name": "Turbo Kart",
     "tagline": "One short sentence that makes a kid want to play.",
     "link": "/turbo-kart/",
     "picture": "img/turbo-kart.jpg",
     "pictureWebp": "img/turbo-kart.webp",
     "pictureAlt": "What the screenshot shows, in one sentence, for screen readers.",
     "colors": { "accent": "#3a78e0", "dark": "#10243f", "glow": "#f2c230" },
     "status": "live",
     "verb": "Drive",
     "leaders": {
       "title": "Top drivers",
       "mapId": "loop",
       "mapName": "Lucky Loop",
       "speed": "Regular",
       "collections": ["tk_loop_regular_keys", "tk_loop_regular_touch"]
     }
   }
   ```
5. **Check it locally:** run the tests (see `tests/README.md`), or open the page with any local web server.
6. **Commit and push.** Pages updates in about a minute. Open `https://dirtmxflight.github.io/?v=new` to skip the cached copy.

## What each field does

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Lowercase letters, numbers and dashes. It must match the picture's file name. |
| `name` | yes | Shown on the card, up to 40 characters. |
| `tagline` | no | One sentence, up to 160 characters. |
| `link` | for live games | The game's address on this site, like `/turbo-kart/`. |
| `picture`, `pictureWebp` | yes | Made by `tools/make_images.py`. |
| `pictureAlt` | yes | What the picture shows. No player names. |
| `colors` | no | Hex colors: `accent` for the card stripe, Play button and badge, `dark` for the card's top shade, `glow` for the soft light under the card. Launch Pad picks white or black button text, whichever is easier to read. The `accent` also joins the page-wide color mix (hero stripe, title, icon), so pick one that looks different from the other games. Run `tools/make_images.py` so the icon and preview pick it up too. |
| `status` | yes | `live` shows Play now. `coming-soon` shows a teaser card with no button. |
| `verb` | no | Used in buttons and the share message, like "Fly", "Ride" or "Drive". |
| `saveId` | for template games | The game's id: its folder name without dashes, like `turbokart`. Lets Launch Pad say hi to someone who has only played that game. |
| `leaders` | no | Leave it out if the game has no online board yet. `collections` are that map's keyboard and touch time collections on the Everyone board (the same names the game's adapter uses). Launch Pad shows the fastest 3 from both together. A game with many missions can give `boards` instead: a list of `mapId`, `mapName`, `speed` and `collections`, easiest speed first. Then the card shows the fastest player on each map, at the hardest speed anyone has finished. Operation Bot Nap does this: add 3 lines for each new mission. A game where the most points win adds `"score": "points"`. |

**The "New game coming soon" card** shows on its own until there are three live games, then it goes away. You don't need to delete anything. To tease a specific game, add an entry with `"status": "coming-soon"`. That card takes the place of the generic one.

**"Beat the leader"** opens `link?map=<mapId>`. A game that reads `?map=` on load opens straight onto that map. Games that don't read it yet just open normally.

## Picture checklist (card screenshot)

- [ ] 1280×720 PNG (16:9), from the real game in headless Chrome or a real browser.
- [ ] Mid-race, with the vehicle clearly in the middle and scenery around it.
- [ ] No pop-up text ("Crash!", countdown, toasts), and no computer racers' name tags.
- [ ] No real names anywhere in the shot, including pilot names on screen.
- [ ] The HUD can stay (position, time, speed), but hide the Menu, View and Sound buttons.
- [ ] After `make_images.py`: the `.webp` is under 60 KB and the `.jpg` under 100 KB.
- [ ] `pictureAlt` describes the scene in one sentence.

## Preview image checklist (`img/preview.jpg`, for text-message link previews)

- [ ] Rebuilt by `tools/make_images.py` after any screenshot changes.
- [ ] Exactly 1200×630 and under 300 KB. iMessage and Android show it cropped, so keep the title in the middle.
- [ ] The Launch Pad name is readable at phone-preview size.
- [ ] After pushing, the live tags still point to `https://dirtmxflight.github.io/img/preview.jpg`. Messaging apps cache previews for days, so add `?v=2` to the `og:image` and `twitter:image` addresses in `index.html` when the picture changes.
