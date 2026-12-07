# Turning on daily email reminders (one time, about 20 minutes, free)

Players type their email on the results screen and get one "confirm" email. After they tap it, they get one short email each morning at **9 AM Eastern** saying the new inning is up. It's skipped on days they've already played, and every email has a one-tap unsubscribe link.

The emails are sent by **Resend**. The free plan covers **100 emails a day** (3,000 a month), and it needs no credit card. The game holds new sign-ups once about 85 people are signed up, so it stays inside the free limit. (Past that, Resend Pro is $20 a month for 50,000 emails.)

The calendar reminder already works without any of this.

Everything below works on an iPad in Safari.

## 1. Make a free Resend account
1. Go to **resend.com** and tap **Get Started**.
2. Sign up with **Continue with GitHub** (no new password) or with email.

## 2. Prove you own caughtlookinggame.com
Email providers only deliver mail "from" a domain whose owner has added a few settings (DNS records) for it.
1. In Resend, open **Domains** → **Add Domain**.
2. Type `caughtlookinggame.com`. Region: **North Virginia (us-east-1)**. Tap **Add**.
3. Resend shows 3 or 4 records (types **MX** and **TXT**, with a Name and a Value each).
   - If your domain's settings are at **Cloudflare**, Resend shows a **Sign in to Cloudflare / Auto configure** button. Tap it and approve, and you're done with this step.
   - Otherwise, open where you bought the domain (GoDaddy, Namecheap, Squarespace, Google…), find **DNS** or **DNS records**, and add each record exactly as Resend shows it (copy the Name and Value with the copy buttons). Tell Claude which company it is and Claude will give you the exact taps.
   - **Namecheap:** see the Namecheap steps just below.
4. Back in Resend, tap **Verify DNS Records**. It can take a few minutes (rarely a few hours) to turn green **Verified**.

### Namecheap steps (for step 2)
Keep the Resend page open in one Safari tab and Namecheap in another.
1. Go to **namecheap.com**, sign in, tap the ☰ menu → **Domain List**.
2. Next to `caughtlookinggame.com`, tap **Manage**, then the **Advanced DNS** tab.
3. **TXT records** (Resend shows two: one for SPF, one named `resend._domainkey`). For each:
   - Under **Host Records**, tap **Add New Record** → **TXT Record**.
   - **Host:** copy Resend's Name *without* `.caughtlookinggame.com` on the end (Namecheap adds that itself). So it's `send` or `resend._domainkey`.
   - **Value:** paste Resend's Value. **TTL:** Automatic.
   - Tap the green ✓ to save.
4. **MX record:** scroll down to **Mail Settings** and pick **Custom MX** from the dropdown. Tap **Add New Record**:
   - **Host:** `send`. **Mail server / Value:** paste Resend's MX value (looks like `feedback-smtp.us-east-1.amazonses.com`). **Priority:** `10`. **TTL:** Automatic.
   - Tap the green ✓.
   - (This MX only covers the `send.` part of the domain, so it doesn't change anything else. If you use Namecheap's free *email forwarding*, tell Claude before switching to Custom MX.)
5. If Resend lists a **DMARC** record (Name `_dmarc`), add it the same way as a TXT record with Host `_dmarc`. It's optional but helps emails land in the inbox.
6. Go back to Resend and continue with the next line below.

## 3. Make a sending key
1. In Resend open **API Keys** → **Create API Key**.
2. Name: `caughtlooking-reminders`. Permission: **Sending access**. Domain: `caughtlookinggame.com`. Tap **Add**.
3. Copy the key (starts with `re_`). Resend shows it only once. **Don't paste it into the Claude chat**; it goes into Supabase in the next step.

## 4. Put the key into Supabase (in its locked "Vault")
1. Open your Supabase project.
2. In the left menu open **Integrations** → **Vault** (on some screens it's **Project Settings → Vault**). If it asks to enable Vault, tap **Enable**.
3. Tap **Add new secret**.
   - Name: `resend_api_key` (exactly this, all lowercase)
   - Secret / Value: paste the `re_…` key
4. Tap **Save**.

*If you can't find Vault:* open **SQL Editor → New query**, paste the line below, replace `PASTE_KEY_HERE` with your key (keep the quote marks), and tap **Run**. Then delete the query text.
```
select vault.create_secret('PASTE_KEY_HERE', 'resend_api_key');
```

## 5. Update the database (one paste)
1. Supabase → **SQL Editor** → **New query**.
2. Open `supabase/setup.sql` in the GitHub repo, tap **Raw**, select all, copy, paste it in, and tap **Run**. (If it warns about "destructive operations", tap **Run this query**.) Scores and names are kept.
3. You should see **Success**. This also turns on two built-in Supabase add-ons the reminders need (**pg_cron**, which runs a check every hour, and **pg_net**, which lets the database talk to Resend).
   *If you get an error that mentions pg_cron or pg_net:* left menu **Database → Extensions**, search `pg_cron`, switch it on, do the same for `pg_net`, then run setup.sql again.

## 6. Tell Claude "reminders are set up"
Claude switches the email box on in the game. Then try it yourself: finish an inning, tap **Remind me every day**, enter your email, and tap the link in the confirm email.

## Good to know
- **Who's signed up:** Supabase → **Table Editor** → `reminders` (status `on` = getting emails, `pending` = hasn't tapped confirm yet, `off` = unsubscribed).
- **What was sent:** Table Editor → `reminder_log` (one `daily` row per day, with how many went out).
- **Change the send time, or pause:** Table Editor → `reminder_settings`. `send_hour_et` is the hour in Eastern time (9 = 9 AM, 18 = 6 PM). Set `paused` to true to stop all reminder emails.
- **Links in the emails** go to `site_url` in `reminder_settings` (`https://caughtlookinggame.com`). If the domain isn't connected to the game yet, put the game's Replit address there for now.
- **Resend's dashboard** (Emails / Logs) shows every email and whether it was delivered.
