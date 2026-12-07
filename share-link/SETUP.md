# Turning on tappable share links (one time, about 10 minutes, free)

When this is on, SHARE sends a link instead of a loose picture. In iMessage, X and most apps the link shows up as your score card picture, and tapping it opens CaughtLookingGame.com.

It runs on **Cloudflare Workers**, free for this (up to about 1,000 shares a day; past that, SHARE quietly falls back to sending just the picture). Cloudflare pulls the code straight from GitHub, so there's **no code to copy or paste**. Works on an iPad in Safari.

If your login shows two Cloudflare accounts, either one is fine. Just do every step in the same one.

## 1. Open the Worker
1. Go to **dash.cloudflare.com** and sign in.
2. In the menu (☰ on a narrow screen) open **Compute → Workers & Pages**.
3. Tap your **caughtlooking-share** Worker (the Hello World one).
   - Don't have it? Tap **Create** → **Import a repository** instead, then jump to step 2.3 below. Name it `caughtlooking-share`.

## 2. Connect it to GitHub
1. Open the Worker's **Settings** tab and find **Build** (it may say **Git repository → Connect**).
2. Tap **Connect**, pick **GitHub**, and approve access when GitHub asks (let it see the `caughtlooking` repository).
3. Fill in:
   - Repository: **150fairviewlane/caughtlooking**
   - Branch: **main**
   - **Root directory** / **Path**: `share-link`  ← the important one (it may be under "Advanced settings")
   - Build command: leave empty
   - Deploy command: `npx wrangler deploy` (usually already filled in)
4. Tap **Connect** / **Save and Deploy**.

## 3. Wait for the first deploy
1. Open the **Deployments** tab (or **Builds**). In a minute or two the build should show **Success**.
2. That first deploy also creates the card storage box by itself. If you made a `caughtlooking-cards` storage box earlier, it's not used, and you can leave it or delete it.

## 4. Send Claude the Worker's address
On the Worker's page find the address like `https://caughtlooking-share.yourname.workers.dev` (under **Domains & Routes** or at the top). Copy it and paste it into the Claude thread. It's safe to share. Claude puts it in `src/config.js`, and then SHARE starts sending links.

If the build says **Failed**, take a screenshot of the build log and paste it into the thread.
