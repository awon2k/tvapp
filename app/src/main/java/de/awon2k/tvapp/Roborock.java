package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Roborock robot vacuums (made for the S5 Max). Sign-in once with the Roborock account (a code arrives by e-mail) –
 * that gives the list of robots with their keys and room names. From then on everything goes straight to the robot
 * in the home network (TCP 58867, {@link RoborockLocal}); the cloud is only asked again to refresh the list.
 *
 * The sign-in and the robots' keys stay in TV2K's own private storage; the page only ever sees status and names.
 */
final class Roborock {
    private static final String[] BASE_URLS = { "https://euiot.roborock.com", "https://usiot.roborock.com", "https://cniot.roborock.com", "https://ruiot.roborock.com" };
    private static final SecureRandom RND = new SecureRandom();
    private static RoborockLocal local;

    private Roborock() { }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("roborock", Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------------ sign-in

    /** Step 1: Roborock sends a code to this e-mail address. */
    static String requestCode(Context c, String email) throws Exception {
        email = email.trim();
        if (!email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw new IOException("E-Mail-Adresse prüfen");
        JSONObject where = findRegion(c, email);
        String base = where.getString("url");
        JSONObject r;
        if (where.optString("country").isEmpty()) {
            r = http("POST", base + "/api/v1/sendEmailCode?username=" + enc(email) + "&type=auth", headers(c, email), null);
        } else {
            r = http("POST", base + "/api/v4/email/code/send", headers(c, email, "Content-Type", "application/x-www-form-urlencoded", "header_clientlang", "en"),
                    "email=" + enc(email) + "&type=login&platform=");
        }
        check(r, "Code senden");
        prefs(c).edit().putString("pendingEmail", email).putString("region", where.toString()).apply();
        return "ok";
    }

    /** Step 2: sign in with the code; fetches the robots and rooms and looks for the robot in the home network. */
    static String login(Context c, String code) throws Exception {
        SharedPreferences p = prefs(c);
        String email = p.getString("pendingEmail", "");
        if (email.isEmpty()) throw new IOException("Zuerst den Code anfordern");
        JSONObject where = new JSONObject(p.getString("region", "{}"));
        String base = where.getString("url");
        JSONObject r;
        code = code.replaceAll("\\s", "");
        if (where.optString("country").isEmpty()) {
            r = http("POST", base + "/api/v1/loginWithCode?username=" + enc(email) + "&verifycode=" + enc(code) + "&verifycodetype=AUTH_EMAIL_CODE", headers(c, email), null);
        } else {
            StringBuilder ks = new StringBuilder();
            String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
            for (int i = 0; i < 16; i++) ks.append(abc.charAt(RND.nextInt(abc.length())));
            JSONObject sign = http("POST", base + "/api/v3/key/sign?s=" + ks, headers(c, email), null);
            check(sign, "Anmelden");
            String k = sign.getJSONObject("data").getString("k");
            int major = 14, minor = 0;
            try {
                JSONObject ag = http("GET", base + "/api/v3/app/agreement/latest?country=" + enc(where.getString("country")), new String[] { "header_clientlang", "en" }, null);
                if (ag.optInt("code") == 200) { major = ag.getJSONObject("data").optInt("majorVersion", major); minor = ag.getJSONObject("data").optInt("minorVersion", minor); }
            } catch (Exception ignored) { }
            r = http("POST", base + "/api/v4/auth/email/login/code",
                    headers(c, email, "x-mercy-ks", ks.toString(), "x-mercy-k", k, "Content-Type", "application/x-www-form-urlencoded",
                            "header_clientlang", "en", "header_appversion", "4.54.02", "header_phonesystem", "iOS", "header_phonemodel", "iPhone16,1"),
                    "country=" + enc(where.getString("country")) + "&countryCode=" + enc(where.optString("countrycode")) + "&email=" + enc(email)
                            + "&code=" + enc(code) + "&majorVersion=" + major + "&minorVersion=" + minor);
        }
        int rc = r.optInt("code");
        if (rc == 2018) throw new IOException("Code falsch – bitte prüfen");
        if (rc == 3009 || rc == 3006) throw new IOException("Bitte zuerst in der Roborock-App die Nutzungsbedingungen bestätigen");
        check(r, "Anmelden");
        p.edit().putString("user", r.getJSONObject("data").toString()).putString("email", email).remove("pendingEmail").apply();
        refreshHome(c);
        try { find(c); } catch (Exception ignored) { }              // the robot may be offline – found later
        return info(c).toString();
    }

    /** v46: the login changed (taken over from another TV): open the connections afresh. */
    static void dropConnections() {
        if (local != null) local.close();
        local = null;
        synchronized (Roborock.class) { if (cloudMap != null) cloudMap.close(); cloudMap = null; cloudMapKey = null; }
    }

    static void logout(Context c) {
        dropConnections();
        String dev = prefs(c).getString("device", null);
        prefs(c).edit().clear().apply();
        if (dev != null) prefs(c).edit().putString("device", dev).apply();   // v46: this TV's client id stays
        AccountSync.changedHere(c);                              // v46: signed out on the other TVs too
    }

    /** Robots and room names from the Roborock account. */
    static void refreshHome(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        JSONObject user = new JSONObject(p.getString("user", "{}"));
        JSONObject rriot = user.getJSONObject("rriot");
        String email = p.getString("email", "");
        JSONObject where = new JSONObject(p.getString("region", "{}"));
        JSONObject homeId = http("GET", where.getString("url") + "/api/v1/getHomeDetail", headers(c, email, "Authorization", user.optString("token")), null);
        if (homeId.optInt("code") == 2010) throw new IOException("Anmeldung abgelaufen – bitte neu anmelden");
        check(homeId, "Zuhause laden");
        JSONObject home = null;
        for (String prefix : new String[] { "/v3", "" }) {                     // the newer list first, like the Roborock app
            String path = prefix + "/user/homes/" + homeId.getJSONObject("data").get("rrHomeId");
            String auth = RoborockProto.hawk(rriot.getString("u"), rriot.getString("s"), rriot.getString("h"), path, System.currentTimeMillis() / 1000, ProtoNonce.next());
            home = http("GET", rriot.getJSONObject("r").getString("a").replaceAll("/+$", "") + path, new String[] { "Authorization", auth }, null);
            if (home.optBoolean("success") && home.optJSONObject("result") != null) break;
        }
        if (home == null || !home.optBoolean("success")) throw new IOException("Roboter-Liste nicht geladen");
        JSONObject res = home.getJSONObject("result");
        JSONObject products = new JSONObject();
        JSONArray pr = res.optJSONArray("products");
        for (int i = 0; pr != null && i < pr.length(); i++) products.put(pr.getJSONObject(i).optString("id"), pr.getJSONObject(i));
        JSONArray robots = new JSONArray();
        for (String list : new String[] { "devices", "receivedDevices" }) {
            JSONArray d = res.optJSONArray(list);
            for (int i = 0; d != null && i < d.length(); i++) {
                JSONObject dev = d.getJSONObject(i), prod = products.optJSONObject(dev.optString("productId"));
                String model = prod == null ? "" : prod.optString("model");
                if (!model.contains("vacuum")) continue;
                robots.put(new JSONObject().put("duid", dev.optString("duid")).put("name", dev.optString("name"))
                        .put("key", dev.optString("localKey")).put("model", model).put("pv", dev.optString("pv"))
                        .put("product", prod == null ? "" : prod.optString("name")));
            }
        }
        JSONObject rooms = new JSONObject();
        JSONArray rr = res.optJSONArray("rooms");
        for (int i = 0; rr != null && i < rr.length(); i++) rooms.put(String.valueOf(rr.getJSONObject(i).opt("id")), rr.getJSONObject(i).optString("name"));
        p.edit().putString("robots", robots.toString()).putString("rooms", rooms.toString()).apply();
        AccountSync.changedHere(c);                              // v46: signed in (or rooms changed): the other TVs take it over
    }

    // ------------------------------------------------------------------ the robot in the home network

    private static JSONObject robot(Context c) throws Exception {
        JSONArray r = new JSONArray(prefs(c).getString("robots", "[]"));
        return r.length() > 0 ? r.getJSONObject(0) : null;
    }

    /** Looks for the robot: addresses in the own /24 with port 58867 open that answer with the robot's key. */
    static String find(Context c) throws Exception {
        final JSONObject rb = robot(c);
        if (rb == null) throw new IOException("Kein Roboter im Konto");
        String me = SelfSetup.ownIp();
        if (me.isEmpty()) throw new IOException("Kein WLAN");
        String base = me.substring(0, me.lastIndexOf('.') + 1);
        ExecutorService pool = Executors.newFixedThreadPool(48);
        List<Future<String>> jobs = new ArrayList<>();
        for (int i = 1; i < 255; i++) {
            final String ip = base + i;
            if (ip.equals(me)) continue;
            jobs.add(pool.submit(() -> open(ip) ? ip : null));
        }
        List<String> open = new ArrayList<>();
        for (Future<String> f : jobs) { String ip = f.get(); if (ip != null) open.add(ip); }
        pool.shutdown();
        EventLog.add(c, "Roboter-Suche: Port 58867 offen bei " + (open.isEmpty() ? "niemandem" : String.join(", ", open)));
        String ip = answering(c, open, rb.getString("key"));
        if (ip == null && !open.isEmpty()) {
            // v37.14: something listens but refuses our key – the robot got a new local key (re-paired, new dock, reset):
            // fetch the robot list from the account again and try once more with the fresh key
            String oldKey = rb.getString("key");
            try { refreshHome(c); } catch (Exception e) { EventLog.add(c, "Roboter: Schlüssel neu laden ging nicht – " + e.getMessage()); throw e; }
            JSONObject fresh = robot(c);
            String newKey = fresh == null ? "" : fresh.optString("key");
            EventLog.add(c, "Roboter: Schlüssel neu geladen (" + (newKey.equals(oldKey) ? "unverändert" : "neu") + ")");
            if (!newKey.isEmpty()) ip = answering(c, open, newKey);
        }
        if (ip != null) return ip;
        String why = open.isEmpty() ? "Roboter nicht im WLAN gefunden – ist er an und verbunden?" : "Roboter antwortet nicht";
        EventLog.add(c, "Roboter-Suche: " + why);
        throw new IOException(why);
    }

    private static String answering(Context c, List<String> open, String key) {
        for (String ip : open) {
            if (RoborockLocal.answers(ip, key, 2500)) {
                prefs(c).edit().putString("ip", ip).apply();
                synchronized (Roborock.class) { if (local != null) local.close(); local = null; }
                EventLog.add(c, "Roboter gefunden: " + ip);
                return ip;
            }
            EventLog.add(c, "Roboter: " + ip + " nimmt den Schlüssel nicht an");
        }
        return null;
    }

    private static boolean open(String ip) {
        try (Socket s = new Socket()) { s.connect(new InetSocketAddress(ip, RoborockLocal.PORT), 400); return true; } catch (IOException e) { return false; }
    }

    private static synchronized RoborockLocal client(Context c) throws Exception {
        JSONObject rb = robot(c);
        String ip = prefs(c).getString("ip", "");
        if (rb == null) throw new IOException("Kein Roboter eingerichtet");
        if (ip.isEmpty()) throw new IOException("Roboter noch nicht gefunden");
        if (local == null || !local.host().equals(ip)) { if (local != null) local.close(); local = new RoborockLocal(ip, rb.getString("key")); }
        return local;
    }

    /** One call to the robot; returns the "result" as JSON text. */
    static String call(Context c, String method, String params) throws Exception {
        String reply = client(c).call(method, params, 5000);
        JSONObject o = new JSONObject(reply);
        if (o.has("error")) throw new IOException("Roboter: " + o.get("error"));
        Object res = o.opt("result");
        if ("unknown_method".equals(res)) throw new IOException("Das kann dieser Roboter nicht");
        return String.valueOf(res);
    }

    /** What the page may know: signed in, robot name and model, address – never keys. */
    static JSONObject info(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        JSONObject o = new JSONObject().put("signedIn", p.contains("user")).put("email", p.getString("email", p.getString("pendingEmail", "")))
                .put("codeSent", p.contains("pendingEmail")).put("ip", p.getString("ip", ""));
        JSONObject rb = robot(c);
        if (rb != null) o.put("name", rb.optString("name")).put("model", rb.optString("model")).put("product", rb.optString("product")).put("pv", rb.optString("pv"));
        return o;
    }

    /** Status for the page: info + the robot's own status (or why it is not reachable). */
    static String status(Context c) throws Exception {
        JSONObject o = info(c);
        if (!o.optBoolean("signedIn") || !o.has("name")) return o.toString();
        try {
            JSONArray st = new JSONArray(call(c, "get_status", null));
            o.put("online", true).put("status", st.getJSONObject(0));
        } catch (Exception e) {
            o.put("online", false).put("problem", e.getMessage());
        }
        return o.toString();
    }

    /** Rooms the robot knows ([{seg, name}]): its segment numbers with the names from the account. */
    static String rooms(Context c) throws Exception {
        JSONArray map = new JSONArray(call(c, "get_room_mapping", null));
        JSONObject names = new JSONObject(prefs(c).getString("rooms", "{}"));
        if (missing(map, names) && System.currentTimeMillis() - homeAt > 10 * 60000) {      // v40.3: renamed in the Roborock app since? ask again
            homeAt = System.currentTimeMillis();
            try { refreshHome(c); names = new JSONObject(prefs(c).getString("rooms", "{}")); } catch (Exception ignored) { }
            String say = missing(map, names) ? "Roboter-Räume: Roborock-App hat " + names.length() + " Raumnamen, der Roboter " + map.length() + " Räume – Namen fehlen (" + map + " / " + names.names() + ")"
                    : "Roboter-Räume: Namen aus der Roborock-App geladen";
            EventLog.add(c, say.length() > 280 ? say.substring(0, 280) : say);
        }
        JSONArray out = new JSONArray();
        for (int i = 0; i < map.length(); i++) {
            JSONArray e = map.getJSONArray(i);
            String n = names.optString(String.valueOf(e.opt(1)), "").trim();
            out.put(new JSONObject().put("seg", e.getInt(0)).put("name", n.isEmpty() ? "Raum " + e.getInt(0) : n).put("cloud", !n.isEmpty()));
        }
        return out.toString();
    }

    private static long homeAt;
    private static boolean missing(JSONArray map, JSONObject names) throws Exception {
        for (int i = 0; i < map.length(); i++) if (names.optString(String.valueOf(map.getJSONArray(i).opt(1)), "").trim().isEmpty()) return true;
        return false;
    }

    // ------------------------------------------------------------------ v40.2: the map, through the Roborock cloud

    private static RoborockMqtt cloudMap;
    private static String cloudMapKey, lastMapError;

    /** Where the robot is, its way and its rooms (JSON, robot units) – see {@link RoborockMapData}. */
    static String map(Context c) throws Exception {
        JSONObject user = new JSONObject(prefs(c).getString("user", "{}"));
        JSONObject rriot = user.optJSONObject("rriot");
        JSONObject rb = robot(c);
        if (rriot == null || rb == null) throw new IOException("Roboter nicht eingerichtet");
        String url = rriot.getJSONObject("r").optString("m", "");
        if (url.isEmpty()) throw new IOException("Keine Cloud-Adresse im Konto");
        String key = url + "|" + rriot.getString("u") + "|" + rb.optString("duid") + "|" + rb.optString("key");
        RoborockMqtt m;
        synchronized (Roborock.class) {
            if (cloudMap == null || !key.equals(cloudMapKey)) {
                if (cloudMap != null) cloudMap.close();
                cloudMap = new RoborockMqtt(url, rriot.getString("u"), rriot.getString("s"), rriot.getString("k"), rb.optString("duid"), rb.optString("key"));
                cloudMapKey = key;
            }
            m = cloudMap;
        }
        try {
            JSONObject out = RoborockMapData.summary(m.map(9000), 700);
            if (lastMapError != null) { EventLog.add(c, "Roboter-Karte: geht wieder"); lastMapError = null; }
            return out.toString();
        } catch (Exception e) {
            String why = e.getMessage() == null ? e.toString() : e.getMessage();
            if (!why.equals(lastMapError)) EventLog.add(c, "Roboter-Karte: " + why);             // once, not every few seconds
            lastMapError = why;
            throw e;
        }
    }

    /** start · pause · stop · home · find · rooms [ids] · fan [code] · consumables. */
    /** v39: what the robot page may ask and set – status, care, history, quiet hours, voice volume, mopping water. */
    private static final java.util.Set<String> RAW = new java.util.HashSet<>(java.util.Arrays.asList(
            "get_consumable", "reset_consumable", "get_clean_summary", "get_clean_record", "get_dnd_timer", "set_dnd_timer", "close_dnd_timer",
            "get_sound_volume", "change_sound_volume", "test_sound_volume", "get_water_box_custom_mode", "set_water_box_custom_mode",
            "set_custom_mode", "get_child_lock_status", "set_child_lock_status", "get_carpet_mode", "set_carpet_mode", "get_status",
            // v49.1: the Roborock app's schedules (on the robot), mop route, carpet handling
            "get_timer", "set_timer", "upd_timer", "del_timer", "get_server_timer", "upd_server_timer", "del_server_timer",
            "get_mop_mode", "set_mop_mode", "get_carpet_clean_mode", "set_carpet_clean_mode"));
    private static final java.util.Set<String> LOGGED = new java.util.HashSet<>();

    static String command(Context c, String what, String arg) throws Exception { return command(c, what, arg, null); }
    static String command(Context c, String what, String arg, String extra) throws Exception {
        switch (what) {
            case "start": return call(c, "app_start", null);
            case "pause": return call(c, "app_pause", null);
            case "stop": return call(c, "app_stop", null);
            case "home": return call(c, "app_charge", null);
            case "find": return call(c, "find_me", null);
            case "rooms": {
                JSONArray ids = new JSONArray(arg);
                if (ids.length() == 0) throw new IOException("Kein Raum gewählt");
                for (int i = 0; i < ids.length(); i++) ids.put(i, ids.getInt(i));
                return call(c, "app_segment_clean", ids.toString());
            }
            case "fan": return call(c, "set_custom_mode", "[" + Integer.parseInt(arg) + "]");
            case "consumables": return call(c, "get_consumable", null);
            case "roomsx": {                                                     // v39: rooms with passes {"rooms":[16,17],"repeat":2}
                JSONObject o = new JSONObject(arg);
                JSONArray ids = o.getJSONArray("rooms");
                if (ids.length() == 0) throw new IOException("Kein Raum gewählt");
                JSONArray clean = new JSONArray();
                for (int i = 0; i < ids.length(); i++) clean.put(ids.getInt(i));
                int rep = Math.max(1, Math.min(3, o.optInt("repeat", 1)));
                if (rep == 1) return call(c, "app_segment_clean", clean.toString());
                try { return call(c, "app_segment_clean", new JSONArray().put(new JSONObject().put("segments", clean).put("repeat", rep)).toString()); }
                catch (IOException e) { return call(c, "app_segment_clean", clean.toString()); }   // older firmware: one pass
            }
            case "raw": {                                                        // v39: the robot's own settings, from a fixed list only
                if (arg == null || !RAW.contains(arg)) throw new IOException("Nicht erlaubt: " + arg);
                String p = extra == null || extra.isEmpty() ? null : extra;
                if (p != null && !(p.startsWith("[") || p.startsWith("{"))) throw new IOException("Parameter");
                if (p != null) new JSONArray(p.startsWith("[") ? p : "[" + p + "]");   // must be valid JSON
                if ("set_timer".equals(arg) && (p == null || !p.contains("start_clean"))) throw new IOException("Zeitplan: nur Saugen");   // v49.1
                String r = call(c, arg, p);
                if ((arg.equals("get_timer") || arg.equals("get_server_timer")) && LOGGED.add(arg + r.length() / 40)) {   // v49.1: the format, once – no secrets in it
                    EventLog.add(c, "Roboter-Zeitpläne (" + arg + "): " + (r.length() > 260 ? r.substring(0, 260) + " …" : r));
                }
                if (arg.startsWith("set_") || arg.startsWith("upd_") || arg.startsWith("del_")) EventLog.add(c, "Roboter: " + arg + " " + (p == null ? "" : p.length() > 160 ? p.substring(0, 160) + " …" : p) + " → " + (r.length() > 60 ? r.substring(0, 60) : r));
                return r;
            }
            default: throw new IOException("Unbekannt: " + what);
        }
    }

    // ------------------------------------------------------------------ HTTP

    private static JSONObject findRegion(Context c, String email) throws Exception {
        for (String base : BASE_URLS) {
            try {
                JSONObject r = http("POST", base + "/api/v1/getUrlByEmail?email=" + enc(email) + "&needtwostepauth=false", new String[0], null);
                if (r.optInt("code") == 200 && r.has("data")) {
                    JSONObject d = r.getJSONObject("data");
                    if (!d.isNull("countrycode") || !d.isNull("country"))
                        return new JSONObject().put("url", d.getString("url")).put("country", d.isNull("country") ? "" : d.optString("country"))
                                .put("countrycode", d.isNull("countrycode") ? "" : d.optString("countrycode"));
                }
                if (r.optInt("code") == 2003) throw new IOException("E-Mail-Adresse prüfen");
            } catch (IOException e) {
                if (e.getMessage() != null && e.getMessage().startsWith("E-Mail")) throw e;
            }
        }
        throw new IOException("Kein Roborock-Konto mit dieser E-Mail gefunden");
    }

    private static String[] headers(Context c, String email, String... more) throws Exception {
        String[] h = new String[2 + more.length];
        h[0] = "header_clientid"; h[1] = clientId(c, email);
        System.arraycopy(more, 0, h, 2, more.length);
        return h;
    }

    private static String clientId(Context c, String email) throws Exception {
        SharedPreferences p = prefs(c);
        String dev = p.getString("device", "");
        if (dev.isEmpty()) {
            byte[] b = new byte[16]; RND.nextBytes(b);
            dev = RoborockProto.base64(b).replace('+', '-').replace('/', '_').replace("=", "");
            p.edit().putString("device", dev).apply();
        }
        MessageDigest md = MessageDigest.getInstance("MD5");
        md.update(email.getBytes(StandardCharsets.UTF_8));
        md.update(dev.getBytes(StandardCharsets.UTF_8));
        return RoborockProto.base64(md.digest());
    }

    private static void check(JSONObject r, String what) throws IOException {
        int code = r.optInt("code", 200);
        if (code == 200 || r.optBoolean("success")) return;
        if (code == 9002) throw new IOException("Zu viele Codes angefordert – später nochmal");
        if (code == 2008 || code == 3039) throw new IOException("Kein Roborock-Konto mit dieser E-Mail");
        throw new IOException(what + ": " + r.optString("msg", "Fehler " + code));
    }

    private static String enc(String s) throws Exception { return URLEncoder.encode(s, "UTF-8"); }

    private static JSONObject http(String method, String url, String[] headers, String form) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(8000);
        h.setReadTimeout(12000);
        h.setRequestMethod(method);
        for (int i = 0; i + 1 < headers.length; i += 2) h.setRequestProperty(headers[i], headers[i + 1]);
        if (form != null || "POST".equals(method)) {
            h.setDoOutput(true);
            byte[] b = (form == null ? "" : form).getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = h.getOutputStream()) { o.write(b); }
        }
        int sc = h.getResponseCode();
        InputStream in = sc >= 400 ? h.getErrorStream() : h.getInputStream();
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        if (in != null) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); in.close(); }
        String body = bo.toString("UTF-8");
        try { return new JSONObject(body); } catch (Exception e) { throw new IOException("Roborock antwortet nicht (" + sc + ")"); }
    }

    /** Short random strings for the Hawk header. */
    private static final class ProtoNonce {
        static String next() {
            byte[] b = new byte[6]; RND.nextBytes(b);
            return RoborockProto.base64(b).replace('+', '-').replace('/', '_').replace("=", "");
        }
    }
}
