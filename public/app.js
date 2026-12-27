const $ = (s) => document.querySelector(s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const id = (k) => store.get(k) || (store.set(k, crypto.randomUUID()), store.get(k)) || crypto.randomUUID();
const visitorId = id('visitorId');
const deviceId = id('deviceId');
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

/* ---- fit the phone to any screen without changing its proportions ---- */
function fit() {
  const phone = $('#phone');
  const scale = Math.min(1, (innerWidth - 20) / 414, Math.max(innerHeight - 90, 480) / 868);
  phone.style.zoom = scale;
}
addEventListener('resize', fit);
fit();

/* ---- clock and status bar (real values only) ---- */
function tick() {
  const now = new Date();
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '');
  $('#sbTime').textContent = time;
  $('#lockTime').textContent = time;
  $('#lockDate').textContent = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
}
setInterval(tick, 1000);
tick();
function network() {
  const c = navigator.connection;
  $('#sbNet').textContent = !navigator.onLine ? 'غير متصل' : c?.type === 'wifi' ? 'Wi-Fi' : c?.effectiveType ? c.effectiveType.toUpperCase() : 'متصل';
}
addEventListener('online', () => { network(); island('رجع الإنترنت'); refresh(); });
addEventListener('offline', () => { network(); island('مفيش إنترنت'); });
navigator.connection?.addEventListener('change', network);
network();
navigator.getBattery?.().then((b) => {
  const show = () => { $('#sbBatt').textContent = `${b.charging ? '⚡' : '🔋'}${Math.round(b.level * 100)}%`; };
  b.addEventListener('levelchange', show);
  b.addEventListener('chargingchange', show);
  show();
}).catch(() => {}); // the real level, or nothing if the browser hides it

/* ---- island, sound, volume, silent ---- */
let islandTimer;
function island(text) {
  $('#islandText').textContent = text;
  $('#island').classList.add('open');
  clearTimeout(islandTimer);
  islandTimer = setTimeout(closeIsland, 2200);
}
function closeIsland() { $('#island').classList.remove('open'); $('#islandText').textContent = ''; }
$('#island').onclick = () => ($('#island').classList.contains('open') ? closeIsland() : island('THE RUSSIAN IS HERE.'));

let volume = Number(store.get('volume') ?? 0.5);
let silent = store.get('silent') === '1';
let audio;
function beep(freq = 700) {
  if (silent || !volume) return;
  audio ||= new AudioContext();
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(volume * 0.15, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.12);
}
let volTimer;
function setVolume(d) {
  if (power === 'off') return;
  volume = Math.min(1, Math.max(0, Math.round((volume + d) * 10) / 10));
  store.set('volume', volume);
  $('#volume i').style.height = `${volume * 100}%`;
  $('#volume').hidden = false;
  clearTimeout(volTimer);
  volTimer = setTimeout(() => ($('#volume').hidden = true), 1500);
  beep();
}
$('#btnUp').onclick = () => setVolume(0.1);
$('#btnDown').onclick = () => setVolume(-0.1);
$('#sbSilent').hidden = !silent;
$('#btnSilent').onclick = () => {
  if (power === 'off') return;
  silent = !silent;
  store.set('silent', silent ? '1' : '0');
  $('#sbSilent').hidden = !silent;
  island(silent ? '🔕 الوضع الصامت' : '🔔 الصوت شغال');
  navigator.vibrate?.(silent ? [60, 40, 60] : 40);
  beep();
};

/* ---- screens ---- */
const views = ['lock', 'home', 'tiktok', 'center'];
let current = 'lock';
let locked = true;
let power = 'on'; // on | sleep | off
function show(name) {
  current = name;
  for (const v of views) $(`#${v}`).hidden = v !== name;
}
function unlock() {
  if (!locked) return show('home');
  locked = false;
  show('home');
  beep(900);
  if (!store.get('welcomed')) setTimeout(() => !locked && ($('#modal').hidden = false), 500);
}
function sleep() {
  power = 'sleep';
  locked = true;
  $('#modal').hidden = true;
  closeIsland();
  $('#off').classList.remove('boot');
  $('#off').hidden = false;
  show('lock');
  beep(400);
}
function wake() {
  if (power !== 'sleep') return;
  power = 'on';
  $('#off').hidden = true;
  refresh();
}
function turnOff() {
  sleep();
  power = 'off';
  $('#shutdown').hidden = true;
}
function boot() {
  power = 'sleep';
  $('#off').classList.add('boot');
  $('#off').hidden = false;
  setTimeout(() => { if (power === 'sleep') wake(); }, 1800);
}

/* Power: short press = lock/wake. Long press = power-off menu, or boot when off. */
let holdTimer;
let held = false;
const pb = $('#btnPower');
pb.onpointerdown = () => {
  held = false;
  holdTimer = setTimeout(() => {
    held = true;
    if (power === 'off') boot();
    else if (power === 'on') $('#shutdown').hidden = false;
  }, 800);
};
pb.onpointerup = pb.onpointerleave = pb.onpointercancel = () => clearTimeout(holdTimer);
pb.oncontextmenu = (e) => e.preventDefault();
pb.onclick = () => {
  if (held) { held = false; return; }
  if (power === 'on') sleep();
  else if (power === 'sleep') wake();
  else island('اضغط مطولاً للتشغيل');
};
$('#off').onclick = () => wake();
$('#doOff').onclick = turnOff;
$('#cancelOff').onclick = () => ($('#shutdown').hidden = true);

// Opening screen: the basmala, then the lock screen.
setTimeout(() => { power = 'sleep'; boot(); }, 0);

/* ---- gestures ---- */
let start;
$('#screen').addEventListener('pointerdown', (e) => (start = { x: e.clientX, y: e.clientY, top: e.clientY - $('#screen').getBoundingClientRect().top * 1 }));
addEventListener('pointerup', (e) => {
  if (!start) return;
  const dy = e.clientY - start.y;
  const r = $('#screen').getBoundingClientRect();
  const fromTop = start.y - r.top < r.height * 0.12;
  const fromBottom = start.y > r.bottom - r.height * 0.14;
  start = null;
  if (power !== 'on' || !$('#modal').hidden) return;
  if (locked && dy < -60) unlock();
  else if (!locked && fromTop && dy > 60) openCenter();
  else if (!locked && fromBottom && dy < -40) show('home');
});
$('#unlock').onclick = unlock;
$('#homebar').onclick = () => (locked ? unlock() : show('home'));
document.querySelectorAll('.back').forEach((b) => (b.onclick = () => show('home')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !locked) show('home'); });

/* ---- videos and notification list ---- */
const link = (href, text, className = '') => el('a', { href, target: '_blank', rel: 'noopener', textContent: text, className });
async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function refresh() {
  try {
    const [videos, notes] = await Promise.all([getJson('/api/videos'), getJson('/api/notifications')]);
    $('#videos').replaceChildren(...(videos.length ? videos.map((v) => el('article', { className: 'glass card video' },
      ...(v.thumbnail ? [el('img', { src: v.thumbnail, alt: v.title, loading: 'lazy' })] : []),
      el('h3', { textContent: v.title }),
      el('time', { textContent: new Date(v.published_at).toLocaleDateString('ar-EG', { dateStyle: 'long' }) }),
      el('p', { textContent: v.description }),
      link(v.url, 'مشاهدة الفيديو الأصلي', 'btn primary'),
      // TikTok offers no web link that likes or reposts, so each button opens the video itself.
      el('div', { className: 'actions' }, link(v.url, '❤️ لايكك الجميل'), link(v.url, '💬 كومنتك الحلو'), link(v.url, '🔁 إعادة نشر')),
    )) : [el('p', { className: 'card glass', textContent: 'لسه مفيش فيديوهات مضافة. شوف الجديد على الحساب.' })]));
    const item = (n) => el('a', { className: 'note glass', href: n.url, target: '_blank', rel: 'noopener', dir: 'rtl' },
      el('strong', { textContent: n.title }), el('div', { textContent: n.body }));
    $('#notes').replaceChildren(...(notes.length ? notes.map(item) : [el('p', { className: 'card', textContent: 'مفيش إشعارات لسه.' })]));
    $('#lockNotes').replaceChildren(...notes.slice(0, 2).map(item));
  } catch {
    $('#videos').replaceChildren(el('p', { className: 'card glass', textContent: 'تعذر تحميل الفيديوهات. اتأكد من الإنترنت.' }));
  }
}
$('#appTiktok').onclick = () => { show('tiktok'); refresh(); };
function openCenter() { show('center'); refresh(); updateStatus(); }

/* ---- real push subscription ---- */
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const registration = 'serviceWorker' in navigator ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready) : null;

function setStatus(text, subscribed = false) {
  $('#pushStatus').textContent = text;
  $('#modalStatus').textContent = text;
  $('#btnSubscribe').hidden = subscribed;
  $('#btnUnsubscribe').hidden = !subscribed;
}
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
}
const save = (sub) => post('/api/subscribe', { subscription: sub.toJSON(), visitorId, deviceId });

async function updateStatus() {
  if (!supported) return setStatus('المتصفح ده مش بيدعم الإشعارات. على iPhone لازم تضيف الموقع للشاشة الرئيسية الأول.');
  if (Notification.permission === 'denied') return setStatus('الإشعارات مرفوضة. فعّلها من إعدادات الموقع في المتصفح.');
  try {
    const sub = await (await registration).pushManager.getSubscription();
    if (!sub) return setStatus('الإشعارات غير مفعلة.');
    if (store.get('optedOut') === '1') return setStatus('الإشعارات غير مفعلة.');
    await save(sub); // re-sync, so a server reset or app restart does not lose it
    setStatus('✅ الإشعارات مفعلة على الجهاز ده.', true);
  } catch {
    setStatus('تعذر التأكد من الاشتراك مع السيرفر.');
  }
}
async function subscribe() {
  if (!supported) return updateStatus();
  const buttons = [$('#btnSubscribe'), $('#modalSubscribe')];
  buttons.forEach((b) => (b.disabled = true));
  try {
    setStatus('جاري التفعيل...');
    // Permission is requested first, directly from the click.
    if ((await Notification.requestPermission()) !== 'granted') return setStatus('لم يتم منح إذن الإشعارات.');
    const reg = await registration;
    const { vapidPublicKey } = await getJson('/api/config');
    const key = Uint8Array.from(atob(vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
    await save(sub);
    store.set('optedOut', '0');
    setStatus('✅ الإشعارات مفعلة على الجهاز ده.', true);
    island('✅ تم تفعيل الإشعارات');
  } catch (e) {
    setStatus(`فشل التفعيل: ${e.message}`);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}
$('#btnSubscribe').onclick = subscribe;
$('#modalSubscribe').onclick = subscribe;
$('#btnUnsubscribe').onclick = async () => {
  try {
    const sub = await (await registration).pushManager.getSubscription();
    if (sub) {
      await post('/api/unsubscribe', { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    store.set('optedOut', '1');
    setStatus('تم إلغاء الاشتراك.');
  } catch {
    setStatus('تعذر إلغاء الاشتراك. حاول تاني.');
  }
};
$('#modalClose').onclick = () => { $('#modal').hidden = true; store.set('welcomed', '1'); };

navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type !== 'push') return;
  if (power === 'on') { island('🔥 فيديو جديد من الروسي'); beep(1000); }
  refresh();
});
refresh();
updateStatus();
