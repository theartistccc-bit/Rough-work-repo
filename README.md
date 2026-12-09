# Utịn

A pre-colonial village-life game set near the Calabar coast. See `docs/DESIGN.md` and `CLAUDE.md`.

## The video slice (default)

`npm run dev` opens Utịn: real video clips carry the picture; code draws the walking character, HUD and QTEs
and picks which clip plays next. Landscape only.

| Path | What |
|---|---|
| `public/utin_video/` | The video pack (clips, posters, `clips.json`). Served at `/utin_video/`, copied into `dist/` on build. After copying a new pack run `python3 scripts/compress_title.py`. |
| `data/scenes.json` | The scene graph: nodes (clip, qte, choice, explore, title, end), branches, placeholder fallbacks, mini-map. |
| `src/systems/scenegraph/` | Clip resolution (placeholders fall back to the nearest real clip + a card), preloading, graph checks. |
| `src/systems/qte/` | Quick-time events: timing, mash, sequence, rhythm, hold. |
| `src/systems/slice/` | Bag, barter, gifts and hearts for the slice (uses the barter and relationship systems). |
| `src/utin/` | Browser side: video layer, input, HUD, subtitles, QTE widgets, explore (Phaser, loaded on demand), runner. |
| `scripts/utin-shots.mjs` | Plays the whole slice headless and screenshots each beat (`fail` arg takes the fail branches). |

Add `?debug` for `window.__utin`, `?debug&node=<id>` to jump to a node. The earlier builds: `?painted`, `?classic`.

# Milestone 1, "Homecoming" (Chapter One)

A pre-colonial village-life game set near the Calabar coast. See `docs/DESIGN.md` and `CLAUDE.md`.

## Run

```bash
npm install
npm run dev      # play at the printed localhost URL
npm test         # Vitest: all game rules
npm run build    # production build in dist/
```

Controls: arrow keys or WASD to move, **E / Space** to act, **B** for the bag, **J** for the journal, **Esc** to close.
On phones: on-screen stick and Act button (add `?touch` to the URL to force them on a desktop).
Add `?debug` to expose `window.__ofion` for testing.

## Chapter One flow

Arrive by canoe → follow Uncle Okon to the broken family compound → visit your mother (yams, pottage recipe) →
gather palm fronds, clay and wood → repair roof, walls and door → Bassey teaches fishing → catch your dinner →
cook it at your hearth and eat → greet Elder Asuquo → visit the market and barter → reconnect with Nkoyo →
attend the moonlight gathering → "He has a home."

The order is loose: everything after the compound unlocks at once except fishing → dinner, and the gathering
(which needs the elder, Bassey and Nkoyo).

## Layout

| Path | What |
|---|---|
| `data/*.json` | All content: items, barter, NPCs and schedules, dialogue, quests, recipes, repairs, fishing, festivals, world map, rules/tuning. |
| `src/systems/<name>/` | Pure game rules, one folder each (barter, hunger, repair, fishing, cooking, clock, quests, npc, relationships, gathering, dialogue, save, symbols, inventory). |
| `src/state/game.js` | Game model: one state object + actions. No Phaser, so the chapter is played in tests. |
| `src/game/controller.js` | What happens when you act on a person or place. |
| `src/scenes/` | Phaser: Boot (art loading) and World (map, movement, people, day/night). |
| `src/ui/` | DOM overlay: HUD, dialogue, panels, barter, journal, mini-games, touch controls. |
| `src/art/placeholders.js` | Placeholder shapes, drawn per sprite key. |
| `assets/manifest.json` | Map a sprite key to a file (e.g. `"palm": "sprites/palm.png"`) to replace a placeholder. No code change needed. |
| `tests/` | Vitest. `chapter-one.test.js` plays the whole chapter; `content-rules.test.js` guards the hard rules. |

## Open cultural questions (TODO: need a speaker or expert)

- **Efik dialogue:** every NPC line has `efik: null, status: "needs-verification"`. The game shows English and marks each line "Efik line awaiting a speaker".
- **Names:** Okon, Ekanem, Asuquo, Bassey, Affiong, Arit, Nkoyo, Ekaette and Etim are common Efik/Ibibio names. Please confirm they suit each character's age and role.
- **The tortoise tale** at the gathering is told across southern Nigeria. The Efik telling (title, song) needs confirming.
- **Dish and leaf names:** "Yam and fish pottage" and "Cooking leaves" are plain-English placeholders.
- **Fish species** for the Calabar creeks and their local names.
- **Era/crops:** what "pre-colonial" date the game targets decides which crops are allowed (e.g. cassava and chilli arrived after European contact, so they are left out for now).
- **Nsibidi:** `data/symbols.json` is empty on purpose. None are used in this milestone.
- Barter values in `data/barter.json` are game balance, not historical rates.
