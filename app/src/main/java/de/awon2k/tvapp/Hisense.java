package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;

/** The living-room Hisense for this app: one {@link VidaaClient}, its settings in the app's preferences and the
 *  client certificate as a private file (never leaves the TV). */
final class Hisense {
    private Hisense() { }
    private static VidaaClient client;

    static synchronized VidaaClient get(Context ctx) {
        if (client != null) return client;
        Context app = ctx.getApplicationContext();
        SharedPreferences p = app.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
        File file = new File(app.getFilesDir(), "vidaa_client.p12");
        client = new VidaaClient(new VidaaClient.Store() {
            private byte[] cached;
            @Override public String get(String k) { return p.getString("hs_" + k, ""); }
            @Override public void put(String k, String v) { if (v == null) p.edit().remove("hs_" + k).apply(); else p.edit().putString("hs_" + k, v).apply(); }
            @Override public synchronized byte[] cert() {
                if (cached == null && file.isFile()) {
                    try (FileInputStream in = new FileInputStream(file)) {
                        byte[] b = new byte[(int) Math.min(file.length(), 256 * 1024)];
                        int n = 0, r;
                        while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r;
                        cached = b;
                    } catch (IOException ignored) { }
                }
                return cached;
            }
            @Override public synchronized void cert(byte[] p12) {
                cached = p12;
                if (p12 == null) { //noinspection ResultOfMethodCallIgnored
                    file.delete(); return; }
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(p12); } catch (IOException ignored) { }
            }
        });
        return client;
    }
}
