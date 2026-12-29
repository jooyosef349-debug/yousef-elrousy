package com.yousefelrousy.app;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;
import org.json.JSONObject;

// Shows the admin panel's messages in the app: Android runs this about every 15 minutes.
public class CheckJob extends JobService {
    private static final String LATEST = "https://yousef-elrousy.jooyosef349.workers.dev/latest";

    static void start(Context context) {
        JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (scheduler.getPendingJob(1) == null) {
            scheduler.schedule(new JobInfo.Builder(1, new ComponentName(context, CheckJob.class))
                .setPeriodic(15 * 60 * 1000)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
        }
        new Thread(() -> check(context.getApplicationContext())).start();
    }

    private static synchronized void check(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (!manager.areNotificationsEnabled()) return;
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(LATEST).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            String text;
            try (InputStream in = connection.getInputStream()) {
                text = new Scanner(in, "UTF-8").useDelimiter("\\A").next();
            }
            JSONObject latest = new JSONObject(text);
            long id = latest.optLong("id", 0);
            SharedPreferences prefs = context.getSharedPreferences("ye", Context.MODE_PRIVATE);
            long seen = prefs.getLong("seen", -1);
            // The first check only remembers where we are, so old messages do not pop up.
            if (seen < 0 || id > seen) prefs.edit().putLong("seen", id).apply();
            if (seen >= 0 && id > seen) {
                Uri uri = Uri.parse(latest.getString("url"));
                if (!"https".equals(uri.getScheme())) return;
                PendingIntent open = PendingIntent.getActivity(context, (int) id, new Intent(Intent.ACTION_VIEW, uri), PendingIntent.FLAG_IMMUTABLE);
                Notices.message(context, latest.getString("title"), latest.getString("body"), open);
            }
        } catch (Exception ignored) {
            // No network or a server hiccup: the next run tries again.
        }
    }

    @Override
    public boolean onStartJob(JobParameters parameters) {
        new Thread(() -> {
            check(getApplicationContext());
            jobFinished(parameters, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters parameters) {
        return false;
    }
}
