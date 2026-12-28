# Builds the public web page from the app page, without the buttons only the Android app can handle.
import os, re, shutil
s = open('android-offline/app/src/main/assets/index.html', encoding='utf-8').read()
s = re.sub(r'\s*<a class="btn[^"]*" href="app://[^"]*">.*?</a>', '', s)
s = s.replace('١. فعّل جرس TikTok 🔔', 'فعّل جرس TikTok 🔔').replace('اعمل الخطوتين دول.', 'فعّل جرس الحساب على TikTok.')
s = s.replace('<meta charset="utf-8">', '<meta charset="utf-8"><title>YOUSEF ELROUSY</title><meta name="description" content="THE RUSSIAN IS HERE."><link rel="icon" href="icon.png">')
# Download button under the phone; "latest" always points at the newest build.
apk = 'https://github.com/jooyosef349-debug/yousef-elrousy/releases/latest/download/yousef-elrousy.apk'
assert '</main>' in s
s = s.replace('</main>', '</main>\n<a dir="rtl" href="' + apk + '" style="flex:none;margin:6px 0 10px;padding:12px 26px;border-radius:30px;font-weight:700;background:linear-gradient(100deg,#fe2c55,#ff7a2f)">⬇ تنزيل تطبيق الأندرويد</a>', 1)
os.makedirs('_site', exist_ok=True)
open('_site/index.html', 'w', encoding='utf-8').write(s)
shutil.copy('public/icon-192.png', '_site/icon.png')
