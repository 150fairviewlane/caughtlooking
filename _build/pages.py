# Builds the static info pages (how-to-play, faq, about, privacy). Run: python3 _build/pages.py
import json, html, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://caughtlookinggame.com'
V = '20261208e'
UPDATED = '2026-12-08'
CONTACT = 'hello@caughtlookinggame.com'

def page(slug, title, desc, body, jsonld):
    ld = '\n'.join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>' for j in jsonld)
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="#2a1307" />
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(desc)}" />
  <link rel="canonical" href="{SITE}/{slug}" />
  <meta property="og:site_name" content="Caught Looking" />
  <meta property="og:title" content="{html.escape(title)}" />
  <meta property="og:description" content="{html.escape(desc)}" />
  <meta property="og:url" content="{SITE}/{slug}" />
  <meta property="og:type" content="article" />
  <meta property="og:image" content="{SITE}/assets/og-image.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="{SITE}/assets/og-image.jpg" />
  <link rel="icon" type="image/png" href="assets/favicon.png" />
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource/bungee@5/index.css" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5/index.css" />
  <link rel="stylesheet" href="pages.css?v={V}" />
  {ld}
</head>
<body>
  <header class="top">
    <a class="brand" href="./"><img src="assets/logo.png" alt="Caught Looking logo" width="64" height="68" /><span>Caught Looking</span></a>
    <a class="play" href="./">Play today’s inning ▶</a>
  </header>
  <main class="doc">
{body}
  </main>
  <footer class="foot">
    <nav aria-label="Site"><a href="./">Play</a><a href="how-to-play.html">How to play</a><a href="faq.html">FAQ</a><a href="about.html">About</a><a href="privacy.html">Privacy</a></nav>
    <p>Caught Looking is an independent game. It is not affiliated with, endorsed by, or licensed by Major League Baseball, any team, league or players’ association.</p>
    <p>Updated {UPDATED}</p>
  </footer>
</body>
</html>
'''

GAME = {
  "@context": "https://schema.org", "@type": ["VideoGame", "WebApplication"],
  "name": "Caught Looking", "url": SITE + "/",
  "description": "A free daily umpire game. Call balls and strikes on one half-inning a day, scored on accuracy and speed.",
  "applicationCategory": "GameApplication", "genre": ["Sports", "Baseball", "Daily puzzle"],
  "gamePlatform": "Web browser", "operatingSystem": "Any (web browser)", "playMode": "SinglePlayer",
  "isAccessibleForFree": True, "inLanguage": "en",
  "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
  "image": SITE + "/assets/og-image.jpg",
}
def crumbs(name, slug):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Caught Looking", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": name, "item": f"{SITE}/{slug}"}]}

# ---------------- How to play ----------------
howto = '''    <h1>How to play Caught Looking</h1>
    <p class="lede">You’re the home-plate umpire for one half-inning a day. Every pitch is taken, so every pitch is yours to call: <b>ball</b> or <b>strike</b>. Get it right, and get it fast.</p>

    <h2>The basics</h2>
    <ol class="steps">
      <li><b>Watch the pitch.</b> The pitcher delivers from the mound and the ball comes to the catcher. The batter never swings.</li>
      <li><b>Make the call.</b> As soon as the ball reaches the plate, tap <b>Ball</b> or <b>Strike</b>. On a keyboard, use ← or B for ball and → or S for strike.</li>
      <li><b>See how you did.</b> After each call you’ll see where the ball crossed the zone, how far it was from the edge, and how fast you were. Tap <b>Next pitch</b> when you’re ready. There’s no rush between pitches.</li>
      <li><b>Finish the inning.</b> Three strikeouts end it. Walks put runners on and can even score runs, but only strikeouts end the inning. Most innings are 12 to 24 pitches.</li>
    </ol>

    <h2>The strike zone</h2>
    <p>The zone sits over the 17-inch plate and runs from <b>27% to 53.5% of each batter’s height</b>, so a taller hitter has a taller zone. A pitch is a strike if <b>any part of the ball</b> touches the zone, just like the real rule. Call where the ball <b>crosses the plate</b>, not where the catcher catches it.</p>

    <h2>Scoring</h2>
    <p>Each pitch is worth up to 10 points, and your inning is scored out of 100.</p>
    <table>
      <thead><tr><th>Part</th><th>Points</th><th>How it works</th></tr></thead>
      <tbody>
        <tr><td>Right call</td><td>6</td><td>Miss the call or run out of time and the pitch is worth 0.</td></tr>
        <tr><td>Speed</td><td>up to 2.5</td><td>Full points for calls within about 0.35 seconds of the ball crossing, fading to none at 1.5 seconds. You have 2.5 seconds before it counts as no call.</td></tr>
        <tr><td>Toughness</td><td>up to 1.5</td><td>Pitches on the edge are worth more. Within half an inch of the edge earns the full bonus.</td></tr>
      </tbody>
    </table>
    <p>Your result grid uses colors: <span class="sq g"></span> right and quick (under 0.8 seconds, which is par), <span class="sq y"></span> right but slow, <span class="sq r"></span> wrong, <span class="sq k"></span> no call.</p>

    <h2>Ranks</h2>
    <ul class="ranks">
      <li><b>Super Ump</b> 98+</li><li><b>The Show</b> 93+</li><li><b>Triple-A</b> 85+</li><li><b>Double-A</b> 75+</li>
      <li><b>College</b> 62+</li><li><b>High School</b> 48+</li><li><b>Little League</b> 30+</li><li><b>Sandlot</b> below 30</li>
    </ul>

    <h2>Optional settings</h2>
    <p>Open <b>Settings</b> from the start screen, or tap the pause button during an inning.</p>
    <ul>
      <li><b>Zone guide</b> draws a faint outline of the strike zone while you play. It’s great for learning, and your share card notes that it was on.</li>
      <li><b>Pitch framing</b> is an extra challenge. The catcher sometimes pulls a close ball back toward the zone to sell it as a strike, or clumsily drags a close strike out of it. He also sticks some strikes and lets some balls drift, so the direction of the mitt gives nothing away. Trust the flight of the ball, not the mitt. The replay shows where he moved it. You can only switch framing between innings.</li>
      <li><b>Sound</b> turns the crowd, the mitt pop and the umpire’s strike-three calls on or off.</li>
    </ul>

    <h2>Pausing</h2>
    <p>Tap the pause button at the top of the screen. If the ball is already on its way, the game finishes that pitch and pauses right after your call, so nobody can freeze a pitch mid-flight. If you leave the page, your daily progress is saved and you can pick up where you left off.</p>

    <h2>Tips for better calls</h2>
    <ul>
      <li><b>Low pitches are the hardest.</b> Watch the catcher: he drops his body and turns his mitt fingers-down for low pitches.</li>
      <li><b>Use the slow-motion replay</b> (or press R) to see exactly where a pitch crossed.</li>
      <li><b>Breaking balls move late.</b> Sliders and curveballs can start outside the zone and break in, or the other way around. Judge the end of the flight.</li>
      <li><b>Warm up first.</b> The practice inning gives you random pitches that don’t count, as many times as you like.</li>
    </ul>

    <h2>The daily inning</h2>
    <p>A new inning goes live every day at <b>midnight Eastern time</b>. Everyone gets the same pitches that day, so you can compare scores with friends, share your result card, and see how you rank on the daily leaderboard. Play on consecutive days to build a streak.</p>
    <p class="cta"><a class="play big" href="./">Call today’s inning ▶</a></p>
'''
howto_ld = [{"@context": "https://schema.org", "@type": "HowTo", "name": "How to play Caught Looking",
  "description": "Call balls and strikes on a daily half-inning as the home-plate umpire.",
  "step": [
    {"@type": "HowToStep", "name": "Watch the pitch", "text": "The pitcher delivers and the ball comes to the catcher. The batter never swings."},
    {"@type": "HowToStep", "name": "Make the call", "text": "As soon as the ball reaches the plate, tap Ball or Strike. Faster correct calls score more."},
    {"@type": "HowToStep", "name": "Review the pitch", "text": "See where the ball crossed the zone, its distance from the edge and your reaction time, then tap Next pitch."},
    {"@type": "HowToStep", "name": "Finish the inning", "text": "Three strikeouts end the inning. Your score out of 100 and your rank appear at the end."}]},
  crumbs("How to play", "how-to-play.html"), GAME]

# ---------------- FAQ ----------------
faqs = [
 ("What is Caught Looking?", "Caught Looking is a free daily baseball umpire game you play in your web browser. You call balls and strikes on one half-inning a day and are scored on how accurate and how fast your calls are. It works like Wordle: a new inning every day, the same for everyone."),
 ("Is it free?", "Yes. Caught Looking is free to play, with no download and no account needed."),
 ("When does a new inning come out?", "Every day at midnight Eastern time (ET). A countdown on the results screen shows when the next one is live."),
 ("Does everyone get the same pitches?", "Yes. Everyone gets the same pitchers, batters, pitch types, speeds and locations that day, so scores can be compared fairly."),
 ("Why doesn’t the batter ever swing?", "Every pitch is taken on purpose, so every pitch is a called ball or strike and every pitch is your call. The name comes from the baseball term for a called third strike: the batter was caught looking."),
 ("How is the strike zone defined?", "The zone is the width of the 17-inch plate and runs from 27% to 53.5% of the batter’s height, so it changes with each hitter. A pitch is a strike if any part of the ball touches the zone."),
 ("How is my score calculated?", "Each pitch is worth up to 10 points: 6 for the right call, up to 2.5 for speed, and up to 1.5 for tough pitches near the edge of the zone. The inning is scored out of 100."),
 ("What do the ranks mean?", "Your score earns a rank: Sandlot, Little League (30+), High School (48+), College (62+), Double-A (75+), Triple-A (85+), The Show (93+) and Super Ump (98+)."),
 ("Can I pause the game?", "Yes. Tap the pause button at the top of the screen. If a pitch is already in flight, the game pauses right after you call it. Your daily progress is saved if you leave the page."),
 ("Where are the settings?", "Tap Settings on the start screen, or the pause button during an inning. You can turn sound, the zone guide and pitch framing on or off there."),
 ("What is pitch framing?", "An optional challenge. The catcher sometimes moves his mitt after the catch to make a close ball look like a strike, or drags a close strike out of the zone. Good umpires call where the ball crossed the plate, not where it was caught."),
 ("What is the zone guide?", "An optional faint outline of the strike zone shown while you play. It’s for learning, and your share card notes when it was on."),
 ("Can I play more than one inning a day?", "The daily inning counts once. After that, you can play unlimited practice innings with random pitches."),
 ("Is there a leaderboard?", "Yes. After you finish the daily inning you’ll see what percent of players you beat, and you can add a name to the daily and weekly leaderboards. You can also sign in with X to show your handle."),
 ("Can I get a daily reminder?", "Yes. On the results screen, tap Remind me every day to add a daily calendar reminder."),
 ("What devices does it work on?", "Any modern browser on a phone, tablet or computer. It’s built for touch screens like iPhone and iPad, and it also works with a keyboard."),
 ("Is the stadium a real ballpark?", "The first park is an original design inspired by the general layout of a big-league park in Atlanta. Other cities’ parks are planned. The game uses no real team names, logos or trademarks."),
 ("Is Caught Looking affiliated with MLB?", "No. Caught Looking is an independent game and isn’t affiliated with or endorsed by Major League Baseball, any team or the players’ association. All players in the game are fictional."),
]
faq_body = '    <h1>Caught Looking FAQ</h1>\n    <p class="lede">Answers to common questions about the daily umpire game.</p>\n' + '\n'.join(
    f'    <section class="qa"><h2>{html.escape(q)}</h2><p>{html.escape(a)}</p></section>' for q, a in faqs) + '\n    <p class="cta"><a class="play big" href="./">Play today’s inning ▶</a></p>\n'
faq_ld = [{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
    {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faqs]},
    crumbs("FAQ", "faq.html")]

# ---------------- About ----------------
about = f'''    <h1>About Caught Looking</h1>
    <p class="lede">Caught Looking is a daily baseball game that puts you behind the plate as the umpire. One half-inning a day, every pitch taken, every call yours.</p>

    <h2>Why an umpire game?</h2>
    <p>Everyone watching a game has an opinion on balls and strikes. Caught Looking lets you find out how good your eye really is. You get the umpire’s view from behind the catcher, real pitch movement (four-seamers, sinkers, cutters, sliders, sweepers, curveballs, changeups and splitters), and a strike zone that’s measured exactly. Then you get an honest scorecard.</p>

    <h2>How it works</h2>
    <ul>
      <li><b>One inning a day.</b> A new half-inning unlocks at midnight Eastern time, the same for every player.</li>
      <li><b>No swings.</b> Every pitch is a called ball or strike. Three strikeouts end the inning.</li>
      <li><b>Accuracy and speed.</b> You score up to 10 points a pitch for the right call, a quick call and tough pitches on the edge.</li>
      <li><b>Share and compare.</b> Share a result card with your score and rank, see where you rank on the daily leaderboard, and keep your streak going.</li>
    </ul>
    <p>New to the game? Start with <a href="how-to-play.html">how to play</a> or the <a href="faq.html">FAQ</a>.</p>

    <h2>Built in the browser</h2>
    <p>Caught Looking runs entirely in your web browser with real-time 3D graphics (three.js and WebGL). There’s nothing to install, and it works on phones, tablets and computers. Every pitch is simulated with real flight physics, including gravity, movement, speed and release point. The ballpark, players and sounds were made for the game or come from free, openly licensed sources.</p>

    <h2>Fair by design</h2>
    <p>The daily pitches come from the date, so everyone gets an identical inning. The zone is exact: a pitch that clips the edge by a fraction of an inch is a strike, and every call shows you how close it was. Pausing never lets you freeze a pitch in flight.</p>

    <h2>Who makes it</h2>
    <p>Caught Looking is an independent game made in Georgia, USA, by a lifelong baseball fan. It isn’t affiliated with Major League Baseball, any team or league, or the players’ association. All pitchers and batters are fictional, and the ballparks are original designs with no real logos or trademarks.</p>

    <h2>Contact</h2>
    <p>Questions, ideas or a bug to report? Email <a href="mailto:{CONTACT}">{CONTACT}</a>. Several features started as player suggestions, including pitch framing.</p>
    <p class="cta"><a class="play big" href="./">Play today’s inning ▶</a></p>
'''
about_ld = [{"@context": "https://schema.org", "@type": "AboutPage", "name": "About Caught Looking", "url": SITE + "/about.html", "about": GAME},
            crumbs("About", "about.html")]

# ---------------- Privacy ----------------
privacy = f'''    <h1>Privacy</h1>
    <p class="lede">Short version: Caught Looking has no ads and no tracking. Most of what it remembers stays in your browser. The leaderboard stores your scores and the name you choose, and nothing else unless you sign in or ask for reminders.</p>

    <h2>Stored in your browser</h2>
    <p>The game uses your browser’s local storage to remember your daily results, your streak, your settings (sound, zone guide, pitch framing) and a random ID for your device. That ID isn’t tied to your name or any account. Clearing your browser data removes all of it.</p>

    <h2>The leaderboard</h2>
    <p>When you finish the daily inning, the game sends your score, number of correct calls, average reaction time, a summary of your pitch-by-pitch results, whether the zone guide was on, and your random device ID to our leaderboard database, so it can tell you how you rank. If you add a name (and optionally an X handle), it’s shown on the public leaderboard.</p>

    <h2>Sign in with X (optional)</h2>
    <p>If you choose to sign in with X, we receive your X username and basic public profile from X so we can show your handle on the leaderboard. We don’t post to X or read your messages, and we never ask for your X password.</p>

    <h2>Email reminders (optional)</h2>
    <p>If you sign up for daily email reminders, we store your email address only to send them. Every email has an unsubscribe link. Calendar reminders are downloaded to your own calendar, and we don’t see them.</p>

    <h2>Services we use</h2>
    <ul>
      <li><b>Supabase</b> hosts the leaderboard database and the optional sign-in.</li>
      <li><b>jsDelivr</b> delivers the game’s fonts and 3D library. Like any website host, these services may log your IP address and browser type to deliver files.</li>
      <li><b>Hosting provider</b>: the site itself is served by our web host, which keeps standard server logs.</li>
    </ul>
    <p>We don’t sell your information, and we don’t use advertising or analytics trackers.</p>

    <h2>Kids</h2>
    <p>Caught Looking is a general-audience game. We don’t knowingly collect personal information from children under 13. Playing doesn’t require a name or an account.</p>

    <h2>Removing your data</h2>
    <p>To have your leaderboard name, scores or email removed, email <a href="mailto:{CONTACT}">{CONTACT}</a>. Include your leaderboard name so we can find it.</p>

    <h2>Changes</h2>
    <p>If this policy changes, the date at the bottom of this page will change too.</p>
'''
privacy_ld = [crumbs("Privacy", "privacy.html")]

pages = [
  ("how-to-play.html", "How to Play Caught Looking: Rules, Strike Zone, Scoring & Tips",
   "Learn how to play Caught Looking, the daily baseball umpire game: call balls and strikes, how the strike zone and scoring work, ranks, pitch framing and tips for calling low pitches.", howto, howto_ld),
  ("faq.html", "Caught Looking FAQ: The Daily Umpire Game",
   "Answers about Caught Looking, the free daily umpire game: when new innings come out, how scoring and the strike zone work, settings, pausing, the leaderboard and more.", faq_body, faq_ld),
  ("about.html", "About Caught Looking: A Free Daily Baseball Umpire Game",
   "Caught Looking puts you behind the plate as the umpire. One half-inning a day, the same pitches for everyone, scored on accuracy and speed. Free in your browser.", about, about_ld),
  ("privacy.html", "Privacy | Caught Looking",
   "How Caught Looking handles your data: no ads, no trackers, results kept in your browser, and an optional leaderboard, sign-in and email reminders.", privacy, privacy_ld),
]
for slug, title, desc, body, ld in pages:
    open(os.path.join(ROOT, slug), 'w').write(page(slug, title, desc, body, ld))

# robots, sitemap, llms.txt
open(os.path.join(ROOT, 'robots.txt'), 'w').write(f'''# Caught Looking welcomes search engines and AI assistants.
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

Sitemap: {SITE}/sitemap.xml
''')
urls = [('', '1.0', 'daily'), ('how-to-play.html', '0.8', 'monthly'), ('faq.html', '0.8', 'monthly'), ('about.html', '0.6', 'monthly'), ('privacy.html', '0.3', 'yearly')]
open(os.path.join(ROOT, 'sitemap.xml'), 'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(
    f'  <url><loc>{SITE}/{u}</loc><lastmod>{UPDATED}</lastmod><changefreq>{c}</changefreq><priority>{p}</priority></url>\n' for u, p, c in urls) + '</urlset>\n')
open(os.path.join(ROOT, 'llms.txt'), 'w').write(f'''# Caught Looking

> Caught Looking ({SITE}) is a free daily baseball umpire game played in the web browser. The player is the home-plate umpire for one half-inning a day and calls every pitch a ball or a strike (batters never swing). Calls are scored on accuracy, speed and difficulty, out of 100. A new inning is released every day at midnight Eastern time, the same pitches for every player, like Wordle for baseball fans.

Key facts:
- Free, no download, no account required. Works on phones, tablets and computers.
- Three strikeouts end the inning; innings are usually 12 to 24 pitches.
- Strike zone: the width of the 17-inch plate, from 27% to 53.5% of the batter's height. A pitch is a strike if any part of the ball touches the zone.
- Scoring per pitch: 6 points for the right call, up to 2.5 for speed, up to 1.5 for pitches near the edge (10 maximum).
- Ranks: Sandlot, Little League, High School, College, Double-A, Triple-A, The Show, Super Ump (98+).
- Optional settings: zone guide, pitch framing (the catcher tries to steal or lose close calls), sound.
- Features: slow-motion replay, shareable result card, daily leaderboard, streaks, unlimited practice innings, daily reminders.
- Independent game; not affiliated with MLB. All players are fictional and the parks use no real logos or trademarks.

## Pages
- [Play today's inning]({SITE}/): the game
- [How to play]({SITE}/how-to-play.html): rules, strike zone, scoring, ranks, settings and tips
- [FAQ]({SITE}/faq.html): common questions
- [About]({SITE}/about.html): what the game is and who makes it
- [Privacy]({SITE}/privacy.html): what data the game stores
''')
print('ok')
