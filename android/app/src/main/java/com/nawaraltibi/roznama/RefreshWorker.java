package com.nawaraltibi.roznama;

import android.content.Context;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;
import org.json.JSONObject;

/** With the app closed: picks up reminders for what was planned on another device. */
public class RefreshWorker extends Worker {

    static String host = "https://firestore.googleapis.com"; // the tests point it at the emulator

    public RefreshWorker(@NonNull Context c, @NonNull WorkerParameters p) {
        super(c, p);
    }

    static void schedule(Context c) {
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("refresh", ExistingPeriodicWorkPolicy.KEEP,
            new PeriodicWorkRequest.Builder(RefreshWorker.class, 15, TimeUnit.MINUTES) // the shortest Android allows
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Reminders.ring(getApplicationContext()); // sets the alarm again, should the phone have dropped it
        try {
            refresh(getApplicationContext());
        } catch (Exception e) {
            // offline or refused: the list on the phone stands, and the next round tries again
        }
        // The calendar tells of its own changes; this catches what it did not.
        if (CalendarFeed.on(getApplicationContext())) {
            CalendarWatch.start(getApplicationContext());
            CalendarWatch.changed(getApplicationContext());
        }
        return Result.success();
    }

    /** Where this person's things are kept, and how to ask for them. */
    static String documents() {
        return "projects/" + FirebaseApp.getInstance().getOptions().getProjectId() + "/databases/(default)/documents";
    }

    static HttpURLConnection open(FirebaseUser user, String path) throws Exception {
        String token = Tasks.await(user.getIdToken(false), 30, TimeUnit.SECONDS).getToken();
        HttpURLConnection http = (HttpURLConnection) new URL(host + "/v1/" + documents() + path).openConnection();
        http.setConnectTimeout(20_000);
        http.setReadTimeout(20_000);
        http.setRequestProperty("Authorization", "Bearer " + token);
        return http;
    }

    static void refresh(Context c) throws Exception {
        // Off, or this phone has changes the account has not seen yet: its own list is the right one.
        if (!Reminders.prefs(c).getBoolean("follow", false)) return;
        FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) return;
        HttpURLConnection http = open(user, "/users/" + user.getUid() + "?mask.fieldPaths=rev&mask.fieldPaths=alarms");
        try (InputStream in = http.getInputStream()) {
            JSONObject fields = new JSONObject(text(in)).getJSONObject("fields");
            String rev = fields.getJSONObject("rev").getString("stringValue");
            if (!fields.has("alarms") || rev.equals(Reminders.prefs(c).getString("rev", ""))) return;
            byte[] packed = Base64.decode(fields.getJSONObject("alarms").getString("bytesValue"), Base64.DEFAULT);
            String alarms = text(new GZIPInputStream(new ByteArrayInputStream(packed)));
            // The app may have opened and changed something while this was on its way.
            if (!Reminders.prefs(c).getBoolean("follow", false)) return;
            Reminders.prefs(c).edit().putString("rev", rev).commit();
            Reminders.replace(c, alarms);
        } finally {
            http.disconnect();
        }
    }

    private static String text(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[8192];
        for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
        return out.toString("UTF-8");
    }
}
