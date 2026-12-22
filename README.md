# Saffron Coast Kart Cup

An original browser kart racer: eight karts, three laps, one sunset.
You start eighth on a coastal grand-prix circuit — item crates favour
the back of the field, so comebacks are the whole game. Drift for
boost, weave for sun pads, take the plank pier shortcut at the
hairpin, and cross the finish first.

![Grid](screenshots/1-grid.jpg)

## Play

No build step, no downloads, no network requests. Serve the `game/`
folder with any static server, or use the bundled one (Node 22):

```sh
node serve.ts          # then open http://localhost:8080
```

Opening `game/index.html` in desktop Chrome works too.

## Controls

| Input | Action |
| --- | --- |
| ↑ / W | Gas |
| ↓ / S | Brake and reverse |
| ← → / A D | Steer |
| SPACE | Use item (or click the item slot, or right-click) |
| SHIFT | Drift — hold while steering, release for a boost |
| Mouse | Hold left button: gas + steer toward the pointer |
| On-screen pedals | ◀ ▶ DRIFT BRAKE GAS, mouse or touch |
| P / Esc | Pause |
| M | Mute |
| R | Restart (from pause/results) |

## The race

- **Two circuits**: Saffron Coast (sunset, lighthouse, sea alongside)
  and Moonlit Mangrove (lantern-lit tidal forest).
- **Three difficulties**: Chill Cruise, Grand Prix, Legend Cup.
- **Seven rivals** with names, colours and nerve: they take racing
  lines, hunt crates, drift bends, use items and rubber-band gently.
- **Four original items**, weighted by position so leaders draw
  defence and the back of the field draws comebacks:
  - **Turbo Chili** — a burst of saffron fire, +28% top speed.
  - **Bubble Shield** — a sea-foam bubble that swallows one spin-out.
  - **Tide Pearl** — drop a slick pearl; rivals who touch it spin.
  - **Starfruit Magnet** — siphon speed from the kart ahead.
- **Drift boosts, sun pads and a pier shortcut**: the plank pier on
  the outside of the hairpin is legal and quick; the sand is not.
- Lap counter, live standings, minimap, speedometer, lap and best-lap
  timing, countdown lights, podium results.
- Generated WebAudio music, engine and effects — the game ships no
  image or audio files; every pixel is drawn in code.

## How it is built

Plain ES modules under `game/src/`, one job each:

- `config.js` — constants, racers, items, track recipes and palettes
- `track.js` — circuit builder: segments, scenery, crates, pads, pier
- `world.js` — fixed-step race simulation: physics, AI, items, laps
- `render.js` — pseudo-3D segment renderer, scenery and kart sprites
- `hud.js` — HUD, menus, countdown, help, pause, results
- `input.js` — keyboard, mouse steering, clickable pedals and buttons
- `audio.js` — generated music, engine and sound effects
- `shots.js` — deterministic staged screenshots and the sim report
- `main.js` — boot, screen state machine, game loop

The simulation is seeded and fixed-step, so a seed replays exactly.
`?shot=grid|race|boost|finish&seed=7` stages the four screenshots by
playing the real rules forward with an autopilot; `?sim=1` runs a
whole autopilot race and reports pickups, laps and the finish.

`main.ts` hands the game in for the make.fun bounty: it copies
`game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`)
and writes `dossier.json` with the vendored `vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).

---

Built for the make.fun "best kart racer game" bounty. New to make.fun?
Join with referral code `3jqkx1q8`: https://make.fun/r/3jqkx1q8
