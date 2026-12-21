# Turning on Pitch Stats (one time, about 5 minutes)

Pitch Stats is a private page that shows which pitches fans call right and wrong most often, and turns any pitch
into a share graphic like "81% of 3,412 fans called it a BALL. It was a strike."

It uses the results the game already saves, so stats are there for every day since the leaderboard went live.
Only totals are shown: no names, no device ids, no single player's answers.

## 1. Add the stats function
1. Supabase → **SQL Editor** → **New query**.
2. Open `supabase/pitch_stats.sql` on GitHub, tap **Raw**, select all, copy.
3. Paste it into the SQL Editor and tap **Run**. If it warns about "destructive operations", tap **Run this query**.
4. You should see **Success. No rows returned**.

## 2. Set the stats password (only once)
Pick a long password (at least 12 characters; a few random words works well). Keep it in your password manager.

1. SQL Editor → **New query**.
2. Paste this, put your password between the first pair of quotes, and tap **Run**:

```sql
select vault.create_secret('YOUR-LONG-PASSWORD-HERE', 'stats_admin_secret');
```

3. Close that query tab without saving it, so the password isn't left in your saved queries.

To change it later: Supabase → **Project Settings → Vault** (or **Integrations → Vault**) → `stats_admin_secret` → edit.

## 3. Use it
Open **caughtlookinggame.com/stats.html** (it isn't linked from the game and asks search engines not to list it).

- Enter the password. Tick **Remember password on this device** on your own iPad only.
- **One day**: every pitch of that day's inning, most-missed first.
- **Most missed, last 7 days**: the top 25 across the week. "Hide pitches with fewer than" skips pitches with too few calls to mean much.
- **Make graphic**: draws the 1080x1350 image and suggests post text. On iPad, **Share / Save** sends it straight to Photos or X.

## Good to know
- Players who switched on the zone guide are left out by default (the guide shows them the zone). Tick the box to include them.
- "Wrong %" is out of players who made a call. No-calls (time ran out) are shown separately.
- Pitches with fewer than 30 calls get a "small sample" tag: the percentage can swing a lot.
- Ten wrong passwords in an hour lock that connection out for an hour.
- Practice innings are never saved, so they never count.

# Pitch videos

Every row on the stats page also has **Make video**. It opens `clip.html` in a new tab, which rebuilds that pitch
in the 3D park and records a 10-15 second MP4 (1080x1350, the 4:5 shape X shows big in the feed):

1. the pitch at full speed,
2. a 2-second "BALL OR STRIKE?" pause so viewers make their own call,
3. the slow-motion replay with the zone,
4. the answer, plus "75% of 1,722 fans called it a BALL" and the site address.

Tap **Make video** on that page and keep the tab open until it finishes (about a minute on an iPad Pro).
Then **Share / Save** (iPad) or **Download** (Mac), and **Copy text** for a suggested post.

- It's silent: X autoplays videos muted, so the words on screen carry it.
- It needs Safari on iPadOS 16.4+ or a current Chrome/Safari on the Mac. Older browsers record live instead,
  which can stutter; if a clip looks choppy, make it on the MacBook.
- The clip page only needs the day and pitch number, so it never asks for the stats password.

## Fan stats on or off
The **Show fan stats on graphics & videos** box (off by default, remembered on your device) decides whether
posts include "75% of 1,722 fans". With it off, the graphic asks "BALL OR STRIKE?" and the video ends on the
answer and the site, with no percentage or player count. Turn it on once a pitch has 30+ calls: small numbers
show how new the game is, and a percentage from a handful of players can swing a lot.
