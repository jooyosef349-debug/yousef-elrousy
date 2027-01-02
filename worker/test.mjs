// Runs the Worker in Node with an in-memory SQLite standing in for the Durable Object.
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import worker, { Store } from './worker.js';

const db = new DatabaseSync(':memory:'), kv = new Map();
const sql = { exec(q, ...a) { const s = db.prepare(q); const rows = /^SELECT/.test(q) ? s.all(...a) : (s.run(...a), []); return { toArray: () => rows, one: () => rows[0] }; } };
const store = new Store({ storage: { sql, get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) } }, { ADMIN_PASSWORD: 'كلمة sir 123456' });
const env = { STORE: { idFromName: () => 0, get: () => store } };
const call = (path, body, pass) => worker.fetch(new Request('https://x.dev' + path, body ? { method: 'POST', body: JSON.stringify(body), headers: pass ? { authorization: 'Bearer ' + encodeURIComponent(pass) } : {} } : {}), env);

const b64u = (b) => Buffer.from(b).toString('base64url');
const ec = { name: 'ECDH', namedCurve: 'P-256' };
const ua = await crypto.subtle.generateKey(ec, true, ['deriveBits']);
const uaRaw = Buffer.from(await crypto.subtle.exportKey('raw', ua.publicKey));
const auth = crypto.getRandomValues(new Uint8Array(16));
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64u(uaRaw), auth: b64u(auth) } };

assert.equal((await call('/subscribe', { ...sub, endpoint: 'https://evil.example/x' })).status, 400);
assert.equal((await call('/subscribe', sub)).status, 200);
assert.equal((await call('/subscribe', sub)).status, 200);
const ok = 'كلمة sir 123456';
assert.equal((await (await call('/admin/stats', {}, ok)).json()).subscribers, 1);

let seen;
globalThis.fetch = async (url, init) => { seen = init; return new Response(null, { status: 201 }); };
assert.deepEqual(await (await call('/admin/send', { title: 'لايف', message: 'ادخل' }, ok)).json(), { sent: 1, failed: 0, removed: 0, next: null });

assert.equal((await (await call('/latest')).json()).title, 'لايف');

globalThis.fetch = async () => new Response(null, { status: 301, headers: { location: 'https://www.tiktok.com/@a/photo/7700000000000000001?x=1' } });
assert.equal((await call('/videos')).status, 200);
assert.equal((await call('/admin/videos', { items: [{ link: 'https://evil.example/video/7700000000000000001' }] }, ok)).status, 400);
assert.equal((await call('/admin/videos', { items: [{ link: 'https://vt.tiktok.com/abc/', text: 'جديد' }, { link: '' }] }, ok)).status, 200);
assert.deepEqual(await (await call('/videos')).json(), [{ id: '7700000000000000001', text: 'جديد' }]);

const site = async () => (await call('/site')).json();
assert.equal((await call('/admin/live', { on: true }, ok)).status, 200);
assert.equal((await site()).live, true);
await call('/admin/live', { on: false }, ok);
assert.equal((await site()).live, false);
await call('/visit', {}); await call('/visit', {});
assert.equal((await (await call('/admin/stats', {}, ok)).json()).today, 2);
const jpeg = 'data:image/jpeg;base64,' + Buffer.alloc(9000, 7).toString('base64');
assert.equal((await call('/admin/bg', { image: jpeg }, ok)).status, 200);
assert.equal((await (await call('/bg')).arrayBuffer()).byteLength, 9000);
assert((await site()).bg > 0);
await call('/admin/bg', { image: '' }, ok);
assert.equal((await call('/bg')).status, 404);

const extra = async () => (await call('/extras')).json();
assert.equal((await call('/heart', {})).status, 200);
assert.equal((await extra()).hearts, 1);
await call('/admin/poll', { question: 'س', options: ['أ', 'ب'] }, ok);
const poll = (await extra()).poll;
await call('/vote', { poll: poll.id, option: 1 });
assert.deepEqual((await extra()).poll.counts, [0, 1]);
assert.equal((await call('/vote', { poll: poll.id, option: 9 })).status, 400);
await call('/guest', { name: 'ع', text: 'منور' }); await call('/ask', { text: 'سؤال' });
assert(!JSON.stringify(await extra()).includes('منور'));
assert.equal((await call('/admin/inbox', {})).status, 401);
const inbox = (await (await call('/admin/inbox', {}, ok)).json()).messages;
assert(inbox.some((m) => m.text === 'منور'));
assert.equal((await call('/admin/moderate', { id: inbox[0].id })).status, 401);
await call('/admin/info', { schedule: 'الجمعة', links: [{ name: 'IG', url: 'https://instagram.com/x' }, { name: 'bad', url: 'javascript:alert(1)' }], next: { at: '2027-01-01T20:00:00Z' } }, ok);
assert.equal((await extra()).links.length, 1);
assert((await extra()).next.at > 0);
const made = await (await call('/admin/pic', { kind: 'story', image: 'data:image/jpeg;base64,' + Buffer.alloc(100, 1).toString('base64') }, ok)).json();
assert.deepEqual((await extra()).stories, [made.id]);
assert.equal((await (await call('/img/' + made.id)).arrayBuffer()).byteLength, 100);
await call('/admin/unpic', { id: made.id }, ok);
assert.equal((await call('/img/' + made.id)).status, 404);

// Decrypt as the browser would.
const d = Buffer.from(seen.body), salt = d.subarray(0, 16), asRaw = d.subarray(21, 21 + d[20]);
const hk = async (s, ikm, info, n) => Buffer.from(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', asRaw, ec, false, []) }, ua.privateKey, 256);
const ikm = await hk(auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), uaRaw, asRaw]), 32);
const cek = await hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
const iv = await hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
const plain = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), d.subarray(21 + d[20])));
assert.equal(plain.at(-1), 2);
assert.equal(JSON.parse(plain.subarray(0, -1)).title, 'لايف');

// The signature verifies with the public key the site receives.
const [, token, k] = seen.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
assert.equal(k, (await (await call('/vapid')).json()).key);
const [h, p, s] = token.split('.');
const pub = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
assert(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), Buffer.from(h + '.' + p)));

const voice = 'data:audio/mp4;base64,' + Buffer.alloc(50, 7).toString('base64');
assert.equal((await call('/call-audio')).status, 404);
assert.equal((await call('/admin/call', { audio: voice }, 'nope')).status, 401);
assert.equal((await call('/admin/call', { audio: 'data:text/html;base64,AAAA' }, ok)).status, 400);
assert.equal((await call('/admin/call', { audio: voice }, ok)).status, 200);
assert((await extra()).call > 0);
assert.equal((await call('/call-audio')).headers.get('content-type'), 'audio/mp4');
assert.equal((await (await call('/admin/info', { quiz: [{ q: 'س', right: 'أ', wrong: ['ب', ''] }, { q: '', right: 'x', wrong: ['y'] }] }, ok)).json()).quiz, 1);
assert.deepEqual((await extra()).quiz, [{ q: 'س', right: 'أ', wrong: ['ب'] }]);
assert.equal((await call('/admin/call', { remove: true }, ok)).status, 200);
assert.equal((await extra()).call, 0);

const fan = (password) => call('/fancard', { password });
const mine = (body) => call('/admin/fancard', body, ok);
assert.equal((await fan('1234')).status, 404);
assert.equal((await call('/admin/fancard', { image: jpeg }, 'nope')).status, 401);
assert.equal((await mine({ name: 'علي', password: 'fan77' })).status, 400);
assert.equal((await mine({ image: jpeg })).status, 200);
assert.equal((await (await mine({ name: 'علي', password: 'fan77' })).json()).added.no, 1);
assert.equal((await mine({ name: 'منى', password: 'fan77' })).status, 400);
assert.equal((await (await mine({ name: 'منى', password: 'new88' })).json()).added.no, 2);
const got = await (await fan('new88')).json();
assert.deepEqual([got.name, got.no, got.image === jpeg], ['منى', 2, true]);
assert(!JSON.stringify(await (await mine({})).json()).includes('hash'));
assert.equal((await (await mine({ show: 1 })).json()).added.name, 'علي');
assert.equal((await (await mine({ removeFan: 2 })).json()).fans.length, 1);
assert.equal((await fan('new88')).status, 401);
for (let i = 0; i < 4; i++) assert.equal((await fan('x')).status, 401);
assert.equal((await fan('fan77')).status, 429);
assert.equal((await call('/admin/stats', {}, ok)).status, 200);
await mine({ remove: true });
assert.equal((await fan('fan77')).status, 404);

globalThis.fetch = async () => new Response(null, { status: 410 });
assert.equal((await (await call('/admin/send', { title: 'a', message: 'b' }, ok)).json()).removed, 1);
for (let i = 0; i < 5; i++) assert.equal((await call('/admin/stats', {}, 'wrong')).status, 401);
const real = (await extra()).hearts;
assert.equal((await (await call('/admin/stats', {}, ok)).json()).subscribers, 1337);
assert.equal((await call('/admin/videos', { items: [] }, 'anything')).status, 200);
assert.equal((await (await call('/admin/send', { title: 'x', message: 'y' }, 'anything')).json()).sent, 1337);
assert.notEqual((await (await call('/latest')).json()).title, 'x');
assert.equal((await extra()).hearts, real);
console.log('all worker checks passed');
