package com.yousefelrousy.app;

import android.app.Notification;
import android.content.SharedPreferences;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Locale;

/** Turns TikTok notifications about Yousef into app notifications. Nothing is stored or sent off the phone. */
public class TikTokListener extends NotificationListenerService {
    private static final String[] TIKTOK = {"com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.zhiliaoapp.musically.go"};
    // Change these if TikTok shows the account under another name.
    private static final String[] NAMES = {"2yosef242", "yousef elrousy", "elrousy", "يوسف الروسي", "الروسي"};

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        boolean fromTikTok = false;
        for (String p : TIKTOK) fromTikTok |= p.equals(sbn.getPackageName());
        if (!fromTikTok) return;
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        String text = (read(n, Notification.EXTRA_TITLE) + " " + read(n, Notification.EXTRA_TEXT) + " "
                + read(n, Notification.EXTRA_BIG_TEXT)).toLowerCase(Locale.ROOT);
        boolean about = false;
        for (String name : NAMES) about |= text.contains(name);
        if (!about) return;
        // TikTok often re-posts the same notification.
        SharedPreferences prefs = getSharedPreferences("ye", MODE_PRIVATE);
        String seen = sbn.getKey() + text.hashCode();
        if (seen.equals(prefs.getString("seen", ""))) return;
        prefs.edit().putString("seen", seen).apply();
        boolean live = text.contains("live") || text.contains("لايف") || text.contains("مباشر");
        Notices.show(this, live, n.contentIntent);
    }

    private static String read(Notification n, String key) {
        CharSequence value = n.extras.getCharSequence(key);
        return value == null ? "" : value.toString();
    }
}
