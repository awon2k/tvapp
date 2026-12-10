package de.awon2k.tvapp;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * v44.7 test: can a Govee light follow the WiZ sync box? For a while it
 *  - asks the box for its state several times a second (getPilot),
 *  - registers with it, so that it also pushes its state (syncPilot) to port 38900 – the way WiZ apps listen,
 *  - and whenever an answer carries a colour (r, g, b), sends that colour to the Govee light over the LAN.
 * What the box says goes to the log, so we learn whether it reveals its colours during TV-Sync at all.
 * Pure Java – tested on a desktop JVM with a pretend box and light.
 */
final class SyncBridge {
    private SyncBridge() { }

    interface Log { void line(String s); }

    static int listenPort = 38900;                                             // tests use another port
    private static volatile boolean stop;
    private static volatile boolean running;
    private static final Pattern METHOD = Pattern.compile("\"method\"\\s*:\\s*\"([A-Za-z]{1,40})\"");
    private static final Pattern R = Pattern.compile("\"r\"\\s*:\\s*(\\d{1,3})"), G = Pattern.compile("\"g\"\\s*:\\s*(\\d{1,3})"), B = Pattern.compile("\"b\"\\s*:\\s*(\\d{1,3})");
    private static final Pattern MAC = Pattern.compile("\"(mac|phoneMac)\"\\s*:\\s*\"[^\"]*\"");

    static boolean running() { return running; }
    static void stop() { stop = true; }

    /** Runs for the given seconds (10–180); returns a JSON summary. */
    static String run(String ownIp, String boxIp, String lightIp, int seconds, Log log) throws Exception {
        if (!Wiz.okIp(boxIp)) throw new IllegalArgumentException("Ambilight-Adresse ungültig");
        if (lightIp != null && !lightIp.isEmpty() && !Wiz.okIp(lightIp)) throw new IllegalArgumentException("Licht-Adresse ungültig");
        if (running) throw new IllegalStateException("Test läuft schon");
        running = true; stop = false;
        seconds = Math.max(10, Math.min(seconds, 180));
        Map<String, Integer> count = new LinkedHashMap<>();
        Set<String> shapes = new HashSet<>(), colours = new HashSet<>();
        List<String> samples = new ArrayList<>();
        int withColour = 0, sent = 0;
        String lastSent = "";
        long lastSendAt = 0;
        String fake = fakeMac();
        byte[] ask = "{\"method\":\"getPilot\",\"params\":{}}".getBytes(StandardCharsets.UTF_8);
        try (DatagramSocket s = new DatagramSocket(null); DatagramSocket out = new DatagramSocket()) {
            s.setReuseAddress(true);
            s.bind(new InetSocketAddress(listenPort));
            s.setSoTimeout(60);
            InetAddress box = InetAddress.getByName(boxIp);
            long end = System.currentTimeMillis() + seconds * 1000L, nextAsk = 0, nextReg = 0;
            byte[] buf = new byte[2048];
            boolean lightOn = false;
            while (!stop && System.currentTimeMillis() < end) {
                long now = System.currentTimeMillis();
                if (now >= nextReg) {
                    byte[] reg = registration(ownIp, fake, true).getBytes(StandardCharsets.UTF_8);
                    try { s.send(new DatagramPacket(reg, reg.length, box, Wiz.port)); } catch (Exception ignored) { }
                    nextReg = now + 10000;
                }
                if (now >= nextAsk) {
                    try { s.send(new DatagramPacket(ask, ask.length, box, Wiz.port)); } catch (Exception ignored) { }
                    nextAsk = now + 200;
                }
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                if (!p.getAddress().equals(box)) continue;
                String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8).trim();
                Matcher m = METHOD.matcher(text);
                String method = m.find() ? m.group(1) : "?";
                count.merge(method, 1, Integer::sum);
                String safe = MAC.matcher(text).replaceAll("\"$1\":\"…\"");                 // no device addresses in the log
                String shape = method + "|" + safe.replaceAll("\\d+", "#");
                if (shapes.add(shape) && samples.size() < 12) {
                    String line = safe.length() > 240 ? safe.substring(0, 240) + "…" : safe;
                    samples.add(line);
                    if (log != null) log.line("Sync-Test: " + line);
                }
                int[] c = rgb(text);
                if (c == null) continue;
                withColour++;
                String key = c[0] + "," + c[1] + "," + c[2];
                colours.add(key);
                if (lightIp == null || lightIp.isEmpty() || key.equals(lastSent) || now - lastSendAt < 80) continue;
                if (!lightOn) { GoveeLan.send(out, lightIp, GoveeLan.turn(true)); lightOn = true; }
                GoveeLan.send(out, lightIp, GoveeLan.color(c[0], c[1], c[2]));
                lastSent = key; lastSendAt = now; sent++;
            }
            byte[] bye = registration(ownIp, fake, false).getBytes(StandardCharsets.UTF_8);
            try { s.send(new DatagramPacket(bye, bye.length, box, Wiz.port)); } catch (Exception ignored) { }
        } finally {
            running = false;
        }
        StringBuilder counts = new StringBuilder("{");
        for (Map.Entry<String, Integer> e : count.entrySet()) {
            if (counts.length() > 1) counts.append(',');
            counts.append(VidaaClient.q(e.getKey())).append(':').append(e.getValue());
        }
        counts.append('}');
        StringBuilder smp = new StringBuilder("[");
        for (String x : samples) { if (smp.length() > 1) smp.append(','); smp.append(VidaaClient.q(x)); }
        smp.append(']');
        String sum = "{\"seconds\":" + seconds + ",\"packets\":" + counts + ",\"withColour\":" + withColour + ",\"colours\":" + colours.size()
                + ",\"sent\":" + sent + ",\"samples\":" + smp + "}";
        if (log != null) log.line("Sync-Test fertig: " + sum.substring(0, Math.min(sum.length(), 280)));
        return sum;
    }

    /** r, g, b if the message carries a colour, else null. */
    static int[] rgb(String text) {
        Matcher r = R.matcher(text), g = G.matcher(text), b = B.matcher(text);
        if (!r.find() || !g.find() || !b.find()) return null;
        return new int[] { Integer.parseInt(r.group(1)), Integer.parseInt(g.group(1)), Integer.parseInt(b.group(1)) };
    }

    static String registration(String ownIp, String mac, boolean on) {
        return "{\"method\":\"registration\",\"params\":{\"phoneMac\":" + VidaaClient.q(mac) + ",\"register\":" + on + ",\"phoneIp\":" + VidaaClient.q(ownIp == null ? "" : ownIp) + ",\"id\":\"1\"}}";
    }

    /** A made-up, locally administered address for the registration (not the Fire TV's own). */
    private static String fakeMac() {
        java.util.Random rnd = new java.util.Random();
        StringBuilder b = new StringBuilder("02");
        for (int i = 0; i < 5; i++) b.append(String.format(java.util.Locale.ROOT, "%02x", rnd.nextInt(256)));
        return b.toString();
    }
}
