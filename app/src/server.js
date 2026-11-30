import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PROJECT_ROOT = path.resolve(ROOT, '..');
const dotenv = {};
if (fs.existsSync(path.join(PROJECT_ROOT, '.env'))) {
  for (const line of fs.readFileSync(path.join(PROJECT_ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) dotenv[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
const env = {...dotenv, ...process.env};
const PORT = Number(env.PORT || 3000);
const config = {
  siteName: env.SITE_NAME || 'MADISON',
  primaryDestination: env.PRIMARY_DESTINATION || 'https://t.me/MadisonSkyPassBot',
  telegramBot: env.TELEGRAM_BOT_URL || env.PRIMARY_DESTINATION || 'https://t.me/MadisonSkyPassBot',
  stateTtl: Number(env.STATE_TTL_SECONDS || 300),
  tokenTtl: Number(env.REDIRECT_TOKEN_TTL_SECONDS || 90),
  sessionSecret: env.SESSION_SECRET || 'dev-session-secret',
  analyticsSecret: env.ANALYTICS_HASH_SECRET || 'dev-analytics-secret',
  redirectSecret: env.REDIRECT_SIGNING_SECRET || 'dev-redirect-secret'
};
try {
  const destination = new URL(config.primaryDestination);
  if (destination.protocol !== 'https:' && env.NODE_ENV === 'production') throw new Error('PRIMARY_DESTINATION must use HTTPS in production');
  if (destination.username || destination.password) throw new Error('PRIMARY_DESTINATION cannot contain credentials');
} catch (error) {
  if (env.NODE_ENV === 'production') throw error;
}
const tokens = new Map();
const states = new Map();
const sessions = new Map();
const events = [];
const MAX_EVENT_BYTES = 4096;
const allowedEvents = new Set(['page_view', 'click']);
const allowedTargets = new Set(['primary', 'telegram']);

function json(res, status, body, headers = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {...securityHeaders(), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers});
  res.end(data);
}
function text(res, status, body, headers = {}) { res.writeHead(status, headers); res.end(body); }
function base64url(value) { return Buffer.from(value).toString('base64url'); }
function hmac(secret, value) { return crypto.createHmac('sha256', secret).update(value).digest('base64url'); }
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function random(size = 24) { return crypto.randomBytes(size).toString('base64url'); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = ''; let bytes = 0;
    req.on('data', chunk => { bytes += chunk.length; if (bytes > MAX_EVENT_BYTES) { reject(new Error('body too large')); req.destroy(); } else body += chunk; });
    req.on('end', () => resolve(body)); req.on('error', reject);
  });
}
function securityHeaders() {
  return {
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()', 'x-frame-options': 'DENY'
  };
}
function normalizeUa(ua = '') { return /mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop'; }
function visitorHash(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || '';
  const prefix = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip.split('.').slice(0, 3).join('.');
  const date = new Intl.DateTimeFormat('en-CA', {timeZone: env.TIME_ZONE || 'Europe/Moscow'}).format(new Date());
  return hmac(config.analyticsSecret, `${date}|${prefix}|${normalizeUa(req.headers['user-agent'])}`);
}
function cleanup() {
  const now = Date.now();
  for (const [key, value] of states) if (value.expiry < now) states.delete(key);
  for (const [key, value] of tokens) if (value.expiry < now) tokens.delete(key);
  for (const [key, value] of sessions) if (value.expiry < now) sessions.delete(key);
}
setInterval(cleanup, 60_000).unref();

function serveStatic(req, res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC, requested));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return false;
  const ext = path.extname(file); const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
  const cache = env.NODE_ENV === 'production' && ext !== '.html' ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, {...securityHeaders(), 'content-type': types[ext] || 'application/octet-stream', 'cache-control': cache});
  fs.createReadStream(file).pipe(res); return true;
}

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); const pathname = url.pathname;
  if (pathname === '/health') return json(res, 200, {ok: true, service: 'model-landing'});
  if (pathname === '/robots.txt') return text(res, 200, 'User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: /sitemap.xml\n', {'content-type':'text/plain; charset=utf-8', ...securityHeaders()});
  if (pathname === '/sitemap.xml') return text(res, 200, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${env.SITE_DOMAIN || 'http://localhost:3000'}/</loc></url></urlset>`, {'content-type':'application/xml; charset=utf-8', ...securityHeaders()});
  if (pathname === '/api/config' && req.method === 'GET') return json(res, 200, {siteName: config.siteName, telegramBot: config.telegramBot});
  if (pathname === '/api/collect' && req.method === 'POST') {
    if (req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return json(res, 204, {});
    try {
      const body = JSON.parse(await readBody(req));
      if (!allowedEvents.has(body.event) || !allowedTargets.has(body.target || 'primary')) return json(res, 400, {error:'invalid event'});
      events.push({event: body.event, target: body.target, source: String(body.source || '').slice(0,80), campaign: String(body.campaign || '').slice(0,80), device: normalizeUa(req.headers['user-agent']), visitor: visitorHash(req), occurredAt: new Date().toISOString()});
      return json(res, 202, {ok:true});
    } catch { return json(res, 400, {error:'invalid payload'}); }
  }
  if (pathname === '/api/redirect-state' && req.method === 'GET') {
    const nonce = random(18); const issuedAt = Date.now(); const expiry = issuedAt + config.stateTtl * 1000;
    const payload = {version:1, issuedAt, expiry, nonce}; const encoded = base64url(JSON.stringify(payload)); const signature = hmac(config.redirectSecret, encoded); states.set(nonce, {expiry});
    return json(res, 200, {state: `${encoded}.${signature}`, expiresAt: expiry});
  }
  if (pathname === '/api/redirect-token' && req.method === 'POST') {
    try {
      const origin = req.headers.origin || ''; if (origin && !origin.startsWith(`http://${req.headers.host}`) && !origin.startsWith(`https://${req.headers.host}`)) return json(res, 403, {error:'origin'});
      const body = JSON.parse(await readBody(req)); const [encoded, signature] = String(body.state || '').split('.');
      if (!encoded || !signature || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(hmac(config.redirectSecret, encoded)))) return json(res, 403, {error:'state'});
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString()); if (parsed.expiry < Date.now() || !states.has(parsed.nonce)) return json(res, 403, {error:'expired'}); states.delete(parsed.nonce);
      const token = random(32); tokens.set(sha256(token), {expiry: Date.now() + config.tokenTtl * 1000}); return json(res, 200, {token});
    } catch { return json(res, 400, {error:'invalid request'}); }
  }
  if (pathname === '/go' && req.method === 'GET') {
    const token = url.searchParams.get('t') || ''; const key = sha256(token); const record = tokens.get(key); tokens.delete(key);
    if (!record || record.expiry < Date.now()) return text(res, 410, '<!doctype html><meta name="robots" content="noindex"><title>Link expired</title><p>This link is no longer active. Return to the landing page and try again.</p>', {'content-type':'text/html; charset=utf-8', ...securityHeaders()});
    res.writeHead(302, {...securityHeaders(), location: config.primaryDestination, 'cache-control':'no-store'}); res.end(); return;
  }
  if (serveStatic(req, res, pathname)) return;
  text(res, 404, 'Not found', securityHeaders());
}

const server = http.createServer((req, res) => route(req, res).catch(() => json(res, 500, {error:'internal'})));
server.listen(PORT, '127.0.0.1', () => console.log(JSON.stringify({service:'model-landing', port:PORT, env:env.NODE_ENV || 'development'})));
