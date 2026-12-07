# Turning on the leaderboard (one time, about 10 minutes, free)

The leaderboard stores scores in **Supabase**, a free online database. The free plan needs no credit card.
Everything below works on an iPad in Safari.

## 1. Make a free Supabase account
1. Go to **supabase.com** and tap **Start your project**.
2. Choose **Continue with GitHub** (you already have GitHub, so there's no new password).
3. If it asks you to create an organization, give it any name (e.g. "Caught Looking") and pick the **Free** plan.

## 2. Create the project
1. Tap **New project**.
2. Name: `caughtlooking`.
3. Database password: tap **Generate a password**. You won't need it for the game, but save it in your notes just in case.
4. Region: **East US (North Virginia)**.
5. Tap **Create new project** and wait a minute or two until it says it's ready.

## 3. Create the leaderboard tables
1. In the left menu, open **SQL Editor** (the icon that looks like a terminal `>_`).
2. Tap **New query** (or the **+**).
3. Open `supabase/setup.sql` from the GitHub repo, tap **Raw**, select all the text, and copy it.
4. Paste it into the SQL Editor and tap **Run**.
5. If Supabase warns that the query has "destructive operations", tap **Run this query**. That warning is about the lines that lock the tables so only the game's functions can use them.
6. You should see **Success. No rows returned**.

## 4. Send Claude two values
1. Tap the **Connect** button at the top of the project page (or go to **Project Settings → API Keys**).
2. Copy the **Project URL** (looks like `https://abcdefgh.supabase.co`).
3. Copy the **Publishable key** (starts with `sb_publishable_`).
4. Paste both into the Claude thread. They are safe to share: the publishable key is meant to be public and can only call the leaderboard functions. **Never** share the *secret* key or the database password.

Claude puts them into `src/config.js` and pushes. Pull in Replit, and the leaderboard turns on.

## Good to know
- **Pausing:** free projects go to sleep after 7 days with no plays. A daily game keeps it awake. If it ever does pause, log in to Supabase and tap **Restore**.
- **Removing a bad name:** Supabase → **Table Editor** → `players` → tick the row → **Delete**. The player keeps their score but drops off the named list.
- **Seeing scores:** Table Editor → `scores`. One row per device per day.
- **Updating later:** if Claude changes `setup.sql`, just paste and run it again. Saved scores and names are kept.
