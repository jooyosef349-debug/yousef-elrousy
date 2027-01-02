package com.yousefelrousy.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.OutputStream;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private static final String LIVE = "https://jooyosef349-debug.github.io/yousef-elrousy/app.html";
    private static final String BUNDLED = "file:///android_asset/index.html";
    private WebView web;
    private long leftAt;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.setBackgroundColor(0xFF07070B);
        web.addJavascriptInterface(new Saver(), "AppSave");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                showState();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && LIVE.equals(request.getUrl().toString())) view.loadUrl(BUNDLED);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && LIVE.equals(request.getUrl().toString())) view.loadUrl(BUNDLED);
            }

            // TikTok and WhatsApp links leave the app.
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) {
                    // The embedded feed may load itself; a tapped video opens in TikTok.
                    String path = uri.getPath();
                    if ("https".equals(uri.getScheme()) && path != null && path.startsWith("/embed")) return false;
                    if (!"https".equals(uri.getScheme()) || !request.hasGesture()) return true;
                }
                if ("app".equals(uri.getScheme())) {
                    if ("test".equals(uri.getHost())) test(); else enable();
                } else if ("https".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {
                    }
                }
                return true;
            }
        });
        // Without this, the "choose a picture" buttons do nothing inside a WebView.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                try {
                    startActivityForResult(params.createIntent(), 2);
                } catch (ActivityNotFoundException e) {
                    picking = null;
                    return false;
                }
                return true;
            }
        });
        // The live page, so changes arrive by themselves; the bundled copy is used offline.
        web.loadUrl(LIVE);
        setContentView(web);
    }

    // Lets the page put a picture (the fan card) in the phone's photos. It can do nothing else.
    // Below Android 10 this would need the storage permission, so those phones take a screenshot.
    private class Saver {
        @JavascriptInterface
        public boolean image(String data) {
            String head = "data:image/jpeg;base64,";
            if (Build.VERSION.SDK_INT < 29 || data == null || !data.startsWith(head) || data.length() > 3000000) return false;
            try {
                byte[] bytes = Base64.decode(data.substring(head.length()), Base64.DEFAULT);
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, "fan-card-" + System.currentTimeMillis() + ".jpg");
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(bytes);
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }

    private boolean enabled() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        String allowed = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return manager.areNotificationsEnabled() && allowed != null && allowed.contains(getPackageName() + "/");
    }

    // Once everything is allowed, the page stops asking.
    private void showState() {
        if (web != null) {
            try {
                web.evaluateJavascript("window.APP_VERSION=" + getPackageManager().getPackageInfo(getPackageName(), 0).versionCode, null);
            } catch (PackageManager.NameNotFoundException ignored) {
            }
        }
        if (web != null && enabled()) {
            web.evaluateJavascript("try{localStorage.setItem('welcomed','1')}catch(e){}"
                + "document.querySelector('#modal').hidden=true;"
                + "document.querySelectorAll('a[href=\\'app://notifications\\']').forEach(a=>a.textContent='إشعارات التطبيق مفعلة ✅');", null);
        }
    }

    // The phone's back button closes the open screen instead of leaving the app.
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(()=>{const b=[...document.querySelectorAll('.ov .top button,.view:not([hidden]) .back,#admin:not([hidden]) .back')];"
            + "if(!b.length)return false;b[0].click();return true})()", closed -> {
            if (!"true".equals(closed)) finish();
        });
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == 2 && picking != null) {
            picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            picking = null;
        }
    }

    // Only people who tapped "allow notifications" here get the panel's messages.
    private void checkMessages() {
        boolean wanted = getSharedPreferences("ye", MODE_PRIVATE).getBoolean("wanted", false);
        if (wanted || enabled()) CheckJob.start(this);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        checkMessages();
    }

    @Override
    protected void onStop() {
        super.onStop();
        leftAt = SystemClock.elapsedRealtime();
    }

    // Runs when coming back from the settings screen.
    @Override
    protected void onResume() {
        super.onResume();
        // Android keeps the app in memory: reload only after a long absence, and never under an open admin screen.
        if (web != null && leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > 30 * 60 * 1000) {
            web.evaluateJavascript("!!document.querySelector('#admin:not([hidden])')", open -> {
                if (!"true".equals(open)) web.loadUrl(LIVE);
            });
        }
        leftAt = 0;
        showState();
        checkMessages();
    }

    private boolean askForPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
            return true;
        }
        return false;
    }

    // Step 1: allow notifications. Step 2 (pressing again): allow reading TikTok's notifications.
    private void enable() {
        getSharedPreferences("ye", MODE_PRIVATE).edit().putBoolean("wanted", true).apply();
        checkMessages();
        if (askForPermission()) return;
        String allowed = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (allowed != null && allowed.contains(getPackageName())) {
            Toast.makeText(this, "الإشعارات مفعلة ✅", Toast.LENGTH_LONG).show();
            return;
        }
        new AlertDialog.Builder(this)
            .setTitle("قراءة إشعارات TikTok")
            .setMessage("عشان يوصلك لايف وفيديوهات الروسي باسم التطبيق، محتاجين إذن قراءة الإشعارات. "
                + "الإذن ده من أندرويد بيسمح للتطبيق يشوف كل إشعارات الموبايل، وإحنا بنستخدم إشعارات TikTok "
                + "اللي عن يوسف بس، ومبنحفظش محتواها ولا بنبعت أي حاجة. تقدر تقفله في أي وقت من الإعدادات.")
            .setPositiveButton("موافق، افتح الإعدادات", (d, w) -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)))
            .setNegativeButton("لا", null)
            .show();
    }

    private void test() {
        if (!askForPermission()) Notices.show(this, false, null);
    }
}
