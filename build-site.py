# Builds the public web page from the app page, without the buttons only the Android app can handle.
import os, re, shutil
s = open('android-offline/app/src/main/assets/index.html', encoding='utf-8').read()
s = re.sub(r'\s*<a class="btn[^"]*" href="app://[^"]*">.*?</a>', '', s)
s = s.replace('١. فعّل جرس TikTok 🔔', 'فعّل جرس TikTok 🔔').replace('اعمل الخطوتين دول.', 'فعّل جرس الحساب على TikTok.')
s = s.replace('<meta charset="utf-8">', '<meta charset="utf-8"><title>YOUSEF ELROUSY</title><meta name="description" content="THE RUSSIAN IS HERE."><link rel="icon" href="icon.png">')
os.makedirs('_site', exist_ok=True)
open('_site/index.html', 'w', encoding='utf-8').write(s)
shutil.copy('public/icon-192.png', '_site/icon.png')
