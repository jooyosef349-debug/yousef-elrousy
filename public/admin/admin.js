const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const form = $('#video');
let editing = null;
const say = (t) => ($('#msg').textContent = t);

async function api(path, method = 'GET', body) {
  const r = await fetch(`/api/admin/${path}`, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && path !== 'login') { $('#login').hidden = false; $('#dash').hidden = true; }
    throw new Error(data.error);
  }
  return data;
}
const run = (fn) => async (e) => {
  e?.preventDefault();
  try { await fn(e); } catch (err) { say(err.message); }
};
const result = (p) => (p ? `تم. نجح ${p.sent}، فشل ${p.failed}` : 'تم الحفظ');
const button = (text, fn) => el('button', { type: 'button', textContent: text, onclick: run(fn) });
const row = (text, ...buttons) => el('div', { className: 'row' }, el('span', { textContent: text }), el('span', {}, ...buttons));
const list = (sel, items) => $(sel).replaceChildren(...(items.length ? items : [row('لا يوجد')]));

async function load() {
  const d = await api('dashboard');
  $('#login').hidden = true;
  $('#dash').hidden = false;
  const labels = { subscribers: 'المشتركين', devices: 'الأجهزة المسجلة', sent: 'إرسال ناجح', failed: 'إرسال فاشل' };
  $('#stats').replaceChildren(...Object.entries(labels).map(([k, v]) => el('div', {}, el('b', { textContent: d.stats[k] }), v)));
  list('#videos', d.videos.map((v) => row(`${v.published_at} — ${v.title}`,
    button('تعديل', () => {
      editing = v.id;
      for (const k of ['url', 'title', 'description', 'published_at']) form.elements[k].value = v[k];
      form.elements.notify.checked = false;
      $('#formTitle').textContent = 'تعديل فيديو';
      form.scrollIntoView({ behavior: 'smooth' });
    }),
    button('🔔', async () => { if (confirm('تبعت إشعار لكل المشتركين؟')) { say(result(await api(`videos/${v.id}/notify`, 'POST'))); await load(); } }),
    button('حذف', async () => { if (confirm(`تحذف "${v.title}"؟`)) { await api(`videos/${v.id}`, 'DELETE'); await load(); } }),
  )));
  list('#subs', d.subscriptions.map((s) => row(`${s.created_at} — ${s.device_id.slice(0, 8)} — ${s.user_agent}`,
    button('حذف', async () => { if (confirm('تحذف الاشتراك؟')) { await api(`subscriptions/${s.id}`, 'DELETE'); await load(); } }))));
  list('#log', d.log.map((n) => row(`${n.created_at} UTC — ${n.title} ${n.body}${n.is_test ? ' (تجريبي)' : ''} — ✅${n.sent} ❌${n.failed}`)));
}

const dataUrl = (file) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = fail;
  r.readAsDataURL(file);
});

$('#login').onsubmit = run(async (e) => {
  await api('login', 'POST', { password: e.target.password.value });
  e.target.reset();
  say('');
  await load();
});
form.onsubmit = run(async () => {
  const f = Object.fromEntries(new FormData(form));
  const body = { url: f.url, title: f.title, description: f.description, published_at: f.published_at, notify: !!f.notify };
  if (f.file.size > 2_000_000) throw new Error('الصورة أكبر من 2MB');
  if (f.file.size) body.image = await dataUrl(f.file);
  const submit = form.querySelector('.primary');
  submit.disabled = true;
  try {
    if (editing) {
      await api(`videos/${editing}`, 'PUT', body);
      say(body.notify ? result(await api(`videos/${editing}/notify`, 'POST')) : 'تم التعديل');
    } else say(result((await api('videos', 'POST', body)).push));
    form.reset();
    await load();
  } finally { submit.disabled = false; }
});
form.onreset = () => { editing = null; $('#formTitle').textContent = 'إضافة فيديو'; };
$('#testMine').onclick = run(async () => {
  const sub = await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager.getSubscription();
  if (!sub) throw new Error('فعّل الإشعارات من الموقع على الجهاز ده الأول');
  say(result(await api('test', 'POST', { endpoint: sub.endpoint })));
  await load();
});
$('#testAll').onclick = run(async () => { if (confirm('تبعت تجربة لكل المشتركين؟')) { say(result(await api('test', 'POST', {}))); await load(); } });
$('#logout').onclick = run(async () => { await api('logout', 'POST', {}); location.reload(); });
run(load)();
