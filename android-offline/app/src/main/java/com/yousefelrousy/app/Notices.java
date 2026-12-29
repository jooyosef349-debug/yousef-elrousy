package com.yousefelrousy.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;

final class Notices {
    private static final String[] LIVE = {
        "ادخل مستنيك يا حبيبي ❤️",
        "الروسي فاتح لايف.. مكانك محجوز 🔥",
        "اللايف ناقصه إنت 😍",
        "تعالى نسهر سوا في اللايف ✨",
        "يلا بينا، اللايف بدأ 🎥",
    };
    private static final String[] VIDEO = {
        "لايكك الجميل ❤️",
        "كومنتك المتين 💬",
        "اكسبلورك الجميل 🚀",
        "إعادة نشر منك تفرق 🔁",
        "الروسي نزل جديد.. متفوتوش 🔥",
    };

    static void show(Context context, boolean live, PendingIntent open) {
        SharedPreferences prefs = context.getSharedPreferences("ye", Context.MODE_PRIVATE);
        // Each kind walks through its own list, so the phrase changes every time.
        String counter = live ? "live" : "video";
        String[] phrases = live ? LIVE : VIDEO;
        int i = prefs.getInt(counter, 0);
        prefs.edit().putInt(counter, i + 1).apply();
        if (open == null) {
            Intent profile = new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.tiktok.com/@2yosef242"));
            open = PendingIntent.getActivity(context, 0, profile, PendingIntent.FLAG_IMMUTABLE);
        }
        post(context, live ? "🔴 الروسي لايف دلوقتي" : "YOUSEF ELROUSY", phrases[i % phrases.length], open);
    }

    static void post(Context context, String title, String text, PendingIntent open) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel("ye", "جديد الروسي", NotificationManager.IMPORTANCE_HIGH));
            builder = new Notification.Builder(context, "ye");
        } else {
            builder = new Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        builder.setSmallIcon(android.R.drawable.ic_media_play)
            .setLargeIcon(BitmapFactory.decodeResource(context.getResources(), R.drawable.icon))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true);
        manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
    }
}
