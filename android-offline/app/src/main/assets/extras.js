// The three folders (audience, content, tools) and their admin controls.
(() => {
  const API = 'https://yousef-elrousy.jooyosef349.workers.dev';
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let data = { guests: [], stories: [], gallery: [], links: [], phrases: [], hearts: 0 };
  const baseLines = [...(window.cheerLines || [])];

  document.head.append(el('style', { textContent: `
.ov{position:fixed;inset:0;z-index:98;background:#0c0c12;color:#fff;display:flex;flex-direction:column;font-family:system-ui,sans-serif;direction:rtl}
.ov .top{display:flex;gap:14px;align-items:center;padding:14px 16px;font-weight:800}
.ov .top button{background:none;border:0;color:#4ea1ff;font:inherit}
.ov .body{flex:1;overflow:auto;padding:0 16px 28px;touch-action:pan-y}
.ov input,.ov textarea,.ov select{font:inherit;font-size:16px;width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #444;background:#17171f;color:#fff;margin-bottom:8px;user-select:text}
.btnx{display:block;width:100%;box-sizing:border-box;border:0;border-radius:14px;padding:13px;margin:6px 0;font:700 16px system-ui,sans-serif;background:var(--accent,#fe2c55);color:#fff;text-align:center;text-decoration:none}
.btnx.grey{background:#2b2b36}
.cardx{background:#17171f;border-radius:16px;padding:14px;margin:10px 0;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}
.menu{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.menu button{border:0;border-radius:18px;background:#1c1c27;color:#fff;padding:20px 8px;font:700 15px system-ui,sans-serif}.menu b{display:block;font-size:32px;margin-bottom:6px}
.ov img,.ov canvas{max-width:100%;border-radius:14px}.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.grid3 img{width:100%;height:120px;object-fit:cover}
#game{position:relative;height:60vh;background:#111118;border-radius:18px;overflow:hidden;touch-action:none}#game img{position:absolute;width:70px;height:92px;object-fit:cover}
#island.live{width:150px;background:#c4121f;color:#fff;font-weight:800}
.wall b{filter:var(--wallfilter,none)}
.btn.primary{background:var(--accent,#fe2c55)!important}` }));

  async function api(path, body) {
    let r;
    try { r = await fetch(API + path, body ? { method: 'POST', body: JSON.stringify(body) } : { cache: 'no-store' }); } catch { throw new Error('مفيش اتصال. اتأكد من النت.'); }
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'حصلت مشكلة');
    return d;
  }

  // ---- overlay screens ----
  let timers = [];
  const close = () => { timers.forEach(clearInterval); timers = []; $('.ov')?.remove(); };
  function open(title, back) {
    close();
    const body = el('div', { className: 'body' });
    document.body.append(el('section', { className: 'ov' }, el('div', { className: 'top' }, el('button', { textContent: '‹ رجوع', onclick: back || close }), el('span', { textContent: title })), body));
    return body;
  }
  const note = (body, text) => { $('.note', body)?.remove(); const p = el('p', { className: 'cardx note', textContent: text }); body.append(p); p.scrollIntoView({ block: 'nearest' }); };
  const button = (text, onclick, cls = 'btnx') => el('button', { type: 'button', className: cls, textContent: text, onclick });
  const link = (text, href, cls = 'btnx') => el('a', { className: cls, textContent: text, href, target: '_blank', rel: 'noopener' });
  const card = (text) => el('div', { className: 'cardx', textContent: text });
  function menu(title, items) {
    const body = open(title);
    body.append(el('div', { className: 'menu' }, ...items.map(([icon, name, go]) => el('button', { type: 'button', onclick: () => go(() => menu(title, items)) }, el('b', { textContent: icon }), name))));
  }

  // ---- audience ----
  function sendBox(title, type, hint, back) {
    const body = open(title, back), text = el('textarea', { rows: 4, maxLength: 300, placeholder: hint });
    body.append(text, button('ابعت', async () => {
      try { await api('/ask', { type, text: text.value }); text.value = ''; note(body, 'وصلت للروسي ✅ من غير اسمك.'); } catch (e) { note(body, e.message); }
    }));
  }
  function guestbook(back) {
    const body = open('دفتر المحبين', back), name = el('input', { maxLength: 30, placeholder: 'اسمك' }), text = el('textarea', { rows: 3, maxLength: 300, placeholder: 'اكتب رسالتك' });
    body.append(name, text, button('ابعت', async () => {
      try { await api('/guest', { name: name.value, text: text.value }); text.value = ''; note(body, 'وصلت ✅ هتظهر بعد ما الروسي يوافق عليها.'); } catch (e) { note(body, e.message); }
    }), ...data.guests.map((g) => card((g.name || 'حبيب') + ':\n' + g.text)));
  }
  function poll(back) {
    const body = open('التصويت', back), p = data.poll;
    if (!p) return body.append(card('مفيش تصويت دلوقتي.'));
    const voted = store.get('voted') === String(p.id), total = p.counts.reduce((a, b) => a + b, 0);
    body.append(card(p.question), ...p.options.map((o, i) => voted
      ? card(o + ' — ' + p.counts[i] + ' صوت (' + (total ? Math.round((p.counts[i] * 100) / total) : 0) + '%)')
      : button(o, async () => {
        try { p.counts = (await api('/vote', { poll: p.id, option: i })).counts; store.set('voted', p.id); poll(back); } catch (e) { note(body, e.message); }
      }, 'btnx grey')));
  }
  function hearts(back) {
    const body = open('قلوب للروسي', back), count = el('p', { style: 'font-size:44px;text-align:center', textContent: '❤️ ' + data.hearts });
    body.append(count, button('ابعت قلب', async () => {
      try { data.hearts = (await api('/heart', {})).hearts; count.textContent = '❤️ ' + data.hearts; } catch (e) { note(body, e.message); }
    }));
  }
  function game(back) {
    const body = open('امسك الروسي', back), info = card('أعلى سكور ليك: ' + (store.get('best') || 0)), area = el('div', { id: 'game' });
    let score = 0, left = 0;
    const target = el('img', { src: 'about.jpg', alt: '' });
    const move = () => { target.style.left = Math.random() * (area.clientWidth - 70) + 'px'; target.style.top = Math.random() * (area.clientHeight - 92) + 'px'; };
    target.onpointerdown = () => { if (left > 0) { score++; move(); } };
    area.append(target);
    body.append(info, button('ابدأ (20 ثانية)', () => {
      timers.forEach(clearInterval); score = 0; left = 20; move();
      timers = [setInterval(() => {
        left--; info.textContent = 'الوقت: ' + left + ' · السكور: ' + score;
        if (left % 2 === 0) move();
        if (left <= 0) { timers.forEach(clearInterval); const best = Math.max(score, Number(store.get('best')) || 0); store.set('best', best); info.textContent = 'خلصنا! السكور: ' + score + ' · أعلى سكور ليك: ' + best; }
      }, 1000)];
    }), area);
    move();
  }

  // ---- content ----
  function story(back) {
    const body = open('ستوري', back);
    if (!data.stories.length) return body.append(card('مفيش ستوري دلوقتي.'));
    let i = 0;
    const img = el('img', { alt: 'ستوري', style: 'width:100%' }), where = el('p', { style: 'text-align:center' });
    const show = () => { img.src = API + '/img/' + data.stories[i]; where.textContent = i + 1 + ' / ' + data.stories.length; };
    img.onclick = () => { i = (i + 1) % data.stories.length; show(); };
    timers = [setInterval(img.onclick, 5000)];
    show(); body.append(where, img);
  }
  function gallery(back) {
    const body = open('الصور', back);
    if (!data.gallery.length) return body.append(card('لسه مفيش صور.'));
    body.append(el('div', { className: 'grid3' }, ...data.gallery.map((id) => el('img', { src: API + '/img/' + id, alt: '', loading: 'lazy', onclick: () => open('الصور', () => gallery(back)).append(el('img', { src: API + '/img/' + id, alt: '', style: 'width:100%' })) }))));
  }
  const embed = (id) => el('iframe', { src: 'https://www.tiktok.com/embed/v2/' + String(id).replace(/\D/g, ''), title: 'فيديو الأسبوع', style: 'width:100%;height:700px;border:0;border-radius:16px;background:#fff' });
  function weekly(back) {
    const body = open('فيديو الأسبوع', back);
    body.append(data.weekly ? embed(data.weekly) : card('لسه مختارش فيديو الأسبوع.'));
  }
  function nextLive(back) {
    const body = open('اللايف الجاي', back), n = data.next;
    if (!n || n.at < Date.now() - 3600e3) return body.append(card('لسه مفيش ميعاد.'));
    const left = el('p', { style: 'font-size:30px;font-weight:800;text-align:center' });
    const draw = () => {
      const s = Math.max(0, Math.floor((n.at - Date.now()) / 1000));
      left.textContent = s ? Math.floor(s / 86400) + ' يوم ' + Math.floor((s % 86400) / 3600) + ' ساعة ' + Math.floor((s % 3600) / 60) + ' دقيقة ' + (s % 60) + ' ثانية' : 'اللايف بدأ 🔴';
    };
    draw(); timers = [setInterval(draw, 1000)];
    const stamp = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
    body.append(card(n.title + '\n' + new Date(n.at).toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'short' })), left,
      link('⏰ فكرني (تقويم جوجل)', 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('لايف الروسي: ' + n.title) + '&dates=' + stamp(n.at) + '/' + stamp(n.at + 3600e3)));
  }
  const schedule = (back) => open('جدول اللايفات', back).append(card(data.schedule || 'لسه مفيش جدول.'));

  // ---- tools ----
  function camera(back) {
    const body = open('كاميرا الروسي', back), file = el('input', { type: 'file', accept: 'image/*' });
    file.setAttribute('capture', 'user');
    const canvas = el('canvas', { hidden: true });
    file.onchange = async () => {
      try {
        const img = await createImageBitmap(file.files[0]), k = Math.min(1, 1200 / Math.max(img.width, img.height));
        canvas.width = img.width * k; canvas.height = img.height * k; canvas.hidden = false;
        const c = canvas.getContext('2d');
        c.drawImage(img, 0, 0, canvas.width, canvas.height);
        const g = c.createLinearGradient(0, 0, 0, canvas.height);
        g.addColorStop(0, 'rgba(254,44,85,.18)'); g.addColorStop(.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.75)');
        c.fillStyle = g; c.fillRect(0, 0, canvas.width, canvas.height);
        c.strokeStyle = '#ff7a2f'; c.lineWidth = canvas.width / 60; c.strokeRect(0, 0, canvas.width, canvas.height);
        c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '800 ' + canvas.width / 12 + 'px Arial';
        c.fillText('THE RUSSIAN IS HERE.', canvas.width / 2, canvas.height - canvas.width / 14, canvas.width * .92);
        note(body, 'خد سكرين شوت للصورة، أو دوس مشاركة لو ظهرت.');
        if (navigator.canShare) canvas.toBlob((blob) => {
          const pic = new File([blob], 'elrousy.jpg', { type: 'image/jpeg' });
          if (navigator.canShare({ files: [pic] })) body.append(button('مشاركة', () => navigator.share({ files: [pic] }).catch(() => {})));
        }, 'image/jpeg', .9);
      } catch { note(body, 'الصورة دي مش راضية تفتح.'); }
    };
    body.append(card('اختار أو صور صورة، وهتاخد فلتر الروسي. صورتك بتفضل على موبايلك ومبتترفعش.'), file, canvas);
  }
  const themes = [['الأحمر الأصلي', '#fe2c55', 'none'], ['أزرق', '#1877f2', 'hue-rotate(20deg) saturate(1.4)'], ['بنفسجي', '#7b5cff', 'hue-rotate(60deg) saturate(1.3)'], ['أخضر', '#0f9d58', 'hue-rotate(-80deg)'], ['أبيض وأسود', '#555', 'grayscale(1)']];
  function paint(i) {
    const [, accent, filter] = themes[i] || themes[0];
    document.documentElement.style.setProperty('--accent', accent);
    document.documentElement.style.setProperty('--wallfilter', filter);
  }
  paint(Number(store.get('theme')) || 0);
  const colors = (back) => open('لون الفون', back).append(...themes.map(([name, accent], i) => el('button', { type: 'button', className: 'btnx', style: 'background:' + accent, textContent: name, onclick: () => { paint(i); store.set('theme', i); } })));
  const sponsor = (back) => open('للإعلانات', back).append(card('عاوز تعلن مع الروسي؟ ابعت على واتساب، والرسالة جاهزة.'), link('افتح واتساب', 'https://wa.me/201146658306?text=' + encodeURIComponent('أهلاً يوسف، عندي عرض إعلان:')));

  // ---- home icons ----
  const apps = $('.apps');
  const icon = (id, glyph, label, colorsCss, onclick) => el('button', { type: 'button', className: 'app', id, onclick },
    el('span', { className: 'ico', style: 'background:' + colorsCss + ';font-size:34px', textContent: glyph }), el('small', { textContent: label }));
  apps.append(
    icon('appFans', '💬', 'الجمهور', 'linear-gradient(135deg,#ec4899,#8b5cf6)', () => menu('الجمهور', [
      ['❓', 'اسأل الروسي', (b) => sendBox('اسأل الروسي', 'question', 'سؤالك (من غير اسم)', b)],
      ['🔥', 'اقترح تحدي', (b) => sendBox('اقترح تحدي', 'challenge', 'التحدي اللي عاوزه', b)],
      ['📊', 'التصويت', poll], ['📖', 'دفتر المحبين', guestbook], ['❤️', 'قلوب', hearts], ['🎮', 'امسك الروسي', game]])),
    icon('appMedia', '🎬', 'المحتوى', 'linear-gradient(135deg,#0ea5e9,#1e3a8a)', () => menu('المحتوى', [
      ['⭕', 'ستوري', story], ['🖼️', 'الصور', gallery], ['⭐', 'فيديو الأسبوع', weekly], ['⏳', 'اللايف الجاي', nextLive], ['🗓️', 'جدول اللايفات', schedule]])),
    icon('appTools', '🧰', 'أدوات', 'linear-gradient(135deg,#64748b,#1f2937)', () => menu('أدوات', [
      ['📷', 'كاميرا الروسي', camera], ['🎨', 'لون الفون', colors], ['🤝', 'للإعلانات', sponsor]])));

  // Which icons people actually tap (names only).
  apps.addEventListener('click', (e) => {
    const name = e.target.closest('.app')?.querySelector('small')?.textContent;
    if (name && location.protocol === 'https:') fetch(API + '/tap', { method: 'POST', body: JSON.stringify({ name }) }).catch(() => {});
  });

  // ---- live data: extra platform icons, cheer phrases, story ring ----
  async function load() {
    try {
      data = await api('/extras');
      apps.querySelectorAll('.extraLink').forEach((n) => n.remove());
      for (const l of data.links) {
        const a = link('', l.url, 'app extraLink');
        a.append(el('span', { className: 'ico', style: 'background:#2b2b36;font:800 30px Arial', textContent: l.name[0] }), el('small', { textContent: l.name }));
        apps.append(a);
      }
      if (window.cheerLines) window.cheerLines.splice(0, window.cheerLines.length, ...(data.phrases.length ? data.phrases : baseLines));
      $('#appMedia .ico').style.boxShadow = data.stories.length ? '0 0 0 3px #ff7a2f' : '';
    } catch {}
  }
  load();
  addEventListener('site-changed', load);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  setInterval(() => { if (!document.hidden) load(); }, 180000);

  // Dynamic Island shows the live, and a short tune plays when a message bubble arrives.
  const island = $('#island'), bar = $('.liveBar');
  if (island && bar) {
    const sync = () => { island.classList.toggle('live', !bar.hidden); $('#islandText').textContent = bar.hidden ? '' : '🔴 لايف'; };
    new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
  new MutationObserver((list) => {
    if (!list.some((m) => [...m.addedNodes].some((n) => n.id === 'dm')) || store.get('silent') === '1') return;
    try {
      const ctx = new AudioContext();
      [784, 988, 1319, 988, 1568].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .11;
        o.frequency.value = f; g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + .16);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .18);
      });
    } catch {}
  }).observe($('#screen'), { childList: true });

  // ---- admin controls (added after the password is accepted) ----
  addEventListener('admin-ready', () => {
    if ($('#admMore')) return;
    const call = window.admCall, box = el('div', { id: 'admMore' }), status = () => $('#admStatus');
    const say = (t) => { status().textContent = t; status().scrollIntoView({ block: 'nearest' }); };
    const run = (work) => async () => { try { await work(); window.dispatchEvent(new Event('site-changed')); } catch (e) { say(e.message); } };
    const input = (placeholder, type = 'text') => el('input', { placeholder, type });
    const area = (placeholder) => el('textarea', { placeholder, rows: 4 });
    const save = (label, work) => button(label, run(work), 'btn primary');
    const section = (title, ...kids) => el('form', { onsubmit: (e) => e.preventDefault() }, el('b', { textContent: title }), ...kids);

    const inbox = el('div');
    const loadInbox = async () => {
      const d = await call('/admin/inbox');
      const kinds = { question: '❓ سؤال', challenge: '🔥 تحدي', guest: '📖 دفتر' };
      inbox.replaceChildren(...d.messages.map((m) => el('div', { className: 'cardx' }, (kinds[m.type] || '') + (m.name ? ' من ' + m.name : '') + '\n' + m.text,
        m.type === 'guest' && !m.ok ? button('اعرضها للناس', run(async () => { await call('/admin/moderate', { id: m.id, action: 'approve' }); await loadInbox(); })) : null,
        button('امسح', run(async () => { await call('/admin/moderate', { id: m.id }); await loadInbox(); }), 'btnx grey'))));
      if (!d.messages.length) inbox.append(card('مفيش رسايل لسه.'));
      const taps = Object.entries(d.taps).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ': ' + v).join('\n');
      inbox.append(card('أكتر أيقونات اتداس عليها:\n' + (taps || 'لسه مفيش')));
    };

    const file = input('', 'file'), kind = el('select', {}, el('option', { value: 'story', textContent: 'ستوري (24 ساعة)' }), el('option', { value: 'gallery', textContent: 'معرض الصور' })), pics = el('div', { className: 'grid3' });
    file.accept = 'image/*';
    const loadPics = async () => {
      const d = await api('/extras');
      pics.replaceChildren(...[...d.stories, ...d.gallery].map((id) => el('img', { src: API + '/img/' + id, alt: '', title: 'دوس للمسح', onclick: run(async () => { await call('/admin/unpic', { id }); await loadPics(); say('اتمسحت ✅'); }) })));
    };
    const shrink = async (f) => {
      const img = await createImageBitmap(f);
      let side = 1600, q = .82, out;
      do {
        const k = Math.min(1, side / Math.max(img.width, img.height)), c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q); side *= .8; q -= .05;
      } while (out.length > 1300000);
      return out;
    };

    const when = input('', 'datetime-local'), title = input('اسم اللايف'), sched = area('جدول اللايفات، كل يوم في سطر'), phrases = area('جملك إنت، كل جملة في سطر'), weekly = input('لينك فيديو الأسبوع');
    const links = [0, 1, 2, 3].map(() => [input('اسم المنصة (Instagram)'), input('https://...', 'url')]);
    const question = input('سؤال التصويت'), options = [0, 1, 2, 3].map((i) => input('اختيار ' + (i + 1)));
    box.append(
      section('📥 رسايل الجمهور والإحصائيات', button('حدّث', run(loadInbox), 'btn'), inbox),
      section('🖼️ ستوري وصور', kind, file, save('ارفع الصورة', async () => {
        if (!file.files[0]) throw new Error('اختار صورة الأول');
        say('بنرفع...'); await call('/admin/pic', { kind: kind.value, image: await shrink(file.files[0]) }); file.value = ''; await loadPics(); say('اترفعت ✅');
      }), el('small', { textContent: 'دوس على أي صورة تحت علشان تمسحها' }), pics),
      section('⏳ ميعاد اللايف الجاي', when, title, save('حفظ الميعاد', async () => { await call('/admin/info', { next: { at: when.value ? new Date(when.value).toISOString() : '', title: title.value } }); say('اتحفظ ✅'); })),
      section('🗓️ جدول اللايفات', sched, save('حفظ الجدول', async () => { await call('/admin/info', { schedule: sched.value }); say('اتحفظ ✅'); })),
      section('✍️ جمل شاشة القفل', phrases, save('حفظ الجمل', async () => { await call('/admin/info', { phrases: phrases.value.split('\n') }); say('اتحفظت ✅'); })),
      section('⭐ فيديو الأسبوع', weekly, save('حفظ الفيديو', async () => { await call('/admin/info', { weekly: weekly.value }); say('اتحفظ ✅'); })),
      section('🔗 منصات جديدة', ...links.flat(), save('حفظ اللينكات', async () => { const d = await call('/admin/info', { links: links.map(([n, u]) => ({ name: n.value, url: u.value })) }); say('ظهر ' + d.links + ' لينك ✅'); })),
      section('📊 تصويت جديد', question, ...options, save('انشر التصويت', async () => { await call('/admin/poll', { question: question.value, options: options.map((o) => o.value) }); say('اتحفظ ✅'); })));
    $('#admPanel').append(box);
    api('/extras').then((d) => {
      sched.value = d.schedule; phrases.value = d.phrases.join('\n'); title.value = d.next?.title || '';
      weekly.value = d.weekly ? 'https://www.tiktok.com/@2yosef242/video/' + d.weekly : '';
      if (d.next) when.value = new Date(d.next.at - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      d.links.forEach((l, i) => { links[i][0].value = l.name; links[i][1].value = l.url; });
      if (d.poll) { question.value = d.poll.question; d.poll.options.forEach((o, i) => { options[i].value = o; }); }
    }).catch(() => {});
    loadInbox().catch((e) => say(e.message)); loadPics().catch(() => {});
  });
})();
