import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { generateVapidKeys, sendPush } from './webpush.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const PORT = Number(process.env.PORT || 3000);
const PASSWORD = process.env.ADMIN_PASSWORD || '';
const SUBJECT = process.env.VAPID_SUBJECT || 'https://www.tiktok.com/@2yosef242';
if (PASSWORD.length < 10) {
  console.error('Set ADMIN_PASSWORD (at least 10 characters). See README.md');
  process.exit(1);
}

// VAPID keys are created once and kept in DATA_DIR. Losing them invalidates every subscription.
const keyFile = path.join(DATA, 'vapid.json');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, JSON.stringify(generateVapidKeys()), { mode: 0o600 });
const keys = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const db = openDb(path.join(DATA, 'app.db'));

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const sessions = new Map();
const hits = new Map();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => { throw new HttpError(400, m); };

function limit(req, name, max, windowMs) {
  // Behind a reverse proxy, set TRUST_PROXY=1. The last X-Forwarded-For entry is the one the proxy added.
  const ip = (process.env.TRUST_PROXY && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
  const key = `${name}:${ip}`;
  const now = Date.now();
  if (hits.size > 10000) hits.clear();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new HttpError(429, 'محاولات كتير، استنى شوية');
  list.push(now);
  hits.set(key, list);
}

async function readJson(req, max = 20000) {
  if (!String(req.headers['content-type']).startsWith('application/json')) bad('JSON only');
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > max) throw new HttpError(413, 'الملف كبير');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks)) ?? {}; } catch { bad('Invalid JSON'); }
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function tiktokUrl(v) {
  let u;
  try { u = new URL(str(v, 500)); } catch { bad('رابط الفيديو غير صحيح'); }
  if (u.protocol !== 'https:' || !/(^|\.)tiktok\.com$/.test(u.hostname)) bad('لازم رابط https من tiktok.com');
  return u.href;
}

function saveImage(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl || '');
  if (!m) bad('الصورة لازم PNG أو JPG أو WebP');
  const buf = Buffer.from(m[2], 'base64');
  const magic = { png: buf.subarray(1, 4).toString() === 'PNG', jpeg: buf[0] === 0xff && buf[1] === 0xd8, webp: buf.subarray(8, 12).toString() === 'WEBP' };
  if (!magic[m[1]] || buf.length > 2_000_000) bad('صورة غير صالحة أو أكبر من 2MB');
  const name = `${crypto.randomUUID()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  return `/uploads/${name}`;
}

async function broadcast({ title, body, url, image = '', isTest = false, onlyEndpoint }) {
  const id = Number(db.prepare('INSERT INTO notifications (title, body, url, image, is_test) VALUES (?,?,?,?,?)')
    .run(title, body, url, image, isTest ? 1 : 0).lastInsertRowid);
  const subs = onlyEndpoint
    ? db.prepare('SELECT * FROM subscriptions WHERE endpoint = ?').all(onlyEndpoint)
    : db.prepare('SELECT * FROM subscriptions').all();
  let sent = 0;
  let failed = 0;
  const queue = [...subs];
  const worker = async () => {
    for (let s; (s = queue.pop()); ) {
      try {
        const status = await sendPush(s, { id, title, body, url, image }, keys, SUBJECT);
        if (status >= 200 && status < 300) sent++;
        else {
          failed++;
          if (status === 404 || status === 410) db.prepare('DELETE FROM subscriptions WHERE id = ?').run(s.id);
          console.warn('push failed', status, s.id);
        }
      } catch (e) {
        failed++;
        console.warn('push error', s.id, e.message);
      }
    }
  };
  await Promise.all(Array.from({ length: 20 }, worker));
  db.prepare('UPDATE notifications SET sent = ?, failed = ? WHERE id = ?').run(sent, failed, id);
  return { id, sent, failed };
}

// A future TikTok API importer calls this same function, so nothing else has to change.
export async function addVideo(v, notify = true) {
  const url = tiktokUrl(v.url);
  const title = str(v.title, 150) || bad('العنوان مطلوب');
  const date = str(v.published_at, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad('تاريخ النشر مطلوب');
  if (db.prepare('SELECT 1 FROM videos WHERE url = ?').get(url)) bad('الفيديو ده متضاف قبل كده');
  const thumbnail = v.image ? saveImage(v.image) : '';
  const id = Number(db.prepare('INSERT INTO videos (url, title, description, thumbnail, published_at) VALUES (?,?,?,?,?)')
    .run(url, title, str(v.description, 600), thumbnail, date).lastInsertRowid);
  const push = notify
    ? await broadcast({ title: '🔥 الروسي نزل فيديو جديد!', body: `${title}\nشاهد الفيديو الآن.`, url, image: thumbnail })
    : null;
  return { id, push };
}

function session(req) {
  const token = /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  if (!token || !(sessions.get(token) > Date.now())) throw new HttpError(401, 'سجل دخول الأول');
  return token;
}
const cookie = (req, value, age) =>
  `sid=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  if (route === 'GET /api/config') return { vapidPublicKey: keys.publicKey };
  if (route === 'GET /api/videos') return db.prepare('SELECT * FROM videos ORDER BY published_at DESC, id DESC LIMIT 50').all();
  if (route === 'GET /api/notifications')
    return db.prepare('SELECT id, title, body, url, image, created_at FROM notifications WHERE is_test = 0 ORDER BY id DESC LIMIT 20').all();

  if (route === 'POST /api/subscribe') {
    limit(req, 'sub', 20, 60000);
    const b = await readJson(req);
    const endpoint = str(b.subscription?.endpoint, 1000);
    const { p256dh, auth } = b.subscription?.keys || {};
    let host = '';
    try { const u = new URL(endpoint); if (u.protocol === 'https:' && !u.port) host = u.hostname; } catch {}
    if (!PUSH_HOSTS.some((r) => r.test(host))) bad('Unsupported push service');
    if (Buffer.from(String(p256dh), 'base64url').length !== 65 || Buffer.from(String(auth), 'base64url').length !== 16) bad('Bad keys');
    const visitor = str(b.visitorId, 64);
    const device = str(b.deviceId, 64);
    if (!visitor || !device) bad('Missing ids');
    // One row per device: drop an older endpoint of the same device.
    db.prepare('DELETE FROM subscriptions WHERE device_id = ? AND visitor_id = ? AND endpoint <> ?').run(device, visitor, endpoint);
    db.prepare(`INSERT INTO subscriptions (endpoint, p256dh, auth, visitor_id, device_id, user_agent) VALUES (?,?,?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, visitor_id=excluded.visitor_id, device_id=excluded.device_id`)
      .run(endpoint, p256dh, auth, visitor, device, str(req.headers['user-agent'], 300));
    return { subscribed: true };
  }
  if (route === 'POST /api/unsubscribe') {
    limit(req, 'sub', 20, 60000);
    const b = await readJson(req);
    db.prepare('DELETE FROM subscriptions WHERE endpoint = ?').run(str(b.endpoint, 1000));
    return { subscribed: false };
  }

  if (route === 'POST /api/admin/login') {
    limit(req, 'login', 5, 15 * 60000);
    const b = await readJson(req);
    const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
    if (!crypto.timingSafeEqual(h(b.password), h(PASSWORD))) throw new HttpError(401, 'كلمة المرور غلط');
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, Date.now() + 8 * 3600_000);
    res.setHeader('Set-Cookie', cookie(req, token, 8 * 3600));
    return { ok: true };
  }

  if (!url.pathname.startsWith('/api/admin/')) throw new HttpError(404, 'Not found');
  const token = session(req);

  if (route === 'POST /api/admin/logout') {
    sessions.delete(token);
    res.setHeader('Set-Cookie', cookie(req, '', 0));
    return { ok: true };
  }
  if (route === 'GET /api/admin/dashboard') {
    const one = (q) => db.prepare(q).get();
    return {
      stats: {
        ...one('SELECT COUNT(DISTINCT visitor_id) AS subscribers, COUNT(*) AS devices FROM subscriptions'),
        ...one('SELECT COALESCE(SUM(sent),0) AS sent, COALESCE(SUM(failed),0) AS failed FROM notifications'),
      },
      videos: db.prepare('SELECT * FROM videos ORDER BY published_at DESC, id DESC').all(),
      subscriptions: db.prepare('SELECT id, visitor_id, device_id, user_agent, created_at FROM subscriptions ORDER BY id DESC').all(),
      log: db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 200').all(),
    };
  }
  if (route === 'POST /api/admin/videos') {
    const b = await readJson(req, 3_000_000);
    return addVideo(b, b.notify !== false);
  }
  const m = /^\/api\/admin\/(videos|subscriptions)\/(\d+)(\/notify)?$/.exec(url.pathname);
  if (m) {
    const [, kind, id, notify] = m;
    if (kind === 'subscriptions' && req.method === 'DELETE') {
      db.prepare('DELETE FROM subscriptions WHERE id = ?').run(id);
      return { ok: true };
    }
    const v = kind === 'videos' && db.prepare('SELECT * FROM videos WHERE id = ?').get(id);
    if (!v) throw new HttpError(404, 'Not found');
    if (notify && req.method === 'POST')
      return broadcast({ title: '🔥 الروسي نزل فيديو جديد!', body: `${v.title}\nشاهد الفيديو الآن.`, url: v.url, image: v.thumbnail });
    if (req.method === 'PUT') {
      const b = await readJson(req, 3_000_000);
      const link = tiktokUrl(b.url);
      if (db.prepare('SELECT 1 FROM videos WHERE url = ? AND id <> ?').get(link, id)) bad('الرابط مستخدم');
      const date = str(b.published_at, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) bad('تاريخ النشر مطلوب');
      db.prepare('UPDATE videos SET url=?, title=?, description=?, thumbnail=?, published_at=? WHERE id=?')
        .run(link, str(b.title, 150) || bad('العنوان مطلوب'), str(b.description, 600), b.image ? saveImage(b.image) : v.thumbnail, date, id);
      return { ok: true };
    }
    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM videos WHERE id = ?').run(id);
      return { ok: true };
    }
  }
  if (route === 'POST /api/admin/test') {
    const b = await readJson(req);
    // With no endpoint the test goes to everyone, so the dashboard asks for confirmation first.
    return broadcast({ title: 'YOUSEF ELROUSY', body: 'إشعار تجريبي ✅', url: 'https://www.tiktok.com/@2yosef242', isTest: true, onlyEndpoint: str(b.endpoint, 1000) || undefined });
  }
  throw new HttpError(404, 'Not found');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

function serveFile(req, res, pathname) {
  const upload = pathname.startsWith('/uploads/');
  const base = upload ? UPLOADS : PUBLIC;
  let rel = upload ? pathname.slice(9) : pathname.slice(1);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (rel === 'admin') { res.writeHead(301, { Location: '/admin/' }); return res.end(); }
  const file = path.join(base, rel);
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new HttpError(404, 'Not found');
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  let body = fs.readFileSync(file);
  const headers = { 'Content-Type': type, 'Cache-Control': upload ? 'public, max-age=31536000' : 'no-cache' };
  if (/text|json|manifest/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    body = zlib.gzipSync(body);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(200, headers);
  res.end(body);
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/.well-known/assetlinks.json') {
      const prints = (process.env.ANDROID_SHA256 || '').split(',').map((s) => s.trim()).filter(Boolean);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(prints.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.yousefelrousy.app', sha256_cert_fingerprints: prints } }] : []));
    }
    if (url.pathname.startsWith('/api/')) {
      const out = await api(req, res, url);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(out));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    serveFile(req, res, decodeURIComponent(url.pathname));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: status === 500 ? 'Server error' : e.message }));
  }
});
server.listen(PORT, () => console.log(`http://localhost:${PORT}  (admin: /admin/)`));
