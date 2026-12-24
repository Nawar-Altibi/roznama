package com.nawaraltibi.roznama;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Rings with the app closed. The web side works out what is due and when (src/lib/remind.ts); this only keeps
 * that list and sets one exact alarm, for the next thing in it. The same call runs when the alarm goes off,
 * after a restart, and when the clock or the app changes.
 */
public class Reminders extends BroadcastReceiver {

    static final String TODAY = "today";
    private static final String CHANNEL = "reminders";
    /** Found late (the phone was off): still worth telling, but not from yesterday. */
    private static final long TOO_LATE = 2 * 60 * 60 * 1000L;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        ring(c);
        CalendarWatch.start(c);
    }

    /** Takes a new list. Whatever the old one still owed is told first. */
    static synchronized void replace(Context c, String alarms) {
        ring(c);
        prefs(c).edit().putString("alarms", alarms).commit();
        ring(c);
    }

    /** Google's calendar changed with the app closed: what rings for its events moves with them, or goes when they do. */
    static synchronized void follow(Context c, JSONObject feed) {
        String was = prefs(c).getString("alarms", "[]");
        try {
            String now = CalendarFeed.move(new JSONArray(was), feed).toString();
            if (!now.equals(new JSONArray(was).toString())) replace(c, now);
        } catch (JSONException e) {
            // unreadable; the app sends it again when it opens
        }
    }

    static synchronized void ring(Context c) {
        long now = System.currentTimeMillis();
        long told = Math.min(prefs(c).getLong("told", now), now); // a clock set back must not silence the rest
        prefs(c).edit().putLong("told", now).commit();
        long next = Long.MAX_VALUE;
        try {
            JSONArray list = new JSONArray(prefs(c).getString("alarms", "[]"));
            for (int i = 0; i < list.length(); i++) {
                JSONObject a = list.getJSONObject(i);
                long at = a.getLong("at");
                if (at > now) next = Math.min(next, at);
                else if (at > told && now - at < TOO_LATE) show(c, a);
            }
        } catch (JSONException e) {
            prefs(c).edit().remove("alarms").commit(); // unreadable; the app sends it again when it opens
        }
        AlarmManager clock = c.getSystemService(AlarmManager.class);
        PendingIntent wake = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminders.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (next == Long.MAX_VALUE) clock.cancel(wake);
        else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || clock.canScheduleExactAlarms()) clock.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
        else clock.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
    }

    private static void show(Context c, JSONObject a) throws JSONException {
        NotificationManager bar = c.getSystemService(NotificationManager.class);
        {
            bar.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.reminders), NotificationManager.IMPORTANCE_HIGH));
        }
        Intent open = new Intent(c, MainActivity.class).putExtra(TODAY, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        bar.notify(a.getString("id").hashCode(), new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_reminder)
            .setColor(c.getColor(R.color.petrol))
            .setContentTitle(a.getString("title"))
            .setContentText(a.getString("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(a.getString("body")))
            .setWhen(a.getLong("at"))
            .setShowWhen(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .build());
    }
}
