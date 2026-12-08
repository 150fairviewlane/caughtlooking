# Caught Looking

https://caughtlookinggame.com

A daily umpire game: call balls and strikes on today's half-inning. No swings — every pitch is taken. Three strikeouts end the inning. Same pitches for everyone each day (Eastern time).

## Run
It's a static site (no build step). Serve the folder, e.g. `npx serve .` or `python3 -m http.server`, and open `index.html`. Three.js loads from jsDelivr via the import map in `index.html`.

## Files
- `src/daily.js` – seeded daily inning generator, strike zone math, count/bases bookkeeping
- `src/scoring.js` – per-pitch points, ranks, share line
- `src/main.js` – game flow, HUD, results, local streaks (localStorage), leaderboard UI
- `src/board.js` – leaderboard calls (save score, percentile, claim name, boards)
- `src/config.js` – leaderboard connection (Supabase URL + publishable key; empty = leaderboard off)
- `supabase/setup.sql` – database tables and functions (paste into Supabase SQL Editor); `supabase/SETUP.md` – step-by-step setup
- `supabase/REMINDERS.md` – turning on daily email reminders (Resend + Supabase cron); `assets/calendar/*.ics` – daily calendar reminders
- `src/audio.js` – synthesized mitt pop, crowd, chimes
- `src/scene/park.js` – shared ballpark builder (field, real grass/clay/brick textures, walls, stands, crowd, skyline)
- `src/scene/parks/` – one file per ballpark (`atlanta.js` = the current park) plus `index.js`, the list of parks.
  To add a park: copy `atlanta.js`, change the wall angles/distances/heights, colours and its own structures, and list it
  in `parks/index.js`. Any park can be previewed with `?park=<id>` in the URL.
- `src/scene/players.js` – pitcher, batter, catcher, fielders and their motions (a simple jointed rig)
- `src/scene/athlete.js` – the real rigged body (`assets/models/athlete.glb`) that follows the rig, with painted-on uniforms
- `src/scene/look.js` – photo sky, soft bloom and colour grade; drops the extras automatically on slow devices (`?lite=1` forces off)
- `src/scene/stage.js` – renderer, lighting, camera (ump POV), pitch flight, zone replay
- `CREDITS.md` – where every downloaded 3D asset came from and its license (all CC0)

## Releasing updates
Browsers cache the game's files. When you ship changes, bump the `?v=` version string
everywhere it appears (index.html and the `import` lines in `src/`) so players get the new files.
