package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * v37.5 – the photos from the phone are shared by all TVs with TV2K: folders, photos, framing, deletions and the
 * folder per page. Every TV pulls what it is missing from the others (now and then, at start and right after a
 * change somewhere, when the other TV pokes it). A photo's file name is random, so the same name is the same photo.
 * Deletions are remembered (tombstones) so they spread instead of the photo coming back.
 *
 * The TVs trust each other through a shared house key that the phone hands over once (it knows both PINs).
 */
final class PhotoSync {
    private static final String JOURNAL = "sync.json";
    private static final String PREF_HOUSE = "house_key";
    private static final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private static ScheduledFuture<?> pending;
    private static volatile boolean started;
    private static final Object LOCK = new Object();

    private PhotoSync() { }

    // ------------------------------------------------------------------ house key

    static String houseKey(Context c) {
        SharedPreferences p = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
        String k = p.getString(PREF_HOUSE, null);
        if (k == null) {
            byte[] b = new byte[16];
            new SecureRandom().nextBytes(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x & 0xff));
            k = sb.toString();
            p.edit().putString(PREF_HOUSE, k).apply();
        }
        return k;
    }

    static boolean setHouseKey(Context c, String k) {
        if (k == null || !k.matches("[0-9a-f]{32}")) return false;
        c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit().putString(PREF_HOUSE, k).apply();
        return true;
    }

    /** v46: the other TV proves it has the key (AccountSync.proof, bound to the path and the minute) – the key itself no
     *  longer goes over the network. Before v46 the key was sent as it is; still taken from a TV not yet updated. */
    static boolean houseOk(Context c, String given, String path) {
        if (given != null && given.startsWith("h1.")) return AccountSync.proofOk(houseKey(c), given, path, System.currentTimeMillis());
        if (given == null || given.length() != 32) return false;
        String k = houseKey(c);
        int diff = 0;                                            // constant time
        for (int i = 0; i < 32; i++) diff |= k.charAt(i) ^ given.charAt(i);
        return diff == 0;
    }

    // ------------------------------------------------------------------ journal: what was deleted when, when folders were made

    static JSONObject journal(Context c) {
        File f = new File(PhoneServer.root(c), JOURNAL);
        try {
            if (f.isFile() && f.length() < 2 * 1024 * 1024) return new JSONObject(new String(read(new FileInputStream(f)), StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
        return new JSONObject();
    }

    private static void saveJournal(Context c, JSONObject j) {
        try (FileOutputStream fo = new FileOutputStream(new File(PhoneServer.root(c), JOURNAL))) {
            fo.write(j.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }

    private static JSONObject sub(JSONObject j, String key) throws Exception {
        JSONObject o = j.optJSONObject(key);
        if (o == null) { o = new JSONObject(); j.put(key, o); }
        return o;
    }

    /** Called by PhoneServer after the phone changed something here. */
    static void noted(Context c, String kind, String folder, String file) {
        synchronized (LOCK) {
            try {
                JSONObject j = journal(c);
                long now = System.currentTimeMillis();
                switch (kind) {
                    case "folder": sub(j, "born").put(folder, now); sub(j, "ftomb").remove(folder); break;
                    case "folder.delete": sub(j, "ftomb").put(folder, now); break;
                    case "photo.delete": sub(j, "tomb").put(folder + "/" + file, now); break;
                    case "pages": j.put("pagesAt", now); break;
                    default: break;
                }
                saveJournal(c, j);
            } catch (Exception ignored) { }
        }
        pokeOthers(c);
    }

    /** Everything another TV needs to catch up. */
    static JSONObject manifest(Context c) throws Exception {
        synchronized (LOCK) {
            JSONObject j = journal(c);
            JSONObject folders = new JSONObject();
            File[] dirs = PhoneServer.root(c).listFiles(File::isDirectory);
            if (dirs != null) for (File d : dirs) {
                JSONObject photos = new JSONObject();
                JSONObject focus = PhoneServer.readFocus(d);
                File[] files = d.listFiles((dir, n) -> PhoneServer.FILE.matcher(n).matches());
                if (files != null) for (File f : files) {
                    JSONObject o = new JSONObject().put("size", f.length());
                    JSONObject fo = focus.optJSONObject(f.getName());
                    if (fo != null) o.put("focus", fo);
                    photos.put(f.getName(), o);
                }
                long born = j.optJSONObject("born") != null ? j.optJSONObject("born").optLong(d.getName(), 0) : 0;
                folders.put(d.getName(), new JSONObject().put("born", born).put("photos", photos));
            }
            SharedPreferences p = c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
            String pages = p.getString(PhoneServer.PREF_PAGES, null);
            return new JSONObject().put("v", 1).put("folders", folders)
                    .put("tomb", j.optJSONObject("tomb") != null ? j.optJSONObject("tomb") : new JSONObject())
                    .put("ftomb", j.optJSONObject("ftomb") != null ? j.optJSONObject("ftomb") : new JSONObject())
                    .put("pages", pages != null ? new JSONObject(pages) : new JSONObject())
                    .put("pagesAt", j.optLong("pagesAt", 0));
        }
    }

    // ------------------------------------------------------------------ pulling from the others

    static void start(Context c, PhoneServer.Listener listener) {
        if (started) return;
        started = true;
        worker.scheduleWithFixedDelay(() -> pullAll(c, listener), 20, 15 * 60, TimeUnit.SECONDS);
    }

    /** Soon pull from all others (debounced). */
    static synchronized void soon(Context c, PhoneServer.Listener listener, long delayMs) {
        if (pending != null) pending.cancel(false);
        pending = worker.schedule(() -> pullAll(c, listener), delayMs, TimeUnit.MILLISECONDS);
    }

    private static void pokeOthers(Context c) {
        worker.schedule(() -> {
            try {
                org.json.JSONArray tvs = PhoneServer.peers(c);
                for (int i = 0; i < tvs.length(); i++) {
                    String ip = tvs.getJSONObject(i).optString("ip");
                    if (ip.isEmpty() || tvs.getJSONObject(i).optBoolean("old")) continue;
                    try { request("POST", ip, "/api/sync/poke", houseKey(c)).disconnect(); } catch (Exception ignored) { }
                }
            } catch (Exception ignored) { }
        }, 3, TimeUnit.SECONDS);
    }

    private static void pullAll(Context c, PhoneServer.Listener listener) {
        boolean changed = false;
        try {
            org.json.JSONArray tvs = PhoneServer.peers(c);
            for (int i = 0; i < tvs.length(); i++) {
                JSONObject t = tvs.getJSONObject(i);
                if (t.optBoolean("old")) continue;
                try { changed |= pull(c, t.getString("ip")); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
        if (changed && listener != null) {
            listener.changed("folders");
            listener.changed("photos");
            listener.changed("pages");
        }
    }

    /** Takes over what the other TV has and this one is missing. True if anything changed here. */
    private static boolean pull(Context c, String ip) throws Exception {
        String key = houseKey(c);
        HttpURLConnection con = request("GET", ip, "/api/sync/manifest", key);
        if (con.getResponseCode() != 200) { con.disconnect(); return false; }       // other house key or old TV2K
        JSONObject m = new JSONObject(new String(read(con.getInputStream()), StandardCharsets.UTF_8));
        con.disconnect();
        File root = PhoneServer.root(c);
        boolean changed = false;
        java.util.List<String[]> downloads = new java.util.ArrayList<>();
        synchronized (LOCK) {
            JSONObject j = journal(c);
            JSONObject born = sub(j, "born"), ftomb = sub(j, "ftomb"), tomb = sub(j, "tomb");
            // 1. folders deleted there (after they were made here)
            JSONObject rf = m.optJSONObject("ftomb");
            if (rf != null) for (Iterator<String> it = rf.keys(); it.hasNext(); ) {
                String name = it.next();
                long t = rf.optLong(name);
                if (t <= ftomb.optLong(name, 0)) continue;
                ftomb.put(name, t);
                File d = folderOf(root, name);
                if (d != null && d.isDirectory() && born.optLong(name, 0) < t) { deleteDir(d); changed = true; }
            }
            // 2. photos deleted there
            JSONObject rt = m.optJSONObject("tomb");
            if (rt != null) for (Iterator<String> it = rt.keys(); it.hasNext(); ) {
                String k = it.next();
                long t = rt.optLong(k);
                if (tomb.has(k)) continue;
                tomb.put(k, t);
                String[] p = k.split("/", 2);
                File d = p.length == 2 ? folderOf(root, p[0]) : null;
                if (d != null && PhoneServer.FILE.matcher(p[1]).matches()) {
                    File f = new File(d, p[1]);
                    if (f.isFile() && f.delete()) {
                        changed = true;
                        JSONObject focus = PhoneServer.readFocus(d);
                        if (focus.has(p[1])) { focus.remove(p[1]); PhoneServer.writeFocus(d, focus); }
                    }
                }
            }
            // 3. folders and photos there that are missing here
            JSONObject rfo = m.optJSONObject("folders");
            if (rfo != null) for (Iterator<String> it = rfo.keys(); it.hasNext(); ) {
                String name = it.next();
                JSONObject rd = rfo.getJSONObject(name);
                File d = folderOf(root, name);
                if (d == null) continue;
                long rborn = rd.optLong("born", 0);
                if (ftomb.optLong(name, 0) > rborn && !d.isDirectory()) continue;   // deleted here after it was made there
                if (!d.isDirectory()) {
                    //noinspection ResultOfMethodCallIgnored
                    d.mkdirs();
                    born.put(name, Math.max(rborn, 1));
                    changed = true;
                }
                JSONObject photos = rd.optJSONObject("photos");
                if (photos == null) continue;
                JSONObject focus = PhoneServer.readFocus(d);
                boolean focusChanged = false;
                for (Iterator<String> pi = photos.keys(); pi.hasNext(); ) {
                    String file = pi.next();
                    if (!PhoneServer.FILE.matcher(file).matches() || tomb.has(name + "/" + file)) continue;
                    if (!new File(d, file).isFile()) downloads.add(new String[]{name, file});
                    JSONObject rfoc = photos.getJSONObject(file).optJSONObject("focus");
                    if (rfoc != null) {
                        JSONObject mine = focus.optJSONObject(file);
                        if (mine == null || rfoc.optLong("t", 0) > mine.optLong("t", 0)) { focus.put(file, rfoc); focusChanged = true; }
                    }
                }
                if (focusChanged) { PhoneServer.writeFocus(d, focus); changed = true; }
            }
            // 4. the folder per page
            if (m.optLong("pagesAt", 0) > j.optLong("pagesAt", 0) && m.optJSONObject("pages") != null) {
                c.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit()
                        .putString(PhoneServer.PREF_PAGES, m.getJSONObject("pages").toString()).apply();
                j.put("pagesAt", m.optLong("pagesAt"));
                changed = true;
            }
            saveJournal(c, j);
        }
        // photos are fetched outside the lock (they take a while)
        for (String[] dl : downloads) {
            try {
                HttpURLConnection pc = request("GET", ip, "/photos/" + android.net.Uri.encode(dl[0]) + "/" + dl[1], key);
                if (pc.getResponseCode() == 200) {
                    byte[] b = read(pc.getInputStream());
                    if (b.length > 2 && (b[0] & 0xff) == 0xFF && (b[1] & 0xff) == 0xD8) {
                        File d = folderOf(root, dl[0]);
                        File tmp = new File(d, dl[1] + ".part");
                        try (FileOutputStream fo = new FileOutputStream(tmp)) { fo.write(b); }
                        //noinspection ResultOfMethodCallIgnored
                        tmp.renameTo(new File(d, dl[1]));
                        changed = true;
                    }
                }
                pc.disconnect();
            } catch (Exception ignored) { }
        }
        return changed;
    }

    // ------------------------------------------------------------------ helpers

    private static File folderOf(File root, String name) {
        if (name == null || !PhoneServer.FOLDER.matcher(name).matches() || name.trim().isEmpty()) return null;
        return new File(root, name.trim());
    }

    private static void deleteDir(File d) {
        File[] files = d.listFiles();
        if (files != null) for (File f : files) //noinspection ResultOfMethodCallIgnored
            f.delete();
        //noinspection ResultOfMethodCallIgnored
        d.delete();
    }

    /** v50.7: Govee packets for a Bluetooth light, sent by the TV at ip (house proof). "" = sent, else the reason. */
    static String peerBle(Context c, String ip, String address, String hex) {
        HttpURLConnection con = null;
        try {
            String path = "/api/sync/ble";
            con = (HttpURLConnection) new URL("http://" + ip + ":" + PhoneServer.PORT + path + "?address=" + java.net.URLEncoder.encode(address, "UTF-8")
                    + "&hex=" + java.net.URLEncoder.encode(hex, "UTF-8")).openConnection();
            con.setConnectTimeout(1500);
            con.setReadTimeout(11000);
            con.setRequestMethod("POST");
            con.setRequestProperty("X-House", AccountSync.proof(houseKey(c), path, System.currentTimeMillis()));
            con.setDoOutput(true); con.setFixedLengthStreamingMode(0); con.getOutputStream().close();
            int code = con.getResponseCode();
            if (code != 200) return "HTTP " + code;
            org.json.JSONObject j = new org.json.JSONObject(new String(read(con.getInputStream()), java.nio.charset.StandardCharsets.UTF_8));
            return j.optBoolean("ok") ? "" : j.optString("error", "fehlgeschlagen");
        } catch (Exception e) {
            return e.getClass().getSimpleName();
        } finally {
            if (con != null) con.disconnect();
        }
    }

    private static HttpURLConnection request(String method, String ip, String path, String key) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL("http://" + ip + ":" + PhoneServer.PORT + path).openConnection();
        con.setConnectTimeout(2000);
        con.setReadTimeout(20000);
        con.setRequestMethod(method);
        con.setRequestProperty("X-House", AccountSync.proof(key, path, System.currentTimeMillis()));   // v46: a proof, not the key
        if ("POST".equals(method)) { con.setDoOutput(true); con.setFixedLengthStreamingMode(0); con.getOutputStream().close(); }
        return con;
    }

    private static byte[] read(InputStream in) throws Exception {
        try (InputStream is = in) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n, total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > 25 * 1024 * 1024) throw new java.io.IOException("too big");
                bo.write(buf, 0, n);
            }
            return bo.toByteArray();
        }
    }
}
