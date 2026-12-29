// Push notifications and admin panel on Cloudflare Workers. All state lives in one SQLite Durable Object.
const SITE = 'https://jooyosef349-debug.github.io';
const HOME = SITE + '/yousef-elrousy/';
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const BATCH = 40; // the free plan allows 50 outgoing requests per call

const enc = new TextEncoder();
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts) => new Uint8Array(parts.flatMap((p) => [...new Uint8Array(p)]));

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// RFC 8291 / 8188 message encryption (aes128gcm).
export async function encrypt(sub, payload) {
  const ec = { name: 'ECDH', namedCurve: 'P-256' };
  const ua = unb64u(sub.p256dh), auth = unb64u(sub.auth);
  const uaKey = await crypto.subtle.importKey('raw', ua, ec, false, []);
  const pair = await crypto.subtle.generateKey(ec, true, ['deriveBits']);
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, pair.privateKey, 256);
  const ikm = await hkdf(auth, shared, join(enc.encode('WebPush: info\0'), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(enc.encode(payload), [2]));
  return join(salt, [0, 0, 16, 0], [as.length], as, body);
}

async function vapidHeader(endpoint, keys) {
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const data = part({ typ: 'JWT', alg: 'ES256' }) + '.' +
    part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: HOME });
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(data));
  return `vapid t=${data}.${b64u(sig)}, k=${keys.publicKey}`;
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export function validSubscription(s) {
  try {
    const url = new URL(s.endpoint);
    return url.protocol === 'https:' && PUSH_HOSTS.test(url.hostname) && s.endpoint.length < 1000 &&
      unb64u(s.keys.p256dh).length === 65 && unb64u(s.keys.auth).length === 16;
  } catch { return false; }
}

export class Store {
  constructor(state, env) {
    this.env = env;
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS subs (id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS fails (ip TEXT PRIMARY KEY, n INTEGER, at INTEGER)');
  }

  // Created once on the server; the private half never leaves this storage.
  async keys() {
    let keys = await this.storage.get('vapid');
    if (keys) return keys;
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    keys = {
      publicKey: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)),
      jwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    };
    await this.storage.put('vapid', keys);
    return keys;
  }

  // Five wrong passwords from one address lock it for 15 minutes.
  async denied(request) {
    const expected = String(this.env.ADMIN_PASSWORD || '').trim();
    if (!expected) return json({ error: 'كلمة السر لسه متحطتش في Cloudflare (ADMIN_PASSWORD)' }, 503);
    const ip = request.headers.get('cf-connecting-ip') || '?';
    const row = this.sql.exec('SELECT n, at FROM fails WHERE ip = ?', ip).toArray()[0];
    const recent = row && Date.now() - row.at < 15 * 60 * 1000;
    if (recent && row.n >= 5) return json({ error: 'محاولات كتير غلط. استنى ربع ساعة.' }, 429);
    const hash = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
    const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    let password = '';
    try { password = decodeURIComponent(given).trim(); } catch {}
    if ((await hash(password)) === (await hash(expected))) {
      this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
      return null;
    }
    this.sql.exec('INSERT OR REPLACE INTO fails (ip, n, at) VALUES (?, ?, ?)', ip, recent ? row.n + 1 : 1, Date.now());
    return json({ error: 'كلمة السر غلط' }, 401);
  }

  count() { return this.sql.exec('SELECT COUNT(*) AS n FROM subs').one().n; }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    const get = request.method === 'GET', post = request.method === 'POST';
    if (get && pathname === '/vapid') return json({ key: (await this.keys()).publicKey });
    // The Android app has no web push, so it asks for the newest message (kept for a day).
    if (get && pathname === '/latest') {
      const last = await this.storage.get('latest');
      return json(last && Date.now() - last.id < 24 * 3600 * 1000 ? last : {});
    }
    let body = {};
    if (post) try { body = JSON.parse((await request.text()).slice(0, 4000)) || {}; } catch {}

    if (post && pathname === '/subscribe') {
      if (!validSubscription(body)) return json({ error: 'bad subscription' }, 400);
      if (this.count() >= 50000) return json({ error: 'full' }, 503);
      this.sql.exec('INSERT OR REPLACE INTO subs (endpoint, p256dh, auth) VALUES (?, ?, ?)', body.endpoint, body.keys.p256dh, body.keys.auth);
      return json({ ok: true });
    }
    if (post && pathname === '/unsubscribe') {
      this.sql.exec('DELETE FROM subs WHERE endpoint = ?', String(body.endpoint || ''));
      return json({ ok: true });
    }
    if (post && pathname === '/admin/stats') return (await this.denied(request)) || json({ subscribers: this.count() });
    if (post && pathname === '/admin/send') return (await this.denied(request)) || this.send(body);
    return json({ error: 'not found' }, 404);
  }

  // Sends one batch and returns where to continue from.
  async send({ title, message, url, after = 0 }) {
    title = String(title || '').trim().slice(0, 80);
    message = String(message || '').trim().slice(0, 200);
    if (!title || !message) return json({ error: 'اكتب العنوان والرسالة' }, 400);
    if (url && !/^https:\/\/\S+$/.test(url)) return json({ error: 'اللينك لازم يبدأ بـ https://' }, 400);
    if (!Number(after)) await this.storage.put('latest', { id: Date.now(), title, body: message, url: url || HOME });
    const keys = await this.keys();
    const rows = this.sql.exec('SELECT * FROM subs WHERE id > ? ORDER BY id LIMIT ?', Number(after) || 0, BATCH).toArray();
    let sent = 0, failed = 0, removed = 0;
    await Promise.all(rows.map(async (row) => {
      try {
        const res = await fetch(row.endpoint, {
          method: 'POST',
          redirect: 'manual',
          headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await vapidHeader(row.endpoint, keys) },
          body: await encrypt(row, JSON.stringify({ title, body: message, url: url || HOME })),
        });
        if (res.ok) sent++;
        else if (res.status === 404 || res.status === 410) { this.sql.exec('DELETE FROM subs WHERE id = ?', row.id); removed++; }
        else failed++;
      } catch { failed++; }
    }));
    return json({ sent, failed, removed, next: rows.length === BATCH ? rows[rows.length - 1].id : null });
  }
}

const ADMIN = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>لوحة التحكم</title>
<style>body{margin:0;background:#0b0b10;color:#fff;font-family:system-ui,sans-serif;padding:24px 16px}main{max-width:420px;margin:auto;display:grid;gap:12px}input,textarea,button{font:inherit;padding:13px;border-radius:12px;border:1px solid #333;background:#16161d;color:#fff;box-sizing:border-box;width:100%}button{border:0;font-weight:700;background:linear-gradient(90deg,#fe2c55,#ff7a2f)}form{display:grid;gap:12px}[hidden]{display:none}h1{font-size:22px;margin:0}</style>
<main><h1>لوحة تحكم الروسي</h1>
<form id="login"><input id="pass" type="password" placeholder="كلمة السر" required autocomplete="current-password"><button>دخول</button></form>
<p id="count"></p>
<form id="send" hidden><input id="title" maxlength="80" placeholder="العنوان" required><textarea id="message" maxlength="200" rows="3" placeholder="الرسالة" required></textarea><input id="url" type="url" dir="ltr" placeholder="https:// لينك (اختياري)"><button>ابعت للمشتركين</button></form>
<p id="status"></p></main>
<script>
const $=(id)=>document.getElementById(id);let pass='';
async function api(path,body){const r=await fetch(path,{method:'POST',headers:{authorization:'Bearer '+encodeURIComponent(pass)},body:JSON.stringify(body||{})});const d=await r.json();if(!r.ok)throw new Error(d.error);return d}
async function stats(){$('count').textContent='عدد المشتركين: '+(await api('/admin/stats')).subscribers}
$('login').onsubmit=async(e)=>{e.preventDefault();pass=$('pass').value;try{await stats();$('login').hidden=true;$('send').hidden=false;$('status').textContent=''}catch(x){$('status').textContent=x.message}};
$('send').onsubmit=async(e)=>{e.preventDefault();if(e.submitter.disabled)return;e.submitter.disabled=true;let after=0,sent=0,failed=0;$('status').textContent='بيتبعت...';
try{do{const d=await api('/admin/send',{title:$('title').value,message:$('message').value,url:$('url').value,after});sent+=d.sent;failed+=d.failed;after=d.next}while(after);
$('status').textContent='خدمة الإشعارات قبلت '+sent+'، وفشل '+failed+'. تطبيق الأندرويد هيعرضه خلال ربع ساعة تقريباً.';await stats()}catch(x){$('status').textContent=x.message+' (اتبعت قبل الخطأ: '+sent+')'}e.submitter.disabled=false};
</script></html>`;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && (pathname === '/' || pathname === '/admin')) {
      return new Response(ADMIN, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'cache-control': 'no-store' } });
    }
    const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const res = await env.STORE.get(env.STORE.idFromName('main')).fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
