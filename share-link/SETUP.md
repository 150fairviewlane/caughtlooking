# Turning on tappable share links (one time, about 10 minutes, free)

When this is on, SHARE sends a link instead of a loose picture. In iMessage, X and most apps the link shows up as your score card picture, and tapping it opens CaughtLookingGame.com.

It runs on **Cloudflare Workers**, which is free for this (up to about 1,000 shares a day; past that, SHARE quietly falls back to sending just the picture). No credit card needed. Everything below works on an iPad in Safari.

## 1. Make a free Cloudflare account
1. Go to **dash.cloudflare.com/sign-up** and sign up (email + password).
2. Confirm your email.

## 2. Make a storage box for the cards
1. In the left menu open **Storage & databases → Workers KV** (on a narrow screen, tap the ☰ menu first).
2. Tap **Create instance** (or **Create a namespace**).
3. Name it `caughtlooking-cards` and tap **Create**.

## 3. Create the Worker
1. In the left menu open **Compute → Workers & Pages**.
2. Tap **Create** → **Start with Hello World!** (or **Create Worker**).
3. Name it `caughtlooking-share` and tap **Deploy**.
4. Tap **Edit code**.
5. Open `share-link/worker.js` in the GitHub repo, tap **Raw**, select all, copy.
6. In the Cloudflare editor, select all the sample code, paste over it, and tap **Deploy**.

## 4. Connect the storage box to the Worker
1. Go back to the Worker's page and open **Bindings** (or **Settings → Bindings**).
2. Tap **Add binding** → **KV namespace**.
3. Variable name: `CARDS` (all capitals). Namespace: `caughtlooking-cards`.
4. Tap **Add binding** / **Deploy**.

## 5. Send Claude the Worker's address
On the Worker's page you'll see an address like `https://caughtlooking-share.yourname.workers.dev`. Copy it and paste it into the Claude thread. It's safe to share. Claude will put it in `src/config.js`, and then SHARE starts sending links.
