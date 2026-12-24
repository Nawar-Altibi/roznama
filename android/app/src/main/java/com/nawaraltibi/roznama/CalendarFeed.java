package com.nawaraltibi.roznama;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Attendees;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.provider.CalendarContract.Instances;
import android.text.Html;
import android.util.Base64;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.GZIPOutputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Google's calendar as the phone already has it, made into the feed the web side reads (src/lib/google.ts).
 * It is only ever read. A copy goes to the person's own account, so the laptop shows it too.
 */
final class CalendarFeed {

    private static final int BACK = 60, AHEAD = 400; // days
    private static final int MOST = 950_000; // the rules stop at a million bytes
    private static final int DETAILS = 1000;

    private CalendarFeed() {}

    /** on, show:&lt;calendar id&gt;, sent (what the account has, and whose it is) */
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("calendar", Context.MODE_PRIVATE);
    }

    static boolean allowed(Context c) {
        return c.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean on(Context c) {
        return allowed(c) && prefs(c).getBoolean("on", false);
    }

    /** Google's calendars that this phone keeps up to date. Those shown in Google's own app are on until told otherwise. */
    static JSONArray calendars(Context c) throws JSONException {
        JSONArray out = new JSONArray();
        if (!allowed(c)) return out;
        String[] want = { Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.CALENDAR_COLOR, Calendars.VISIBLE };
        try (Cursor q = c.getContentResolver().query(Calendars.CONTENT_URI, want,
            Calendars.ACCOUNT_TYPE + " = 'com.google' AND " + Calendars.SYNC_EVENTS + " = 1", null, Calendars.IS_PRIMARY + " DESC, " + Calendars._ID)) {
            while (q != null && q.moveToNext()) {
                String id = q.getString(0);
                out.put(new JSONObject().put("id", id).put("name", q.isNull(1) ? "" : q.getString(1)).put("color", color(q.getInt(2)))
                    .put("on", prefs(c).getBoolean("show:" + id, q.getInt(3) == 1)));
            }
        }
        return out;
    }

    /** What the account and the page get. Turned off, it says only that. */
    static JSONObject read(Context c) throws JSONException {
        if (!on(c)) return new JSONObject().put("off", true);
        LocalDate today = LocalDate.now();
        JSONObject feed = read(c, today.minusDays(BACK), today.plusDays(AHEAD), DETAILS);
        if (pack(feed).length > MOST) feed = read(c, today.minusDays(BACK), today.plusDays(AHEAD), 0);
        if (pack(feed).length > MOST) feed = read(c, today.minusDays(7), today.plusDays(90), 0);
        return feed;
    }

    private static JSONObject read(Context c, LocalDate from, LocalDate to, int details) throws JSONException {
        JSONArray names = new JSONArray(), events = new JSONArray(), all = calendars(c);
        Map<Long, Integer> place = new HashMap<>();
        Map<Long, String> colors = new HashMap<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject cal = all.getJSONObject(i);
            if (!cal.getBoolean("on")) continue;
            place.put(cal.getLong("id"), names.length());
            colors.put(cal.getLong("id"), cal.getString("color"));
            names.put(new JSONObject().put("name", cal.getString("name")).put("color", cal.getString("color")));
        }
        if (names.length() > 0) {
            Map<Long, String> ids = syncIds(c);
            Uri.Builder range = Instances.CONTENT_URI.buildUpon();
            ContentUris.appendId(range, start(from));
            ContentUris.appendId(range, start(to) - 1);
            String[] want = {
                Instances.EVENT_ID, Instances.CALENDAR_ID, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.TITLE, Instances.EVENT_LOCATION, Instances.DESCRIPTION,
                Instances.DISPLAY_COLOR, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS, Instances.RRULE, Instances.RDATE, Instances.ORIGINAL_ID, Instances.ORIGINAL_SYNC_ID, Instances.ORIGINAL_INSTANCE_TIME
            };
            try (Cursor q = c.getContentResolver().query(range.build(), want, null, null, Instances.BEGIN + ", " + Instances.EVENT_ID)) {
                while (q != null && q.moveToNext()) {
                    long cal = q.getLong(1), begin = q.getLong(2), end = Math.max(begin, q.getLong(3));
                    if (!place.containsKey(cal) || (!q.isNull(9) && q.getInt(9) == Events.STATUS_CANCELED) || q.getInt(10) == Attendees.ATTENDEE_STATUS_DECLINED) continue;
                    JSONObject e = new JSONObject().put("title", q.isNull(5) ? "" : q.getString(5).trim()).put("cal", place.get(cal));
                    // The same event keeps the same key when it is moved; one of a series is known by when it was first due.
                    long event = q.getLong(0);
                    if (!q.isNull(15)) e.put("key", (q.isNull(14) ? ids.getOrDefault(q.getLong(13), "l" + q.getLong(13)) : q.getString(14)) + "@" + q.getLong(15));
                    else e.put("key", ids.getOrDefault(event, "l" + event) + (q.isNull(11) && q.isNull(12) ? "" : "@" + begin));
                    if (q.getInt(4) == 1) { // all day: kept as midnight in UTC, whatever the phone's own time
                        LocalDate first = Instant.ofEpochMilli(begin).atZone(ZoneOffset.UTC).toLocalDate();
                        e.put("day", first.toString()).put("last", Instant.ofEpochMilli(Math.max(begin, end - 1)).atZone(ZoneOffset.UTC).toLocalDate().toString());
                    } else e.put("at", begin).put("end", end);
                    if (!q.isNull(6) && !q.getString(6).trim().isEmpty()) e.put("where", cut(q.getString(6).trim(), 300));
                    if (details > 0 && !q.isNull(7) && !q.getString(7).trim().isEmpty()) e.put("details", cut(plain(q.getString(7)), details));
                    if (!q.isNull(8) && !color(q.getInt(8)).equals(colors.get(cal))) e.put("color", color(q.getInt(8)));
                    events.put(e);
                }
            }
        }
        return new JSONObject().put("from", from.toString()).put("to", to.toString()).put("calendars", names).put("events", events);
    }

    /** The ids the events have at Google. An event made on this phone has none until it was sent there. */
    private static Map<Long, String> syncIds(Context c) {
        Map<Long, String> ids = new HashMap<>();
        try (Cursor q = c.getContentResolver().query(Events.CONTENT_URI, new String[] { Events._ID, Events._SYNC_ID }, Events._SYNC_ID + " IS NOT NULL", null, null)) {
            while (q != null && q.moveToNext()) ids.put(q.getLong(0), q.getString(1));
        }
        return ids;
    }

    /** The reminders that belong to Google's events, each at its event's time now. */
    static JSONArray move(JSONArray alarms, JSONObject feed) throws JSONException {
        Map<String, JSONObject> events = new HashMap<>();
        JSONArray list = feed.optJSONArray("events");
        for (int i = 0; list != null && i < list.length(); i++) events.put(list.getJSONObject(i).getString("key"), list.getJSONObject(i));
        JSONArray out = new JSONArray();
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject a = alarms.getJSONObject(i);
            if (a.has("google")) {
                JSONObject e = events.get(a.getString("google"));
                if (e == null) continue; // deleted, or its calendar turned off
                long before = a.getLong("lead");
                // With no hour it counts from nine in the morning, as in src/lib/remind.ts.
                long at = e.has("at") ? e.getLong("at") - before * 60_000
                    : LocalDate.parse(e.getString("day")).atTime(9, 0).minusMinutes(before).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
                a.put("at", at).put("title", e.getString("title"));
            }
            out.put(a);
        }
        return out;
    }

    /** Sends the copy to the account, if it is not there already. Throws when it could not. */
    static void send(Context c) throws Exception {
        FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) return;
        JSONObject feed = read(c);
        String sent = prefs(c).getString("sent", ""), now = user.getUid() + " " + feed.toString().hashCode() + " " + feed.toString().length();
        // Off, and this account never had anything from this phone: another one may be feeding it.
        if (sent.equals(now) || (feed.has("off") && !sent.startsWith(user.getUid() + " "))) return;
        String name = RefreshWorker.documents() + "/users/" + user.getUid() + "/feeds/google";
        JSONObject fields = new JSONObject()
            .put("v", new JSONObject().put("integerValue", 1))
            .put("data", new JSONObject().put("bytesValue", Base64.encodeToString(pack(feed), Base64.NO_WRAP)));
        JSONObject stamp = new JSONObject().put("fieldPath", "updatedAt").put("setToServerValue", "REQUEST_TIME");
        JSONObject write = new JSONObject().put("update", new JSONObject().put("name", name).put("fields", fields)).put("updateTransforms", new JSONArray().put(stamp));
        HttpURLConnection http = RefreshWorker.open(user, ":commit");
        try {
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = http.getOutputStream()) {
                out.write(new JSONObject().put("writes", new JSONArray().put(write)).toString().getBytes(StandardCharsets.UTF_8));
            }
            if (http.getResponseCode() != 200) throw new IOException("the account answered " + http.getResponseCode());
            prefs(c).edit().putString("sent", now).commit();
        } finally {
            http.disconnect();
        }
    }

    private static long start(LocalDate day) {
        return day.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    private static String color(int argb) {
        return String.format("#%06x", argb & 0xffffff);
    }

    private static String cut(String s, int most) {
        return s.length() > most ? s.substring(0, most) + "…" : s;
    }

    /** Google's descriptions are often HTML. */
    private static String plain(String s) {
        return (s.contains("<") ? Html.fromHtml(s, Html.FROM_HTML_MODE_COMPACT).toString() : s).trim();
    }

    private static byte[] pack(JSONObject feed) {
        ByteArrayOutputStream packed = new ByteArrayOutputStream();
        try (GZIPOutputStream z = new GZIPOutputStream(packed)) {
            z.write(feed.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new IllegalStateException(e); // memory does not fail to be written to
        }
        return packed.toByteArray();
    }
}
