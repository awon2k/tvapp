package de.awon2k.tvapp;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/**
 * Updates the app from its own GitHub releases (awon2k/tvapp), so nobody has to type the
 * Downloader link again. Only GitHub addresses are contacted; the downloaded file must be
 * this app with a higher version, and Android itself checks that it is signed with the same key.
 */
final class Updater {

    static final String RELEASE_API = "https://api.github.com/repos/awon2k/tvapp/releases/latest";
    private static final String ASSET = "zuhause.apk";
    private static final long MAX_APK_BYTES = 60L * 1024 * 1024;

    /** Download progress 0–100, or -1 when idle. Read by the page while it shows the progress. */
    static volatile int progress = -1;

    private Updater() {
    }

    static int currentVersion(Context ctx) {
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? (int) pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    /** {"current":9,"latest":12,"available":true,"name":"v1.0.12","url":"…","size":123} */
    static JSONObject check(Context ctx) throws Exception {
        HttpURLConnection c = open(new URL(RELEASE_API), "application/vnd.github+json");
        try {
            int status = c.getResponseCode();
            if (status != 200) throw new Exception("GitHub antwortet " + status);
            JSONObject release = new JSONObject(read(c.getInputStream(), 1024 * 1024));
            String tag = release.optString("tag_name", "");
            int latest = 0;
            int dot = tag.lastIndexOf('.');
            if (dot >= 0) latest = Integer.parseInt(tag.substring(dot + 1).replaceAll("\\D", "0"));
            JSONObject res = new JSONObject();
            JSONArray assets = release.optJSONArray("assets");
            for (int i = 0; assets != null && i < assets.length(); i++) {
                JSONObject a = assets.getJSONObject(i);
                if (ASSET.equals(a.optString("name"))) {
                    res.put("url", a.getString("browser_download_url"));
                    res.put("size", a.optLong("size"));
                }
            }
            int current = currentVersion(ctx);
            res.put("current", current);
            res.put("latest", latest);
            res.put("name", tag);
            res.put("available", latest > current && res.has("url"));
            return res;
        } finally {
            c.disconnect();
        }
    }

    /** True if Android lets this app install packages; otherwise opens the matching setting. */
    static boolean ensureInstallPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < 26 || ctx.getPackageManager().canRequestPackageInstalls()) return true;
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
        } catch (Exception e) {
            // Fire OS hides this screen on some versions: the developer options have the same switch.
            try {
                ctx.startActivity(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception ignored) {
            }
        }
        return false;
    }

    /** Downloads the newest release and hands it to the Android installer. Runs on a worker thread. */
    static void downloadAndInstall(Context ctx) throws Exception {
        JSONObject info = check(ctx);
        if (!info.optBoolean("available")) throw new Exception("Schon aktuell");
        File dir = new File(ctx.getCacheDir(), "update");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        File apk = new File(dir, ASSET);
        progress = 0;
        try {
            download(info.getString("url"), apk, info.optLong("size"));
            verify(ctx, apk);
            install(ctx, apk);
        } finally {
            progress = -1;
        }
    }

    private static void download(String url, File into, long expected) throws Exception {
        URL u = new URL(url);
        for (int hop = 0; hop < 5; hop++) {
            HttpURLConnection c = open(u, "application/octet-stream");
            try {
                int status = c.getResponseCode();
                String location = c.getHeaderField("Location");
                if (status >= 300 && status < 400 && location != null) {
                    u = new URL(u, location);           // GitHub sends release files from its storage host
                    continue;
                }
                if (status != 200) throw new Exception("Download fehlgeschlagen (" + status + ")");
                long total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : expected;
                try (InputStream is = c.getInputStream(); OutputStream os = new FileOutputStream(into)) {
                    byte[] buf = new byte[64 * 1024];
                    long done = 0;
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        done += n;
                        if (done > MAX_APK_BYTES) throw new Exception("Datei zu groß");
                        os.write(buf, 0, n);
                        if (total > 0) progress = (int) Math.min(99, done * 100 / total);
                    }
                }
                return;
            } finally {
                c.disconnect();
            }
        }
        throw new Exception("Zu viele Weiterleitungen");
    }

    /** The file must be this app, with a higher version than the installed one. */
    private static void verify(Context ctx, File apk) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        PackageInfo pi = pm.getPackageArchiveInfo(apk.getAbsolutePath(), 0);
        if (pi == null) throw new Exception("Datei ist keine App");
        if (!ctx.getPackageName().equals(pi.packageName)) throw new Exception("Falsche App: " + pi.packageName);
        int version = Build.VERSION.SDK_INT >= 28 ? (int) pi.getLongVersionCode() : pi.versionCode;
        if (version <= currentVersion(ctx)) throw new Exception("Keine neuere Version");
    }

    private static void install(Context ctx, File apk) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(apk.length());
        int sessionId = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(sessionId)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("zuhause", 0, apk.length())) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            Intent result = new Intent(ctx, UpdateReceiver.class).setAction(UpdateReceiver.ACTION_RESULT);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, sessionId, result, flags);
            progress = 100;
            session.commit(pi.getIntentSender());
        } catch (Exception e) {
            installer.abandonSession(sessionId);
            throw e;
        }
    }

    private static HttpURLConnection open(URL u, String accept) throws Exception {
        if (!isGitHub(u)) throw new SecurityException("Adresse nicht erlaubt: " + u.getHost());
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        c.setInstanceFollowRedirects(false);              // every hop is checked above
        c.setConnectTimeout(10000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Accept", accept);
        c.setRequestProperty("User-Agent", "Zuhause-Launcher");
        return c;
    }

    private static boolean isGitHub(URL u) {
        if (!"https".equals(u.getProtocol())) return false;
        String h = u.getHost().toLowerCase(Locale.ROOT);
        return h.equals("api.github.com") || h.equals("github.com") || h.endsWith(".githubusercontent.com");
    }

    private static String read(InputStream is, int limit) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) {
            if (bos.size() + n > limit) throw new Exception("Antwort zu groß");
            bos.write(buf, 0, n);
        }
        is.close();
        return bos.toString("UTF-8");
    }
}
