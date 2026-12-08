package de.awon2k.tvapp;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * WiZ lights (here: the Philips HDMI sync box with its TV backlight) straight over the home network – no account,
 * no cloud. WiZ devices answer small JSON messages on UDP port 38899: {"method":"getPilot","params":{}} reads the
 * state, {"method":"setPilot","params":{"state":true,"dimming":60}} changes it. Pure Java – tested on a desktop JVM.
 */
final class Wiz {
    private Wiz() { }

    static final int PORT = 38899;
    static int port = PORT;                                                    // tests use another port
    private static final Pattern LAN = Pattern.compile("^(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}$");
    private static final Pattern LOOP = Pattern.compile("^127\\.0\\.0\\.1$");
    /** Only these – reading the state and the device's own description, and setting light state. */
    private static final Pattern METHOD = Pattern.compile("^\\{\"method\":\"(getPilot|setPilot|setState|getSystemConfig|getModelConfig|getUserConfig|getDevInfo|setUserConfig|getSyncConfig|getSyncState|getSyncPilot|getSyncMode|getSyncSettings|getTvSyncConfig|getTvSync|getHdmiConfig|getHdmiState|getVideoSync|getAutoSyncConfig|getPowerConfig|getWcConfig|getFadeConfig|getEffectConfig|getStripConfig|getZoneConfig|getSceneConfig|getPower)\",\"params\":\\{[^{}]{0,300}\\}\\}$");     // v40.8: read-only "get…" questions to learn the sync box, and setUserConfig (fading)

    static boolean okIp(String ip) { return ip != null && (LAN.matcher(ip).matches() || LOOP.matcher(ip).matches()); }

    /**
     * Who answers on the network: asks the last known address, the whole subnet and everyone (broadcast);
     * if nobody answers within half the time, it asks every address of the own /24 one by one (some routers
     * drop broadcasts). JSON list [{ip, reply}] – reply is the device's own getPilot answer.
     */
    static String discover(String ownIp, String knownIp, int ms) throws Exception {
        byte[] ask = "{\"method\":\"getPilot\",\"params\":{}}".getBytes(StandardCharsets.UTF_8);
        Map<String, String> found = new LinkedHashMap<>();
        ms = Math.max(600, Math.min(ms, 6000));
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            s.setSoTimeout(150);
            long start = System.currentTimeMillis(), end = start + ms, nextSend = 0;
            boolean swept = false;
            byte[] buf = new byte[2048];
            while (System.currentTimeMillis() < end) {
                long now = System.currentTimeMillis();
                if (now >= nextSend) {
                    for (String to : targets(ownIp, knownIp)) send(s, ask, to);
                    nextSend = now + Math.max(200, ms / 4);
                }
                if (!swept && found.isEmpty() && now - start > ms / 2 && okIp(ownIp) && !ownIp.startsWith("127.")) {
                    String base = ownIp.substring(0, ownIp.lastIndexOf('.') + 1);
                    for (int i = 1; i < 255; i++) if (!(base + i).equals(ownIp)) send(s, ask, base + i);
                    swept = true;
                }
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                String ip = p.getAddress().getHostAddress();
                String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8).trim();
                if (found.containsKey(ip) || !text.startsWith("{") || !text.contains("\"result\"")) continue;
                found.put(ip, "{\"ip\":" + VidaaClient.q(ip) + ",\"reply\":" + VidaaClient.q(text) + "}");
            }
        }
        return "[" + String.join(",", found.values()) + "]";
    }

    private static String[] targets(String ownIp, String knownIp) {
        java.util.List<String> t = new java.util.ArrayList<>();
        if (okIp(knownIp)) t.add(knownIp);
        if (okIp(ownIp) && !ownIp.startsWith("127.")) t.add(ownIp.substring(0, ownIp.lastIndexOf('.')) + ".255");
        if (knownIp == null || !knownIp.startsWith("127.")) t.add("255.255.255.255");
        return t.toArray(new String[0]);
    }

    private static void send(DatagramSocket s, byte[] data, String to) {
        try { s.send(new DatagramPacket(data, data.length, InetAddress.getByName(to), port)); } catch (Exception ignored) { }
    }

    /** One request to one device; sent up to three times (UDP can get lost). Returns the device's JSON answer. */
    static String call(String ip, String body) throws Exception {
        if (!okIp(ip)) throw new IllegalArgumentException("Adresse ungültig");
        if (body == null || !METHOD.matcher(body).matches()) throw new IllegalArgumentException("Befehl nicht erlaubt");
        byte[] data = body.getBytes(StandardCharsets.UTF_8);
        String method = body.substring(11, body.indexOf('"', 11));
        try (DatagramSocket s = new DatagramSocket()) {
            s.setSoTimeout(400);
            InetAddress to = InetAddress.getByName(ip);
            byte[] buf = new byte[2048];
            for (int round = 0; round < 3; round++) {
                s.send(new DatagramPacket(data, data.length, to, port));
                long end = System.currentTimeMillis() + 400;
                while (System.currentTimeMillis() < end) {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    try { s.receive(p); } catch (SocketTimeoutException e) { break; }
                    if (!p.getAddress().equals(to)) continue;
                    String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8).trim();
                    if (text.contains("\"" + method + "\"") || text.contains("\"error\"")) return text;
                }
            }
        }
        throw new java.io.IOException("Keine Antwort");
    }
}
