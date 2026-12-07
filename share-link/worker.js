// Caught Looking share links (Cloudflare Worker, free plan). See share-link/SETUP.md.
// Cloudflare deploys it straight from GitHub (wrangler.jsonc in this folder).
// It needs one KV namespace bound as CARDS (created automatically on first deploy).
//
//   POST /card?t=<title>   body = the card preview JPEG   -> { id, url }
//   GET  /s/<id>           page whose link preview is the card; people who tap it go to the game
//   GET  /i/<id>.jpg       the card image
//   anything else          -> the game

const SITE = 'https://caughtlookinggame.com/';
const MAX_BYTES = 400 * 1024;
const KEEP_SECONDS = 60 * 60 * 24 * 90; // cards are kept 90 days
const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?caughtlookinggame\.com$/, /^https:\/\/[a-z0-9.-]+\.(replit\.dev|repl\.co|replit\.app)$/, /^http:\/\/localhost(:\d+)?$/];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cors(origin) {
  const ok = origin && ALLOWED_ORIGINS.some((re) => re.test(origin));
  return ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : null;
}

function newId() {
  const abc = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(b, (x) => abc[x % abc.length]).join('');
}

async function upload(req, env, headers) {
  if (!headers) return new Response('Not allowed', { status: 403 });
  const body = await req.arrayBuffer();
  const u8 = new Uint8Array(body);
  if (body.byteLength < 1000 || body.byteLength > MAX_BYTES || u8[0] !== 0xff || u8[1] !== 0xd8 || u8[2] !== 0xff) {
    return new Response('Bad image', { status: 400, headers });
  }
  const title = (new URL(req.url).searchParams.get('t') || 'My Caught Looking score').slice(0, 90);
  const id = newId();
  await env.CARDS.put(id, body, { expirationTtl: KEEP_SECONDS, metadata: { t: title } });
  const url = `${new URL(req.url).origin}/s/${id}`;
  return Response.json({ id, url }, { headers });
}

async function page(id, env, origin) {
  const { value, metadata } = await env.CARDS.getWithMetadata(id, { type: 'stream' });
  if (!value) return Response.redirect(SITE, 302);
  value.cancel();
  const title = esc((metadata && metadata.t) || 'My Caught Looking score');
  const img = `${origin}/i/${id}.jpg`;
  const desc = "You're the ump. Call balls and strikes on today's half-inning. Can you beat my score?";
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta property="og:site_name" content="Caught Looking">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${img}">
<style>body{margin:0;background:#2a1307;color:#f4efe3;font:16px system-ui,sans-serif;text-align:center;padding:24px}img{max-width:100%;border-radius:12px}a{color:#fdb913;font-weight:700}</style>
</head><body>
<p><img src="${img}" alt="${title}"></p>
<p><a href="${SITE}">Play today's inning at CaughtLookingGame.com</a></p>
<script>location.replace(${JSON.stringify(SITE)})</script>
</body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}

async function image(id, env) {
  const value = await env.CARDS.get(id, { type: 'stream' });
  if (!value) return new Response('Not found', { status: 404 });
  return new Response(value, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin');
    if (url.pathname === '/card') {
      const h = cors(origin);
      if (req.method === 'OPTIONS') return new Response(null, { status: h ? 204 : 403, headers: h || {} });
      if (req.method === 'POST') return upload(req, env, h);
    }
    let m;
    if ((m = url.pathname.match(/^\/s\/([A-Za-z0-9]{6,16})\/?$/))) return page(m[1], env, url.origin);
    if ((m = url.pathname.match(/^\/i\/([A-Za-z0-9]{6,16})\.jpg$/))) return image(m[1], env);
    return Response.redirect(SITE, 302);
  },
};
