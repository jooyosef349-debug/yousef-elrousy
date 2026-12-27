# YOUSEF ELROUSY — THE RUSSIAN IS HERE.

موقع iPhone تفاعلي + إشعارات Web Push حقيقية + لوحة تحكم + مشروع Android.
من غير أي مكتبات خارجية للموقع والسيرفر. المطلوب Node 22.13 أو أحدث.

## 1) التشغيل على جهازك
    # Linux / Mac
    ADMIN_PASSWORD='كلمة-سر-طويلة' npm start
    # Windows PowerShell
    $env:ADMIN_PASSWORD='كلمة-سر-طويلة'; npm start

الموقع: http://localhost:3000  — لوحة التحكم: http://localhost:3000/admin/

## 2) النشر
لازم HTTPS، ولازم **قرص دائم** للفولدر `data` (فيه قاعدة البيانات ومفاتيح VAPID والصور).
لو الفولدر اتمسح، كل الاشتراكات بتضيع. ينفع VPS، أو أي استضافة Docker فيها Volume على `/data`.

| المتغير | الوظيفة |
|---|---|
| ADMIN_PASSWORD | إجباري، 10 حروف أو أكتر |
| PORT | المنفذ (الافتراضي 3000) |
| DATA_DIR | مكان البيانات |
| TRUST_PROXY=1 | لو السيرفر ورا Nginx أو استضافة فيها proxy |
| VAPID_SUBJECT | mailto: بإيميلك |
| ANDROID_SHA256 | بصمة مفتاح التوقيع (خطوة 3) |

## 3) بناء الـ APK
التطبيق Trusted Web Activity: بيفتح موقعك ملء الشاشة، والإشعارات نفسها بتوصل عن طريق Chrome من غير Firebase.
لازم الموقع يكون منشور الأول.

1. اعمل مفتاح التوقيع مرة واحدة واحتفظ بيه (متحطوش في المستودع):

       keytool -genkeypair -v -keystore release.jks -alias yousef -keyalg RSA -keysize 2048 -validity 10000
       keytool -list -v -keystore release.jks -alias yousef

2. حط سطر SHA256 في `ANDROID_SHA256` على السيرفر، وأعد تشغيله. اتأكد إن `/.well-known/assetlinks.json` مش فاضي.
3. ارفع المشروع على مستودع GitHub، وضيف في Settings → Secrets → Actions:
   - `KEYSTORE_PASSWORD`
   - `KEYSTORE_BASE64` (ناتج `base64 -w0 release.jks`)
4. Actions → Build APK → Run workflow → اكتب الدومين من غير https.
5. نزّل `app-release` وثبّت `app-release.apk`.

بدون GitHub: افتح فولدر `android` في Android Studio مع متغيرات SITE_HOST و KEYSTORE_FILE و KEYSTORE_PASSWORD.

**ملاحظة:** مشروع Android ده لسه ما اتبناش ولا اتجرب. لو البناء فشل، ابعت رسالة الخطأ.

## 4) الاستخدام والتحديث
- فيديو جديد: لوحة التحكم → إضافة فيديو → حفظ (الإشعار بيتبعت لوحده).
- "إرسال ناجح" معناه إن خدمة الإشعارات قبلت الرسالة، مش إن الشخص شافها.
- تحديث الموقع: استبدل الملفات وأعد التشغيل، وسيب `data` زي ما هو. التطبيق بيتحدث معاه.
- خد نسخة احتياطية من `data` بشكل دوري.

## 5) اختبار على موبايل حقيقي (لازم)
فعّل الإشعارات → اقفل الموقع → من لوحة التحكم ابعت تجربة → اضغط الإشعار. وكرر بعد إعادة تشغيل الموبايل.

## حدود معروفة
- أزرار اللايك والكومنت وإعادة النشر بتفتح الفيديو على TikTok، والتفاعل بيتم هناك.
- على iPhone الحقيقي الإشعارات بتشتغل بس بعد إضافة الموقع للشاشة الرئيسية.
- الصوت والصامت والإطفاء داخل المحاكاة بس، والشبكة والبطارية بتظهر على حسب ما المتصفح بيسمح.
- صوت وصول إشعار النظام بيتحكم فيه الموبايل نفسه.
- ربط TikTok التلقائي مش معمول. TikTok عندها Display API (صلاحية video.list) بتجيب فيديوهاتك بعد ما تسجل تطبيق وتربط حسابك.
  لإضافته: سكربت دوري ينادي `addVideo()` الموجودة في `server/index.js`.

## الاختبار الآلي
    npm test    # محتاج Playwright

## نسخة APK من غير استضافة
فولدر `android-offline` بيتبني لوحده على GitHub، وملف الـ APK بينزل في Releases. مفيهاش إشعارات ولا فيديوهات من لوحة التحكم.
