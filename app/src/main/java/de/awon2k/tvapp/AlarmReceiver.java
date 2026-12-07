package de.awon2k.tvapp;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;
import android.view.KeyEvent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Sleep timer and kitchen timer from the start-page cards. They run as system alarms, so they also
 * go off while another app (Netflix …) is in front.
 *
 * Sleep: playback is paused, the Govee lights are switched off (if chosen), and – with the accessibility
 * switch on – the Fire TV goes to sleep, which also turns the TV off over HDMI-CEC.
 * Timer: Zuhause shows a full-screen reminder; if another app is in front it comes to the front
 * (accessibility switch on) or a notification appears.
 */
public class AlarmReceiver extends BroadcastReceiver {

    static final String SLEEP = "sleep", TIMER = "timer", LIGHT = "light";
    private static final String PREF_END = "alarm_end_", PREF_FIRED = "alarm_fired";
    private static final String GOVEE = "https://openapi.api.govee.com/router/api/v1/device/control";

    /** Sets (minutes > 0) or cancels (0) an alarm; returns when it goes off (ms since 1970), 0 if none. */
    static long set(Context c, String kind, int minutes) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = intent(c, kind);
        am.cancel(pi);
        SharedPreferences p = prefs(c);
        if (minutes <= 0) { p.edit().remove(PREF_END + kind).apply(); return 0; }
        long end = System.currentTimeMillis() + minutes * 60_000L;
        long at = SystemClock.elapsedRealtime() + minutes * 60_000L;
        if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        else am.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        p.edit().putLong(PREF_END + kind, end).apply();
        return end;
    }

    /** A timer for one Govee light: switch it on or off in so many minutes (0 cancels). */
    static long setLight(Context c, String id, String sku, int minutes, boolean on) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        Intent i = new Intent(c, AlarmReceiver.class).setAction("de.awon2k.tvapp.ALARM_light_" + id)
                .putExtra("kind", LIGHT).putExtra("id", id).putExtra("sku", sku).putExtra("on", on);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1000 + (id.hashCode() & 0xffff), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        if (minutes <= 0) return 0;
        long at = SystemClock.elapsedRealtime() + minutes * 60_000L;
        if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        else am.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        return System.currentTimeMillis() + minutes * 60_000L;
    }

    static long end(Context c, String kind) {
        long e = prefs(c).getLong(PREF_END + kind, 0);
        return e > System.currentTimeMillis() ? e : 0;
    }

    /** The timer that went off while Zuhause was in the background, once. */
    static String take(Context c) {
        SharedPreferences p = prefs(c);
        String v = p.getString(PREF_FIRED, "");
        p.edit().remove(PREF_FIRED).apply();
        int k = v.indexOf(':');
        if (k < 0) return "";
        try {
            long t = Long.parseLong(v.substring(k + 1));
            return System.currentTimeMillis() - t < 30 * 60_000L ? v.substring(0, k) : "";
        } catch (NumberFormatException e) {
            return "";
        }
    }

    private static PendingIntent intent(Context c, String kind) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction("de.awon2k.tvapp.ALARM_" + kind).putExtra("kind", kind);
        return PendingIntent.getBroadcast(c, SLEEP.equals(kind) ? 1 : 2, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        String kind = intent.getStringExtra("kind");
        if (LIGHT.equals(kind)) {
            final PendingResult done = goAsync();
            final String id = intent.getStringExtra("id"), sku = intent.getStringExtra("sku");
            final boolean on = intent.getBooleanExtra("on", false);
            new Thread(() -> {
                try { power(c, sku, id, on); } catch (Exception ignored) { }
                done.finish();
            }).start();
            return;
        }
        prefs(c).edit().remove(PREF_END + kind).apply();
        if (SLEEP.equals(kind)) sleep(c, goAsync());
        else if (TIMER.equals(kind)) timer(c);
    }

    // ------------------------------------------------------------------ sleep

    private void sleep(Context c, PendingResult done) {
        EventLog.add(c, "Sleep-Timer abgelaufen → Musik Pause, Fire TV aus");
        pause(c);
        MainActivity front = Remote.front;
        if (front != null) front.alarm(SLEEP);
        new Thread(() -> {
            try {
                if (!"false".equals(prefs(c).getString("web_sleepLights", "true"))) lightsOff(c);
            } catch (Exception ignored) {
            }
            HomeOverrideService s = Remote.service;
            if (s != null && Build.VERSION.SDK_INT >= 28) {
                // Fire TV: "lock screen" is its sleep; the TV follows over HDMI-CEC.
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                        () -> s.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN), 1500);
            }
            done.finish();
        }).start();
    }

    private static void pause(Context c) {
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        long now = SystemClock.uptimeMillis();
        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE, 0));
        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PAUSE, 0));
    }

    /** Same request the light switches on the TV send, for every light that is not hidden. */
    private static void lightsOff(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        String keyJson = p.getString("web_goveeKey", null), devJson = p.getString("web_goveeDevices", null);
        if (keyJson == null || devJson == null) return;
        String key = new JSONArray("[" + keyJson + "]").getString(0);
        if (key.isEmpty() || "demo".equals(key)) return;
        JSONArray hidden = new JSONArray(p.getString("web_goveeHidden", "[]"));
        JSONArray devices = new JSONArray(devJson);
        for (int i = 0; i < devices.length(); i++) {
            JSONObject d = devices.getJSONObject(i);
            String id = d.optString("id");
            boolean skip = false;
            for (int h = 0; h < hidden.length(); h++) if (id.equals(hidden.optString(h))) skip = true;
            if (skip) continue;
            try { power(c, d.optString("sku"), id, false); } catch (Exception ignored) { }
        }
    }

    /** Switches one Govee light on or off – the same request the light switches on the TV send. */
    private static void power(Context c, String sku, String id, boolean on) throws Exception {
        String keyJson = prefs(c).getString("web_goveeKey", null);
        if (keyJson == null || id == null) return;
        String key = new JSONArray("[" + keyJson + "]").getString(0);
        if (key.isEmpty() || "demo".equals(key)) return;
        JSONObject body = new JSONObject()
                .put("requestId", UUID.randomUUID().toString())
                .put("payload", new JSONObject().put("sku", sku).put("device", id)
                        .put("capability", new JSONObject().put("type", "devices.capabilities.on_off").put("instance", "powerSwitch").put("value", on ? 1 : 0)));
        HttpURLConnection con = (HttpURLConnection) new URL(GOVEE).openConnection();
        try {
            con.setRequestMethod("POST");
            con.setConnectTimeout(6000);
            con.setReadTimeout(8000);
            con.setDoOutput(true);
            con.setRequestProperty("Content-Type", "application/json");
            con.setRequestProperty("Govee-API-Key", key);
            try (OutputStream o = con.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            con.getResponseCode();
        } finally {
            con.disconnect();
        }
    }

    // ------------------------------------------------------------------ timer

    private void timer(Context c) {
        MainActivity front = Remote.front;
        if (front != null) { front.alarm(TIMER); return; }
        prefs(c).edit().putString(PREF_FIRED, TIMER + ":" + System.currentTimeMillis()).apply();
        if (Remote.service != null) {             // allowed to come to the front while the switch is on
            try {
                Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                c.startActivity(i);
                return;
            } catch (Exception ignored) {
            }
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel("timer", "Timer", NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(c, "timer");
        } else {
            //noinspection deprecation
            b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Timer abgelaufen")
                .setContentText("TV2K – dein Timer ist fertig.")
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 3, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        nm.notify(7, b.build());
    }
}
