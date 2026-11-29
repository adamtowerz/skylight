---
name: render-review
description: Visual iteration loop for Skylight's WebGPU sky. Use whenever changing, tuning, verifying or comparing how the sky renders or looks (atmosphere, clouds, moods, exposure, post/grade, reveal, TAA, DPR, performance), before claiming a visual change works, or when asked for screenshots, contact sheets or before/after comparisons.
---

# Render review

Nothing about the look is done until you have seen it. Build, serve on a private port, render a
matrix of frozen skies, **open every image yourself**, and compare against a baseline build in
labelled sheets. All tools are in `scripts/` (Playwright + installed Chrome, no Python).

**In a Lucet worktree** (`$LUCET_WORKTREE_NAME` is set; `lucet.toml`) the ports are the
worktree's own, `$LUCET_PORT_WEB` and `$LUCET_PORT_BASELINE`, and the scripts default to them:
read 3417 and 3418 below as those. Two more things differ from a plain checkout:

- **Servers are run commands**: `run_start web` (builds, then `next start`), `run_start baseline`
  (HEAD, below), `run_output` to see it ready, `run_stop`. The sandbox can't see or kill a server
  started from an earlier shell command, so don't serve with `npx next start` yourself.
- **Chrome runs through host scripts**: it can't start inside the worktree's sandbox. Wherever
  this skill says `node scripts/X.mjs …`, call `host_script_run` with script `X` (`shots`,
  `screenshot`, `sheet`, `frametime`) and the same arguments. They run unasked and write into the
  worktree. Arguments aren't expanded, so pass ports as numbers (`echo $LUCET_PORT_BASELINE`).

## 1. Build and serve (port 3417 is yours)

Under Lucet: `run_stop web` (if running), then `run_start web`; wait for `Ready` in `run_output`.
Elsewhere:

```sh
lsof -nP -iTCP:3417 -sTCP:LISTEN            # must be empty, or the old build answers
npx next build && npx next start -p 3417     # run the start in the background
```

After every code change: stop the server, rebuild, restart. `next start` runs a `next-server`
child that outlives its `npx` parent, so stop it by port and check the port is free:
`lsof -nP -tiTCP:3417 -sTCP:LISTEN | xargs kill`. Only kill ports you started; others
(e.g. 3000) belong to other sessions. A stale server is the most common way to "verify" code
that is not running.

## 2. Baseline ("before")

Under Lucet: `run_start baseline` serves HEAD on `$LUCET_PORT_BASELINE`; `run_stop baseline`
when done. Elsewhere:

```sh
scripts/baseline.sh HEAD 3418      # background it; worktree in $TMPDIR/skylight-HEAD, serves :3418
# … compare …
lsof -nP -tiTCP:3418 -sTCP:LISTEN | xargs kill && git worktree remove --force "$TMPDIR/skylight-HEAD"
```

Any ref works (`HEAD~2`, a sha). HEAD is the usual baseline for uncommitted work.

## 3. Render the matrix

```sh
node scripts/shots.mjs --base http://localhost:3418 --out .context/shots/before   # the baseline port
node scripts/shots.mjs --out .context/shots/after                                # the served build
#   [--hours 7,13,18.3,18.8,19.1,23] [--moods 0,1,2] [--dpr 1,2] [--theme dark,light]
#   [--size 1440x900] [--wait 6000] [--params 'speed=1'] [--motion]
```

Files: `h<hour>[-m<mood>][-dpr<n>][-<theme>].png`, so identical arguments pair up. Every shot
has `speed=0` and reduced motion (no camera breathing), so two builds line up to the pixel. Shots
run one page at a time on purpose; parallel pages starve each other's GPU and get caught
mid-reveal. About 6.5 s per shot.

Hours worth looking at (the camera looks up toward the sunset, WNW; the sky turns overhead):

| `hour`    | shows                                                                          |
| --------- | ------------------------------------------------------------------------------ |
| 5.0       | dawn: pink cirrus over dark cumulus (sunrise is at 5:08, behind the viewer)    |
| 5.3–5.8   | sunrise light: peach heaps turning cream on a pale blue                        |
| 7         | morning: low sun behind the viewer, warm-lit heaps on blue                     |
| 13        | noon, sun in frame top-left: silver linings, blue shaded sides                 |
| 18.0–18.8 | golden hour: gold heaps, haze glow at the bottom (18.3 standard)               |
| 18.8      | the hero frame: sunset, rose clouds on violet                                  |
| 18.87     | sunset at the ground; undersides keep the light                                |
| 18.9–19.4 | pink/violet afterglow; cirrus glows last (19.1 standard)                       |
| 19.3–19.8 | blue hour, ozone violet; −6° at 19.43, −12° at 20.03                           |
| 21–4      | night: airglow floor, stars, moon-lit silver rims (23 standard)                |

Moods (`?mood=n`, `sky/moods.ts`): 0 `goldenHaze`, 1 `violetDusk`, 2 `emberSky`, 3 `clear`,
4 `softOvercast`. A mood holds through a twilight (within ~3 h of 06:00 / 18:00) and crossfades
around noon and midnight, so at 13 or 23 `?mood=n` is partly blended with its neighbour. For a
twilight change, sweep `--hours 18.6,18.8,18.9,19.0,19.2,19.4,19.6 --moods 0,1,2,3,4`.

Weather (`sky/weather.ts`) follows its own timeline, and day 0 (plain `?hour=`) is fair at every
hour in the matrix, so baselines stay comparable. To render a weather state, hold it over the
timeline: `--params 'fog=0.6'` (also `haze`, `altocumulus`, each 0–1; any future kind works the
same way). File names don't include params, so give each weather level its own `--out`. Fog is
worth seeing at 5.5 (misty sunrise), 7, 13 (soft sun disc), 18.3, 18.8 and 23 (moon halo, stars
fading) at 0.3 / 0.6 / 1; haze at 13 and 18.3. Weather changes must leave the opening seeds
(`sky/seeds.ts`, render each as `--hours <hours> --moods <mood>`) at the noise floor.

## 4. Look, then compare

Open every PNG with Read. Then build sheets (use `.jpg` output: multi-MB PNG sheets get
downsampled into false banding by the image viewer):

```sh
# before | after | amplified diff, one row per shared file name
node scripts/sheet.mjs --before .context/shots/before --after .context/shots/after \
  --diff 8 --width 480 --title 'what changed' --out .context/sheets/compare.jpg
# 1:1 (or magnified, nearest-neighbour) detail: crop x,y,w,h in source pixels
node scripts/sheet.mjs --before … --after … --match 'h18.8' --crop 500,600,400,250 --scale 2 \
  --diff 16 --out .context/sheets/detail.jpg
# any labelled images as a grid
node scripts/sheet.mjs 'noon=.context/shots/after/h13.png' .context/shots/after/h23.png --cols 2 \
  --out .context/sheets/grid.jpg
```

The diff statistics are printed too. Noise floor between two runs of one build is grain only:
even speckle, mean ≈ 0.1 or ≈ 3–4 (depends on which grain frame was caught), max ≲ 30. Real
changes show structure (cloud edges, gradients). Unintended structure in rows you did not mean to
touch is a regression. Keep full sheets to ≲ 6 rows × 3 at `--width 480`; for detail use crops.
DPR 2 shots are 2880 px wide: judge them through 1:1 crops, not by viewing the whole file.

These sheets are what the user finds most useful for reviewing work: show them (paths) in your
report.

## 5. Checks beyond the still matrix

- **Both DPRs and themes**: `--dpr 1,2 --theme dark,light` on at least 18.8 and 23. Grain and
  dither sit on device pixels; the scene renders at ≤ 1.1 MP and is upsampled, so DPR 2 is where
  softness and upsampling artefacts show.
- **Reveal**: `node scripts/screenshot.mjs --url 'http://localhost:3417/?hour=18.8&speed=0' --out .context/reveal.png --wait 0,1500,5000 --theme light`
  (and dark). The 0 ms frame must be exactly `#fff` (light) / `#000` (dark), no grain; 1500 ms
  a soft radial opening; 5000 ms the settled sky.
- **Motion**: `--params 'speed=20' --motion --wait 2000,6000,10000` (or `speed=1`): clouds must
  drift without smearing, ghosting or shimmer; exposure must not pump. Scrubbing (scroll, arrow keys)
  resets the TAA history by design; the clouds then show the 2 × 2 march filled bilinearly.
- **Temporal stability**: stills (`speed=0`, reduced motion) hide flicker. Burst the real experience
  on both builds and compare the flicker maps:
  `node scripts/shots.mjs --base … --hours 13,18.3,23 --motion --params 'speed=1' --burst 16 --wait 7000 --out .context/shots/burst-after`
  then `sheet.mjs --before … --after … --match flicker --diff 1`. Printed means of ≈ 0.1–0.2
  (8-bit levels, grain excluded) are a steady sky; structure in the map (lanes, contour lines
  across heaps, combing) that the baseline lacks is a regression. Golden hour (17.9, 18.3) is
  where the light shafts show.
- **Frame time**: `node scripts/frametime.mjs --url 'http://localhost:3417/?hour=18.8&speed=0&mood=1'`
  prints median/p90 GPU ms per pass (timestamp queries injected from outside the engine). Budget
  ≲ 8 ms at 1440×900 on the M1 Pro (about 4.5 ms today: cloud layer ≈ 1.3, scene 1.0, post 0.7,
  exposure 0.7). GPU clocks vary, and a lighter frame runs at a lower clock (every pass reads
  slower): measure before and after back to back, compare against a pass whose work did not
  change (post), and check a cloudy mood too (`mood=4`, `softOvercast`, has the most cover).
  Apple GPUs run compute and render passes side by side, so per-pass figures overlap (one can
  even read negative) and only the `frame` total is trustworthy. To time one pass, encode it a few
  times over in a throwaway change and compare frame totals: the extra load also holds the clock
  steady.

## Failure modes checklist

- Stale server: the change "did nothing" (or the diff is pure grain) → rebuild and restart, check
  the port (under Lucet, `run_stop web` and `run_start web` again).
- Captured too early: TAA (≈ 10 frames) and exposure (adapts at 1.5/s) need ~6 s; a half-open
  radial mask means the page was starved or the wait too short.
- NaN / Inf: black or oddly coloured pixels, black blocks that spread through the TAA history, a
  whole black frame (exposure buffer poisoned). Check `max()`/`sqrt`/`pow` of negatives and divisions.
- Banding in gradients (twilight sky, near the sun, dark night sky): check at 1:1; the dither
  should hide it. Don't trust banding seen only in a large downsampled sheet.
- Shimmer / popping: cloud edges or cirrus fibres flicker between frames, or light shafts jump;
  measure with `--burst` (above), which catches what two screenshots seconds apart cannot.
- Exposure pumping: brightness breathing as clouds drift; watch a `speed=20` sequence.
- Ghosting / smearing behind moving clouds; stars or the sun smeared (they must never be
  accumulated).
- Console errors are echoed by the scripts (`[error] …`): WGSL compile errors, validation
  errors, a missing WebGPU adapter (retry `--headed`). A still CSS gradient instead of the sky
  means the engine fell back.
- Mood leakage: a change meant for one mood or hour altering the others (check every diff row).
