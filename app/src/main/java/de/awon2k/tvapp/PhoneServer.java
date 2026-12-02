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
    private static final String PREF_PIN = "phone_pin";
    private static final String PREF_PAGES = "web_bgPages";
    private static final String FOCUS_FILE = "focus.json";
    private static final Pattern FOLDER = Pattern.compile("^[\\p{L}\\p{N} _-]{1,40}$");
    private static final Pattern FILE = Pattern.compile("^[a-z0-9-]{6,48}\\.jpg$");
    private static final String[] PAGES = {"start", "licht", "musik", "apps", "settings", "saver"};
    private static final int MAX_UPLOAD = 20 * 1024 * 1024;
    private static final int MAX_HEADER = 16 * 1024;

    private final Context ctx;
    private final Listener listener;
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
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
    }

    void stop() {
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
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
    private static JSONObject readFocus(File dir) {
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

    private static void writeFocus(File dir, JSONObject focus) throws IOException {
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

    private static String room(Context c) {
        try {
            String r = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString("web_room", null);
            return r == null ? "Fernseher" : new org.json.JSONArray("[" + r + "]").getString(0);
        } catch (Exception e) {
            return "Fernseher";
        }
    }

    private static JSONObject hello(Context c) throws Exception {
        return new JSONObject().put("zuhause", true).put("room", room(c)).put("ip", SelfSetup.ownIp());
    }

    /** Other Fire TVs with Zuhause in the home network: [{ip, room}] (looked up at most once a minute). */
    private static JSONArray peers(Context c) {
        if (System.currentTimeMillis() - peersAt < 60_000) {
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
                        byte[] b = new byte[2048];
                        int n = con.getInputStream().read(b);
                        JSONObject h = new JSONObject(new String(b, 0, Math.max(0, n), StandardCharsets.UTF_8));
                        return h.optBoolean("zuhause") ? new JSONObject().put("ip", ip).put("room", h.optString("room", ip)) : null;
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

    /** Samsung → GitHub page → here: hand the sign-in code to the TV page, show a short note on the phone. */
    private void smartThingsReturn(OutputStream out, Map<String, String> params) throws Exception {
        String code = params.get("code"), state = params.get("state");
        boolean okay = code != null && state != null && code.matches("^[A-Za-z0-9._~-]{4,200}$") && state.matches("^[a-z0-9]{6,40}$");
        if (okay && listener != null) listener.changed("st:" + new JSONObject().put("code", code).put("state", state));
        String html = "<!DOCTYPE html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\">"
                + "<body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#121420;color:#fff;font:17px/1.5 -apple-system,system-ui,sans-serif\">"
                + "<div style=\"max-width:24rem;margin:1.5rem;padding:1.6rem;border-radius:1.4rem;background:#1c1f34\"><h2 style=\"font-weight:400;margin:0 0 .6rem\">"
                + (okay ? "Fast fertig" : "Das hat nicht geklappt") + "</h2><p style=\"color:rgba(255,255,255,.72)\">"
                + (okay ? "Der Fernseher übernimmt die Samsung-Anmeldung. Du kannst zurück zur Zuhause-Seite: <a style=\"color:#6B9BF5\" href=\"/#einstellungen\">öffnen</a>."
                        : "Bitte die Anmeldung aus der Zuhause-Seite noch einmal starten.") + "</p></div>";
        send(out, 200, "text/html; charset=utf-8", html.getBytes(StandardCharsets.UTF_8));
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
            int length = 0;
            try { length = Integer.parseInt(headers.getOrDefault("content-length", "0")); } catch (NumberFormatException ignored) { }
            if (length < 0 || length > MAX_UPLOAD) { send(out, 413, "text/plain", "Zu groß".getBytes(StandardCharsets.UTF_8)); return; }
            byte[] body = readBody(in, length);

            if ("GET".equals(method) && ("/".equals(path) || "/index.html".equals(path))) { asset(out, "phone/index.html"); return; }
            if ("GET".equals(method) && path.startsWith("/fonts/") && path.indexOf("..") < 0) { asset(out, "web" + path); return; }
            if ("GET".equals(method) && "/qrcode.js".equals(path)) { asset(out, "web/qrcode.js"); return; }

            // Without PIN: who is this TV (for switching TVs on the phone) and the Samsung sign-in coming back.
            if ("GET".equals(method) && "/api/hello".equals(path)) { json(out, hello(ctx)); return; }
            if ("GET".equals(method) && "/api/st".equals(path)) { smartThingsReturn(out, params); return; }

            boolean local = sock.getInetAddress().isLoopbackAddress();
            String given = headers.containsKey("x-pin") ? headers.get("x-pin") : params.get("pin");
            if (!local && !checkPin(given)) { send(out, 401, "application/json", "{\"error\":\"pin\"}".getBytes(StandardCharsets.UTF_8)); return; }

            if ("GET".equals(method) && "/api/state".equals(path)) { json(out, state(ctx, true)); return; }
            if ("GET".equals(method) && "/api/remote".equals(path)) { json(out, new JSONObject().put("mode", Remote.mode())); return; }
            if ("POST".equals(method) && "/api/remote".equals(path)) {
                if (body.length > 4096) { bad(out, "Zu lang"); return; }
                String mode = Remote.handle(ctx, new JSONObject(new String(body, StandardCharsets.UTF_8)));
                json(out, new JSONObject().put("mode", mode));
                return;
            }
            if ("GET".equals(method) && "/api/snap".equals(path)) {
                long now = System.currentTimeMillis();
                if (now - lastSnapPing > 2000 && listener != null) { lastSnapPing = now; listener.changed("snap"); }
                String snap = snapshot;
                send(out, 200, "application/json", (snap == null ? "{}" : snap).getBytes(StandardCharsets.UTF_8));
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
            if ("GET".equals(method) && path.startsWith("/photos/")) { photo(out, path); return; }
            if (!"POST".equals(method)) { send(out, 404, "text/plain", new byte[0]); return; }
            switch (path) {
                case "/api/folder": {
                    File d = folder(params.get("name"));
                    if (d == null) { bad(out, "Name nicht erlaubt"); return; }
                    //noinspection ResultOfMethodCallIgnored
                    d.mkdirs();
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
                    ok(out, "folders");
                    return;
                }
                case "/api/upload": {
                    File d = folder(params.get("folder"));
                    if (d == null || !d.isDirectory()) { bad(out, "Ordner fehlt"); return; }
                    if (body.length < 3 || (body[0] & 0xff) != 0xFF || (body[1] & 0xff) != 0xD8) { bad(out, "Nur JPEG"); return; }
                    File f = new File(d, UUID.randomUUID().toString().substring(0, 18) + ".jpg");
                    try (FileOutputStream fo = new FileOutputStream(f)) { fo.write(body); }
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
                    focus.put(name, o);
                    writeFocus(d, focus);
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
                    : name.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
            send(out, 200, type, readAll(is));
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

    private static void send(OutputStream out, int code, String type, byte[] body, String extra) throws IOException {
        String status = code == 200 ? "OK" : code == 400 ? "Bad Request" : code == 401 ? "Unauthorized" : code == 413 ? "Too Large" : "Not Found";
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
