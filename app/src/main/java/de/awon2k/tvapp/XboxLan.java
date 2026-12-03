package de.awon2k.tvapp;

import java.io.ByteArrayInputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * The Xbox on the home network, without any account: it answers a "who is there?" on UDP port 5050 with its name
 * and a certificate whose name is its Live ID; with that ID a "power on" packet wakes it from sleep. This is the
 * console's local SmartGlass discovery (as documented by the OpenXbox project). Pure Java – tested on a desktop JVM.
 */
final class XboxLan {
    private XboxLan() { }

    static final int PORT = 5050;
    private static final Pattern IPV4 = Pattern.compile("^(10|172|192|127)\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$");
    private static final Pattern LIVE_ID = Pattern.compile("^[A-Za-z0-9]{8,32}$");
    static int port = PORT;                              // tests use another port

    /** "Who is there?": header (type 0xDD00, payload length, version 0), flags 0, client type 8 (Android), versions 0–2. */
    static byte[] discoveryRequest() {
        ByteBuffer b = ByteBuffer.allocate(16);
        b.putShort((short) 0xDD00).putShort((short) 10).putShort((short) 0);
        b.putInt(0).putShort((short) 8).putShort((short) 0).putShort((short) 2);
        return b.array();
    }

    /** "Wake up": type 0xDD02 with the Live ID as a length-prefixed, zero-terminated string. */
    static byte[] powerOn(String liveId) {
        byte[] id = liveId.getBytes(StandardCharsets.UTF_8);
        ByteBuffer b = ByteBuffer.allocate(6 + 2 + id.length + 1);
        b.putShort((short) 0xDD02).putShort((short) (2 + id.length + 1)).putShort((short) 0);
        b.putShort((short) id.length).put(id).put((byte) 0);
        return b.array();
    }

    /** Asks on the network (and at the last known address) for {@code ms}; JSON list of {ip, name, liveid}. */
    static String discover(String knownIp, int ms) throws Exception {
        Map<String, String> found = new LinkedHashMap<>();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            s.setSoTimeout(250);
            byte[] req = discoveryRequest();
            long end = System.currentTimeMillis() + Math.max(300, Math.min(ms, 5000)), nextSend = 0;
            byte[] buf = new byte[4096];
            while (System.currentTimeMillis() < end) {
                if (System.currentTimeMillis() >= nextSend) {                  // ask three times: UDP can get lost
                    for (String to : targets(knownIp)) {
                        try { s.send(new DatagramPacket(req, req.length, InetAddress.getByName(to), port)); } catch (Exception ignored) { }
                    }
                    nextSend = System.currentTimeMillis() + Math.max(100, ms / 3);
                }
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { continue; }
                String ip = p.getAddress().getHostAddress();
                if (found.containsKey(ip)) continue;
                String json = parse(buf, p.getLength(), ip);
                if (json != null) found.put(ip, json);
            }
        }
        return "[" + String.join(",", found.values()) + "]";
    }

    private static String[] targets(String knownIp) {
        if (knownIp != null && IPV4.matcher(knownIp).matches()) {
            String subnet = knownIp.substring(0, knownIp.lastIndexOf('.')) + ".255";
            return knownIp.startsWith("127.") ? new String[]{knownIp} : new String[]{knownIp, subnet, "255.255.255.255"};
        }
        return new String[]{"255.255.255.255"};
    }

    /** Discovery answer (0xDD01): flags, device type, name, uuid, last error, certificate. */
    static String parse(byte[] data, int len, String ip) {
        try {
            ByteBuffer b = ByteBuffer.wrap(data, 0, len);
            if ((b.getShort() & 0xffff) != 0xDD01) return null;
            b.getShort(); b.getShort();                                        // payload length, version
            b.getInt();                                                         // flags
            int type = b.getShort() & 0xffff;
            String name = sgString(b), uuid = sgString(b);
            b.getInt();                                                         // last error
            byte[] cert = new byte[b.getShort() & 0xffff];
            b.get(cert);
            String liveId = "";
            try {
                X509Certificate x = (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(cert));
                String dn = x.getSubjectX500Principal().getName();
                int i = dn.indexOf("CN=");
                if (i >= 0) liveId = dn.substring(i + 3).split(",")[0];
            } catch (Exception ignored) { }
            return "{\"ip\":" + VidaaClient.q(ip) + ",\"name\":" + VidaaClient.q(name) + ",\"uuid\":" + VidaaClient.q(uuid) +
                    ",\"liveid\":" + VidaaClient.q(liveId) + ",\"type\":" + type + "}";
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String sgString(ByteBuffer b) {
        int n = b.getShort() & 0xffff;
        byte[] s = new byte[n];
        b.get(s);
        b.get();                                                                // terminating zero
        return new String(s, StandardCharsets.UTF_8);
    }

    /** Sends the power-on packet a few times (to the console and to the whole network). */
    static void wake(String ip, String liveId) throws Exception {
        if (liveId == null || !LIVE_ID.matcher(liveId).matches()) throw new IllegalArgumentException("Xbox-ID fehlt");
        byte[] p = powerOn(liveId);
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            for (int round = 0; round < 5; round++) {
                for (String to : targets(ip)) {
                    try { s.send(new DatagramPacket(p, p.length, InetAddress.getByName(to), port)); } catch (Exception ignored) { }
                }
                Thread.sleep(120);
            }
        }
    }
}
