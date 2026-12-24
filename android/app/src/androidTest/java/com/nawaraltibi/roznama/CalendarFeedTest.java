package com.nawaraltibi.roznama;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import android.app.UiAutomation;
import android.app.job.JobScheduler;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.util.Base64;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.work.WorkManager;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.auth.GoogleAuthProvider;
import java.io.ByteArrayInputStream;
import java.net.HttpURLConnection;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Scanner;
import java.util.zip.GZIPInputStream;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Same setup as RemindersTest. Plays Google's part in the phone's calendar, in calendars of its own. */
@RunWith(AndroidJUnit4.class)
public class CalendarFeedTest {

    private static final String WHO = "test@gmail.com", GOOGLE = "com.google";
    private final Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final UiAutomation shell = InstrumentationRegistry.getInstrumentation().getUiAutomation();
    private final LocalDate today = LocalDate.now();
    private static boolean awake;
    private long work, family;

    @Before
    public void calendars() throws Exception {
        shell.grantRuntimePermission(c.getPackageName(), "android.permission.READ_CALENDAR");
        shell.adoptShellPermissionIdentity("android.permission.WRITE_CALENDAR", "android.permission.READ_CALENDAR");
        clear();
        // Just started, Android's calendar drops every calendar whose account is not on the phone, and these have none.
        if (!awake) Thread.sleep(5000);
        awake = true;
        WorkManager.getInstance(c).cancelAllWork();
        c.getSystemService(JobScheduler.class).cancelAll();
        CalendarFeed.prefs(c).edit().clear().putBoolean("on", true).commit();
        work = calendar("Work", GOOGLE, 0xff0b8043, 1);
        family = calendar("Family", GOOGLE, 0xff8e24aa, 0);
        calendar("Phone only", CalendarContract.ACCOUNT_TYPE_LOCAL, 0xff000000, 1);
    }

    @After
    public void clear() {
        for (String type : new String[] { GOOGLE, CalendarContract.ACCOUNT_TYPE_LOCAL }) c.getContentResolver().delete(as(Calendars.CONTENT_URI, type), Calendars.ACCOUNT_NAME + " = ?", new String[] { WHO });
    }

    private static Uri as(Uri uri, String type) {
        return uri.buildUpon().appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true").appendQueryParameter(Calendars.ACCOUNT_NAME, WHO).appendQueryParameter(Calendars.ACCOUNT_TYPE, type).build();
    }

    private long calendar(String name, String type, int color, int visible) {
        ContentValues v = new ContentValues();
        v.put(Calendars.ACCOUNT_NAME, WHO);
        v.put(Calendars.ACCOUNT_TYPE, type);
        v.put(Calendars.NAME, name);
        v.put(Calendars.CALENDAR_DISPLAY_NAME, name);
        v.put(Calendars.CALENDAR_COLOR, color);
        v.put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER);
        v.put(Calendars.OWNER_ACCOUNT, WHO);
        v.put(Calendars.VISIBLE, visible);
        v.put(Calendars.SYNC_EVENTS, 1);
        return ContentUris.parseId(c.getContentResolver().insert(as(Calendars.CONTENT_URI, type), v));
    }

    private long at(int day, int hour) {
        return today.plusDays(day).atTime(hour, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    private ContentValues event(long calendar, String title, String sync, long from, long to) {
        ContentValues v = new ContentValues();
        v.put(Events.CALENDAR_ID, calendar);
        v.put(Events.TITLE, title);
        v.put(Events._SYNC_ID, sync);
        v.put(Events.DTSTART, from);
        v.put(Events.DTEND, to);
        v.put(Events.EVENT_TIMEZONE, ZoneId.systemDefault().getId());
        return v;
    }

    private long add(ContentValues v) {
        return ContentUris.parseId(c.getContentResolver().insert(as(Events.CONTENT_URI, GOOGLE), v));
    }

    private static JSONObject find(JSONObject feed, String title, int nth) throws Exception {
        JSONArray events = feed.getJSONArray("events");
        for (int i = 0; i < events.length(); i++) if (title.equals(events.getJSONObject(i).getString("title")) && nth-- == 0) return events.getJSONObject(i);
        return null;
    }

    @Test
    public void readsWhatIsThere() throws Exception {
        ContentValues meeting = event(work, "Meeting", "abc", at(1, 15), at(1, 16));
        meeting.put(Events.EVENT_LOCATION, "Room 2");
        meeting.put(Events.DESCRIPTION, "Bring <b>it</b><br>now");
        add(meeting);
        ContentValues trip = event(work, "Trip", "trip", today.plusDays(2).toEpochDay() * 86_400_000, today.plusDays(5).toEpochDay() * 86_400_000);
        trip.put(Events.ALL_DAY, 1);
        trip.put(Events.EVENT_TIMEZONE, "UTC");
        add(trip);
        ContentValues daily = event(work, "Daily", "day", at(0, 9), 0);
        daily.remove(Events.DTEND);
        daily.put(Events.DURATION, "PT15M");
        daily.put(Events.RRULE, "FREQ=DAILY;COUNT=5");
        add(daily);
        ContentValues moved = event(work, "Daily", "day_2", at(1, 11), at(1, 12)); // the second one, put two hours later
        moved.put(Events.ORIGINAL_SYNC_ID, "day");
        moved.put(Events.ORIGINAL_INSTANCE_TIME, at(1, 9));
        moved.put(Events.ORIGINAL_ALL_DAY, 0);
        add(moved);
        ContentValues no = event(work, "Declined", "no", at(1, 10), at(1, 11));
        no.put(Events.SELF_ATTENDEE_STATUS, 2);
        add(no);
        ContentValues gone = event(work, "Cancelled", "gone", at(1, 10), at(1, 11));
        gone.put(Events.STATUS, Events.STATUS_CANCELED);
        add(gone);
        ContentValues fresh = event(work, "Not sent yet", null, at(1, 20), at(1, 21));
        long id = add(fresh);
        add(event(family, "Hidden", "hid", at(1, 10), at(1, 11)));
        add(event(work, "Long ago", "old", at(-90, 10), at(-90, 11)));

        JSONArray all = CalendarFeed.calendars(c);
        assertEquals(2, all.length()); // not the phone's own
        JSONObject feed = CalendarFeed.read(c);
        assertEquals("[{\"name\":\"Work\",\"color\":\"#0b8043\"}]", feed.getJSONArray("calendars").toString());
        JSONObject m = find(feed, "Meeting", 0);
        assertEquals("abc", m.getString("key"));
        assertEquals(at(1, 15), m.getLong("at"));
        assertEquals(at(1, 16), m.getLong("end"));
        assertEquals("Room 2", m.getString("where"));
        assertEquals("Bring it\nnow", m.getString("details"));
        assertFalse(m.has("color"));
        JSONObject t = find(feed, "Trip", 0);
        assertEquals(today.plusDays(2).toString(), t.getString("day"));
        assertEquals(today.plusDays(4).toString(), t.getString("last"));
        assertFalse(t.has("at"));
        assertEquals("day@" + at(0, 9), find(feed, "Daily", 0).getString("key"));
        assertEquals("day@" + at(1, 9), find(feed, "Daily", 1).getString("key")); // moved, and still the same one
        assertEquals(at(1, 11), find(feed, "Daily", 1).getLong("at"));
        assertEquals("day@" + at(4, 9), find(feed, "Daily", 4).getString("key"));
        assertEquals(null, find(feed, "Daily", 5));
        assertEquals("l" + id, find(feed, "Not sent yet", 0).getString("key"));
        for (String title : new String[] { "Declined", "Cancelled", "Hidden", "Long ago" }) assertEquals(title, null, find(feed, title, 0));

        CalendarFeed.prefs(c).edit().putBoolean("show:" + family, true).putBoolean("show:" + work, false).commit();
        feed = CalendarFeed.read(c);
        assertEquals(1, feed.getJSONArray("events").length());
        assertEquals(0, find(feed, "Hidden", 0).getInt("cal"));
        CalendarFeed.prefs(c).edit().putBoolean("on", false).commit();
        assertEquals("{\"off\":true}", CalendarFeed.read(c).toString());
    }

    @Test
    public void remindersMoveWithTheirEvents() throws Exception {
        long id = add(event(work, "Meeting", "abc", at(2, 15), at(2, 16)));
        String list = "[{\"id\":\"a\",\"at\":" + (at(2, 15) - 3_600_000) + ",\"title\":\"Meeting\",\"body\":\"b\",\"google\":\"abc\",\"lead\":60},{\"id\":\"b\",\"at\":" + at(3, 1) + ",\"title\":\"mine\",\"body\":\"b\"}]";
        Reminders.replace(c, list);
        Reminders.follow(c, CalendarFeed.read(c));
        assertEquals(list, Reminders.prefs(c).getString("alarms", "")); // nothing changed, nothing touched

        ContentValues later = new ContentValues();
        later.put(Events.DTSTART, at(4, 10));
        later.put(Events.DTEND, at(4, 11));
        c.getContentResolver().update(ContentUris.withAppendedId(as(Events.CONTENT_URI, GOOGLE), id), later, null, null);
        Reminders.follow(c, CalendarFeed.read(c));
        assertEquals(at(4, 9), new JSONArray(Reminders.prefs(c).getString("alarms", "")).getJSONObject(0).getLong("at"));

        c.getContentResolver().delete(ContentUris.withAppendedId(as(Events.CONTENT_URI, GOOGLE), id), null, null);
        Reminders.follow(c, CalendarFeed.read(c));
        JSONArray left = new JSONArray(Reminders.prefs(c).getString("alarms", ""));
        assertEquals(1, left.length());
        assertEquals("mine", left.getJSONObject(0).getString("title"));
    }

    @Test
    public void theCopyReachesTheAccountAndFollowsChanges() throws Exception {
        FirebaseAuth auth = FirebaseAuth.getInstance();
        if (auth.getCurrentUser() != null) auth.signOut();
        auth.useEmulator("127.0.0.1", 9199);
        RefreshWorker.host = "http://127.0.0.1:8185";
        String who = "calendar" + System.currentTimeMillis();
        FirebaseUser user = Tasks.await(auth.signInWithCredential(GoogleAuthProvider.getCredential("{\"sub\":\"" + who + "\",\"email\":\"" + who + "@example.com\",\"email_verified\":true}", null))).getUser();

        CalendarFeed.prefs(c).edit().putBoolean("on", false).commit();
        CalendarFeed.send(c);
        assertEquals(null, account(user)); // off from the start: nothing of another phone's is overwritten
        CalendarFeed.prefs(c).edit().putBoolean("on", true).commit();

        add(event(work, "Meeting", "abc", at(1, 15), at(1, 16)));
        CalendarFeed.send(c);
        String first = account(user);
        assertTrue(first.contains("\"Meeting\""));
        String sent = CalendarFeed.prefs(c).getString("sent", "");
        CalendarFeed.send(c);
        assertEquals(sent, CalendarFeed.prefs(c).getString("sent", ""));

        CalendarWatch.start(c);
        Thread.sleep(1500);
        add(event(work, "Added at Google", "new", at(1, 18), at(1, 19)));
        assertTrue("first change", arrives(user, "Added at Google"));
        add(event(work, "And another", "new2", at(1, 20), at(1, 21))); // the watch was set again
        assertTrue("second change", arrives(user, "And another"));

        CalendarFeed.prefs(c).edit().putBoolean("on", false).commit();
        CalendarFeed.send(c);
        assertEquals("{\"off\":true}", account(user));
        assertNotEquals(sent, CalendarFeed.prefs(c).getString("sent", ""));
    }

    private boolean arrives(FirebaseUser user, String title) throws Exception {
        for (long end = System.currentTimeMillis() + 45_000; System.currentTimeMillis() < end; Thread.sleep(500)) if (account(user).contains(title)) return true;
        return false;
    }

    private static String account(FirebaseUser user) throws Exception {
        HttpURLConnection http = RefreshWorker.open(user, "/users/" + user.getUid() + "/feeds/google");
        if (http.getResponseCode() == 404) return null;
        String doc = new Scanner(http.getInputStream(), "UTF-8").useDelimiter("\\A").next();
        byte[] packed = Base64.decode(new JSONObject(doc).getJSONObject("fields").getJSONObject("data").getString("bytesValue"), Base64.DEFAULT);
        return new Scanner(new GZIPInputStream(new ByteArrayInputStream(packed)), "UTF-8").useDelimiter("\\A").next();
    }
}
