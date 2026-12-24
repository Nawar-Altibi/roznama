package com.nawaraltibi.roznama;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.service.notification.StatusBarNotification;
import android.util.Base64;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.GoogleAuthProvider;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.GZIPOutputStream;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Needs `npm run emulators`, and the phone's ports turned to this machine:
 * adb reverse tcp:9199 tcp:9199 and adb reverse tcp:8185 tcp:8185
 */
@RunWith(AndroidJUnit4.class)
public class RemindersTest {

    private final Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final NotificationManager bar = c.getSystemService(NotificationManager.class);

    @Before
    public void empty() {
        InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(c.getPackageName(), "android.permission.POST_NOTIFICATIONS");
        Reminders.prefs(c).edit().clear().commit();
        bar.cancelAll();
    }

    private static String alarm(String title, long at) {
        return "{\"id\":\"" + title + "\",\"at\":" + at + ",\"title\":\"" + title + "\",\"body\":\"b\"}";
    }

    private boolean shown(String title) {
        for (StatusBarNotification n : bar.getActiveNotifications()) if (title.equals(n.getNotification().extras.getString("android.title"))) return true;
        return false;
    }

    private boolean comes(String title, long within) throws Exception {
        for (long end = System.currentTimeMillis() + within; System.currentTimeMillis() < end; Thread.sleep(100)) if (shown(title)) return true;
        return false;
    }

    @Test
    public void ringsOneAfterAnother() throws Exception {
        long now = System.currentTimeMillis();
        Reminders.replace(c, "[" + alarm("first", now + 2000) + "," + alarm("second", now + 7000) + "," + alarm("far", now + 3_600_000) + "]");
        assertFalse(shown("first"));
        assertTrue(comes("first", 7000));
        assertFalse(shown("second"));
        assertTrue(comes("second", 10_000));
        assertFalse(shown("far"));
    }

    @Test
    public void tellsWhatWasMissedOnceAndNothingStale() throws Exception {
        long now = System.currentTimeMillis();
        Reminders.prefs(c).edit().putLong("told", now - 5 * 3_600_000).commit();
        Reminders.prefs(c).edit().putString("alarms", "[" + alarm("missed", now - 600_000) + "," + alarm("stale", now - 3 * 3_600_000) + "]").commit();
        new Reminders().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED)); // the phone was off meanwhile
        assertTrue(comes("missed", 5000));
        assertFalse(comes("stale", 1000));
        bar.cancelAll();
        Thread.sleep(500);
        Reminders.ring(c);
        assertFalse(comes("missed", 1500));
    }

    @Test
    public void aNewListDoesNotRingForThePast() throws Exception {
        Reminders.ring(c);
        Reminders.replace(c, "[" + alarm("just added", System.currentTimeMillis() - 30_000) + "]");
        assertFalse(comes("just added", 1500));
    }

    @Test
    public void picksUpWhatAnotherDevicePlanned() throws Exception {
        FirebaseAuth auth = FirebaseAuth.getInstance();
        if (auth.getCurrentUser() != null) auth.signOut();
        auth.useEmulator("127.0.0.1", 9199);
        RefreshWorker.host = "http://127.0.0.1:8185";
        FirebaseUser user = Tasks.await(auth.signInWithCredential(GoogleAuthProvider.getCredential("{\"sub\":\"phone\",\"email\":\"phone@example.com\",\"email_verified\":true}", null))).getUser();
        String mine = "[" + alarm("mine", System.currentTimeMillis() + 3_600_000) + "]";
        String theirs = "[" + alarm("theirs", System.currentTimeMillis() + 8000) + "]";
        Reminders.replace(c, mine);
        plan(user, "r1", theirs);

        RefreshWorker.refresh(c); // changes here have not gone up yet: leave this list alone
        assertEquals(mine, Reminders.prefs(c).getString("alarms", ""));

        Reminders.prefs(c).edit().putBoolean("follow", true).commit();
        RefreshWorker.refresh(c);
        assertEquals(theirs, Reminders.prefs(c).getString("alarms", ""));
        assertTrue(comes("theirs", 14_000));
    }

    /** Saves a planner the way the site does. */
    private static void plan(FirebaseUser user, String rev, String alarms) throws Exception {
        ByteArrayOutputStream packed = new ByteArrayOutputStream();
        try (GZIPOutputStream z = new GZIPOutputStream(packed)) { z.write(alarms.getBytes("UTF-8")); }
        String doc = "projects/roznama-planner/databases/(default)/documents/users/" + user.getUid();
        String body = "{\"writes\":[{\"update\":{\"name\":\"" + doc + "\",\"fields\":{\"v\":{\"integerValue\":1},\"rev\":{\"stringValue\":\"" + rev + "\"},\"data\":{\"bytesValue\":\"AAAA\"},\"alarms\":{\"bytesValue\":\""
            + Base64.encodeToString(packed.toByteArray(), Base64.NO_WRAP) + "\"}}},\"updateTransforms\":[{\"fieldPath\":\"updatedAt\",\"setToServerValue\":\"REQUEST_TIME\"}]}]}";
        HttpURLConnection http = (HttpURLConnection) new URL(RefreshWorker.host + "/v1/projects/roznama-planner/databases/(default)/documents:commit").openConnection();
        http.setRequestMethod("POST");
        http.setDoOutput(true);
        http.setRequestProperty("Content-Type", "application/json");
        http.setRequestProperty("Authorization", "Bearer " + Tasks.await(user.getIdToken(false)).getToken());
        try (OutputStream out = http.getOutputStream()) { out.write(body.getBytes("UTF-8")); }
        assertEquals(200, http.getResponseCode());
    }
}
