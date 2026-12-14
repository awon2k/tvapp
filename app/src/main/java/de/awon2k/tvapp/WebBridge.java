package de.awon2k.tvapp;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Functions the HTML interface may call as window.Android.*
 *
 * Slow work (reading app images, network requests) runs on a background thread and
 * reports back through window.__nativeDone(id, ok, payload), so the interface never freezes.
 */
public class WebBridge {

    static final String PREFS = "zuhause";

    /** Hosts the interface may reach over the internet. Local network addresses are allowed too. */
    private static final String[] ALLOWED_HOSTS = {
            "openapi.api.govee.com",
            "api.smartthings.com",
            "api.open-meteo.com",
            "www.tagesschau.de",
            "www.spiegel.de", "newsfeed.zeit.de", "rss.sueddeutsche.de", "www.faz.net", "www.tagesspiegel.de",
            "www.rbb24.de", "www.heise.de", "feeds.bbci.co.uk", "www.theguardian.com",
            "accounts.spotify.com", "api.spotify.com",                    // v37.4: choose where Spotify plays
    };
    /** Host suffixes, e.g. published iCloud calendars (pXX-caldav.icloud.com). */
    private static final String[] ALLOWED_SUFFIXES = {
            ".icloud.com",
    };

    /** Set by the page: true while a card that wants the volume keys (light, speaker) is focused. */
    volatile boolean volumeContext;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

    private volatile Activity activity;                     // v35: the kept control center moves from one window to the next
    private final WebView web;
    private final ExecutorService worker = Executors.newFixedThreadPool(3);
    private final ExecutorService robotWorker = Executors.newSingleThreadExecutor();   // v37: one robot call after the other
    private final ExecutorService mapWorker = Executors.newSingleThreadExecutor();     // v40.2: the robot's map (cloud)
    private final Map<String, String> imageCache = new ConcurrentHashMap<>();

    WebBridge(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    /** The window the page is shown in now (the control center over other apps is kept and shown again). */
    void attach(Activity a) {
        if (a != null) activity = a;
    }

    void shutdown() {
        worker.shutdownNow();
        robotWorker.shutdownNow();
        mapWorker.shutdownNow();
    }

    // ------------------------------------------------------------------ apps

    /** Installed TV apps, delivered asynchronously as JSON: [{pkg, label, banner, icon}]. */
    @JavascriptInterface
    public void requestApps(final int id) {
        worker.execute(() -> {
            try {
                deliver(id, true, listApps());
            } catch (Exception e) {
                deliver(id, false, String.valueOf(e.getMessage()));
            }
        });
    }

    private String listApps() throws Exception {
        PackageManager pm = activity.getPackageManager();
        Map<String, ResolveInfo> found = new LinkedHashMap<>();
        collect(pm, Intent.CATEGORY_LEANBACK_LAUNCHER, found);
        collect(pm, Intent.CATEGORY_LAUNCHER, found);

        JSONArray out = new JSONArray();
        for (ResolveInfo ri : found.values()) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(activity.getPackageName())) continue;
            long version = 0;
            try {
                PackageInfo pi = pm.getPackageInfo(pkg, 0);
                version = pi.lastUpdateTime;
            } catch (Exception ignored) {
            }
            JSONObject o = new JSONObject();
            o.put("pkg", pkg);
            o.put("label", String.valueOf(ri.loadLabel(pm)));
            o.put("banner", image(pkg + ":b:" + version, loadBanner(pm, ri), 320));
            o.put("icon", image(pkg + ":i:" + version, ri.loadIcon(pm), 112));
            out.put(o);
        }
        return out.toString();
    }

    @JavascriptInterface
    public boolean launch(String pkg) {
        PackageManager pm = activity.getPackageManager();
        Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
        if (i == null) i = pm.getLaunchIntentForPackage(pkg);
        if (i == null) return false;
        i.addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        HomeOverrideService.launching(pkg);              // v33.3: the Amazon home may flash up while the app starts – not a reason to come back
        return startSafely(i);
    }

    // ------------------------------------------------------------------ network

    /**
     * HTTP request for device APIs. headersJson is a JSON object; body may be empty.
     * Result payload: {"status": 200, "body": "..."}.
     */
    @JavascriptInterface
    public void http(final int id, final String method, final String url, final String headersJson, final String body) {
        worker.execute(() -> {
            HttpURLConnection c = null;
            try {
                URL u = new URL(url);
                int redirects = 0;
                while (true) {
                if (!isAllowed(u)) throw new SecurityException("Adresse nicht erlaubt: " + u.getHost());
                c = (HttpURLConnection) u.openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(10000);
                c.setRequestMethod(method);
                c.setInstanceFollowRedirects(false);
                if (headersJson != null && !headersJson.isEmpty()) {
                    JSONObject h = new JSONObject(headersJson);
                    Iterator<String> keys = h.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        c.setRequestProperty(k, h.getString(k));
                    }
                }
                if (body != null && !body.isEmpty()) {
                    c.setDoOutput(true);
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    c.setFixedLengthStreamingMode(bytes.length);
                    try (OutputStream os = c.getOutputStream()) {
                        os.write(bytes);
                    }
                }
                int status = c.getResponseCode();
                // Follow redirects ourselves, so every hop is checked against the allow-list.
                if (status >= 300 && status < 400 && c.getHeaderField("Location") != null && redirects < 3
                        && ("GET".equals(method) || body == null || body.isEmpty())) {
                    u = new URL(u, c.getHeaderField("Location"));
                    c.disconnect();
                    redirects++;
                    continue;
                }
                InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
                String text = is == null ? "" : readLimited(is);
                JSONObject res = new JSONObject();
                res.put("status", status);
                res.put("body", text);
                deliver(id, true, res.toString());
                break;
                }
            } catch (Exception e) {
                deliver(id, false, e.getClass().getSimpleName() + ": " + e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        });
    }

    private static boolean isAllowed(URL u) throws Exception {
        String proto = u.getProtocol();
        if (!"https".equals(proto) && !"http".equals(proto)) return false;
        String host = u.getHost();
        for (String h : ALLOWED_HOSTS) {
            if (h.equalsIgnoreCase(host)) return "https".equals(proto);
        }
        for (String suffix : ALLOWED_SUFFIXES) {
            if (host.toLowerCase(java.util.Locale.ROOT).endsWith(suffix)) return "https".equals(proto);
        }
        // Devices in the home network (Sonos, Sync Box, Hisense …) – literal private IPv4 addresses only.
        if (!host.matches("\\d{1,3}(\\.\\d{1,3}){3}")) return false;
        InetAddress a = InetAddress.getByName(host);
        return a.isSiteLocalAddress();
    }

    private static String readLimited(InputStream is) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        int total = 0;
        while ((n = is.read(buf)) > 0) {
            total += n;
            if (total > MAX_RESPONSE_BYTES) throw new Exception("Antwort zu groß");
            bos.write(buf, 0, n);
        }
        is.close();
        return bos.toString("UTF-8");
    }

    /** SSDP discovery in the home network; payload is a JSON array of LOCATION URLs. */
    @JavascriptInterface
    public void discover(final int id, final String searchTarget, final int timeoutMs) {
        worker.execute(() -> {
            try {
                deliver(id, true, LocalDevices.ssdp(activity, searchTarget, Math.min(Math.max(timeoutMs, 500), 6000)));
            } catch (Exception e) {
                deliver(id, false, e.getClass().getSimpleName() + ": " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void setVolumeContext(boolean active) {
        volumeContext = active;
    }

    // ------------------------------------------------------------------ now playing

    /** True when the launcher may read media sessions (notification access granted). */
    @JavascriptInterface
    public boolean hasMediaAccess() {
        String enabled = Settings.Secure.getString(activity.getContentResolver(), "enabled_notification_listeners");
        if (enabled == null) return false;
        ComponentName me = new ComponentName(activity, MediaListener.class);
        return enabled.contains(me.flattenToString()) || enabled.contains(me.flattenToShortString());
    }

    @JavascriptInterface
    public boolean openMediaAccessSettings() {
        return startNow(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
    }

    // ------------------------------------------------------------------ audio output (top bar)

    /**
     * Where the sound goes and the Fire TV's own volume:
     * {"output":"hdmi-arc","name":"SAMSUNG","fixed":true,"volume":7,"max":15,"muted":false}.
     * With HDMI the real volume is usually on the TV or soundbar ("fixed": true).
     */
    @JavascriptInterface
    public String audioInfo() {
        try {
            android.media.AudioManager am = (android.media.AudioManager) activity.getSystemService(Context.AUDIO_SERVICE);
            JSONObject o = new JSONObject();
            o.put("fixed", am.isVolumeFixed());
            o.put("volume", am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC));
            o.put("max", am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC));
            o.put("muted", Build.VERSION.SDK_INT >= 23 && am.isStreamMute(android.media.AudioManager.STREAM_MUSIC));
            String output = "", name = "";
            int best = -1;
            for (android.media.AudioDeviceInfo d : am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType(), rank;
                String kind;
                if (t == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) { rank = 6; kind = "bluetooth"; }
                else if (t == 29 /* TYPE_HDMI_EARC */) { rank = 5; kind = "hdmi-earc"; }
                else if (t == android.media.AudioDeviceInfo.TYPE_HDMI_ARC) { rank = 4; kind = "hdmi-arc"; }
                else if (t == android.media.AudioDeviceInfo.TYPE_HDMI) { rank = 3; kind = "hdmi"; }
                else if (t == android.media.AudioDeviceInfo.TYPE_USB_DEVICE || t == android.media.AudioDeviceInfo.TYPE_USB_HEADSET) { rank = 2; kind = "usb"; }
                else if (t == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { rank = 1; kind = "speaker"; }
                else continue;
                if (rank > best) {
                    best = rank;
                    output = kind;
                    name = d.getProductName() != null ? d.getProductName().toString() : "";
                }
            }
            o.put("output", output);
            o.put("name", name);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Volume of this Fire TV: +1 / -1 step, 0 = mute on/off. With HDMI-CEC the TV or soundbar follows. */
    @JavascriptInterface
    public void volumeStep(int dir) {
        try {
            android.media.AudioManager am = (android.media.AudioManager) activity.getSystemService(Context.AUDIO_SERVICE);
            int adj = dir > 0 ? android.media.AudioManager.ADJUST_RAISE : dir < 0 ? android.media.AudioManager.ADJUST_LOWER : android.media.AudioManager.ADJUST_TOGGLE_MUTE;
            am.adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, adj, android.media.AudioManager.FLAG_SHOW_UI);
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------------ sleep timer, kitchen timer

    /** minutes > 0 sets, 0 cancels. Returns when it goes off (ms since 1970) or 0. */
    @JavascriptInterface
    public double setAlarm(String kind, int minutes) {
        if (!AlarmReceiver.SLEEP.equals(kind) && !AlarmReceiver.TIMER.equals(kind)) return 0;
        return AlarmReceiver.set(activity, kind, Math.max(0, Math.min(600, minutes)));
    }

    /** Timer for one light: on or off in so many minutes (0 cancels); returns when (ms since 1970). */
    @JavascriptInterface
    public double setLightTimer(String id, String sku, int minutes, boolean on) {
        if (id == null || !id.matches("^[A-Za-z0-9:_-]{1,64}$") || sku == null || !sku.matches("^[A-Za-z0-9_-]{1,32}$")) return 0;
        return AlarmReceiver.setLight(activity, id, sku, Math.max(0, Math.min(24 * 60, minutes)), on);
    }

    @JavascriptInterface
    public double getAlarm(String kind) {
        return AlarmReceiver.end(activity, kind);
    }

    /** "timer" if the kitchen timer went off while another app was in front (once), else "". */
    @JavascriptInterface
    public String takeAlarm() {
        return AlarmReceiver.take(activity);
    }

    // ------------------------------------------------------------------ phone page (photos)

    /** {"url": "http://192.168.1.23:8770", "pin": "123456"} – shown on the TV with a QR code. */
    @JavascriptInterface
    public String phoneInfo() {
        try {
            JSONObject o = new JSONObject();
            String ip = localIp();
            o.put("url", ip.isEmpty() ? "" : "http://" + ip + ":" + PhoneServer.PORT);
            o.put("pin", PhoneServer.pin(activity));
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    @JavascriptInterface
    public String newPhonePin() {
        PhoneServer.newPin(activity);
        return phoneInfo();
    }

    /** Folders and photos from the phone, with file:// links for the backgrounds. */
    @JavascriptInterface
    public String phoneState() {
        try {
            return PhoneServer.state(activity, false).toString();
        } catch (Exception e) {
            return "{\"folders\":[],\"pages\":{}}";
        }
    }

    /** The TV's own address in the home network (for the computer setup guide), or "". */
    @JavascriptInterface
    public String localIp() {
        try {
            for (java.net.NetworkInterface ni : java.util.Collections.list(java.net.NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : java.util.Collections.list(ni.getInetAddresses())) {
                    if (a instanceof java.net.Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    /**
     * What is playing right now: {pkg, app, title, artist, art, playing} or "" when nothing.
     * Prefers a session that is playing over a paused one.
     */
    @JavascriptInterface
    public String getNowPlaying() {
        MediaController c = activeController();
        if (c == null) return "";
        try {
            MediaMetadata md = c.getMetadata();
            PlaybackState ps = c.getPlaybackState();
            JSONObject o = new JSONObject();
            String pkg = c.getPackageName();
            o.put("pkg", pkg);
            o.put("app", appLabel(pkg));
            o.put("playing", ps != null && ps.getState() == PlaybackState.STATE_PLAYING);
            if (md != null) {
                String title = md.getString(MediaMetadata.METADATA_KEY_TITLE);
                if (title == null) title = md.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE);
                String artist = md.getString(MediaMetadata.METADATA_KEY_ARTIST);
                if (artist == null) artist = md.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE);
                if (artist == null) artist = md.getString(MediaMetadata.METADATA_KEY_ALBUM);
                o.put("title", title == null ? "" : title);
                o.put("artist", artist == null ? "" : artist);
                Bitmap art = md.getBitmap(MediaMetadata.METADATA_KEY_ART);
                if (art == null) art = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
                // v36.3: not DISPLAY_ICON – that is the app's logo (Spotify shows it while the next cover loads)
                if (art != null) {
                    String k = "art:" + pkg + ":" + title + ":" + art.getGenerationId();
                    o.put("art", image(k, new BitmapDrawable(activity.getResources(), art), 800));   // v35.7: big on the screensaver
                }
            }
            return o.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /** play, pause, toggle, next, previous */
    @JavascriptInterface
    public boolean mediaAction(String action) {
        MediaController c = activeController();
        if (c == null) return false;
        MediaController.TransportControls t = c.getTransportControls();
        PlaybackState ps = c.getPlaybackState();
        boolean playing = ps != null && ps.getState() == PlaybackState.STATE_PLAYING;
        switch (action) {
            case "play": t.play(); break;
            case "pause": t.pause(); break;
            case "toggle": if (playing) t.pause(); else t.play(); break;
            case "next": t.skipToNext(); break;
            case "previous": t.skipToPrevious(); break;
            default: return false;
        }
        return true;
    }

    private MediaController activeController() {
        if (!hasMediaAccess()) return null;
        try {
            MediaSessionManager msm = (MediaSessionManager) activity.getSystemService(Context.MEDIA_SESSION_SERVICE);
            List<MediaController> list = msm.getActiveSessions(new ComponentName(activity, MediaListener.class));
            MediaController paused = null;
            for (MediaController c : list) {
                PlaybackState ps = c.getPlaybackState();
                if (ps == null) continue;
                if (ps.getState() == PlaybackState.STATE_PLAYING) return c;
                if (paused == null && ps.getState() == PlaybackState.STATE_PAUSED) paused = c;
            }
            return paused;
        } catch (Exception e) {
            return null;
        }
    }

    private String appLabel(String pkg) {
        try {
            PackageManager pm = activity.getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)));
        } catch (Exception e) {
            return pkg;
        }
    }

    // ------------------------------------------------------------------ settings

    @JavascriptInterface
    public void openSystemSettings() {
        startSafely(new Intent(Settings.ACTION_SETTINGS));
    }

    @JavascriptInterface
    public boolean openAccessibilitySettings() {
        return startNow(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    // ------------------------------------------------------------------ setup without a computer (ADB on the TV itself)

    /** The phone app's view of this TV (lights, music, settings …), served at /api/snap. */
    @JavascriptInterface
    public void setPhoneSnapshot(String json) {
        if (json != null && json.length() < 256 * 1024) PhoneServer.snapshot = json;
    }

    /** Closes the control center that was opened on top of another app. */
    @JavascriptInterface
    public void finishOverlay() {
        Activity a = activity;
        if (a instanceof OverlayActivity) a.runOnUiThread(a::finish);
    }

    /** From the control center over another app: open Zuhause itself (optionally its settings). */
    @JavascriptInterface
    public void openZuhause(String page) {
        Intent i = new Intent(activity, MainActivity.class).putExtra(MainActivity.EXTRA_PAGE, page == null ? "" : page);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        startNow(i);
        Activity a = activity;
        if (a instanceof OverlayActivity) a.runOnUiThread(a::finish);
    }

    /** Searches YouTube (the TV app) for a music video, e.g. "Sunset Drive Artist official video". */
    @JavascriptInterface
    public boolean openYouTube(String query) {
        if (query == null || query.length() > 200) return false;
        String q = query + " official video";
        String[] apps = { "com.amazon.firetv.youtube", "com.google.android.youtube.tv", "com.amazon.firetv.youtube.tv", "com.google.android.youtube" };
        for (String pkg : apps) {
            if (activity.getPackageManager().getLaunchIntentForPackage(pkg) == null) continue;
            Intent search = new Intent(Intent.ACTION_SEARCH).setPackage(pkg).putExtra(android.app.SearchManager.QUERY, q);
            if (startNow(search)) return true;
            Intent view = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://www.youtube.com/results?search_query=" + android.net.Uri.encode(q))).setPackage(pkg);
            if (startNow(view)) return true;
        }
        return false;
    }

    /**
     * v37.1 – how strong this device is: {low, ghz, cores, ram} – the slower Fire TV TVs (e.g. the 4-Series, quad-core
     * at 1.3–1.7 GHz with a one-core graphics chip) get the lighter drawing when "Effekte" is on Automatisch.
     */
    @JavascriptInterface
    public String deviceClass() {
        long maxKhz = 0;
        int cores = Runtime.getRuntime().availableProcessors();
        for (int i = 0; i < cores; i++) {
            java.io.File f = new java.io.File("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq");
            try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.FileReader(f))) {
                maxKhz = Math.max(maxKhz, Long.parseLong(r.readLine().trim()));
            } catch (Exception ignored) { }
        }
        long ram = 0;
        try {
            android.app.ActivityManager am = (android.app.ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE);
            android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            ram = mi.totalMem;
        } catch (Exception ignored) { }
        boolean tv = Build.MODEL != null && !Build.MODEL.startsWith("AFTK") && !Build.MODEL.startsWith("AFTS") && !Build.MODEL.startsWith("AFTM") && !Build.MODEL.startsWith("AFTT");
        boolean low = (maxKhz > 0 && maxKhz < 1750000) || (ram > 0 && ram < 1700L * 1024 * 1024);
        try {
            return new JSONObject().put("low", low).put("ghz", Math.round(maxKhz / 100000.0) / 10.0).put("cores", cores)
                    .put("ramGb", Math.round(ram / 1e8) / 10.0).put("model", Build.MODEL).put("tvSet", tv).toString();
        } catch (Exception e) { return "{\"low\":false}"; }
    }

    /**
     * v37 – the Roborock robot vacuum ({@link Roborock}): status · info · code (e-mail) · login (code) · logout · find ·
     * rooms · cmd (start/pause/stop/home/find/rooms/fan/consumables, arg). Keys never leave the native side.
     */
    @JavascriptInterface
    public void robot(final int id, final String what, final String arg, final String extra) {
        if ("map".equals(what)) {                                // v40.2: the map comes from the cloud and may take seconds – its own line
            mapWorker.execute(() -> {
                try { deliver(id, true, Roborock.map(activity.getApplicationContext())); }
                catch (Exception e) { deliver(id, false, e.getMessage() == null ? e.toString() : e.getMessage()); }
            });
            return;
        }
        robotWorker.execute(() -> {
            try {
                Context c = activity.getApplicationContext();
                String out;
                switch (what == null ? "" : what) {
                    case "status": out = Roborock.status(c); break;
                    case "info": out = Roborock.info(c).toString(); break;
                    case "code": out = Roborock.requestCode(c, arg == null ? "" : arg); break;
                    case "login": out = Roborock.login(c, arg == null ? "" : arg); break;
                    case "logout": Roborock.logout(c); out = "ok"; break;
                    case "find": out = Roborock.find(c); break;
                    case "refresh": Roborock.refreshHome(c); out = Roborock.info(c).toString(); break;
                    case "rooms": out = Roborock.rooms(c); break;
                    case "cmd": out = Roborock.command(c, arg == null ? "" : arg, extra == null ? "" : extra); break;
                    case "raw": out = Roborock.command(c, "raw", arg, extra); break;          // v39: method from a fixed list, params JSON
                    default: throw new IllegalArgumentException("unbekannt");
                }
                deliver(id, true, out);
            } catch (Exception e) {
                deliver(id, false, e.getMessage() == null ? e.toString() : e.getMessage());
            }
        });
    }

    /** Samsung soundbars with IP control on: addresses in the home network with port 1516 open (JSON array). */
    @JavascriptInterface
    public void soundbarScan(final int id) {
        worker.execute(() -> {
            try { deliver(id, true, Soundbar.scan()); } catch (Exception e) { deliver(id, false, e.getMessage()); }
        });
    }

    // ------------------------------------------------------------------ Hisense TV

    /** Hisense TV (VIDAA) in the living room: connection, input, standby, volume – JSON, cheap to poll. */
    @JavascriptInterface
    public String hisenseStatus() { return Hisense.get(activity).status(); }

    /** {cmd: pair|pin|source|key|volume|power|ip|forget, …} – runs in the background, the status shows the result. */
    @JavascriptInterface
    public String hisenseDo(String json) {
        try {
            JSONObject c = new JSONObject(json);
            VidaaClient h = Hisense.get(activity);
            switch (c.optString("cmd")) {
                case "pair": h.pair(); break;
                case "pin": h.pin(c.optString("code")); break;
                case "source": h.source(c.optJSONObject("source") == null ? null : c.optJSONObject("source").toString()); break;
                case "key": h.key(c.optString("key")); break;
                case "volume": if (c.has("value")) h.volume(c.getInt("value")); break;
                case "power": h.power(c.optBoolean("on")); break;
                case "ip": return h.setIp(c.optString("ip")) ? "ok" : "bad ip";
                case "forget": h.forget(c.optBoolean("all")); break;
                default: return "unknown";
            }
            return "ok";
        } catch (Exception e) {
            return String.valueOf(e.getMessage());
        }
    }

    // ------------------------------------------------------------------ Xbox on the home network

    /** Looks for the Xbox for ms milliseconds (broadcast + last known address); JSON [{ip, name, liveid}]. */
    @JavascriptInterface
    public void xboxDiscover(final int id, final String knownIp, final int ms) {
        worker.execute(() -> {
            try { deliver(id, true, XboxLan.discover(knownIp, ms)); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    /** Wakes the Xbox from sleep ("Energiesparmodus: Ruhemodus"). */
    @JavascriptInterface
    public void xboxWake(final int id, final String ip, final String liveId) {
        worker.execute(() -> {
            try { XboxLan.wake(ip, liveId); deliver(id, true, "ok"); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    // ------------------------------------------------------------------ WiZ (Philips HDMI sync box) on the home network

    /** Looks for WiZ devices for ms milliseconds (last address, broadcast, then each address); JSON [{ip, reply}]. */
    @JavascriptInterface
    public void wizDiscover(final int id, final String knownIp, final int ms) {
        worker.execute(() -> {
            try { deliver(id, true, Wiz.discover(SelfSetup.ownIp(), knownIp, ms)); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    /** One request (getPilot, setPilot, getSystemConfig …) to the WiZ device at ip; the device's JSON answer. */
    @JavascriptInterface
    public void wizCall(final int id, final String ip, final String body) {
        worker.execute(() -> {
            try { deliver(id, true, Wiz.call(ip, body)); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    // ------------------------------------------------------------------ v44.7: Govee over the LAN, and the sync test

    /** Looks for Govee lights with "LAN-Steuerung" on; JSON [{ip, sku}]. */
    @JavascriptInterface
    public void goveeLanScan(final int id, final int ms) {
        worker.execute(() -> {
            android.net.wifi.WifiManager wifi = (android.net.wifi.WifiManager) activity.getApplicationContext().getSystemService(android.content.Context.WIFI_SERVICE);
            android.net.wifi.WifiManager.MulticastLock lock = wifi == null ? null : wifi.createMulticastLock("zuhause-govee");
            try {
                if (lock != null) { lock.setReferenceCounted(false); lock.acquire(); }
                deliver(id, true, GoveeLan.scan(ms));
            } catch (Exception e) {
                deliver(id, false, String.valueOf(e.getMessage()));
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
            }
        });
    }

    /** One command (turn / brightness / colorwc) to a Govee light over the LAN. */
    @JavascriptInterface
    public void goveeLanSend(final int id, final String ip, final String body) {
        worker.execute(() -> {
            try { GoveeLan.send(ip, body); deliver(id, true, "ok"); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    /** The sync test: for some seconds, what the WiZ sync box says – and its colours passed on to a Govee light (ip may be empty). */
    @JavascriptInterface
    public void syncTest(final int id, final String boxIp, final String lightIp, final int seconds) {
        Thread t = new Thread(() -> {
            try {
                deliver(id, true, SyncBridge.run(SelfSetup.ownIp(), boxIp, lightIp, seconds, line -> EventLog.add(activity, line)));
            } catch (Exception e) {
                deliver(id, false, String.valueOf(e.getMessage()));
            }
        }, "sync-test");
        t.setDaemon(true);
        t.start();
    }

    @JavascriptInterface
    public void syncTestStop() { SyncBridge.stop(); }

    // ------------------------------------------------------------------ v44.8: the Kasa hub and its radiator thermostats

    private KasaHub kasa;
    private String kasaKey = "";

    /** Who answers TP-Link's discovery (UDP 20002) – broadcast, or one address. JSON [{ip, type, model, scheme, https, port, lv}]. */
    @JavascriptInterface
    public void kasaDiscover(final int id, final String ip, final int ms) {
        worker.execute(() -> {
            try { deliver(id, true, KasaHub.discover(ip, Math.max(500, Math.min(ms, 5000)))); }
            catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    /** One call to the hub: op "children" (all thermostats), "set" (arg: {"id":…, "params":{…}}) or "info".
     *  cfgJson {ip, scheme, https, port, lv, user, pass} – the session is kept while it stays the same. */
    @JavascriptInterface
    public void kasaCall(final int id, final String cfgJson, final String op, final String arg) {
        kasaWorker.execute(() -> {
            try {
                String ip = KasaHub.str(cfgJson, "ip"), user = KasaHub.str(cfgJson, "user"), pass = KasaHub.str(cfgJson, "pass");
                String key = ip + "|" + KasaHub.str(cfgJson, "scheme") + "|" + KasaHub.hex(KasaHub.sha256((user + "\n" + pass).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
                if (kasa == null || !key.equals(kasaKey)) {
                    if (!ip.matches("\\d{1,3}(\\.\\d{1,3}){3}")) throw new Exception("Keine Hub-Adresse");
                    kasa = new KasaHub(ip, user, pass).use(KasaHub.str(cfgJson, "scheme"), "true".equals(KasaHub.raw(cfgJson, "https")),
                            KasaHub.num(KasaHub.raw(cfgJson, "port"), 0), KasaHub.num(KasaHub.raw(cfgJson, "lv"), 2));
                    kasaKey = key;
                }
                String out;
                if ("children".equals(op)) out = kasa.children();
                else if ("info".equals(op)) out = kasa.hubInfo();
                else if ("set".equals(op)) {
                    String dev = KasaHub.str(arg, "id"), params = KasaHub.obj(arg, "params");
                    if (dev.isEmpty() || params.isEmpty() || !params.matches("\\{\"(target_temp|frost_protection_on|temp_offset|child_protection)\":(-?\\d+(\\.\\d+)?|true|false)\\}"))
                        throw new Exception("Ungültige Einstellung");
                    out = kasa.setChild(dev, params);
                } else throw new Exception("Unbekannt: " + op);
                if (!kasa.log.isEmpty()) { for (String l : kasa.log) EventLog.add(activity, "Heizung: " + l); kasa.log.clear(); }
                deliver(id, true, out);
            } catch (KasaHub.AuthError e) {
                kasa = null; kasaKey = "";
                deliver(id, false, "auth:" + e.getMessage());
            } catch (Exception e) {
                if (kasa != null && !kasa.log.isEmpty()) { for (String l : kasa.log) EventLog.add(activity, "Heizung: " + l); kasa.log.clear(); }
                deliver(id, false, String.valueOf(e.getMessage()));
            }
        });
    }
    // ------------------------------------------------------------------ v44.9: the Levoit air purifier (VeSync cloud)

    /** op "login" (p1 e-mail, p2 password, p3 country, p4 terminal id) → {token, accountId, country, region, pwHash}:
     *  the password is hashed here and only the hash goes back. "relogin": the same with p2 = that hash.
     *  "devices" (auth). "bypass" (auth, p1 cid, p2 configModule, p3 method, p4 data JSON). */
    @JavascriptInterface
    public void vesyncCall(final int id, final String op, final String auth, final String p1, final String p2, final String p3, final String p4) {
        kasaWorker.execute(() -> {
            try {
                String out;
                if ("login".equals(op) || "relogin".equals(op)) {
                    String hash = "login".equals(op) ? VeSync.md5Hex(p2 == null ? "" : p2) : String.valueOf(p2);
                    if (!hash.matches("[0-9a-f]{32}")) throw new Exception("Ungültige Anmeldung");
                    String r = VeSync.login(p1, hash, p3 == null || p3.isEmpty() ? "DE" : p3, p4 == null ? "" : p4);
                    out = r.substring(0, r.length() - 1) + ",\"pwHash\":\"" + hash + "\"}";
                } else if ("devices".equals(op)) out = VeSync.devices(auth);
                else if ("bypass".equals(op)) {
                    if (p3 == null || !p3.matches("getPurifierStatus|setSwitch|setPurifierMode|setLevel|addTimerV2|delTimerV2|getTimer|setDisplay|setChildLock"))
                        throw new Exception("Nicht erlaubt: " + p3);
                    out = VeSync.bypass(auth, p1, p2, p3, p4);
                } else throw new Exception("Unbekannt: " + op);
                deliver(id, true, out);
            } catch (Exception e) {
                String m = String.valueOf(e.getMessage());
                if (!m.startsWith("token:")) EventLog.add(activity, "Luftreiniger: " + m.replaceFirst("^auth:", ""));
                deliver(id, false, m);
            }
        });
    }

    /** One at a time to the hub (its session counter must not be raced). */
    private final java.util.concurrent.ExecutorService kasaWorker = java.util.concurrent.Executors.newSingleThreadExecutor();

    /** Keeps the Fire TV from going to sleep while TV2K wants it awake (Android's "keep screen on" for this window). */
    @JavascriptInterface
    public void keepAwake(final boolean on) {
        EventLog.add(activity, on ? "Wach halten: an" : "Wach halten: aus – Fire TV darf nach seiner Ruhezeit schlafen");
        activity.runOnUiThread(() -> {
            if (on) activity.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else activity.getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    /** v37.7: a line for the event log (Hisense standby, why stay-awake changed …). */
    @JavascriptInterface
    public void log(String what) { if (what != null && what.length() < 300) EventLog.add(activity, what); }

    // ------------------------------------------------------------------ Govee lights over Bluetooth

    /** What Bluetooth can do right now: {"bluetooth", "on", "permission", "location"}. */
    @JavascriptInterface
    public String bleStatus() { return GoveeBle.status(activity); }

    /** Asks for the permission Android needs to look for Bluetooth lights (a dialog on the TV). */
    @JavascriptInterface
    public void blePermission() {
        activity.runOnUiThread(() -> {
            try { activity.requestPermissions(new String[] { android.Manifest.permission.ACCESS_FINE_LOCATION }, 71); }
            catch (Exception ignored) { }
        });
    }

    /** Looks for Bluetooth lights for ms milliseconds; JSON [{address, name, rssi, govee}]. */
    @JavascriptInterface
    public void bleScan(final int id, final int ms) {
        new Thread(() -> {
            try { deliver(id, true, GoveeBle.scan(activity, ms)); } catch (Exception e) { deliver(id, false, e.getMessage()); }
        }, "ble-scan").start();
    }

    /** Sends Govee packets (hex, comma separated) to the light with this Bluetooth address. */
    @JavascriptInterface
    public void bleSend(final int id, final String address, final String hex) {
        GoveeBle.send(activity, address == null ? "" : address, hex == null ? "" : hex, err -> deliver(id, err == null, err == null ? "ok" : err));
    }

    /** v50.7: the other TV2K TVs in the home network, as JSON [{ip, room, name}]. */
    @JavascriptInterface
    public void peerList(final int id) {
        worker.execute(() -> {
            try { deliver(id, true, PhoneServer.peers(activity).toString()); } catch (Exception e) { deliver(id, false, String.valueOf(e.getMessage())); }
        });
    }

    /** v50.7: Govee Bluetooth packets sent by another TV (the one near the light). */
    @JavascriptInterface
    public void peerBle(final int id, final String ip, final String address, final String hex) {
        new Thread(() -> {
            String err = PhotoSync.peerBle(activity, ip == null ? "" : ip, address == null ? "" : address, hex == null ? "" : hex);
            deliver(id, err.isEmpty(), err.isEmpty() ? "ok" : err);
        }, "peer-ble").start();
    }

    /** One JSON-RPC call to a soundbar in the home network; result {"status":…, "body":…}. */
    @JavascriptInterface
    public void soundbarRpc(final int id, final String ip, final String body) {
        worker.execute(() -> {
            try { deliver(id, true, Soundbar.rpc(ip, body)); }
            catch (Exception e) { deliver(id, false, e.getClass().getSimpleName() + ": " + e.getMessage()); }
        });
    }

    /** Fire TVs in the home network with ADB debugging on, as JSON (see SelfSetup.scan). */
    @JavascriptInterface
    public void findAdbDevices(final int id) {
        worker.execute(() -> {
            try {
                deliver(id, true, SelfSetup.scan());
            } catch (Exception e) {
                deliver(id, false, e.getMessage());
            }
        });
    }

    /** Is ADB debugging switched on in the developer options? */
    @JavascriptInterface
    public boolean isAdbOn() {
        return Settings.Global.getInt(activity.getContentResolver(), Settings.Global.ADB_ENABLED, 0) == 1;
    }

    /** Opens the developer options (or, while they are hidden, the "Info" screen where they are unlocked). */
    @JavascriptInterface
    public boolean openDeveloperSettings() {
        boolean devOn = Settings.Global.getInt(activity.getContentResolver(), Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1;
        if (devOn && startNow(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS))) return true;
        return startNow(new Intent(Settings.ACTION_DEVICE_INFO_SETTINGS)) || startNow(new Intent(Settings.ACTION_SETTINGS));
    }

    /** Runs {@link SelfSetup}; progress arrives as window.__setupStep(text), the result through __nativeDone. */
    @JavascriptInterface
    public void selfSetup(final int id, final String host, final boolean adbOffAfterwards) {
        worker.execute(() -> {
            try {
                if (!SelfSetup.isLan(host) || host.equals(SelfSetup.ownIp())) throw new IllegalArgumentException("Bitte den anderen Fire TV wählen.");
                String report = new SelfSetup(activity, host).run(adbOffAfterwards, text -> {
                    String js = "window.__setupStep && window.__setupStep(" + JSONObject.quote(text) + ")";
                    web.post(() -> web.evaluateJavascript(js, null));
                });
                deliver(id, true, report);
            } catch (Exception e) {
                deliver(id, false, e.getMessage() == null ? e.toString() : e.getMessage());
            }
        });
    }

    /** True when the Home-button override (accessibility service) is switched on. */
    @JavascriptInterface
    public boolean isOverrideServiceOn() {
        String enabled = Settings.Secure.getString(activity.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(activity, HomeOverrideService.class);
        return enabled.contains(me.flattenToString()) || enabled.contains(me.flattenToShortString());
    }

    /** True when the service is not only switched on but actually running right now. */
    @JavascriptInterface
    public boolean isOverrideRunning() {
        return Remote.service != null;
    }

    @JavascriptInterface
    public boolean isOverridePaused() {
        return prefs().getBoolean(HomeOverrideService.PREF_PAUSED, false);
    }

    @JavascriptInterface
    public void setOverridePaused(boolean paused) {
        prefs().edit().putBoolean(HomeOverrideService.PREF_PAUSED, paused).apply();
    }

    /** The last screen the override service saw — helps to adjust it to new Fire OS versions. */
    @JavascriptInterface
    public String lastSeenWindow() {
        return prefs().getString(HomeOverrideService.PREF_LAST_WINDOW, "");
    }

    // ------------------------------------------------------------------ app update

    /** Asks GitHub for the newest release. Payload: {"current","latest","available","name"}. */
    @JavascriptInterface
    public void checkUpdate(final int id) {
        worker.execute(() -> {
            try {
                deliver(id, true, Updater.check(activity).toString());
            } catch (Exception e) {
                deliver(id, false, e.getMessage());
            }
        });
    }

    /**
     * Downloads and installs the newest release. Payload "permission" means Android first needs
     * "Unbekannte Apps installieren" for Zuhause – the setting has been opened.
     */
    @JavascriptInterface
    public void installUpdate(final int id) {
        if (!Updater.ensureInstallPermission(activity)) {
            deliver(id, false, "permission");
            return;
        }
        if (Updater.progress >= 0) {
            deliver(id, false, "läuft schon");
            return;
        }
        worker.execute(() -> {
            try {
                Updater.downloadAndInstall(activity);
                deliver(id, true, "");
            } catch (Exception e) {
                deliver(id, false, e.getMessage());
            }
        });
    }

    /** Download progress 0–100, or -1 when no update is running. */
    @JavascriptInterface
    public int updateProgress() {
        return Updater.progress;
    }

    @JavascriptInterface
    public String getVersion() {
        try {
            PackageInfo pi = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return pi.versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    /** Small key-value store kept by Android (survives app updates). */
    @JavascriptInterface
    public String getPref(String key) {
        return prefs().getString("web_" + key, null);
    }

    @JavascriptInterface
    public void setPref(String key, String value) {
        if (value == null) prefs().edit().remove("web_" + key).apply();
        else prefs().edit().putString("web_" + key, value).apply();
        if (AccountSync.isShared(key)) AccountSync.changedHere(activity);   // v46: the other TVs take it over
    }

    // ------------------------------------------------------------------ v48: Apple Home (HomeKit bridge)

    /** This TV's id, whether its bridge runs, and – only then – the setup code, pairings and Bonjour state. */
    @JavascriptInterface
    public String hapInfo() { return HomeKit.get(activity).info(); }

    @JavascriptInterface
    public void hapEnable(boolean on) { HomeKit.get(activity).enable(on); }

    /** The accessory database (JSON), its structure signature and the readable values ("aid.iid=json" per line). */
    @JavascriptInterface
    public void hapModel(String accessories, String sig, String values) {
        if (accessories == null || accessories.length() > 512 * 1024 || values == null || sig == null) return;
        HomeKit.get(activity).model(accessories, sig, values);
    }

    /** v48.1: the iPhone's remote (Control Center → Remote, the TV in Home) – keys to this Fire TV like the phone app's remote. */
    @JavascriptInterface
    public void hapKey(String key) {
        if (key == null || !key.matches("^[a-z]{2,10}$")) return;
        try { Remote.handle(activity, new org.json.JSONObject().put("type", "key").put("key", key)); } catch (Exception ignored) { }
    }

    /** v48.4: Home's commands the page has not handled yet (after a reload), and the page's receipt for one. */
    @JavascriptInterface
    public String hapPending() { return HomeKit.get(activity).pending(); }

    @JavascriptInterface
    public void hapAck(long seq) { HomeKit.get(activity).ack(seq); }

    /** v48.2: the bridge's name in Bonjour ("TV2K", or "TV2K Schlafzimmer" for a TV shown on its own). */
    @JavascriptInterface
    public void hapName(String name) { HomeKit.get(activity).name(name); }

    /** v48.2: whether this Fire TV's screen is on (the TV's on/off in Home for a TV without a Hisense link). */
    @JavascriptInterface
    public boolean screenOn() { return Remote.awake(activity); }

    /** Forget every iPhone/Home hub and start as a new bridge (new setup code). */
    @JavascriptInterface
    public void hapReset() { HomeKit.get(activity).reset(); }

    /** v46: with which TVs the accounts were last matched (for the phone). */
    @JavascriptInterface
    public String accountSync() {
        return AccountSync.status();
    }

    // ------------------------------------------------------------------ helpers

    private void deliver(final int id, final boolean ok, final String payload) {
        final String script = "window.__nativeDone && window.__nativeDone(" + id + "," + ok + ","
                + JSONObject.quote(payload == null ? "" : payload) + ")";
        web.post(() -> web.evaluateJavascript(script, null));
    }

    private SharedPreferences prefs() {
        return activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Starts an activity right away and says whether the system has a screen for it. */
    private boolean startNow(Intent i) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean startSafely(final Intent i) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(i);
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    private static void collect(PackageManager pm, String category, Map<String, ResolveInfo> into) {
        Intent q = new Intent(Intent.ACTION_MAIN).addCategory(category);
        List<ResolveInfo> list = pm.queryIntentActivities(q, 0);
        for (ResolveInfo ri : list) {
            String pkg = ri.activityInfo.packageName;
            if (!into.containsKey(pkg)) into.put(pkg, ri);
        }
    }

    private static Drawable loadBanner(PackageManager pm, ResolveInfo ri) {
        Drawable d = ri.activityInfo.loadBanner(pm);
        if (d == null) {
            ApplicationInfo ai = ri.activityInfo.applicationInfo;
            d = ai.loadBanner(pm);
        }
        return d;
    }

    private String image(String key, Drawable d, int maxWidth) {
        if (d == null) return "";
        String cached = imageCache.get(key);
        if (cached != null) return cached;
        if (imageCache.size() > 400) imageCache.clear();   // covers change with every song
        Bitmap bmp = toBitmap(d, maxWidth);
        if (bmp == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        // WebP keeps transparency and is a fraction of the size of PNG.
        Bitmap.CompressFormat fmt = Build.VERSION.SDK_INT >= 30
                ? Bitmap.CompressFormat.WEBP_LOSSY
                : webpLegacy();
        bmp.compress(fmt, 88, bos);
        String url = "data:image/webp;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
        imageCache.put(key, url);
        return url;
    }

    @SuppressWarnings("deprecation")
    private static Bitmap.CompressFormat webpLegacy() {
        return Bitmap.CompressFormat.WEBP;
    }

    private static Bitmap toBitmap(Drawable d, int maxWidth) {
        int w = d.getIntrinsicWidth();
        int h = d.getIntrinsicHeight();
        if (w <= 0 || h <= 0) {
            w = maxWidth;
            h = maxWidth * 9 / 16;
        }
        if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null && w <= maxWidth) {
            return ((BitmapDrawable) d).getBitmap();
        }
        float scale = Math.min(1f, (float) maxWidth / w);
        int bw = Math.max(1, Math.round(w * scale));
        int bh = Math.max(1, Math.round(h * scale));
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        d.setBounds(0, 0, bw, bh);
        d.draw(c);
        return bmp;
    }
}
