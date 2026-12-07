# Caught Looking

https://caughtlookinggame.com

A daily umpire game: call balls and strikes on today's half-inning. No swings — every pitch is taken. Three strikeouts end the inning. Same pitches for everyone each day (Eastern time).

## Run
It's a static site (no build step). Serve the folder, e.g. `npx serve .` or `python3 -m http.server`, and open `index.html`. Three.js loads from jsDelivr via the import map in `index.html`.

## Files
- `src/daily.js` – seeded daily inning generator, strike zone math, count/bases bookkeeping
- `src/scoring.js` – per-pitch points, ranks, share line
- `src/main.js` – game flow, HUD, results, local streaks (localStorage)
- `src/audio.js` – synthesized mitt pop, crowd, chimes
- `src/scene/park.js` – Atlanta-style ballpark (dimensions, brick, canopy, crowd, skyline)
- `src/scene/players.js` – stylized pitcher, batter, catcher, fielders
- `src/scene/stage.js` – renderer, sky/lighting, camera (ump POV), pitch flight, zone replay

## Releasing updates
Browsers cache the game's files. When you ship changes, bump the `?v=` version string
everywhere it appears (index.html and the `import` lines in `src/`) so players get the new files.
