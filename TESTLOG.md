# Ember Ridge Circuit — test log

Run: 2026-12-03 ~03:20–03:45 WIB, in this session, before submission.

## 1. Logic tests (Node, no browser) — `/tmp/racing-test/logic.mjs`

22 assertions, **22 passed, 0 failed**. The race modules (`track.js`,
`cars.js`, `race.js`) have no DOM dependency, so the real rules run headless:

- Track builds: 768 centreline samples, 5,243 px lap, 3 checkpoint gates,
  4 grid slots, half-width 58.
- Full autopilot race: reaches the results screen, exactly 3 timed laps,
  best lap 22.47 s, finish recorded, results carry position 1–4 + grade,
  all 4 drivers listed, no NaN in any car state, ranks exactly 1,2,3,4,
  total race time plausible (70.1 s autopilot, P1, grade S).
- Cutting the track: a lap crossing the line without all three gates is
  NOT counted (lap stays 1, no lap time).
- A clean lap through all three gates counts and advances the lap counter.
- Grass slows the car (flagged off-track, speed capped near 190 px/s).
- The wall clamps a car back inside (dist ≤ half-width + 35) and reports
  a scrape.
- Crossing the line at the race start is not a lap.

Bugs found and fixed by these tests: the grid faced 10° off the straight
(car left the road in 2 s with no steering); the first line crossing was
counted as the race start even though the grid sits past the line (the
race silently ran 4 laps); wall-clamp left `trackDist` stale.

## 2. Browser play test (chrome-headless-shell over CDP) — `/tmp/racing-test/drive.mjs`

14 assertions, **14 passed, 0 failed**, zero console errors:

- Boots to the menu; no boot errors.
- Enter starts the countdown, then the race.
- Holding ArrowUp accelerates the car (190 km/h on the start straight)
  and advances it along the lap.
- P pauses and resumes; R restarts into the countdown.
- `?shot=start` shows the title screen; `?shot=play` is mid-race
  (LAP 2, P1, 170 km/h); `?shot=end` shows the results screen
  (P1, grade S, total 1:07.8).
- No console errors during play or after all three shots.

## 3. Screenshots (real renders, 1280×800 JPEG)

- `1-start.jpg` — 79,710 bytes — title screen, whole circuit, cars on the grid.
- `2-play.jpg` — 72,887 bytes — LAP 2/3, 170 km/h, timer, best lap,
  P1/4 + standings, minimap, checkered start line, cars racing.
- `3-end.jpg` — 54,601 bytes — RACE COMPLETE, P1, grade S, total + best
  lap, full standings.
- All ≤ 256 KiB, 1280×800. Visually inspected: track, cars, lap counter,
  speed readout and finish line all read at a glance.

## 4. Hand-in check (`main.ts`)

- `MAKEFUN_OUTPUT_DIR=/tmp/racing-out node main.ts` exits 0 and writes
  `dossier.json` (338,383 bytes, keys cover/images/schema/text).
- Two runs to different dirs are byte-identical (`diff -r` clean).
- No `chmod`/`chmodSync` anywhere in the entry; no external URLs in `game/`.
- README carries all three live make.fun badges (owner `febry10`, repo
  `ember-ridge-circuit`) plus the referral footer.
