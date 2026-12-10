package de.awon2k.tvapp;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * v44.7: Govee lights straight over the home network ("LAN-Steuerung" switched on in the Govee app) – fast, no cloud,
 * no daily limit. Govee's LAN API: a scan to the multicast group 239.255.255.250:4001 is answered on port 4002 with
 * {ip, sku, …}; commands go to the light's ip on port 4003 (turn, brightness, colorwc). Pure Java – tested on a desktop JVM.
 */
final class GoveeLan {
    private GoveeLan() { }

    static final String GROUP = "239.255.255.250";
    static int scanPort = 4001, replyPort = 4002, cmdPort = 4003;              // tests use other ports
    static String group = GROUP;
    private static final Pattern IP = Pattern.compile("\"ip\"\\s*:\\s*\"([0-9.]{7,15})\"");
    private static final Pattern SKU = Pattern.compile("\"sku\"\\s*:\\s*\"([A-Za-z0-9]{2,12})\"");
    /** Only these – switching, brightness, colour. Nothing that changes the light's settings. */
    private static final Pattern CMD = Pattern.compile("^\\{\"msg\":\\{\"cmd\":\"(turn|brightness|colorwc)\",\"data\":\\{[^{}]{0,80}(\\{[^{}]{0,60}\\}[^{}]{0,40})?\\}\\}\\}$");

    /** Who answers the scan within ms: JSON [{ip, sku}] (the light's own id is left out). */
    static synchronized String scan(int ms) throws Exception {
        byte[] ask = "{\"msg\":{\"cmd\":\"scan\",\"data\":{\"account_topic\":\"reserve\"}}}".getBytes(StandardCharsets.UTF_8);
        Map<String, String> found = new LinkedHashMap<>();
        ms = Math.max(500, Math.min(ms, 5000));
        try (DatagramSocket s = new DatagramSocket(null)) {
            s.setReuseAddress(true);
            s.bind(new InetSocketAddress(replyPort));
            s.setSoTimeout(150);
            InetAddress to = InetAddress.getByName(group);
            long end = System.currentTimeMillis() + ms, nextSend = 0;
            byte[] buf = new byte[1024];
            while (System.currentTimeMillis() < end) {
                if (System.currentTimeMillis() >= nextSend) {
                    try { s.send(new DatagramPacket(ask, ask.length, to, scanPort)); } catch (Exception ignored) { }
                    nextSend = System.currentTimeMillis() + Math.max(300, ms / 3);
                }
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                if (!text.contains("\"scan\"")) continue;
                Matcher ip = IP.matcher(text), sku = SKU.matcher(text);
                String addr = ip.find() ? ip.group(1) : p.getAddress().getHostAddress();
                if (!Wiz.okIp(addr) || found.containsKey(addr)) continue;
                found.put(addr, "{\"ip\":" + VidaaClient.q(addr) + ",\"sku\":" + VidaaClient.q(sku.find() ? sku.group(1) : "") + "}");
            }
        }
        return "[" + String.join(",", found.values()) + "]";
    }

    /** One command (turn / brightness / colorwc) to the light at ip. Govee does not answer these. */
    static void send(String ip, String body) throws Exception {
        if (!Wiz.okIp(ip)) throw new IllegalArgumentException("Adresse ungültig");
        if (body == null || !CMD.matcher(body).matches()) throw new IllegalArgumentException("Befehl nicht erlaubt");
        try (DatagramSocket s = new DatagramSocket()) { send(s, ip, body); }
    }

    static void send(DatagramSocket s, String ip, String body) throws Exception {
        byte[] data = body.getBytes(StandardCharsets.UTF_8);
        s.send(new DatagramPacket(data, data.length, InetAddress.getByName(ip), cmdPort));
    }

    static String color(int r, int g, int b) {
        return "{\"msg\":{\"cmd\":\"colorwc\",\"data\":{\"color\":{\"r\":" + clamp(r) + ",\"g\":" + clamp(g) + ",\"b\":" + clamp(b) + "},\"colorTemInKelvin\":0}}}";
    }

    static String turn(boolean on) { return "{\"msg\":{\"cmd\":\"turn\",\"data\":{\"value\":" + (on ? 1 : 0) + "}}}"; }

    static String brightness(int pct) { return "{\"msg\":{\"cmd\":\"brightness\",\"data\":{\"value\":" + Math.max(1, Math.min(100, pct)) + "}}}"; }

    private static int clamp(int v) { return Math.max(0, Math.min(255, v)); }
}
