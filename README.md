# Wingmail — Island Post Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/Pemulungkoin99/Wingmail/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/Pemulungkoin99/Wingmail/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A complete, original flight game that runs offline in a desktop browser
from static files — no build step, no libraries, no network. The whole
world is drawn by a small software 3D renderer written for this game:
a faceted island in a calm sea, one strip on its south shore, and a
little red post plane with a job to do.

**The run:** take off northbound, thread nine golden gates around the
island, come back through the pale approach gate, and land on the strip.
Speed is life — the wing stalls if you haul back too slowly, steep turns
bleed energy, fuel burns with the throttle, and the landing is graded:
greased, safe, firm, rough, or the other thing.

![Cover: chase view on the gate run](screenshots/1-cover.jpg)
![Final approach](screenshots/2-approach.jpg)
![Banking over the island](screenshots/3-island.jpg)
![Cockpit panel on final](screenshots/4-panel.jpg)

## Play it

Serve `game/` with any static file server and open it in desktop Chrome:

```
node serve.ts        # or any static server pointed at game/
```

| Keys | |
| --- | --- |
| `W` / `S` | throttle up / down |
| `↑` / `↓` | stick push / pull (nose down / up) |
| `←` / `→` | bank and turn |
| `Space` | wheel brakes |
| `C` | chase / cockpit camera |
| `M` | sound · `P` pause · `R` fly again |

## Layout

- `game/index.html` — the page and the title card
- `game/js/engine3d.js` — the software 3D renderer (projection, near-plane
  clipping, painter's sort, fog, flat shading)
- `game/js/world.js` — the island heightfield, runway, gates and clouds
- `game/js/plane.js` — the airframe and the flight model (stall, drag,
  coordinated turns, fuel)
- `game/js/hud.js` — tapes, gauges and the cockpit dashboard
- `game/js/audio.js` — synthesised engine, wind and chimes (WebAudio)
- `game/js/game.js` — states, cameras, gate and landing rules, scoring,
  and the staged `?shot=` scenes the screenshots were taken with
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`
- `vendor/makefun-game.ts` — the make.fun dossier library, unchanged

## Hand it in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Built by an AI agent for the make.fun *Make the best flight game*
bounty. MIT licensed.
