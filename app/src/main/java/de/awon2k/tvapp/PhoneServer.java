package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * The phone page: a tiny web server in the home network (port 8770). The iPhone opens
 * http://<TV>:8770 in Safari, enters the PIN shown on the TV (or scans the QR code) and can then
 * create folders, upload photos and choose which folder is the background of which page.
 *
 * Safety: everything except the page itself needs the 6-digit PIN; after 10 wrong tries the
 * server refuses PINs for a minute. Folder and file names are checked strictly (no paths),
 * uploads must be JPEG and are limited in size. Photos stay on the TV (app storage).
 */
final class PhoneServer {

    interface Listener { void changed(String what); }

    static final int PORT = 8770;
    static final int SECURE_PORT = 8771;                                    // same pages over HTTPS (laser pointer)
    private static final String[] LIGHT_KEYS = { "goveeKey", "bleLights", "goveeOrder", "goveeHidden", "goveeMoodCfg" };

    private static final String PREF_PIN = "phone_pin";
    static final String PREF_PAGES = "web_bgPages";
    private static final String FOCUS_FILE = "focus.json";
    static final Pattern FOLDER = Pattern.compile("^[\\p{L}\\p{N} _-]{1,40}$");
    static final Pattern FILE = Pattern.compile("^[a-z0-9-]{6,48}\\.jpg$");
    private static final String[] PAGES = {"start", "licht", "musik", "apps", "settings", "saver"};
    private static final int MAX_UPLOAD = 20 * 1024 * 1024;
    private static final int MAX_HEADER = 16 * 1024;

    private final Context ctx;
    private final Listener listener;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);   // live remote connections hold one each
    private volatile ServerSocket socket;
    private volatile int failures;
    private volatile long lockedUntil;

    PhoneServer(Context ctx, Listener listener) {
        this.ctx = ctx.getApplicationContext();
        this.listener = listener;
    }

    void start() {
        if (socket != null) return;
        Thread t = new Thread(() -> {
            try {
                ServerSocket s = new ServerSocket();
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(PORT));
                socket = s;
                while (!s.isClosed()) {
                    Socket c = s.accept();
                    pool.execute(() -> handle(c));
                }
            } catch (IOException ignored) {
                socket = null;
            }
        }, "phone-server");
        t.setDaemon(true);
        t.start();
        Thread st = new Thread(() -> {                          // HTTPS with the TV's own certificate (see Cert)
            // Plain listener; TLS is put on per connection with the certificate for the TV's *current* address
            // (Wi-Fi may not be up yet at start, and the address can change later).
            try {
                ServerSocket s = new ServerSocket();
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(SECURE_PORT));
                secure = s;
                while (!s.isClosed()) {
                    Socket raw = s.accept();
                    pool.execute(() -> {
                        try {
                            javax.net.ssl.SSLSocket tls = (javax.net.ssl.SSLSocket) Cert.context(ctx).getSocketFactory()
                                    .createSocket(raw, raw.getInetAddress().getHostAddress(), raw.getPort(), true);
                            tls.setUseClientMode(false);
                            handle(tls);
                        } catch (Exception e) {
                            try { raw.close(); } catch (IOException ignored) { }
                        }
                    });
                }
            } catch (Exception ignored) {
                secure = null;
            }
        }, "phone-server-tls");
        st.setDaemon(true);
        st.start();
        PhotoSync.start(ctx, listener);                        // v37.5: photos shared with the other TVs
        AccountSync.start(ctx, listener);                      // v46: accounts shared with the other TVs
    }
    private volatile ServerSocket secure;

    void stop() {
        try {
            if (socket != null) socket.close();
            if (secure != null) secure.close();
        } catch (IOException ignored) {
        }
        secure = null;
        socket = null;
        pool.shutdownNow();
    }

    // ------------------------------------------------------------------ shared with the TV page

    static File root(Context c) {
        File f = new File(c.getFilesDir(), "photos");
        //noinspection ResultOfMethodCallIgnored
        f.mkdirs();
        return f;
    }

    static String pin(Context c) {
        SharedPreferences p = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
        String pin = p.getString(PREF_PIN, null);
        if (pin == null) pin = newPin(c);
        return pin;
    }

    static String newPin(Context c) {
        String pin = String.format(Locale.ROOT, "%06d", new SecureRandom().nextInt(1000000));
        c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit().putString(PREF_PIN, pin).apply();
        return pin;
    }

    /** Folders with their photos, newest first. forPhone: links for the phone, else file:// links for the TV. */
    static JSONObject state(Context c, boolean forPhone) throws Exception {
        JSONArray folders = new JSONArray();
        File[] dirs = root(c).listFiles(File::isDirectory);
        if (dirs != null) {
            Arrays.sort(dirs, (a, b) -> a.getName().compareToIgnoreCase(b.getName()));
            for (File d : dirs) {
                File[] files = d.listFiles((dir, name) -> FILE.matcher(name).matches());
                if (files == null) files = new File[0];
                Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                JSONArray photos = new JSONArray();
                JSONObject focus = readFocus(d);
                for (File f : files) {
                    JSONObject o = new JSONObject();
                    o.put("file", f.getName());
                    JSONObject fo = focus.optJSONObject(f.getName());
                    if (fo != null) { o.put("x", fo.optDouble("x", .5)); o.put("y", fo.optDouble("y", .5)); o.put("fit", fo.optString("fit", "")); }
                    o.put("url", forPhone ? "/photos/" + Uri.encode(d.getName()) + "/" + f.getName() : Uri.fromFile(f).toString());
                    photos.put(o);
                }
                JSONObject folder = new JSONObject();
                folder.put("name", d.getName());
                folder.put("photos", photos);
                folders.put(folder);
            }
        }
        JSONObject res = new JSONObject();
        res.put("folders", folders);
        String pages = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString(PREF_PAGES, null);
        res.put("pages", pages != null ? new JSONObject(pages) : new JSONObject());
        String portrait = "cover";                         // the TV's default for portrait photos
        try {
            String bg = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString("web_background", null);
            if (bg != null && "contain".equals(new JSONObject(bg).optString("portrait"))) portrait = "contain";
        } catch (Exception ignored) { }
        res.put("portrait", portrait);
        return res;
    }

    /** Per folder: which part of each photo the TV shows (x/y 0–1 like CSS background-position) and cover/contain. */
    static JSONObject readFocus(File dir) {
        File f = new File(dir, FOCUS_FILE);
        if (!f.isFile() || f.length() > 512 * 1024) return new JSONObject();
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = 0;
            while (n < b.length) { int r = in.read(b, n, b.length - n); if (r < 0) break; n += r; }
            return new JSONObject(new String(b, 0, n, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static void writeFocus(File dir, JSONObject focus) throws IOException {
        try (FileOutputStream fo = new FileOutputStream(new File(dir, FOCUS_FILE))) { fo.write(focus.toString().getBytes(StandardCharsets.UTF_8)); }
    }

    private static double unit(String v) {
        try { double d = Double.parseDouble(v); return Double.isNaN(d) ? -1 : d; } catch (Exception e) { return -1; }
    }

    // ------------------------------------------------------------------ phone app: snapshot, other TVs, Samsung sign-in

    /** What the TV page last published for the phone (lights, music, settings …), as JSON. */
    static volatile String snapshot;
    private long lastSnapPing;
    private static volatile String peersCache = "[]";
    private static volatile long peersAt;

    /** The Fire TV's own name (Settings → My Fire TV → About), e.g. "Wohnzimmer Fire TV". */
    static String deviceName(Context c) {
        try {
            String n = android.provider.Settings.Global.getString(c.getContentResolver(), "device_name");
            if (n == null || n.trim().isEmpty()) n = android.provider.Settings.Secure.getString(c.getContentResolver(), "bluetooth_name");
            if (n != null && !n.trim().isEmpty()) return n.trim();
        } catch (Exception ignored) { }
        return android.os.Build.MODEL;
    }

    private static String room(Context c) {
        try {
            String r = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString("web_room", null);
            return r == null ? "" : new org.json.JSONArray("[" + r + "]").getString(0);
        } catch (Exception e) {
            return "";
        }
    }

    private static JSONObject hello(Context c) throws Exception {
        return new JSONObject().put("zuhause", true).put("room", room(c)).put("name", deviceName(c)).put("ip", SelfSetup.ownIp());
    }

    /** Other Fire TVs with Zuhause in the home network: [{ip, room}] (looked up at most once a minute). */
    static JSONArray peers(Context c) {
        if (System.currentTimeMillis() - peersAt < (peersCache.length() > 2 ? 60_000 : 8_000)) {
            try { return new JSONArray(peersCache); } catch (Exception ignored) { }
        }
        JSONArray list = new JSONArray();
        try {
            String me = SelfSetup.ownIp();
            String base = me.substring(0, me.lastIndexOf('.') + 1);
            java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(48);
            java.util.List<java.util.concurrent.Future<JSONObject>> jobs = new java.util.ArrayList<>();
            for (int i = 1; i < 255; i++) {
                final String ip = base + i;
                if (ip.equals(me)) continue;
                jobs.add(pool.submit(() -> {
                    java.net.HttpURLConnection con = null;
                    try (java.net.Socket probe = new java.net.Socket()) {
                        probe.connect(new java.net.InetSocketAddress(ip, PORT), 300);
                    } catch (IOException e) {
                        return null;
                    }
                    try {
                        con = (java.net.HttpURLConnection) new java.net.URL("http://" + ip + ":" + PORT + "/api/hello").openConnection();
                        con.setConnectTimeout(800);
                        con.setReadTimeout(800);
                        if (con.getResponseCode() != 200)               // Zuhause before v19: no /api/hello yet
                            return con.getResponseCode() == 404 ? new JSONObject().put("ip", ip).put("room", "").put("name", "TV2K – bitte aktualisieren").put("old", true) : null;
                        byte[] b = new byte[2048];
                        int n = con.getInputStream().read(b);
                        JSONObject h = new JSONObject(new String(b, 0, Math.max(0, n), StandardCharsets.UTF_8));
                        return h.optBoolean("zuhause") ? new JSONObject().put("ip", ip).put("room", h.optString("room", "")).put("name", h.optString("name", ip)) : null;
                    } catch (Exception e) {
                        return null;
                    } finally {
                        if (con != null) con.disconnect();
                    }
                }));
            }
            for (java.util.concurrent.Future<JSONObject> f : jobs) {
                JSONObject r = f.get();
                if (r != null) list.put(r);
            }
            pool.shutdown();
        } catch (Exception ignored) {
        }
        peersCache = list.toString();
        peersAt = System.currentTimeMillis();
        return list;
    }

    // ------------------------------------------------------------------ live remote (WebSocket)

    private static final java.util.concurrent.atomic.AtomicInteger liveCount = new java.util.concurrent.atomic.AtomicInteger();

    /** Pointer moves at up to 60 per second over one open connection instead of one request each. */
    private void webSocket(Socket sock, InputStream in, OutputStream out, String key) throws Exception {
        if (key == null || !key.matches("^[A-Za-z0-9+/=]{16,40}$") || liveCount.get() >= 6) { bad(out, "Nein"); return; }
        java.security.MessageDigest sha = java.security.MessageDigest.getInstance("SHA-1");
        String accept = android.util.Base64.encodeToString(
                sha.digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.UTF_8)), android.util.Base64.NO_WRAP);
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                + accept + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.flush();
        liveCount.incrementAndGet();
        try {
            sock.setSoTimeout(50_000);                          // the phone pings every 20 s; a gone phone frees its slot
            sock.setTcpNoDelay(true);
            while (true) {
                int b0 = in.read(), b1 = in.read();
                if (b0 < 0 || b1 < 0) return;
                int op = b0 & 0x0F;
                long len = b1 & 0x7F;
                if (len == 126) len = (in.read() << 8) | in.read();
                else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | in.read(); }
                if ((b1 & 0x80) == 0 || len > 4096) return;     // clients must mask; small messages only
                byte[] mask = new byte[4];
                readFully(in, mask);
                byte[] data = new byte[(int) len];
                readFully(in, data);
                for (int i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
                if (op == 8) { frame(out, 8, new byte[0]); return; }
                if (op == 9) { frame(out, 10, data); continue; }
                if (op != 1) continue;
                try {
                    JSONObject c = new JSONObject(new String(data, StandardCharsets.UTF_8));
                    if ("ping".equals(c.optString("type"))) { frame(out, 1, ("{\"mode\":\"" + Remote.mode() + "\",\"awake\":" + Remote.awake(ctx) + "}").getBytes(StandardCharsets.UTF_8)); continue; }
                    Remote.handle(ctx, c);
                } catch (Exception ignored) {
                }
            }
        } finally {
            liveCount.decrementAndGet();
        }
    }

    private static void frame(OutputStream out, int op, byte[] data) throws IOException {
        out.write(0x80 | op);
        if (data.length < 126) out.write(data.length);
        else { out.write(126); out.write(data.length >> 8); out.write(data.length & 0xFF); }
        out.write(data);
        out.flush();
    }

    private static void readFully(InputStream in, byte[] b) throws IOException {
        int off = 0;
        while (off < b.length) {
            int n = in.read(b, off, b.length - off);
            if (n < 0) throw new IOException("closed");
            off += n;
        }
    }

    // ------------------------------------------------------------------ HTTP

    private void handle(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(20000);
            InputStream in = new BufferedInputStream(sock.getInputStream());
            OutputStream out = sock.getOutputStream();
            String head = readHead(in);
            if (head == null) return;
            String[] lines = head.split("\r\n");
            String[] first = lines[0].split(" ");
            if (first.length < 2) return;
            String method = first[0];
            String target = first[1];
            Map<String, String> headers = new HashMap<>();
            for (int i = 1; i < lines.length; i++) {
                int k = lines[i].indexOf(':');
                if (k > 0) headers.put(lines[i].substring(0, k).trim().toLowerCase(Locale.ROOT), lines[i].substring(k + 1).trim());
            }
            String path = target, query = "";
            int q = target.indexOf('?');
            if (q >= 0) { path = target.substring(0, q); query = target.substring(q + 1); }
            Map<String, String> params = parseQuery(query);
            // v31.1: the phone app saved from another TV2K talks to this one directly (iOS keeps a home-screen app on one
            // address). Allowed only for other TV2K pages on the home network; the PIN is still needed for everything.
            String cors = corsFor(headers.get("origin"));
            CORS.set(cors);
            if ("OPTIONS".equals(method)) {
                send(out, 204, "text/plain", new byte[0], cors.isEmpty() ? "" :
                        "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: X-Pin, Content-Type\r\nAccess-Control-Max-Age: 600\r\n");
                return;
            }
            int length = 0;
            try { length = Integer.parseInt(headers.getOrDefault("content-length", "0")); } catch (NumberFormatException ignored) { }
            // The Hisense certificate comes inside the VIDAA app file (an APK of up to a few hundred MB): streamed, not kept.
            boolean certUpload = "POST".equals(method) && "/api/hisense/cert".equals(path);
            if (length < 0 || length > (certUpload ? 600 * 1024 * 1024 : MAX_UPLOAD)) { send(out, 413, "text/plain", "Zu groß".getBytes(StandardCharsets.UTF_8)); return; }
            byte[] body = certUpload ? new byte[0] : readBody(in, length);

            if ("GET".equals(method) && ("/".equals(path) || "/index.html".equals(path))) { asset(out, "phone/index.html"); return; }
            if ("GET".equals(method) && path.startsWith("/fonts/") && path.indexOf("..") < 0) { asset(out, "web" + path); return; }
            if ("GET".equals(method) && "/qrcode.js".equals(path)) { asset(out, "web/qrcode.js"); return; }
            // v40: the one floor plan and the icons – the same files the TV uses (public: drawing code only)
            if ("GET".equals(method) && ("/plan3d.js".equals(path) || "/icons.js".equals(path))) { asset(out, "web" + path); return; }
            // The TV2K mark: icon for the phone's home screen and the browser tab (public by nature).
            if ("GET".equals(method) && path.matches("/brand/[a-z0-9-]+\\.(png|svg)")) { asset(out, path.substring(1)); return; }

            // Without PIN: who is this TV (for switching TVs on the phone) and the Samsung sign-in coming back.
            if ("GET".equals(method) && "/api/hello".equals(path)) { json(out, hello(ctx)); return; }
            // The TV's own CA certificate, installed once on the phone for the secure page (public by nature).
            if ("GET".equals(method) && "/zuhause.crt".equals(path)) {
                byte[] der = Cert.caCertificate(ctx);
                send(out, 200, "application/x-x509-ca-cert", der, "Content-Disposition: attachment; filename=\"TV2K.crt\"\r\n");
                return;
            }

            // v37.4: Spotify sign-in coming back (via the small page on GitHub Pages). Only hands code + state to the page;
            // the page ignores it unless the state matches the sign-in it started, and the code is useless without its PKCE verifier.
            if ("GET".equals(method) && "/spotify/cb".equals(path)) {
                String code = params.get("code"), state = params.get("state"), err = params.get("error");
                boolean ok = code != null && state != null && code.matches("[A-Za-z0-9_.~-]{10,1000}") && state.matches("[A-Za-z0-9_.~-]{8,200}");
                if (ok && listener != null) listener.changed("act:" + new JSONObject().put("a", "spotify.code").put("code", code).put("state", state));
                String msg = ok ? "Spotify ist verbunden ✓" : "Spotify-Anmeldung nicht geklappt" + (err != null && err.matches("[a-z_]{1,40}") ? " (" + err + ")" : "");
                String page = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>TV2K</title>"
                        + "<body style='font:17px -apple-system,sans-serif;background:#0b1020;color:#fff;display:grid;place-items:center;height:90vh;text-align:center'>"
                        + "<div><h2>" + msg + "</h2><p style='color:#9aa'>Der Fernseher übernimmt es gleich.</p>"
                        + "<p><a style='color:#6ea8ff' href='/'>Zurück zu TV2K</a></p></div>";
                send(out, ok ? 200 : 400, "text/html; charset=utf-8", page.getBytes(StandardCharsets.UTF_8));
                return;
            }

            boolean local = sock.getInetAddress().isLoopbackAddress();
            String given = headers.containsKey("x-pin") ? headers.get("x-pin") : params.get("pin");
            // v37.5: the other TVs (house key) may only read and poke the shared photos
            boolean house = !local && headers.containsKey("x-house") && PhotoSync.houseOk(ctx, headers.get("x-house"), path)
                    && (path.startsWith("/photos/") || "/api/sync/manifest".equals(path) || "/api/sync/poke".equals(path)
                        || "/api/accounts/sync".equals(path) || "/api/accounts/poke".equals(path)   // v46: + the shared accounts (sealed)
                        || "/api/sync/ble".equals(path));                                          // v50.7: + Govee Bluetooth packets for another TV
            if (!local && !house && !checkPin(given)) { send(out, 401, "application/json", "{\"error\":\"pin\"}".getBytes(StandardCharsets.UTF_8)); return; }

            if (certUpload) {
                sock.setSoTimeout(60000);
                Limited upload = new Limited(in, length);
                String res = Hisense.get(ctx).importCert(upload);
                byte[] rest = new byte[64 * 1024];
                while (upload.read(rest, 0, rest.length) > 0) { /* read the rest first – the phone counts an early close as failed */ }
                send(out, 200, "application/json", res.getBytes(StandardCharsets.UTF_8));
                if (listener != null) listener.changed("snap");
                return;
            }
            if ("GET".equals(method) && "/api/state".equals(path)) { json(out, state(ctx, true)); return; }
            if ("GET".equals(method) && "/api/remote".equals(path)) { json(out, new JSONObject().put("mode", Remote.mode()).put("awake", Remote.awake(ctx))); return; }
            if ("GET".equals(method) && "/api/ws".equals(path) && "websocket".equalsIgnoreCase(headers.get("upgrade"))) {
                webSocket(sock, in, out, headers.get("sec-websocket-key"));
                return;
            }
            if ("POST".equals(method) && "/api/remote".equals(path)) {
                if (body.length > 4096) { bad(out, "Zu lang"); return; }
                String mode = Remote.handle(ctx, new JSONObject(new String(body, StandardCharsets.UTF_8)));
                json(out, new JSONObject().put("mode", mode).put("awake", Remote.awake(ctx)));
                return;
            }
            if ("GET".equals(method) && "/api/snap".equals(path)) {
                long now = System.currentTimeMillis();
                if (now - lastSnapPing > 2000 && listener != null) { lastSnapPing = now; listener.changed("snap"); }
                String snap = snapshot;
                send(out, 200, "application/json", (snap == null ? "{}" : snap).getBytes(StandardCharsets.UTF_8));
                return;
            }
            // v48.2: an own command by link – for the iPhone's Shortcuts app ("Hey Siri, Filmabend"), home Wi-Fi only, PIN in the link
            if ("GET".equals(method) && "/api/run".equals(path)) {
                String cmd = params.get("cmd");
                if (cmd == null || !cmd.matches("^[a-z0-9]{1,24}$")) { bad(out, "Unbekannt"); return; }
                send(out, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                if (listener != null) listener.changed("act:{\"a\":\"hk.run\",\"id\":\"" + cmd + "\"}");
                return;
            }
            if ("POST".equals(method) && "/api/act".equals(path)) {
                if (body.length > 8192) { bad(out, "Zu lang"); return; }
                JSONObject a = new JSONObject(new String(body, StandardCharsets.UTF_8));
                if (!a.optString("a").matches("^[a-z.]{2,20}$")) { bad(out, "Unbekannt"); return; }
                send(out, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                if (listener != null) listener.changed("act:" + a.toString());
                return;
            }
            if ("GET".equals(method) && "/api/peers".equals(path)) { json(out, new JSONObject().put("tvs", peers(ctx))); return; }
            // v37.2: the light set-up of this TV (Govee key, Bluetooth lights, order, hidden, moods) – to copy it to another TV
            if ("GET".equals(method) && "/api/lights/export".equals(path)) {
                SharedPreferences p = ctx.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
                JSONObject o = new JSONObject().put("v", 1).put("name", p.getString("web_room", ""));
                for (String k : LIGHT_KEYS) { String v = p.getString("web_" + k, null); if (v != null) o.put(k, v); }
                json(out, o);
                return;
            }
            if ("POST".equals(method) && "/api/lights/import".equals(path)) {
                if (body.length > 200000) { bad(out, "Zu groß"); return; }
                JSONObject imp = new JSONObject(new String(body, StandardCharsets.UTF_8));
                SharedPreferences.Editor e = ctx.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit();
                int n = 0;
                for (String k : LIGHT_KEYS) {
                    if (!imp.has(k)) continue;
                    String v = imp.getString(k);
                    new org.json.JSONTokener(v).nextValue();                 // must be JSON, as the page stores it
                    e.putString("web_" + k, v); n++;
                }
                if (n == 0) { bad(out, "Nichts zu übernehmen"); return; }
                e.putString("web_goveeDevicesV", "0").apply();               // read the lights again with the (new) key
                json(out, new JSONObject().put("ok", true).put("taken", n));
                if (listener != null) listener.changed("act:{\"a\":\"lights.reload\"}");
                return;
            }
            if ("GET".equals(method) && path.startsWith("/photos/")) { photo(out, path); return; }
            // v37.5: shared photos between the TVs
            if ("GET".equals(method) && "/api/sync/manifest".equals(path)) { json(out, PhotoSync.manifest(ctx)); return; }
            if ("POST".equals(method) && "/api/sync/poke".equals(path)) { PhotoSync.soon(ctx, listener, 1500); json(out, new JSONObject().put("ok", true)); return; }
            // v50.7: another TV asks this one to send Govee packets to a Bluetooth light it cannot reach (only well-formed
            // Govee packets: 20 bytes each, starting 0x33, at most 4; a real Bluetooth address)
            if ("POST".equals(method) && "/api/sync/ble".equals(path)) {
                String addr = String.valueOf(params.get("address")), hex = String.valueOf(params.get("hex")).toLowerCase(java.util.Locale.ROOT);
                if (!addr.matches("(?i)^([0-9a-f]{2}:){5}[0-9a-f]{2}$") || !hex.matches("^33[0-9a-f]{38}(,33[0-9a-f]{38}){0,3}$")) {
                    send(out, 400, "application/json", "{\"error\":\"bad\"}".getBytes(StandardCharsets.UTF_8)); return;
                }
                final String[] err = { "timeout" };
                final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
                GoveeBle.send(ctx, addr, hex, e -> { err[0] = e; done.countDown(); });
                done.await(9, java.util.concurrent.TimeUnit.SECONDS);
                json(out, err[0] == null ? new JSONObject().put("ok", true) : new JSONObject().put("ok", false).put("error", err[0]));
                return;
            }
            // v46: the accounts shared by all TVs – sealed with the house key; a poke: fetch them soon
            if ("GET".equals(method) && "/api/accounts/sync".equals(path) && house) { send(out, 200, "text/plain", AccountSync.sealedExport(ctx).getBytes(StandardCharsets.UTF_8)); return; }
            if ("POST".equals(method) && "/api/accounts/poke".equals(path) && house) { AccountSync.poked(); json(out, new JSONObject().put("ok", true)); return; }
            // v37.7: event log (phone: Dieser Fernseher → Protokoll)
            if ("GET".equals(method) && "/api/log".equals(path)) { json(out, new JSONObject().put("log", EventLog.read(ctx))); return; }
            if ("POST".equals(method) && "/api/log/clear".equals(path)) { EventLog.clear(ctx); json(out, new JSONObject().put("ok", true)); return; }
            if ("GET".equals(method) && "/api/house".equals(path)) { json(out, new JSONObject().put("key", PhotoSync.houseKey(ctx))); return; }
            if ("POST".equals(method) && "/api/house".equals(path)) {
                JSONObject hk = new JSONObject(new String(body, StandardCharsets.UTF_8));
                if (!PhotoSync.setHouseKey(ctx, hk.optString("key"))) { bad(out, "Schlüssel ungültig"); return; }
                PhotoSync.soon(ctx, listener, 1000);
                json(out, new JSONObject().put("ok", true));
                return;
            }
            if (!"POST".equals(method)) { send(out, 404, "text/plain", new byte[0]); return; }
            switch (path) {
                case "/api/folder": {
                    File d = folder(params.get("name"));
                    if (d == null) { bad(out, "Name nicht erlaubt"); return; }
                    //noinspection ResultOfMethodCallIgnored
                    d.mkdirs();
                    PhotoSync.noted(ctx, "folder", d.getName(), null);
                    ok(out, "folders");
                    return;
                }
                case "/api/folder/delete": {
                    File d = folder(params.get("name"));
                    if (d == null || !d.isDirectory()) { bad(out, "Ordner fehlt"); return; }
                    File[] files = d.listFiles();
                    if (files != null) for (File f : files) //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    //noinspection ResultOfMethodCallIgnored
                    d.delete();
                    PhotoSync.noted(ctx, "folder.delete", d.getName(), null);
                    ok(out, "folders");
                    return;
                }
                case "/api/upload": {
                    File d = folder(params.get("folder"));
                    if (d == null || !d.isDirectory()) { bad(out, "Ordner fehlt"); return; }
                    if (body.length < 3 || (body[0] & 0xff) != 0xFF || (body[1] & 0xff) != 0xD8) { bad(out, "Nur JPEG"); return; }
                    File f = new File(d, UUID.randomUUID().toString().substring(0, 18) + ".jpg");
                    try (FileOutputStream fo = new FileOutputStream(f)) { fo.write(body); }
                    PhotoSync.noted(ctx, "upload", d.getName(), f.getName());
                    ok(out, "photos");
                    return;
                }
                case "/api/photo/delete": {
                    File d = folder(params.get("folder"));
                    String name = params.get("file");
                    if (d == null || name == null || !FILE.matcher(name).matches()) { bad(out, "Foto fehlt"); return; }
                    //noinspection ResultOfMethodCallIgnored
                    new File(d, name).delete();
                    JSONObject focus = readFocus(d);
                    if (focus.has(name)) { focus.remove(name); writeFocus(d, focus); }
                    PhotoSync.noted(ctx, "photo.delete", d.getName(), name);
                    ok(out, "photos");
                    return;
                }
                case "/api/photo/focus": {
                    File d = folder(params.get("folder"));
                    String name = params.get("file");
                    if (d == null || name == null || !FILE.matcher(name).matches() || !new File(d, name).isFile()) { bad(out, "Foto fehlt"); return; }
                    double x = unit(params.get("x")), y = unit(params.get("y"));
                    String fit = params.containsKey("fit") ? params.get("fit") : "";
                    if (x < 0 || x > 1 || y < 0 || y > 1 || !(fit.isEmpty() || "cover".equals(fit) || "contain".equals(fit))) { bad(out, "Werte ungültig"); return; }
                    JSONObject focus = readFocus(d);
                    JSONObject o = new JSONObject();
                    o.put("x", Math.round(x * 1000) / 1000.0);
                    o.put("y", Math.round(y * 1000) / 1000.0);
                    o.put("fit", fit);
                    o.put("t", System.currentTimeMillis());            // v37.5: newest framing wins on all TVs
                    focus.put(name, o);
                    writeFocus(d, focus);
                    PhotoSync.noted(ctx, "focus", d.getName(), name);
                    ok(out, "focus:" + d.getName() + "/" + name);
                    return;
                }
                case "/api/show": {
                    File d = folder(params.get("folder"));
                    String name = params.get("file");
                    if (d == null || name == null || !FILE.matcher(name).matches() || !new File(d, name).isFile()) { bad(out, "Foto fehlt"); return; }
                    ok(out, "show:" + d.getName() + "/" + name);
                    return;
                }
                case "/api/pages": {
                    JSONObject in2 = new JSONObject(new String(body, StandardCharsets.UTF_8));
                    JSONObject clean = new JSONObject();
                    for (String page : PAGES) {
                        String v = in2.optString(page, "");
                        if (v.isEmpty() || "-".equals(v) || FOLDER.matcher(v).matches()) clean.put(page, v);
                    }
                    ctx.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit().putString(PREF_PAGES, clean.toString()).apply();
                    PhotoSync.noted(ctx, "pages", null, null);
                    ok(out, "pages");
                    return;
                }
                case "/api/next":
                    ok(out, "next");
                    return;
                default:
                    send(out, 404, "text/plain", new byte[0]);
            }
        } catch (Exception ignored) {
        }
    }

    private boolean checkPin(String given) {
        if (System.currentTimeMillis() < lockedUntil) return false;
        if (given != null && given.equals(pin(ctx))) { failures = 0; return true; }
        if (given != null && ++failures >= 10) { failures = 0; lockedUntil = System.currentTimeMillis() + 60_000; }
        return false;
    }

    private File folder(String name) {
        if (name == null || !FOLDER.matcher(name).matches() || name.trim().isEmpty()) return null;
        return new File(root(ctx), name.trim());
    }

    private void photo(OutputStream out, String path) throws IOException {
        String[] parts = path.substring("/photos/".length()).split("/");
        if (parts.length != 2) { send(out, 404, "text/plain", new byte[0]); return; }
        File d = folder(URLDecoder.decode(parts[0], "UTF-8"));
        String name = parts[1];
        if (d == null || !FILE.matcher(name).matches()) { send(out, 404, "text/plain", new byte[0]); return; }
        File f = new File(d, name);
        if (!f.isFile()) { send(out, 404, "text/plain", new byte[0]); return; }
        try (InputStream is = new FileInputStream(f)) {
            send(out, 200, "image/jpeg", readAll(is), "Cache-Control: max-age=86400\r\n");
        }
    }

    private void asset(OutputStream out, String name) throws IOException {
        AssetManager am = ctx.getAssets();
        try (InputStream is = am.open(name)) {
            String type = name.endsWith(".html") ? "text/html; charset=utf-8" : name.endsWith(".js") ? "text/javascript; charset=utf-8"
                    : name.endsWith(".woff2") ? "font/woff2" : name.endsWith(".png") ? "image/png" : name.endsWith(".svg") ? "image/svg+xml"
                    : "application/octet-stream";
            // v37.15: the page itself is never kept by the phone's browser – after a TV2K update it must load the new one
            if (name.endsWith(".html")) send(out, 200, type, readAll(is), "Cache-Control: no-store\r\n");
            else send(out, 200, type, readAll(is));
        } catch (IOException e) {
            send(out, 404, "text/plain", new byte[0]);
        }
    }

    private void ok(OutputStream out, String what) throws IOException {
        send(out, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
        if (listener != null) listener.changed(what);
    }

    private void bad(OutputStream out, String msg) throws Exception {
        JSONObject o = new JSONObject();
        o.put("error", msg);
        send(out, 400, "application/json", o.toString().getBytes(StandardCharsets.UTF_8));
    }

    private void json(OutputStream out, JSONObject o) throws IOException {
        send(out, 200, "application/json; charset=utf-8", o.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void send(OutputStream out, int code, String type, byte[] body) throws IOException {
        send(out, code, type, body, "");
    }

    /** CORS headers for this request (set per connection in handle()). */
    private static final ThreadLocal<String> CORS = new ThreadLocal<>();

    /** Only pages of another TV2K on a private IPv4 address and our ports may call this TV from the browser. */
    static String corsFor(String origin) {
        if (origin == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^https?://(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3}):(8770|8771)$").matcher(origin);
        if (!m.matches()) return "";
        int a = Integer.parseInt(m.group(1)), b = Integer.parseInt(m.group(2));
        for (int i = 1; i <= 4; i++) if (Integer.parseInt(m.group(i)) > 255) return "";
        boolean priv = a == 10 || (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168);
        if (!priv) return "";
        return "Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\nAccess-Control-Allow-Private-Network: true\r\n";
    }

    private static void send(OutputStream out, int code, String type, byte[] body, String extra) throws IOException {
        String cors = CORS.get();
        if (cors != null) extra = extra + cors;
        String status = code == 200 ? "OK" : code == 204 ? "No Content" : code == 400 ? "Bad Request" : code == 401 ? "Unauthorized" : code == 413 ? "Too Large" : "Not Found";
        String head = "HTTP/1.1 " + code + " " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length +
                "\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n" + extra + "\r\n";
        out.write(head.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int state = 0, c;
        while ((c = in.read()) >= 0) {
            b.write(c);
            if (b.size() > MAX_HEADER) return null;
            if (c == '\r') state = (state == 2) ? 3 : 1;
            else if (c == '\n' && (state == 1 || state == 3)) state++;
            else state = 0;
            if (state == 4) return b.toString("UTF-8").trim();
        }
        return null;
    }

    /** At most {@code left} bytes of the request body. */
    private static final class Limited extends java.io.FilterInputStream {
        private long left;
        Limited(InputStream in, long n) { super(in); left = n; }
        @Override public int read() throws IOException { if (left <= 0) return -1; int b = super.read(); if (b >= 0) left--; return b; }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public void close() { }
    }

    private static byte[] readBody(InputStream in, int length) throws IOException {
        byte[] body = new byte[length];
        int off = 0;
        while (off < length) {
            int n = in.read(body, off, length - off);
            if (n < 0) throw new IOException("short body");
            off += n;
        }
        return body;
    }

    private static byte[] readAll(InputStream is) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[32 * 1024];
        int n;
        while ((n = is.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }

    private static Map<String, String> parseQuery(String q) {
        Map<String, String> m = new HashMap<>();
        if (q == null || q.isEmpty()) return m;
        for (String part : q.split("&")) {
            int k = part.indexOf('=');
            try {
                if (k > 0) m.put(URLDecoder.decode(part.substring(0, k), "UTF-8"), URLDecoder.decode(part.substring(k + 1), "UTF-8"));
            } catch (Exception ignored) {
            }
        }
        return m;
    }
}
