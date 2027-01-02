import * as extras from './extras.js';

// Push notifications and admin panel on Cloudflare Workers. All state lives in one SQLite Durable Object.
const SITE = 'https://jooyosef349-debug.github.io';
const HOME = SITE + '/yousef-elrousy/';
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const BATCH = 40; // the free plan allows 50 outgoing requests per call

const enc = new TextEncoder();

const item = (id, text) => ({ id, text });
const DEFAULT_VIDEOS = [
  item('7724473772337663250', 'ادخل مستنيك يا حبيبي ❤️'),
  item('7724101140232637704', 'لايكك الجميل بيفرق معايا 🫶'),
  item('7723023200057052434', 'سيبلي كومنتك المتين 💬'),
  item('7722976974485933330', 'اعادة نشر منك تفرق 🔁'),
];

// Accepts a full post link, or a share link (vt./vm.tiktok.com) whose redirect names the post.
export async function videoId(link) {
  let url;
  try { url = new URL(String(link).trim()); } catch { return null; }
  for (let hop = 0; hop < 3; hop++) {
    if (url.protocol !== 'https:' || !/^((www|m|vt|vm)\.)?tiktok\.com$/.test(url.hostname)) return null;
    const found = url.pathname.match(/\/(?:video|photo)\/(\d{15,25})(?:\/|$)/);
    if (found) return found[1];
    try {
      const next = (await fetch(url, { redirect: 'manual' })).headers.get('location');
      if (!next) return null;
      url = new URL(next, url);
    } catch { return null; }
  }
  return null;
}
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

const cairoDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

// Shown to someone who keeps guessing: everything "works" and nothing happens. Nothing they send is read or kept.
function decoy(pathname) {
  if (pathname === '/admin/stats') return json({ subscribers: 1337, today: 214, total: 9862, wrong: 0, weak: false });
  if (pathname === '/admin/send') return json({ sent: 1337, failed: 0, removed: 0, next: null });
  if (pathname === '/admin/inbox') return json({ messages: [], taps: {} });
  if (pathname === '/admin/videos') return json({ saved: 4 });
  return json({ ok: true, live: true, links: 0, id: 1 });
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
    extras.setup(this.sql);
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

  // Addresses are never stored as they are: only a salted fingerprint, to slow down guessing and spam.
  async fingerprint(request) {
    let salt = await this.storage.get('salt');
    if (!salt) await this.storage.put('salt', (salt = b64u(crypto.getRandomValues(new Uint8Array(16)))));
    return b64u(await crypto.subtle.digest('SHA-256', enc.encode(salt + (request.headers.get('cf-connecting-ip') || '?'))));
  }

  // Five wrong passwords from one address lock it for 15 minutes.
  async denied(request) {
    const expected = String(this.env.ADMIN_PASSWORD || '').trim();
    if (!expected) return json({ error: 'كلمة السر لسه متحطتش في Cloudflare (ADMIN_PASSWORD)' }, 503);
    const ip = await this.fingerprint(request);
    this.sql.exec('DELETE FROM fails WHERE at < ?', Date.now() - 15 * 60 * 1000);
    const row = this.sql.exec('SELECT n, at FROM fails WHERE ip = ?', ip).toArray()[0];
    const recent = row && Date.now() - row.at < 15 * 60 * 1000;
    // After five wrong guesses this address only reaches the decoy for 15 minutes, even with the right password.
    if (recent && row.n >= 5) return decoy(new URL(request.url).pathname);
    const hash = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
    const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    let password = '';
    try { password = decodeURIComponent(given).trim(); } catch {}
    if ((await hash(password)) === (await hash(expected))) {
      this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
      return null;
    }
    this.sql.exec('INSERT OR REPLACE INTO fails (ip, n, at) VALUES (?, ?, ?)', ip, recent ? row.n + 1 : 1, Date.now());
    const day = cairoDay(), wrong = (await this.storage.get('wrong')) || { day, n: 0 };
    await this.storage.put('wrong', { day, n: (wrong.day === day ? wrong.n : 0) + 1 });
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
    if (get && pathname === '/videos') return json((await this.storage.get('videos')) || DEFAULT_VIDEOS);
    if (get && pathname === '/site') {
      return json({
        live: ((await this.storage.get('liveUntil')) || 0) > Date.now(),
        bg: (await this.storage.get('bgVersion')) || 0,
        about: (await this.storage.get('about')) || '',
      });
    }
    if (get && pathname === '/bg') {
      const image = await this.storage.get('bg');
      return image ? new Response(image, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=300' } }) : json({ error: 'not found' }, 404);
    }
    if (get && pathname === '/extras') return json(await extras.publicData(this));
    if (get && /^\/img\/\d+$/.test(pathname)) return (await extras.image(this, pathname.slice(5))) || json({ error: 'not found' }, 404);
    if (get && pathname === '/call-audio') return (await extras.callAudio(this)) || json({ error: 'not found' }, 404);
    // A rough count: the page reports once a day per browser. No address or identity is stored.
    if (post && pathname === '/visit') {
      const day = cairoDay(), visits = (await this.storage.get('visits')) || { day, today: 0, total: 0 };
      if (visits.day !== day) Object.assign(visits, { day, today: 0 });
      visits.today++; visits.total++;
      await this.storage.put('visits', visits);
      return json({ ok: true });
    }
    // Pictures are large, so the password is checked before the body is read.
    if (post && pathname === '/admin/bg') return (await this.denied(request)) || this.saveBackground(await request.text());
    if (post && pathname === '/admin/pic') return (await this.denied(request)) || extras.addPicture(this, await request.text(), json);
    if (post && pathname === '/admin/call') return (await this.denied(request)) || extras.saveCall(this, await request.text(), json);
    if (post && pathname === '/admin/fancard') return (await this.denied(request)) || this.saveFanCard(await request.text());
    let body = {};
    if (post) try { body = JSON.parse((await request.text()).slice(0, 4000)) || {}; } catch {}

    if (post && pathname === '/fancard') return this.openFanCard(request, body);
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
    if (post && pathname === '/admin/videos') return (await this.denied(request)) || this.saveVideos(body);
    if (post && pathname === '/admin/stats') {
      const refused = await this.denied(request);
      if (refused) return refused;
      const visits = (await this.storage.get('visits')) || { today: 0, total: 0 };
      const wrong = (await this.storage.get('wrong')) || { n: 0 };
      return json({ subscribers: this.count(), wrong: wrong.day === cairoDay() ? wrong.n : 0, weak: String(this.env.ADMIN_PASSWORD).trim().length < 12, today: visits.day === cairoDay() ? visits.today : 0, total: visits.total });
    }
    if (post && pathname === '/admin/live') {
      const refused = await this.denied(request);
      if (refused) return refused;
      // Turns itself off after three hours in case it is forgotten.
      await this.storage.put('liveUntil', body.on ? Date.now() + 3 * 3600 * 1000 : 0);
      return json({ live: !!body.on });
    }
    if (post && pathname === '/admin/about') {
      const refused = await this.denied(request);
      if (refused) return refused;
      await this.storage.put('about', String(body.text || '').trim().slice(0, 600));
      return json({ ok: true });
    }
    if (post && pathname === '/admin/send') return (await this.denied(request)) || this.send(body);
    if (post) {
      const open = await extras.publicPost(this, pathname, body, await this.fingerprint(request), json);
      if (open) return open;
      if (pathname.startsWith('/admin/')) {
        const refused = await this.denied(request);
        if (refused) return refused;
        // The weekly video is given as a link and stored as its post number.
        if (pathname === '/admin/info' && body.weekly) {
          body.weekly = await videoId(body.weekly);
          if (!body.weekly) return json({ error: 'لينك فيديو الأسبوع مش مظبوط' }, 400);
        }
        const done = await extras.admin(this, pathname, body, json);
        if (done) return done;
      }
    }
    return json({ error: 'not found' }, 404);
  }

  async saveVideos({ items }) {
    const list = [];
    for (const [i, entry] of (Array.isArray(items) ? items.slice(0, 4) : []).entries()) {
      if (!String(entry?.link || '').trim()) continue;
      const id = await videoId(entry.link);
      if (!id) return json({ error: `اللينك رقم ${i + 1} مش مظبوط. افتحه في المتصفح وانسخ اللينك الطويل اللي فيه video أو photo.` }, 400);
      list.push({ id, text: String(entry.text || '').trim().slice(0, 80) });
    }
    if (!list.length) return json({ error: 'حط لينك واحد على الأقل' }, 400);
    await this.storage.put('videos', list);
    return json({ saved: list.length });
  }

  async saveBackground(text) {
    let image = '';
    try { image = String(JSON.parse(text).image || ''); } catch {}
    if (!image) { await this.storage.put('bgVersion', 0); await this.storage.delete('bg'); return json({ ok: true }); }
    const found = image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!found || image.length > 1400000) return json({ error: 'الصورة كبيرة أو مش مظبوطة' }, 400);
    await this.storage.put('bg', Uint8Array.from(atob(found[1]), (c) => c.charCodeAt(0)));
    await this.storage.put('bgVersion', Date.now());
    return json({ ok: true });
  }

  // The fan card and its password stay here: the site's public code holds neither.
  async fanHash(password) {
    let salt = await this.storage.get('salt');
    if (!salt) await this.storage.put('salt', (salt = b64u(crypto.getRandomValues(new Uint8Array(16)))));
    return b64u(await crypto.subtle.digest('SHA-256', enc.encode(salt + ':fan:' + String(password || '').trim())));
  }

  // One card picture; every fan has their own password, and the owner writes their name.
  async saveFanCard(text) {
    let body = {};
    try { body = JSON.parse(text) || {}; } catch {}
    if (body.remove) {
      await this.storage.delete('fanCard');
      await this.storage.delete('fans');
      return json({ ok: true });
    }
    let fans = (await this.storage.get('fans')) || [];
    const image = String(body.image || ''), name = String(body.name || '').trim().slice(0, 24), password = String(body.password || '').trim();
    if (image) {
      if (image.length > 1400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) return json({ error: 'الصورة كبيرة أو مش مظبوطة' }, 400);
      await this.storage.put('fanCard', image);
    }
    if (body.removeFan) {
      fans = fans.filter((f) => f.no !== Number(body.removeFan));
      await this.storage.put('fans', fans);
    }
    let added;
    if (name || password) {
      if (!(await this.storage.get('fanCard'))) return json({ error: 'ارفع صورة الكارت الأول' }, 400);
      if (!name) return json({ error: 'اكتب اسم المعجب' }, 400);
      if (password.length < 4) return json({ error: 'كلمة السر لازم 4 حروف أو أرقام على الأقل' }, 400);
      const hash = await this.fanHash(password), old = fans.find((f) => f.name === name);
      if (fans.some((f) => f.hash === hash && f !== old)) return json({ error: 'كلمة السر دي واخدها معجب تاني' }, 400);
      if (!old && fans.length >= 500) return json({ error: 'وصلت لأقصى عدد' }, 400);
      if (old) { old.hash = hash; added = old; } else {
        const no = ((await this.storage.get('fanNo')) || 0) + 1;
        await this.storage.put('fanNo', no);
        fans.push((added = { no, name, hash }));
      }
      await this.storage.put('fans', fans);
    }
    if (body.show) added = fans.find((f) => f.no === Number(body.show));
    const card = await this.storage.get('fanCard');
    return json({ hasCard: !!card, fans: fans.map(({ no, name }) => ({ no, name })), ...(added ? { added: { no: added.no, name: added.name, image: card } } : {}) });
  }

  // Five wrong guesses from one address stop it for 15 minutes. Kept apart from the admin's own count.
  async openFanCard(request, { password }) {
    const image = await this.storage.get('fanCard'), fans = (await this.storage.get('fans')) || [];
    if (!image || !fans.length) return json({ error: 'لسه مفيش كارت' }, 404);
    const ip = 'fan:' + (await this.fingerprint(request));
    this.sql.exec('DELETE FROM fails WHERE at < ?', Date.now() - 15 * 60 * 1000);
    const row = this.sql.exec('SELECT n, at FROM fails WHERE ip = ?', ip).toArray()[0];
    if (row && row.n >= 5) return json({ error: 'محاولات كتير، استنى ربع ساعة' }, 429);
    const hash = await this.fanHash(password), fan = fans.find((f) => f.hash === hash);
    if (!fan) {
      this.sql.exec('INSERT OR REPLACE INTO fails (ip, n, at) VALUES (?, ?, ?)', ip, (row ? row.n : 0) + 1, Date.now());
      return json({ error: 'كلمة السر غلط' }, 401);
    }
    this.sql.exec('DELETE FROM fails WHERE ip = ?', ip);
    return json({ image, name: fan.name, no: fan.no });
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
<form id="videos" hidden><h1>فيديوهات TikTok</h1><p>الأحدث في الأول. الصق لينك كل فيديو واكتب جملته.</p><div id="rows" style="display:grid;gap:8px"></div><button>حفظ الفيديوهات</button></form>
<p id="status"></p></main>
<script>
const $=(id)=>document.getElementById(id);let pass='';
async function api(path,body){const r=await fetch(path,{method:'POST',headers:{authorization:'Bearer '+encodeURIComponent(pass)},body:JSON.stringify(body||{})});const d=await r.json();if(!r.ok)throw new Error(d.error);return d}
async function stats(){$('count').textContent='عدد المشتركين: '+(await api('/admin/stats')).subscribers}
async function loadVideos(){const list=await (await fetch('/videos')).json();$('rows').replaceChildren();
for(let i=0;i<4;i++){const link=document.createElement('input'),text=document.createElement('input');
link.dir='ltr';link.placeholder='لينك الفيديو '+(i+1);link.value=list[i]?'https://www.tiktok.com/@2yosef242/video/'+list[i].id:'';
text.maxLength=80;text.placeholder='الجملة';text.value=list[i]?list[i].text:'';$('rows').append(link,text)}}
$('videos').onsubmit=async(e)=>{e.preventDefault();const f=[...$('rows').children],items=[0,1,2,3].map(i=>({link:f[i*2].value,text:f[i*2+1].value}));
$('status').textContent='بيتحفظ...';try{const d=await api('/admin/videos',{items});await loadVideos();$('status').textContent='اتحفظ '+d.saved+' فيديو ✅'}catch(x){$('status').textContent=x.message}$('status').scrollIntoView()};
$('login').onsubmit=async(e)=>{e.preventDefault();pass=$('pass').value;try{await stats();await loadVideos();$('videos').hidden=false;$('login').hidden=true;$('send').hidden=false;$('status').textContent=''}catch(x){$('status').textContent=x.message}};
$('send').onsubmit=async(e)=>{e.preventDefault();if(e.submitter.disabled)return;e.submitter.disabled=true;let after=0,sent=0,failed=0;$('status').textContent='بيتبعت...';
try{do{const d=await api('/admin/send',{title:$('title').value,message:$('message').value,url:$('url').value,after});sent+=d.sent;failed+=d.failed;after=d.next}while(after);
$('status').textContent='خدمة الإشعارات قبلت '+sent+'، وفشل '+failed+'. تطبيق الأندرويد هيعرضه خلال ربع ساعة تقريباً.';await stats()}catch(x){$('status').textContent=x.message+' (اتبعت قبل الخطأ: '+sent+')'}e.submitter.disabled=false};
</script></html>`;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && (pathname === '/' || pathname === '/admin')) {
      return new Response(ADMIN, { headers: {
        'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      } });
    }
    const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const res = await env.STORE.get(env.STORE.idFromName('main')).fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
