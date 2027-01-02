// The two folders (audience, content) and their admin controls.
(() => {
  const API = 'https://yousef-elrousy.jooyosef349.workers.dev';
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let data = { stories: [], gallery: [], links: [], phrases: [], hearts: 0 };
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
.menu{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}#admFiles{grid-template-columns:repeat(3,1fr);margin-bottom:16px}#admFiles[hidden]{display:none}.menu button{border:0;border-radius:18px;background:#1c1c27;color:#fff;padding:20px 8px;font:700 15px system-ui,sans-serif}.menu b{display:block;font-size:32px;margin-bottom:6px}
.ov img,.ov canvas{max-width:100%;border-radius:14px}.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.grid3 img{width:100%;height:120px;object-fit:cover}
#game{position:relative;height:60vh;background:#111118;border-radius:18px;overflow:hidden;touch-action:none}#game img{position:absolute;width:70px;height:92px;object-fit:cover}
#island.live{width:150px;background:#c4121f;color:#fff;font-weight:800}` }));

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
    const body = open('رسالة للروسي', back), name = el('input', { maxLength: 30, placeholder: 'اسمك (لو حابب)' }), text = el('textarea', { rows: 4, maxLength: 300, placeholder: 'اكتب رسالتك' });
    body.append(card('رسالتك خاصة، بتظهر للروسي بس.'), name, text, button('ابعت', async () => {
      try { await api('/guest', { name: name.value, text: text.value }); text.value = ''; note(body, 'وصلت للروسي ✅'); } catch (e) { note(body, e.message); }
    }));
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

  // ---- hidden room: five quick taps on the lock screen clock ----
  function secretRoom() {
    const body = open('الأوضة السرية 🔑'), name = el('input', { maxLength: 30, placeholder: 'اسمك على تيك توك' });
    body.append(
      el('div', { style: 'text-align:center' }, el('img', { src: 'about.jpg', alt: '', style: 'width:170px;height:220px;object-fit:cover' }), el('h2', { textContent: 'لقيتها 👀' })),
      card('مش أي حد يوصل هنا. اكتب اسمك على تيك توك، عشان الروسي يعرف مين اللي لقاها وبالترتيب.\nالرسالة دي بتظهر للروسي بس.'),
      name,
      button('سجّل إني لقيتها', async () => {
        if (store.get('secret')) return note(body, 'إنت مسجّل خلاص ✅');
        if (!name.value.trim()) return note(body, 'اكتب اسمك الأول');
        try { await api('/guest', { name: name.value, text: '🔑 لقيت الأوضة السرية' }); store.set('secret', '1'); note(body, 'اتسجلت ✅ خلي السر بينا 🤫'); } catch (e) { note(body, e.message); }
      }));
  }
  let taps = 0, lastTap = 0;
  $('#lockTime')?.addEventListener('click', () => {
    const now = Date.now();
    taps = now - lastTap < 900 ? taps + 1 : 1;
    lastTap = now;
    if (taps >= 5) { taps = 0; secretRoom(); }
  });

  // ---- incoming call: plays the message the owner recorded ----
  function phoneCall() {
    if (!data.call) return open('مكالمة', close).append(card('الروسي لسه مسجلش رسالته. ارجعله قريب 📞'));
    close();
    const audio = new Audio();
    // Fetched while it rings, so that answering plays at once.
    fetch(API + '/call-audio?v=' + data.call).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => { audio.src = URL.createObjectURL(b); }).catch(() => { audio.src = API + '/call-audio?v=' + data.call; });
    const state = el('p', { style: 'opacity:.75;margin:6px 0', textContent: 'بيتصل بيك…' });
    const round = (glyph, label, color, onclick) => el('button', { type: 'button', style: 'border:0;background:none;color:#fff;font:700 14px system-ui', onclick },
      el('span', { textContent: glyph, style: 'display:flex;width:72px;height:72px;margin:0 auto 6px;border-radius:50%;align-items:center;justify-content:center;font-size:32px;background:' + color }), label);
    const end = () => { audio.pause(); close(); };
    const answer = round('📞', 'رد', '#22c55e', () => {
      clearInterval(timers[0]); answer.remove();
      let s = 0;
      timers = [setInterval(() => { s++; state.textContent = '0:' + String(s).padStart(2, '0'); }, 1000)];
      state.textContent = '0:00';
      audio.onended = () => { timers.forEach(clearInterval); state.textContent = 'المكالمة خلصت ❤️'; };
      audio.play().catch(() => { timers.forEach(clearInterval); state.textContent = 'التسجيل مشتغلش، جرب تاني'; });
    });
    const screen = el('section', { className: 'ov', id: 'callScreen', style: 'align-items:center;justify-content:space-between;padding:60px 20px 50px;background:linear-gradient(#1f2937,#05050a)' },
      el('div', { style: 'text-align:center' }, el('img', { src: 'about.jpg', alt: '', style: 'width:150px;height:150px;border-radius:50%;object-fit:cover' }),
        el('h2', { style: 'margin:16px 0 0;font-size:30px', textContent: 'الروسي' }), state, el('small', { style: 'opacity:.5', textContent: 'رسالة صوتية مسجلة' })),
      el('div', { style: 'display:flex;gap:80px;direction:ltr' }, round('✖', 'قفل', '#ef4444', end), answer));
    // Leaving the screen any other way (the Android back button) also stops the sound.
    screen.close = end;
    document.body.append(screen);
    new MutationObserver((_, o) => { if (!screen.isConnected) { audio.pause(); o.disconnect(); } }).observe(document.body, { childList: true });
    timers = [setInterval(() => navigator.vibrate?.(400), 1400)];
  }

  // ---- how well do you know him: the questions come from the admin ----
  function quiz() {
    const body = open('تعرف الروسي قد إيه؟', close), list = data.quiz || [];
    if (!list.length) return body.append(card('الأسئلة لسه متكتبتش. ارجعلها قريب 🧠'));
    let i = 0, right = 0;
    const next = () => {
      if (i === list.length) {
        const percent = Math.round((right * 100) / list.length);
        body.replaceChildren(el('p', { style: 'font-size:52px;font-weight:900;text-align:center', textContent: percent + '%' }),
          card('جاوبت ' + right + ' من ' + list.length + (percent === 100 ? '. إنت عارفه كويس أوي 🔥' : percent >= 50 ? '. مش بطال 😎' : '. محتاج تتابع أكتر 😂')),
          button('العب تاني', quiz, 'btnx grey'));
        return;
      }
      const x = list[i], options = [x.right, ...x.wrong].map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
      let done = false;
      const buttons = options.map((o) => button(o, () => {
        if (done) return;
        done = true;
        if (o === x.right) right++;
        buttons.forEach((b) => { if (b.textContent === x.right) b.style.background = '#16a34a'; else if (b.textContent === o) b.style.background = '#dc2626'; });
        timers = [setTimeout(() => { i++; next(); }, 900)];
      }, 'btnx grey'));
      body.replaceChildren(el('small', { textContent: 'سؤال ' + (i + 1) + ' من ' + list.length }), card(x.q), ...buttons);
    };
    next();
  }

  // ---- the owner's own card: only reachable from the admin panel ----
  function ownerCard(out) {
    function draw(who, photo) {
      const c = el('canvas', { width: 1080, height: 1350 }), g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, 1080, 1350);
      bg.addColorStop(0, '#2a0f0a'); bg.addColorStop(1, '#0a0708');
      g.fillStyle = bg; g.fillRect(0, 0, 1080, 1350);
      g.strokeStyle = '#ff7a3a'; g.lineWidth = 14; g.strokeRect(40, 40, 1000, 1270);
      g.textAlign = 'center'; g.direction = 'rtl';
      const text = (t, y, size, color, weight = 800) => { g.direction = /^[A-Z@]/.test(t) ? 'ltr' : 'rtl'; g.fillStyle = color; g.font = weight + ' ' + size + 'px system-ui, sans-serif'; g.fillText(t, 540, y, 920); };
      text('YOUSEF ELROUSY', 150, 68, '#fff', 900);
      text('THE RUSSIAN IS HERE.', 215, 40, '#ff7a3a');
      if (photo) {
        g.save(); g.beginPath(); g.arc(540, 560, 270, 0, 7); g.clip();
        const side = Math.min(photo.width, photo.height);
        g.drawImage(photo, (photo.width - side) / 2, Math.max(0, (photo.height - side) / 4), side, side, 270, 290, 540, 540);
        g.restore(); g.beginPath(); g.arc(540, 560, 276, 0, 7); g.stroke();
      }
      text('الكارنيه الرسمي', 940, 52, '#ffb08a');
      text(who, 1050, 92, '#fff', 900);
      text('@2yosef242', 1250, 46, '#fff');
      let url = '';
      try { url = c.toDataURL('image/png'); } catch {}
      const extra = [];
      if (url && navigator.canShare) {
        c.toBlob((blob) => {
          const file = new File([blob], 'russian-card.png', { type: 'image/png' });
          if (navigator.canShare({ files: [file] })) out.append(button('شارك الكارنيه', () => navigator.share({ files: [file] }).catch(() => {})));
        });
      }
      if (url && location.protocol === 'https:' && !/; wv\)/.test(navigator.userAgent)) extra.push(el('a', { className: 'btnx grey', textContent: 'نزّل الصورة', href: url, download: 'russian-card.png' }));
      out.replaceChildren(url ? el('img', { src: url, alt: 'كارنيه ' + who, style: 'width:100%' }) : c, ...extra, card('خد سكرين شوت وحطه ستوري 📸'));
      out.scrollIntoView({ block: 'nearest' });
    }
    const photo = new Image();
    photo.onload = () => draw('الروسي', photo);
    photo.onerror = () => draw('الروسي', null);
    photo.src = 'about.jpg';
  }

  // ---- fan card: the owner writes each fan's name; the server hands it over only for that fan's password ----
  async function drawCard({ image, name, no }) {
    const art = new Image();
    art.src = image;
    await art.decode();
    const view = el('canvas', { width: art.width, height: art.height, style: 'width:100%;margin-top:10px' });
    const ctx = view.getContext('2d'), k = view.width / 1536;
    ctx.drawImage(art, 0, 0);
    // The places of the name box and the member number are measured on the 1536 by 1024 design.
    const write = (text, box, at, color, font, direction) => {
      ctx.fillStyle = '#080808';
      ctx.fillRect(...box.map((v) => v * k));
      Object.assign(ctx, { fillStyle: color, textAlign: 'center', textBaseline: 'middle', direction, font: font[0] + ' ' + font[1] * k + 'px system-ui, sans-serif' });
      ctx.fillText(text, at[0] * k, at[1] * k, (box[2] - 20) * k);
    };
    write(name, [350, 526, 766, 100], [733, 576], '#f4f1ea', ['700', 70], 'rtl');
    write('2Y242' + String(no).padStart(4, '0'), [490, 712, 280, 46], [630, 734], '#e8e6e0', ['500', 38], 'ltr');
    return view;
  }
  // The app saves through its own bridge and a browser downloads. An older app has neither.
  function savable(view) {
    if (window.AppSave) {
      const b = button('احفظ الكارت في الصور', () => {
        b.textContent = window.AppSave.image(view.toDataURL('image/jpeg', .92)) ? 'اتحفظ في الصور ✅' : 'مقدرتش أحفظه، خد سكرين شوت';
      });
      return b;
    }
    if (window.APP_VERSION || /; wv\)/.test(navigator.userAgent)) return el('div', {}, card('عشان تحفظه في الصور نزّل آخر نسخة من التطبيق، أو خد سكرين شوت.'), link('نزّل آخر نسخة', 'https://github.com/jooyosef349-debug/yousef-elrousy/releases/latest/download/yousef-elrousy.apk'));
    return button('احفظ الكارت في الموبايل', () => view.toBlob((b) => { const a = el('a', { href: URL.createObjectURL(b), download: 'fan-card.jpg' }); document.body.append(a); a.click(); a.remove(); }, 'image/jpeg', .92));
  }
  // The password is kept on the fan's phone, so the card opens by itself next time, until the owner removes it.
  function fanCard() {
    const body = open('كارت المعجبين 🎫'), pass = el('input', { type: 'password', maxLength: 40, placeholder: 'كلمة السر' }), out = el('div');
    const show = async (password) => {
      try {
        const view = await drawCard(await api('/fancard', { password }));
        store.set('fanPass', password); $('.note', body)?.remove(); pass.value = '';
        out.replaceChildren(view, savable(view));
      } catch (e) {
        if (e.message === 'كلمة السر غلط' && password === store.get('fanPass')) store.set('fanPass', '');
        out.replaceChildren(); note(body, e.message);
      }
    };
    body.append(card('الكارت ده للمعجبين بس.\nاكتب كلمة السر اللي الروسي ادهالك.'), pass, button('افتح الكارت', () => show(pass.value)), out);
    if (store.get('fanPass')) show(store.get('fanPass'));
  }

  // ---- home icons ----
  const apps = $('.apps');
  const icon = (id, glyph, label, colorsCss, onclick) => el('button', { type: 'button', className: 'app', id, onclick },
    el('span', { className: 'ico', style: 'background:' + colorsCss + ';font-size:34px', textContent: glyph }), el('small', { textContent: label }));
  apps.append(
    icon('appFans', '💬', 'الجمهور', 'linear-gradient(135deg,#ec4899,#8b5cf6)', () => menu('الجمهور', [
      ['❓', 'اسأل الروسي', (b) => sendBox('اسأل الروسي', 'question', 'سؤالك (من غير اسم)', b)],
      ['🔥', 'اقترح تحدي', (b) => sendBox('اقترح تحدي', 'challenge', 'التحدي اللي عاوزه', b)],
      ['📊', 'التصويت', poll], ['💌', 'رسالة للروسي', guestbook], ['❤️', 'قلوب', hearts], ['🎮', 'امسك الروسي', game]])),
    icon('appMedia', '🎬', 'المحتوى', 'linear-gradient(135deg,#0ea5e9,#1e3a8a)', () => menu('المحتوى', [
      ['⭕', 'ستوري', story], ['🖼️', 'الصور', gallery], ['⭐', 'فيديو الأسبوع', weekly], ['⏳', 'اللايف الجاي', nextLive], ['🗓️', 'جدول اللايفات', schedule]])),
    icon('appFanCard', '🎫', 'كارت المعجبين', 'linear-gradient(135deg,#f59e0b,#b45309)', fanCard),
    icon('appCall', '📞', 'مكالمة', 'linear-gradient(135deg,#22c55e,#15803d)', phoneCall),
    icon('appQuiz', '🧠', 'تعرفني؟', 'linear-gradient(135deg,#6366f1,#312e81)', quiz));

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

  // ---- inside the admin: a grid of files, one for each section ----
  const mine = [['📥', 'الرسايل', '📥'], ['🔴', 'أنا لايف', '#admLive'], ['📣', 'ابعت إشعار', '#admSend'], ['⏳', 'ميعاد اللايف', '⏳'], ['🗓️', 'الجدول', '🗓️'],
    ['🎬', 'فيديوهاتي', '#admVideos'], ['⭐', 'فيديو الأسبوع', '⭐'], ['🖼️', 'ستوري وصور', '🖼️'], ['📞', 'المكالمة', '📞'], ['🧠', 'الأسئلة', '🧠'], ['📊', 'التصويت', '📊'],
    ['🪪', 'كارنيهي', '🪪'], ['🎫', 'كارت المعجبين', '🎫'], ['✍️', 'جمل القفل', '✍️'], ['🔗', 'اللينكات', '🔗'], ['🌄', 'الخلفية', '#admBg'], ['👤', 'مين أنا', '#admAbout']];
  let wanted = null;
  // Shows either the files, or the one section whose file was opened.
  function showFiles() {
    const panel = $('#admPanel'), files = $('#admFiles');
    if (!panel || !files) return;
    const match = (n) => !!wanted && (wanted[0] === '#' ? '#' + n.id === wanted : !!$('b', n)?.textContent.startsWith(wanted));
    files.hidden = !!wanted;
    [...panel.children].filter((n) => n !== files && n.id !== 'admMore').concat([...($('#admMore')?.children || [])]).forEach((n) => {
      n.hidden = n.id === 'admCount' ? !!wanted : !match(n);
    });
    $('#admStatus').textContent = '';
    $('#admin .scroll').scrollTop = 0;
    if (wanted === '📥') $('#admMore button')?.click();
  }
  function addFiles() {
    $('#admCount').after(el('div', { id: 'admFiles', className: 'menu' }, ...mine.map(([glyph, name, key]) =>
      el('button', { type: 'button', onclick: () => { wanted = key; showFiles(); } }, el('b', { textContent: glyph }), name))));
    showFiles();
  }
  // Back goes from a section to the files, and from the files out to the phone.
  // Caught before the page's own handler, which is attached later and would leave the admin.
  $('#admin .back').addEventListener('click', (e) => {
    if (!wanted) return;
    e.stopImmediatePropagation();
    wanted = null;
    showFiles();
  }, true);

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
      const kinds = { question: '❓ سؤال', challenge: '🔥 تحدي', guest: '💌 رسالة' };
      inbox.replaceChildren(...d.messages.map((m) => el('div', { className: 'cardx' }, (kinds[m.type] || '') + (m.name ? ' من ' + m.name : '') + '\n' + m.text,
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

    // Day and time are plain buttons: no system picker window to close or get lost in.
    const chips = (values, label) => {
      const row = el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;margin:4px 0' }), pick = { value: null, row };
      pick.set = (v) => { pick.value = v; [...row.children].forEach((b, i) => { b.style.background = values[i] === v ? '#fe2c55' : '#2b2b36'; }); };
      row.append(...values.map((v) => el('button', { type: 'button', textContent: label(v), style: 'border:0;border-radius:99px;padding:9px 13px;color:#fff;background:#2b2b36;font:700 14px system-ui', onclick: () => pick.set(v) })));
      return pick;
    };
    const day = chips([0, 1, 2, 3, 4, 5, 6], (n) => n === 0 ? 'النهارده' : n === 1 ? 'بكرة' : new Date(Date.now() + n * 864e5).toLocaleDateString('ar-EG', { weekday: 'long' }));
    const hour = chips([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], (n) => n.toLocaleString('ar-EG'));
    const half = chips(['am', 'pm'], (v) => v === 'am' ? 'صباحاً' : 'مساءً'), minute = chips([0, 15, 30, 45], (n) => ':' + String(n).padStart(2, '0'));
    half.set('pm'); minute.set(0);
    const chosen = () => {
      if (day.value === null || hour.value === null) throw new Error('اختار اليوم والساعة');
      const d = new Date(); d.setDate(d.getDate() + day.value); d.setHours((hour.value % 12) + (half.value === 'pm' ? 12 : 0), minute.value, 0, 0);
      if (d < new Date()) throw new Error('الميعاد ده عدى، اختار ميعاد جاي');
      return d.toISOString();
    };
    const title = input('اسم اللايف'), sched = area('جدول اللايفات، كل يوم في سطر'), phrases = area('جملك إنت، كل جملة في سطر'), weekly = input('لينك فيديو الأسبوع');
    const links = [0, 1, 2, 3].map(() => [input('اسم المنصة (Instagram)'), input('https://...', 'url')]);
    const quizFields = [1, 2, 3, 4, 5].map((n) => [input('سؤال ' + n), input('الإجابة الصح'), input('إجابة غلط'), input('إجابة غلط تانية')]);
    const voice = input('', 'file');
    voice.accept = 'audio/*';
    const asData = (f) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(new Error('مقدرتش أقرا الملف')); r.readAsDataURL(f); });
    const question = input('سؤال التصويت'), options = [0, 1, 2, 3].map((i) => input('اختيار ' + (i + 1)));
    const myCard = el('div');
    const fanFile = input('', 'file'), fanName = input('اسم المعجب'), fanPass = input('كلمة سر للمعجب ده (4 على الأقل)');
    fanFile.accept = 'image/*';
    fanName.maxLength = 24;
    const fanView = el('div'), fanList = el('div');
    const fanSend = async (body) => {
      const d = await call('/admin/fancard', body);
      fanList.replaceChildren(card(d.hasCard ? 'صورة الكارت متحفظة ✅ · المعجبين: ' + d.fans.length : 'لسه مرفعتش صورة الكارت'),
        ...d.fans.map((f) => el('div', { className: 'cardx' }, f.no + '. ' + f.name,
          button('اعرض الكارت', run(async () => { const view = await drawCard((await fanSend({ show: f.no })).added); fanView.replaceChildren(view, savable(view)); fanView.scrollIntoView({ block: 'nearest' }); })),
          button('امسح', run(() => fanSend({ removeFan: f.no })), 'btnx grey'))));
      return d;
    };
    box.append(
      section('🪪 كارنيهي', button('اعرض الكارنيه', () => ownerCard(myCard), 'btn primary'), myCard),
      section('🎫 كارت المعجبين', el('small', { textContent: '١) ارفع صورة الكارت مرة واحدة' }), fanFile,
        save('ارفع الكارت', async () => {
          if (!fanFile.files[0]) throw new Error('اختار صورة الكارت الأول');
          say('بنرفع...'); await fanSend({ image: await shrink(fanFile.files[0]) }); fanFile.value = ''; say('الكارت اترفع ✅');
        }),
        el('small', { textContent: '٢) لكل معجب: اكتب اسمه وكلمة سر خاصة بيه' }), fanName, fanPass,
        save('اعمل كارت للمعجب', async () => {
          if (!fanName.value.trim()) throw new Error('اكتب اسم المعجب');
          const d = await fanSend({ name: fanName.value, password: fanPass.value });
          const view = await drawCard(d.added); fanView.replaceChildren(view, savable(view)); fanName.value = ''; fanPass.value = ''; say('اتعمل ✅ ابعتله كلمة السر، أو سكرين شوت للكارت');
        }), fanView, fanList),
      section('📥 رسايل الجمهور والإحصائيات', button('حدّث', run(loadInbox), 'btn'), inbox),
      section('🖼️ ستوري وصور', kind, file, save('ارفع الصورة', async () => {
        if (!file.files[0]) throw new Error('اختار صورة الأول');
        say('بنرفع...'); await call('/admin/pic', { kind: kind.value, image: await shrink(file.files[0]) }); file.value = ''; await loadPics(); say('اترفعت ✅');
      }), el('small', { textContent: 'دوس على أي صورة تحت علشان تمسحها' }), pics),
      section('⏳ ميعاد اللايف الجاي', day.row, hour.row, half.row, minute.row, title,
        save('حفظ الميعاد', async () => { await call('/admin/info', { next: { at: chosen(), title: title.value } }); say('اتحفظ ✅'); }),
        button('امسح الميعاد', run(async () => { await call('/admin/info', { next: {} }); say('اتمسح ✅'); }), 'btn')),
      section('🗓️ جدول اللايفات', sched, save('حفظ الجدول', async () => { await call('/admin/info', { schedule: sched.value }); say('اتحفظ ✅'); })),
      section('✍️ جمل شاشة القفل', phrases, save('حفظ الجمل', async () => { await call('/admin/info', { phrases: phrases.value.split('\n') }); say('اتحفظت ✅'); })),
      section('⭐ فيديو الأسبوع', weekly, save('حفظ الفيديو', async () => { await call('/admin/info', { weekly: weekly.value }); say('اتحفظ ✅'); })),
      section('🔗 منصات جديدة', ...links.flat(), save('حفظ اللينكات', async () => { const d = await call('/admin/info', { links: links.map(([n, u]) => ({ name: n.value, url: u.value })) }); say('ظهر ' + d.links + ' لينك ✅'); })),
      section('📞 رسالة المكالمة', el('small', { textContent: 'سجّل بصوتك من مسجل الصوت في الموبايل (لحد دقيقة تقريباً) واختار الملف' }), voice,
        save('ارفع التسجيل', async () => {
          const f = voice.files[0];
          if (!f) throw new Error('اختار التسجيل الأول');
          if (f.size > 1300000) throw new Error('التسجيل كبير، خليه أقصر');
          say('بنرفع...');
          // Some recorders report no type or an odd one; the file is still sound.
          const raw = await asData(f), type = /^(audio\/[\w.+-]{1,20}|video\/(mp4|3gpp|webm))$/.test(f.type) ? f.type : 'audio/mp4';
          await call('/admin/call', { audio: 'data:' + type + ';base64,' + raw.slice(raw.indexOf(',') + 1) }); voice.value = ''; say('اترفع ✅ جربه من أيقونة مكالمة');
        }),
        button('امسح التسجيل', run(async () => { await call('/admin/call', { remove: true }); say('اتمسح ✅'); }), 'btn')),
      section('🧠 أسئلة تعرف الروسي', ...quizFields.flat(), save('حفظ الأسئلة', async () => {
        const d = await call('/admin/info', { quiz: quizFields.map(([q, right, a, b]) => ({ q: q.value, right: right.value, wrong: [a.value, b.value] })) });
        say('اتحفظ ' + d.quiz + ' سؤال ✅');
      })),
      section('📊 تصويت جديد', question, ...options, save('انشر التصويت', async () => { await call('/admin/poll', { question: question.value, options: options.map((o) => o.value) }); say('اتحفظ ✅'); })));
    $('#admPanel').append(box);
    addFiles();
    api('/extras').then((d) => {
      sched.value = d.schedule; phrases.value = d.phrases.join('\n'); title.value = d.next?.title || '';
      weekly.value = d.weekly ? 'https://www.tiktok.com/@2yosef242/video/' + d.weekly : '';
      if (d.next) {
        const at = new Date(d.next.at);
        day.set(Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5));
        hour.set(at.getHours() % 12 || 12); half.set(at.getHours() < 12 ? 'am' : 'pm'); minute.set(at.getMinutes());
      }
      (d.quiz || []).forEach((x, i) => { [x.q, x.right, ...x.wrong].forEach((v, k) => { if (quizFields[i]?.[k]) quizFields[i][k].value = v; }); });
      d.links.forEach((l, i) => { links[i][0].value = l.name; links[i][1].value = l.url; });
      if (d.poll) { question.value = d.poll.question; d.poll.options.forEach((o, i) => { options[i].value = o; }); }
    }).catch(() => {});
    loadInbox().catch((e) => say(e.message)); loadPics().catch(() => {});
    fanSend({}).catch(() => {});
  });
})();
