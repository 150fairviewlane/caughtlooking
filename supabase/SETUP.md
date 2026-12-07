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

---

# Turning on "Sign in with X" (one time, about 20 minutes)

X charges about 1 cent each time someone signs in (X has no free tier since Feb 2026). People stay signed in, so it is one charge per player per device, not per game.

## A. Update the database
1. Supabase → **SQL Editor** → **New query**.
2. Paste the whole latest `supabase/setup.sql` (GitHub → file → **Raw** → copy) and tap **Run**. It keeps all scores and names.

## B. Create the X app
1. Go to **console.x.com** and sign in with the X account that should own the app (e.g. the game's account).
2. Accept the developer agreement.
3. **Billing → Credits:** add a card and buy the **smallest** credit pack. Turn **auto-recharge off** so it can never charge more than you bought.
4. **New App** (Apps / Projects): name `Caught Looking`, short description "Daily umpire game. Sign-in shows players' @handles on the leaderboard."
5. In the app, open **User authentication settings → Set up**:
   - App permissions: **Read** (turn on **Request email from users** if it's offered).
   - Type of App: **Web App, Automated App or Bot** (the "confidential client" one).
   - Callback URI / Redirect URL: `https://cbiyorwpigommouxkyzr.supabase.co/auth/v1/callback`
   - Website URL: `https://caughtlookinggame.com`
   - Terms of service / Privacy policy (if required): `https://caughtlookinggame.com` for now.
   - **Save**.
6. Open **Keys and tokens** → **OAuth 2.0 Client ID and Client Secret**. Copy the **Client ID**, then tap **Generate/Regenerate** for the **Client Secret** and copy it. Keep these private: they go into Supabase, never into a chat.

## C. Plug them into Supabase
1. Supabase → **Authentication** → **Sign In / Providers** → **X / Twitter (OAuth 2.0)** → turn it **on**.
2. Paste the **Client ID** and **Client Secret** → **Save**.
3. Supabase → **Authentication** → **URL Configuration**:
   - Site URL: `https://caughtlookinggame.com`
   - Redirect URLs → **Add URL** for each:
     `https://caughtlookinggame.com/**`, `https://**.replit.dev/**`, `https://**.replit.app/**`
     (two stars before `.replit`: Replit addresses have several dots, and one star doesn't cover them)
   - **Save**.

Then tell Claude "X is set up", and the sign-in button gets switched on in the game.
