# Builds the public web page from the app page, without the buttons only the Android app can handle.
import os, re, shutil
s = open('android-offline/app/src/main/assets/index.html', encoding='utf-8').read()
# app.html is what the installed app loads, so it changes without reinstalling.
os.makedirs('_site', exist_ok=True)
open('_site/app.html', 'w', encoding='utf-8').write(s)
s = re.sub(r'\s*<a class="btn[^"]*" href="app://[^"]*">.*?</a>', '', s)
s = s.replace('١. فعّل جرس TikTok 🔔', 'فعّل جرس TikTok 🔔').replace('اعمل الخطوتين دول.', 'فعّل جرس الحساب على TikTok.')
s = s.replace('<meta charset="utf-8">', '<meta charset="utf-8"><title>YOUSEF ELROUSY</title><meta name="description" content="THE RUSSIAN IS HERE."><link rel="icon" href="icon.png"><meta property="og:type" content="website"><meta property="og:url" content="https://jooyosef349-debug.github.io/yousef-elrousy/"><meta property="og:title" content="YOUSEF ELROUSY"><meta property="og:description" content="THE RUSSIAN IS HERE. 🔥"><meta property="og:image" content="https://jooyosef349-debug.github.io/yousef-elrousy/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">')
# Download icon on the home screen, next to the other apps; "latest" always points at the newest build.
apk = 'https://github.com/jooyosef349-debug/yousef-elrousy/releases/latest/download/yousef-elrousy.apk'
icon = ('<a class="app" href="' + apk + '"><span class="ico" style="background:linear-gradient(135deg,#fe2c55,#ff7a2f)">'
        '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M12 3v12m0 0l-5-5m5 5l5-5M5 20h14"/></svg></span><small>تنزيل</small></a>')
s, n = re.subn(r'(<div class="apps">.*?)(\s*</div>)', lambda m: m[1] + icon + m[2], s, count=1, flags=re.S)
assert n == 1
s = s.replace('</body>', '<style>.apps{gap:20px}</style></body>') if '</body>' in s else s + '<style>.apps{gap:20px}</style>'
os.makedirs('_site', exist_ok=True)
open('_site/index.html', 'w', encoding='utf-8').write(s)
shutil.copy('public/icon-192.png', '_site/icon.png')
shutil.copy('public/og.jpg', '_site/og.jpg')
shutil.copy('android-offline/app/src/main/assets/quran.js', '_site/quran.js')
