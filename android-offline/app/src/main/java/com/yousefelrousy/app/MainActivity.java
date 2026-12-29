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
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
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
    private long loadedAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.setBackgroundColor(0xFF07070B);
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
        // The live page, so changes arrive by themselves; the bundled copy is used offline.
        loadedAt = SystemClock.elapsedRealtime();
        web.loadUrl(LIVE);
        setContentView(web);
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

    // Only people who tapped "allow notifications" here get the panel's messages.
    private void checkMessages() {
        boolean wanted = getSharedPreferences("ye", MODE_PRIVATE).getBoolean("wanted", false);
        if (wanted || enabled()) CheckJob.start(this);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        checkMessages();
    }

    // Runs when coming back from the settings screen.
    @Override
    protected void onResume() {
        super.onResume();
        // Android keeps the app in memory, so coming back after a while fetches the page again.
        if (web != null && SystemClock.elapsedRealtime() - loadedAt > 10 * 60 * 1000) {
            loadedAt = SystemClock.elapsedRealtime();
            web.loadUrl(LIVE);
        }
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
