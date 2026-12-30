// Community and content features. Public writes are rate limited; what visitors write is readable by the admin only.
const DAY = 24 * 3600 * 1000;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const https = (v) => /^https:\/\/[^\s"'<>]+$/.test(v) && v.length < 500;

export function setup(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, name TEXT, text TEXT, ok INTEGER, at INTEGER)');
  sql.exec('CREATE TABLE IF NOT EXISTS pics (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, at INTEGER)');
  sql.exec('CREATE TABLE IF NOT EXISTS hits (ip TEXT PRIMARY KEY, minute INTEGER, n INTEGER)');
}

export async function publicData(store) {
  const get = async (k, d) => (await store.storage.get(k)) ?? d;
  const info = await get('info', {});
  const poll = await get('poll', null);
  return {
    next: info.next || null, schedule: info.schedule || '', weekly: info.weekly || '', links: info.links || [], phrases: info.phrases || [],
    poll: poll && { id: poll.id, question: poll.question, options: poll.options, counts: poll.counts },
    hearts: await get('hearts', 0),
    quiz: info.quiz || [],
    call: await get('callVersion', 0),
    stories: store.sql.exec('SELECT id FROM pics WHERE kind = ? AND at > ? ORDER BY id', 'story', Date.now() - DAY).toArray().map((r) => r.id),
    gallery: store.sql.exec('SELECT id FROM pics WHERE kind = ? ORDER BY id DESC', 'gallery').toArray().map((r) => r.id),
  };
}

function limited(store, ip) {
  const minute = Math.floor(Date.now() / 60000);
  const row = store.sql.exec('SELECT minute, n FROM hits WHERE ip = ?', ip).toArray()[0];
  const n = row && row.minute === minute ? row.n + 1 : 1;
  store.sql.exec('DELETE FROM hits WHERE minute < ?', minute - 1);
  store.sql.exec('INSERT OR REPLACE INTO hits (ip, minute, n) VALUES (?, ?, ?)', ip, minute, n);
  return n > 15;
}

export async function publicPost(store, path, body, ip, json) {
  if (!['/heart', '/vote', '/ask', '/guest', '/tap'].includes(path)) return null;
  if (limited(store, ip)) return json({ error: 'استنى دقيقة وجرب تاني' }, 429);
  if (path === '/heart') {
    const hearts = ((await store.storage.get('hearts')) || 0) + 1;
    await store.storage.put('hearts', hearts);
    return json({ hearts });
  }
  if (path === '/tap') {
    const name = clip(body.name, 20), taps = (await store.storage.get('taps')) || {};
    if (name && (name in taps || Object.keys(taps).length < 30)) { taps[name] = (taps[name] || 0) + 1; await store.storage.put('taps', taps); }
    return json({ ok: true });
  }
  if (path === '/vote') {
    const poll = await store.storage.get('poll');
    if (!poll || poll.id !== body.poll || !Number.isInteger(body.option) || !(body.option >= 0 && body.option < poll.options.length)) return json({ error: 'التصويت ده خلص' }, 400);
    poll.counts[body.option]++;
    await store.storage.put('poll', poll);
    return json({ counts: poll.counts });
  }
  const type = path === '/guest' ? 'guest' : body.type === 'challenge' ? 'challenge' : 'question';
  const text = clip(body.text, 300);
  if (!text) return json({ error: 'اكتب حاجة الأول' }, 400);
  if (store.sql.exec('SELECT COUNT(*) AS n FROM msgs').one().n >= 1000) return json({ error: 'الصندوق مليان دلوقتي' }, 503);
  store.sql.exec('INSERT INTO msgs (type, name, text, ok, at) VALUES (?, ?, ?, 0, ?)', type, type === 'guest' ? clip(body.name, 30) : '', text, Date.now());
  return json({ ok: true });
}

export async function image(store, id) {
  const bytes = await store.storage.get('pic:' + id);
  return bytes ? new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' } }) : null;
}

export async function admin(store, path, body, json) {
  const { sql, storage } = store;
  if (path === '/admin/inbox') {
    return json({
      messages: sql.exec('SELECT id, type, name, text, ok FROM msgs ORDER BY id DESC LIMIT 200').toArray(),
      taps: (await storage.get('taps')) || {},
    });
  }
  if (path === '/admin/moderate') {
    sql.exec('DELETE FROM msgs WHERE id = ?', Number(body.id));
    return json({ ok: true });
  }
  if (path === '/admin/info') {
    const info = (await storage.get('info')) || {};
    if ('schedule' in body) info.schedule = clip(body.schedule, 600);
    if ('phrases' in body) info.phrases = (Array.isArray(body.phrases) ? body.phrases : []).map((p) => clip(p, 80)).filter(Boolean).slice(0, 20);
    if ('next' in body) {
      const at = Date.parse(body.next?.at);
      info.next = at ? { at, title: clip(body.next.title, 80) || 'اللايف الجاي' } : null;
    }
    if ('links' in body) info.links = (Array.isArray(body.links) ? body.links : []).map((l) => ({ name: clip(l?.name, 14), url: clip(l?.url, 500) })).filter((l) => l.name && https(l.url)).slice(0, 4);
    if ('weekly' in body) info.weekly = body.weekly || '';
    if ('quiz' in body) info.quiz = (Array.isArray(body.quiz) ? body.quiz : []).map((x) => ({ q: clip(x?.q, 100), right: clip(x?.right, 50), wrong: (Array.isArray(x?.wrong) ? x.wrong : []).map((w) => clip(w, 50)).filter(Boolean).slice(0, 2) })).filter((x) => x.q && x.right && x.wrong.length).slice(0, 5);
    await storage.put('info', info);
    return json({ ok: true, links: (info.links || []).length, quiz: (info.quiz || []).length });
  }
  if (path === '/admin/poll') {
    const question = clip(body.question, 120), options = (Array.isArray(body.options) ? body.options : []).map((o) => clip(o, 50)).filter(Boolean).slice(0, 4);
    if (!question && !options.length) { await storage.delete('poll'); return json({ ok: true }); }
    if (!question || options.length < 2) return json({ error: 'اكتب السؤال واختيارين على الأقل' }, 400);
    await storage.put('poll', { id: Date.now(), question, options, counts: options.map(() => 0) });
    return json({ ok: true });
  }
  if (path === '/admin/unpic') {
    sql.exec('DELETE FROM pics WHERE id = ?', Number(body.id));
    await storage.delete('pic:' + Number(body.id));
    return json({ ok: true });
  }
  return null;
}

export async function addPicture(store, text, json) {
  let body = {};
  try { body = JSON.parse(text); } catch {}
  const kind = body.kind === 'gallery' ? 'gallery' : 'story';
  const found = String(body.image || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!found || body.image.length > 1400000) return json({ error: 'الصورة كبيرة أو مش مظبوطة' }, 400);
  const { sql, storage } = store;
  // Old stories go away; the gallery holds twelve.
  for (const old of sql.exec('SELECT id FROM pics WHERE kind = ? AND at < ?', 'story', Date.now() - DAY).toArray()) {
    await storage.delete('pic:' + old.id);
    sql.exec('DELETE FROM pics WHERE id = ?', old.id);
  }
  if (sql.exec('SELECT COUNT(*) AS n FROM pics WHERE kind = ?', kind).one().n >= 12) return json({ error: 'وصلت لـ 12 صورة، امسح واحدة الأول' }, 400);
  sql.exec('INSERT INTO pics (kind, at) VALUES (?, ?)', kind, Date.now());
  const { id } = sql.exec('SELECT MAX(id) AS id FROM pics').one();
  await storage.put('pic:' + id, Uint8Array.from(atob(found[1]), (c) => c.charCodeAt(0)));
  return json({ ok: true, id });
}

// The recorded voice message behind the "incoming call" screen.
export async function callAudio(store) {
  const audio = await store.storage.get('callAudio');
  return audio ? new Response(audio.bytes, { headers: { 'content-type': audio.type, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } }) : null;
}

export async function saveCall(store, text, json) {
  let body = {};
  try { body = JSON.parse(text); } catch {}
  if (body.remove) {
    await store.storage.delete('callAudio');
    await store.storage.delete('callVersion');
    return json({ ok: true });
  }
  const found = String(body.audio || '').match(/^data:((?:audio\/[\w.+-]{1,20})|video\/(?:mp4|3gpp|webm));base64,([A-Za-z0-9+/=]+)$/);
  if (!found || body.audio.length > 1800000) return json({ error: 'الملف كبير أو مش تسجيل صوت (أقصى حاجة حوالي دقيقة)' }, 400);
  await store.storage.put('callAudio', { type: found[1], bytes: Uint8Array.from(atob(found[2]), (c) => c.charCodeAt(0)) });
  await store.storage.put('callVersion', Date.now());
  return json({ ok: true });
}
