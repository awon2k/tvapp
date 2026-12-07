package de.awon2k.tvapp;

import android.content.Context;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.Locale;

/**
 * v37.7 – what happened on this TV and when (screen off/on, HDMI sound renegotiated, music paused/buffering,
 * screensaver, stay-awake, sleep timer, Hisense standby, memory pressure …). The last 400 lines, kept in a file so
 * they survive the stick going to sleep or TV2K being restarted. The phone shows them under Dieser Fernseher → Protokoll.
 */
final class EventLog {
    private static final int MAX = 400;
    private static final String FILE = "eventlog.txt";
    private static final ArrayDeque<String> lines = new ArrayDeque<>();
    private static boolean loaded;
    private static String last = "";
    private static long lastAt;

    private EventLog() { }

    static synchronized void add(Context c, String what) {
        if (c == null || what == null) return;
        what = what.replace('\n', ' ').trim();
        if (what.isEmpty()) return;
        if (what.length() > 220) what = what.substring(0, 220);
        long now = System.currentTimeMillis();
        if (what.equals(last) && now - lastAt < 3000) return;          // the same thing twice in a row
        last = what; lastAt = now;
        load(c);
        lines.addLast(new SimpleDateFormat("dd.MM. HH:mm:ss", Locale.GERMANY).format(new Date(now)) + "  " + what);
        while (lines.size() > MAX) lines.removeFirst();
        save(c);
    }

    static synchronized String read(Context c) {
        load(c);
        StringBuilder sb = new StringBuilder();
        for (String l : lines) sb.append(l).append('\n');
        return sb.toString();
    }

    static synchronized void clear(Context c) {
        lines.clear();
        loaded = true;
        save(c);
    }

    private static void load(Context c) {
        if (loaded) return;
        loaded = true;
        File f = new File(c.getFilesDir(), FILE);
        if (!f.isFile() || f.length() > 256 * 1024) return;
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int n = 0, r;
            while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r;
            for (String l : new String(b, 0, n, StandardCharsets.UTF_8).split("\n")) if (!l.isEmpty()) lines.addLast(l);
            while (lines.size() > MAX) lines.removeFirst();
        } catch (Exception ignored) { }
    }

    private static void save(Context c) {
        StringBuilder sb = new StringBuilder();
        for (String l : lines) sb.append(l).append('\n');
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), FILE))) {
            out.write(sb.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }
}
