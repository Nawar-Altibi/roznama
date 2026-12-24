package com.nawaraltibi.roznama;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** What the page needs from the phone (src/phone.ts). */
@CapacitorPlugin(name = "Phone", permissions = {
    @Permission(alias = "notify", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR })
})
public class PhonePlugin extends Plugin {

    /** alarms: the whole list, replacing the last one. follow: whether the account may update it while the app is closed. */
    @PluginMethod
    public void setAlarms(PluginCall call) {
        Reminders.prefs(getContext()).edit().putBoolean("follow", call.getBoolean("follow", false)).commit();
        Reminders.replace(getContext(), call.getArray("alarms").toString());
        RefreshWorker.schedule(getContext());
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        PowerManager power = getContext().getSystemService(PowerManager.class);
        call.resolve(new JSObject()
            .put("allowed", NotificationManagerCompat.from(getContext()).areNotificationsEnabled())
            .put("unrestricted", power.isIgnoringBatteryOptimizations(getContext().getPackageName())));
    }

    @PluginMethod
    public void askToNotify(PluginCall call) {
        if (NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) status(call);
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) requestPermissionForAlias("notify", call, "asked");
        else status(call);
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        status(call);
    }

    /** Refused before: Android will not ask again, so this opens the app's notification settings. */
    @PluginMethod
    public void notifySettings(PluginCall call) {
        Intent open = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        startActivityForResult(call, open, "back");
    }

    /** Samsung puts apps to sleep; this asks the person to leave ours awake. */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void askUnrestricted(PluginCall call) {
        startActivityForResult(call, new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())), "back");
    }

    @ActivityCallback
    private void back(PluginCall call, ActivityResult result) {
        if (call != null) status(call);
    }

    /* ---------- Google's calendar: every answer is the whole state (PhoneCalendar in src/phone.ts) ---------- */

    @PluginMethod
    public void calendar(PluginCall call) {
        Context c = getContext();
        boolean on = CalendarFeed.on(c);
        JSObject answer = new JSObject().put("allowed", CalendarFeed.allowed(c)).put("on", on);
        try {
            answer.put("calendars", CalendarFeed.calendars(c));
            if (on) answer.put("feed", CalendarFeed.read(c).toString());
        } catch (Exception e) {
            call.reject("could not read the calendar", e);
            return;
        }
        CalendarWatch.start(c);
        CalendarWorker.send(c);
        call.resolve(answer);
    }

    @PluginMethod
    public void calendarOn(PluginCall call) {
        if (CalendarFeed.allowed(getContext())) startCalendar(call);
        else requestPermissionForAlias("calendar", call, "askedCalendar");
    }

    @PermissionCallback
    private void askedCalendar(PluginCall call) {
        if (CalendarFeed.allowed(getContext())) startCalendar(call);
        else calendar(call);
    }

    private void startCalendar(PluginCall call) {
        CalendarFeed.prefs(getContext()).edit().putBoolean("on", true).commit();
        calendar(call);
    }

    @PluginMethod
    public void calendarOff(PluginCall call) {
        CalendarFeed.prefs(getContext()).edit().putBoolean("on", false).commit();
        calendar(call);
    }

    @PluginMethod
    public void calendarPick(PluginCall call) {
        CalendarFeed.prefs(getContext()).edit().putBoolean("show:" + call.getString("id"), call.getBoolean("on", true)).commit();
        calendar(call);
    }

    /** Refused before: Android will not ask again, so this opens the app's own page in the settings. */
    @PluginMethod
    public void appSettings(PluginCall call) {
        startActivityForResult(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())), "backToCalendar");
    }

    @ActivityCallback
    private void backToCalendar(PluginCall call, ActivityResult result) {
        if (call != null) calendar(call);
    }

    /** Downloads do nothing inside an app, so a backup goes through Android's own «save as». */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent as = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        startActivityForResult(call, as, "saveTo");
    }

    @ActivityCallback
    private void saveTo(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (to == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(to, "wt")) {
            out.write(call.getString("text").getBytes(StandardCharsets.UTF_8));
            call.resolve(new JSObject().put("saved", true));
        } catch (Exception e) {
            call.reject("could not write the file", e);
        }
    }
}
