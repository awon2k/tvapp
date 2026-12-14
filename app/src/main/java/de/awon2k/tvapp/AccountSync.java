package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * v46 – the accounts and the house-wide device set-up are the same on every TV with TV2K: sign in once (on any TV, from
 * the phone) and the others take it over within seconds. Which: Govee key, TP-Link login and the hub's fixed address,
 * VeSync (e-mail, password hash, region – each TV gets its own token), Spotify, Roborock, the calendar links, the guest
 * Wi-Fi and the robot's room names. Not shared: what belongs to one TV (its room, PIN, soundbar, Bluetooth lights in its
 * reach, the Hisense pairing, looks).
 *
 * Last change wins, per item; signing out spreads too. A value seen for the first time counts as "old" (time 1, or 0
 * when empty), so a TV that never had a login does not wipe the others'. The TVs trust each other through the house key
 * (PhotoSync): it never goes over the network – requests carry a short-lived proof, the answer is encrypted with it.
 */
final class AccountSync {
    /** Where a value lives: the page's settings ("zuhause", keys "web_…") or a class's own file. */
    interface Store {
        String get(String file, String key);
        void put(String file, String key, String value);           // null: remove
    }

    static final String WEB = WebBridge.PREFS, ROBO = "roborock", META = "acct_meta";
    static final String[] KEYS = { "goveeKey", "kasaLogin", "kasaIp", "vesync", "spotify", "calendarLinks", "guestWifi", "robotNames", "roborock", "hapCfg", "hapModes", "lightMeta", "hapLightLog", "heatCfg", "purCfg", "sbUsed", "xboxRoom" };   // v49.3: + light rooms, what Home switched; v48: + which devices Apple Home sees, their Siri names, the own commands
    private static final String[] ROBO_FIELDS = { "user", "email", "robots", "rooms", "ip" };   // not "device": each TV its own client id

    private AccountSync() { }

    static boolean isShared(String webKey) {
        for (String k : KEYS) if (k.equals(webKey) && !"roborock".equals(k)) return true;
        return false;
    }
    /** Spotify's token changes every hour: taken over without reloading the page (spotify.js reads it fresh). */
    static boolean quiet(String k) { return "spotify".equals(k) || "hapCfg".equals(k) || "hapModes".equals(k) || "lightMeta".equals(k) || "hapLightLog".equals(k) || "heatCfg".equals(k) || "purCfg".equals(k) || "sbUsed".equals(k) || "xboxRoom".equals(k); }   // v48: homekit.js reads it fresh

    // ------------------------------------------------------------------ what is shared of each item (null: not set)

    static String projection(Store s, String k) {
        if ("roborock".equals(k)) {
            String user = s.get(ROBO, "user");
            if (user == null || user.isEmpty()) return null;
            StringBuilder b = new StringBuilder("rr1");
            for (String f : ROBO_FIELDS) { String v = s.get(ROBO, f); b.append('|').append(v == null ? "-" : KasaHub.b64(v.getBytes(StandardCharsets.UTF_8))); }
            return b.toString();
        }
        String raw = s.get(WEB, "web_" + k);
        if (raw == null) return null;
        String t = raw.trim();
        if (t.isEmpty() || "null".equals(t) || "[]".equals(t) || "{}".equals(t) || "\"\"".equals(t)) return null;
        if ("vesync".equals(k)) {                                    // the login, not the token (each TV logs in itself)
            String u = KasaHub.str(t, "user"), h = KasaHub.str(t, "pwHash");
            if (u.isEmpty() || h.isEmpty()) return null;
            return "{\"user\":" + KasaHub.q(u) + ",\"pwHash\":" + KasaHub.q(h) + ",\"country\":" + KasaHub.q(KasaHub.str(t, "country"))
                    + ",\"region\":" + KasaHub.q(KasaHub.str(t, "region")) + "}";
        }
        if ("spotify".equals(k)) {                                   // changes when the refresh token turns over
            String r = KasaHub.str(t, "refresh");
            return r.isEmpty() ? null : "sp1|" + KasaHub.q(KasaHub.str(t, "clientId")) + "|" + KasaHub.q(r);
        }
        if ("calendarLinks".equals(k) && "[\"demo\"]".equals(t)) return null;
        return t;
    }
    /** What goes over: Spotify whole (with its current access token), the others as shared. */
    static String value(Store s, String k) {
        if (projection(s, k) == null) return null;
        return "spotify".equals(k) ? s.get(WEB, "web_spotify") : projection(s, k);
    }
    static void apply(Store s, String k, String v) {
        if ("roborock".equals(k)) {
            if (v == null) { for (String f : ROBO_FIELDS) s.put(ROBO, f, null); s.put(ROBO, "pendingEmail", null); return; }
            String[] p = v.split("\\|", -1);
            if (p.length != ROBO_FIELDS.length + 1 || !"rr1".equals(p[0])) return;
            for (int i = 0; i < ROBO_FIELDS.length; i++)
                s.put(ROBO, ROBO_FIELDS[i], "-".equals(p[i + 1]) ? null : new String(KasaHub.unb64(p[i + 1]), StandardCharsets.UTF_8));
            s.put(ROBO, "pendingEmail", null);
            return;
        }
        s.put(WEB, "web_" + k, v);
        if ("goveeKey".equals(k)) s.put(WEB, "web_goveeDevicesV", "0");   // read the lights again with the key
        if ("kasaLogin".equals(k) || "kasaIp".equals(k)) s.put(WEB, "web_kasa", null);   // find the hub again
    }

    // ------------------------------------------------------------------ when each item last changed: {key: [hash, time]}

    static Map<String, String[]> meta(Store s) {
        Map<String, String[]> m = new LinkedHashMap<>();
        String raw = s.get(WEB, META);
        if (raw != null) for (String line : raw.split(";")) {
            String[] p = line.split(" ");
            if (p.length == 3) m.put(p[0], new String[] { p[1], p[2] });
        }
        return m;
    }
    private static void saveMeta(Store s, Map<String, String[]> m) {
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, String[]> e : m.entrySet()) b.append(b.length() > 0 ? ";" : "").append(e.getKey()).append(' ').append(e.getValue()[0]).append(' ').append(e.getValue()[1]);
        s.put(WEB, META, b.toString());
    }
    static String hash(String projection) {
        return KasaHub.hex(KasaHub.sha256((projection == null ? "∅" : "v:" + projection).getBytes(StandardCharsets.UTF_8))).substring(0, 24);
    }
    /** Notes what changed here since the last look. True if something did (then the others are told). */
    static synchronized boolean scan(Store s, long now) {
        Map<String, String[]> m = meta(s);
        boolean bumped = false, dirty = false;
        for (String k : KEYS) {
            String p = projection(s, k), h = hash(p);
            String[] e = m.get(k);
            if (e == null) { m.put(k, new String[] { h, p == null ? "0" : "1" }); dirty = true; }
            else if (!e[0].equals(h)) { m.put(k, new String[] { h, String.valueOf(now) }); dirty = bumped = true; }
        }
        if (dirty) saveMeta(s, m);
        return bumped;
    }

    /** This TV's items, as plain text (encrypted before it leaves). */
    static synchronized String export(Store s, long now) {
        scan(s, now);
        Map<String, String[]> m = meta(s);
        StringBuilder b = new StringBuilder("tv2k-acct 1\n");
        for (String k : KEYS) {
            String[] e = m.get(k);
            String v = value(s, k);
            b.append(k).append('\t').append(e[1]).append('\t').append(e[0]).append('\t')
                    .append(v == null ? "-" : KasaHub.b64(v.getBytes(StandardCharsets.UTF_8))).append('\n');
        }
        return b.toString();
    }

    /** Takes over what is newer on the other TV. Returns the items taken. */
    static synchronized List<String> merge(Store s, String text, long now) {
        List<String> took = new ArrayList<>();
        if (text == null || !text.startsWith("tv2k-acct 1\n")) return took;
        scan(s, now);
        Map<String, String[]> m = meta(s);
        for (String line : text.split("\n")) {
            String[] p = line.split("\t");
            if (p.length != 4 || !m.containsKey(p[0])) continue;
            long rt;
            try { rt = Long.parseLong(p[1]); } catch (NumberFormatException e) { continue; }
            String k = p[0], rh = p[2];
            String[] l = m.get(k);
            long lt = Long.parseLong(l[1]);
            if (rh.equals(l[0])) { if (rt > lt) m.put(k, new String[] { l[0], p[1] }); continue; }   // same value: keep the later time
            if (rt < lt || (rt == lt && rh.compareTo(l[0]) < 0)) continue;                     // ours is newer (a tie: the same rule on both)
            String v = "-".equals(p[3]) ? null : new String(KasaHub.unb64(p[3]), StandardCharsets.UTF_8);
            if (v != null && !rh.equals(hash(projectionOf(k, v)))) continue;                    // damaged on the way
            apply(s, k, v);
            m.put(k, new String[] { hash(projection(s, k)), p[1] });
            took.add(quiet(k) && l[0].equals(hash(null)) ? k + "!" : k);   // "!": new on this TV – the page has to start it
        }
        saveMeta(s, m);
        return took;
    }
    /** The projection a value would have once applied (to check it before writing). */
    private static String projectionOf(String k, final String v) {
        final Map<String, String> one = new java.util.HashMap<>();
        Store tmp = new Store() {
            @Override public String get(String file, String key) { return one.get(file + "/" + key); }
            @Override public void put(String file, String key, String value) { if (value == null) one.remove(file + "/" + key); else one.put(file + "/" + key, value); }
        };
        apply(tmp, k, v);
        return projection(tmp, k);
    }

    // ------------------------------------------------------------------ the house key: proof and encryption

    static String proof(String houseKey, String path, long nowMs) {
        long secs = nowMs / 1000;
        return "h1." + secs + "." + mac(houseKey, secs + "|" + path);
    }
    static boolean proofOk(String houseKey, String given, String path, long nowMs) {
        if (given == null || !given.startsWith("h1.")) return false;
        String[] p = given.split("\\.");
        if (p.length != 3) return false;
        long secs;
        try { secs = Long.parseLong(p[1]); } catch (NumberFormatException e) { return false; }
        if (Math.abs(nowMs / 1000 - secs) > 300) return false;
        String want = mac(houseKey, secs + "|" + path);
        if (want.length() != p[2].length()) return false;
        int diff = 0;
        for (int i = 0; i < want.length(); i++) diff |= want.charAt(i) ^ p[2].charAt(i);
        return diff == 0;
    }
    private static String mac(String houseKey, String msg) {
        try {
            javax.crypto.Mac m = javax.crypto.Mac.getInstance("HmacSHA256");
            m.init(new SecretKeySpec(("tv2k-house|" + houseKey).getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return KasaHub.hex(m.doFinal(msg.getBytes(StandardCharsets.UTF_8))).substring(0, 40);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
    private static SecretKeySpec aesKey(String houseKey) {
        return new SecretKeySpec(KasaHub.sha256(("tv2k-accounts|" + houseKey).getBytes(StandardCharsets.UTF_8)), "AES");
    }
    static String seal(String houseKey, String text) throws Exception {
        byte[] iv = new byte[12];
        new SecureRandom().nextBytes(iv);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, aesKey(houseKey), new GCMParameterSpec(128, iv));
        byte[] ct = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
        byte[] all = new byte[12 + ct.length];
        System.arraycopy(iv, 0, all, 0, 12);
        System.arraycopy(ct, 0, all, 12, ct.length);
        return KasaHub.b64(all);
    }
    /** Null if it was not sealed with this house key (another home, or damaged). */
    static String open(String houseKey, String sealed) {
        try {
            byte[] all = KasaHub.unb64(sealed.trim());
            if (all.length < 29) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, aesKey(houseKey), new GCMParameterSpec(128, all, 0, 12));
            return new String(c.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    // ------------------------------------------------------------------ on the TV

    private static final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private static ScheduledFuture<?> pullSoon, pokeSoon;
    private static volatile boolean started;
    private static volatile Context app;
    private static volatile PhoneServer.Listener listener;
    private static final Map<String, String[]> peerState = new LinkedHashMap<>();   // ip → [name, last ok (ms), message]

    static Store store(final Context c) {
        return new Store() {
            @Override public String get(String file, String key) { return c.getSharedPreferences(file, Context.MODE_PRIVATE).getString(key, null); }
            @Override public void put(String file, String key, String value) {
                SharedPreferences.Editor e = c.getSharedPreferences(file, Context.MODE_PRIVATE).edit();
                if (value == null) e.remove(key); else e.putString(key, value);
                e.commit();
            }
        };
    }

    static void start(Context c, PhoneServer.Listener l) {
        app = c.getApplicationContext();
        listener = l;
        if (started) return;
        started = true;
        worker.scheduleWithFixedDelay(() -> pullAll(), 25, 10 * 60, TimeUnit.SECONDS);
    }

    /** Something shared was changed here: tell the others (debounced). */
    static synchronized void changedHere(Context c) {
        if (app == null) app = c.getApplicationContext();
        if (pokeSoon != null) pokeSoon.cancel(false);
        pokeSoon = worker.schedule(() -> {
            try { if (scan(store(app), System.currentTimeMillis())) pokeOthers(); } catch (Exception ignored) { }
        }, 2500, TimeUnit.MILLISECONDS);
    }

    /** Another TV changed something: fetch it soon (debounced). */
    static synchronized void poked() {
        if (app == null) return;
        if (pullSoon != null) pullSoon.cancel(false);
        pullSoon = worker.schedule(AccountSync::pullAll, 1500, TimeUnit.MILLISECONDS);
    }

    /** GET /api/accounts/sync – this TV's items, sealed with the house key. */
    static String sealedExport(Context c) throws Exception {
        return seal(PhotoSync.houseKey(c), export(store(c), System.currentTimeMillis()));
    }

    private static void pokeOthers() {
        try {
            org.json.JSONArray tvs = PhoneServer.peers(app);
            for (int i = 0; i < tvs.length(); i++) {
                org.json.JSONObject t = tvs.getJSONObject(i);
                if (t.optBoolean("old") || t.optString("ip").isEmpty()) continue;
                try { request("POST", t.getString("ip"), "/api/accounts/poke").disconnect(); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
    }

    private static void pullAll() {
        Context c = app;
        if (c == null) return;
        List<String> took = new ArrayList<>();
        try {
            String key = PhotoSync.houseKey(c);
            org.json.JSONArray tvs = PhoneServer.peers(c);
            for (int i = 0; i < tvs.length(); i++) {
                org.json.JSONObject t = tvs.getJSONObject(i);
                String ip = t.optString("ip"), name = t.optString("room", "").isEmpty() ? t.optString("name", ip) : t.optString("room");
                if (ip.isEmpty()) continue;
                if (t.optBoolean("old")) { note(ip, name, 0, "TV2K dort aktualisieren"); continue; }
                try {
                    HttpURLConnection con = request("GET", ip, "/api/accounts/sync");
                    int code = con.getResponseCode();
                    if (code == 404) { con.disconnect(); note(ip, name, 0, "TV2K dort aktualisieren"); continue; }
                    if (code == 401) { con.disconnect(); note(ip, name, 0, "Noch nicht verknüpft – das Handy einmal mit beiden Fernsehern verbinden"); continue; }
                    if (code != 200) { con.disconnect(); note(ip, name, 0, "antwortet " + code); continue; }
                    String body = new String(read(con.getInputStream()), StandardCharsets.UTF_8);
                    con.disconnect();
                    String text = open(key, body);
                    if (text == null) { note(ip, name, 0, "Noch nicht verknüpft – das Handy einmal mit beiden Fernsehern verbinden"); continue; }
                    List<String> t1 = merge(store(c), text, System.currentTimeMillis());
                    for (String k : t1) if (!took.contains(k)) took.add(k);
                    note(ip, name, System.currentTimeMillis(), "");
                    if (!t1.isEmpty()) EventLog.add(c, "Konten: von " + name + " übernommen (" + names(t1) + ")");
                } catch (Exception e) {
                    note(ip, name, 0, "nicht erreichbar");
                }
            }
        } catch (Exception ignored) { }
        if (took.contains("roborock") || took.contains("roborock!")) { try { Roborock.dropConnections(); } catch (Exception ignored) { } }
        boolean reload = false;
        for (String k : took) if (!quiet(k) || k.endsWith("!")) reload = true;
        PhoneServer.Listener l = listener;
        if (reload && l != null) l.changed("act:{\"a\":\"accounts.reload\"}");
    }

    private static String names(List<String> keys) {
        StringBuilder b = new StringBuilder();
        for (String k0 : keys) {
            String k = k0.replace("!", "");
            String n = "goveeKey".equals(k) ? "Govee" : k.startsWith("kasa") ? "Heizung" : "vesync".equals(k) ? "Luftreiniger" : "spotify".equals(k) ? "Spotify"
                    : "roborock".equals(k) ? "Roborock" : "calendarLinks".equals(k) ? "Kalender" : "guestWifi".equals(k) ? "Gäste-WLAN" : "robotNames".equals(k) ? "Raumnamen" : k;
            if (b.indexOf(n) < 0) b.append(b.length() > 0 ? ", " : "").append(n);
        }
        return b.toString();
    }

    private static void note(String ip, String name, long okAt, String msg) {
        synchronized (peerState) {
            String[] old = peerState.get(ip);
            long at = okAt > 0 ? okAt : old != null ? Long.parseLong(old[1]) : 0;     // when it last worked
            peerState.put(ip, new String[] { name, String.valueOf(at), msg });
        }
    }

    /** For the phone: with which TVs the accounts were last matched. [{name, at, msg}] */
    static String status() {
        StringBuilder b = new StringBuilder("[");
        synchronized (peerState) {
            for (String[] p : peerState.values()) {
                if (b.length() > 1) b.append(',');
                b.append("{\"name\":").append(KasaHub.q(p[0])).append(",\"at\":").append(p[1]).append(",\"msg\":").append(KasaHub.q(p[2])).append('}');
            }
        }
        return b.append(']').toString();
    }

    private static HttpURLConnection request(String method, String ip, String path) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL("http://" + ip + ":" + PhoneServer.PORT + path).openConnection();
        con.setConnectTimeout(2000);
        con.setReadTimeout(10000);
        con.setRequestMethod(method);
        con.setRequestProperty("X-House", proof(PhotoSync.houseKey(app), path, System.currentTimeMillis()));
        if ("POST".equals(method)) { con.setDoOutput(true); con.setFixedLengthStreamingMode(0); con.getOutputStream().close(); }
        return con;
    }

    private static byte[] read(InputStream in) throws Exception {
        try (InputStream is = in) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n, total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > 2 * 1024 * 1024) throw new java.io.IOException("too big");
                bo.write(buf, 0, n);
            }
            return bo.toByteArray();
        }
    }
}
