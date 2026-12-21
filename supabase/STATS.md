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
