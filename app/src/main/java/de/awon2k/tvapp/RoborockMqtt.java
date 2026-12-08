package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.GZIPInputStream;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * v40.2 – the robot's map, through the Roborock cloud. The robot sends its map (where it is, the way it went, the
 * rooms) only over the cloud's MQTT broker, not in the home network. So: one small MQTT 3.1.1 client over TLS that
 * signs in with the account's MQTT name (from the sign-in, like the Roborock app), asks "get_map_v1" and waits for
 * the answer (protocol 301, parts as 300). The map comes encrypted for a random key we send along; it is then
 * unpacked (gzip) into the robot's own map format, read by {@link RoborockMapData}. Follows python-roborock.
 * Plain Java (no Android) so it can be checked against the library on a PC.
 */
final class RoborockMqtt {
    static final int MAP_RESPONSE_PART = 300, MAP_RESPONSE = 301;
    private static final SecureRandom RND = new SecureRandom();

    private final String url, u, user, pass, duid, localKey, endpoint;
    private Socket sock;
    private DataInputStream in;
    private OutputStream out;
    private long lastUse;
    private int packetId = 1;

    /** url: rriot.r.m (ssl://host:8883); u, s, k: rriot.u/s/k; duid and localKey: the robot's. */
    RoborockMqtt(String url, String u, String s, String k, String duid, String localKey) throws Exception {
        this.url = url; this.u = u; this.duid = duid; this.localKey = localKey;
        this.user = RoborockProto.md5hex(u + ":" + k).substring(2, 10);
        this.pass = RoborockProto.md5hex(s + ":" + k).substring(16);
        byte[] md = MessageDigest.getInstance("MD5").digest(k.getBytes(StandardCharsets.UTF_8));
        this.endpoint = RoborockProto.base64(java.util.Arrays.copyOfRange(md, 8, 14));
    }

    /** The robot's current map, unpacked (its "rr" format). */
    synchronized byte[] map(int ms) throws Exception {
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (sock == null || sock.isClosed() || System.currentTimeMillis() - lastUse > 45000) connect(ms);
                byte[] m = ask(ms);
                lastUse = System.currentTimeMillis();
                return m;
            } catch (IOException e) {                                 // dropped: once more with a new connection
                close();
                if (attempt == 1 || e instanceof SocketTimeoutException) throw e;
            }
        }
        throw new IOException("Karte nicht geladen");
    }

    synchronized void close() {
        try { if (sock != null) sock.close(); } catch (IOException ignored) { }
        sock = null; in = null; out = null;
    }

    // ------------------------------------------------------------------ MQTT

    private void connect(int ms) throws Exception {
        close();
        URI uri = new URI(url);
        String host = uri.getHost();
        int port = uri.getPort() > 0 ? uri.getPort() : 8883;
        Socket raw = new Socket();
        raw.connect(new InetSocketAddress(host, port), ms);
        Socket s = raw;
        if (!"tcp".equals(uri.getScheme())) {                           // ssl:// – the real broker; tcp:// only for the PC test
            SSLSocket t = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(raw, host, port, true);
            t.startHandshake();
            if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, t.getSession())) { t.close(); throw new IOException("Zertifikat passt nicht zu " + host); }
            s = t;
        }
        s.setSoTimeout(ms);
        sock = s; in = new DataInputStream(s.getInputStream()); out = s.getOutputStream();
        String client = "tv2k-" + Long.toHexString(RND.nextLong() & 0xffffffffffL);
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        str(b, "MQTT"); b.write(4); b.write(0xC2); b.write(0); b.write(60);   // 3.1.1 · user+password+clean session · keep alive 60 s
        str(b, client); str(b, user); str(b, pass);
        send(0x10, b.toByteArray());
        int[] h = new int[1];
        byte[] ack = read(h);
        if ((h[0] & 0xF0) != 0x20 || ack.length < 2) throw new IOException("Cloud antwortet nicht");
        if (ack[1] != 0) throw new IOException(ack[1] == 4 || ack[1] == 5 ? "Cloud-Anmeldung abgelehnt" : "Cloud lehnt ab (" + ack[1] + ")");
        b = new ByteArrayOutputStream();
        int id = nextId(); b.write(id >> 8); b.write(id & 0xff);
        str(b, "rr/m/o/" + u + "/" + user + "/" + duid); b.write(0);       // what the robot sends us, QoS 0
        send(0x82, b.toByteArray());
        long until = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < until) {
            byte[] p = read(h);
            if ((h[0] & 0xF0) == 0x90) {
                if (p.length >= 3 && (p[2] & 0xff) == 0x80) throw new IOException("Cloud: Abo abgelehnt");
                return;
            }
        }
        throw new IOException("Cloud: kein Abo");
    }

    private byte[] ask(int ms) throws Exception {
        byte[] nonce = new byte[16]; RND.nextBytes(nonce);
        StringBuilder hex = new StringBuilder();
        for (byte x : nonce) hex.append(String.format("%02x", x & 0xff));
        long ts = System.currentTimeMillis() / 1000;
        RoborockProto.Msg m = new RoborockProto.Msg();
        m.seq = 100000 + RND.nextInt(899999);
        m.random = 10000 + RND.nextInt(89999);
        m.timestamp = (int) ts;
        m.protocol = RoborockProto.RPC_REQUEST;
        m.payload = RoborockProto.rpcPayload(10000 + RND.nextInt(22767), "get_map_v1", null, ts, endpoint, hex.toString());
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        str(b, "rr/m/i/" + u + "/" + user + "/" + duid);
        b.write(RoborockProto.buildRaw(m, localKey));
        send(0x30, b.toByteArray());                                      // PUBLISH, QoS 0
        // the answer: one 301 – or parts (300 … 301) with the same random and time, the first starting with our endpoint
        Map<String, TreeMap<Integer, byte[]>> parts = new HashMap<>();
        Map<String, Boolean> lastSeen = new HashMap<>();
        byte[] ep = endpoint.getBytes(StandardCharsets.US_ASCII);
        long until = System.currentTimeMillis() + ms;
        int[] h = new int[1];
        while (System.currentTimeMillis() < until) {
            byte[] p = read(h);
            int type = h[0] & 0xF0;
            if (type != 0x30) continue;                                       // only PUBLISH from the broker matters
            int qos = (h[0] >> 1) & 3, tl = ((p[0] & 0xff) << 8) | (p[1] & 0xff), off = 2 + tl;
            if (qos > 0) { int pid = ((p[off] & 0xff) << 8) | (p[off + 1] & 0xff); off += 2; send(0x40, new byte[] { (byte) (pid >> 8), (byte) pid }); }
            RoborockProto.Msg r = RoborockProto.parseRaw(java.util.Arrays.copyOfRange(p, off, p.length), localKey);
            if (r == null || r.payload == null || (r.protocol != MAP_RESPONSE && r.protocol != MAP_RESPONSE_PART)) continue;
            String key = r.random + "/" + r.timestamp;
            TreeMap<Integer, byte[]> got = parts.get(key);
            if (got == null) { got = new TreeMap<>(); parts.put(key, got); }
            got.put(r.seq, r.payload);
            if (r.protocol == MAP_RESPONSE) lastSeen.put(key, true);
            if (!Boolean.TRUE.equals(lastSeen.get(key))) continue;
            if (got.lastKey() - got.firstKey() + 1 != got.size()) continue;   // a part is still missing
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            for (byte[] x : got.values()) all.write(x);
            byte[] blob = all.toByteArray();
            if (!startsWith(blob, ep)) continue;      // the first part is still missing – or it is for someone else (the Roborock app)
            return unpack(blob, nonce);
        }
        throw new SocketTimeoutException("Keine Karte vom Roboter");
    }

    /** 24 bytes head (endpoint, request id), then AES-CBC with our random key (iv 0), then gzip. */
    static byte[] unpack(byte[] blob, byte[] nonce) throws Exception {
        if (blob.length < 25) throw new IOException("Karte leer");
        Cipher c = Cipher.getInstance("AES/CBC/PKCS5Padding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(nonce, "AES"), new IvParameterSpec(new byte[16]));
        byte[] gz = c.doFinal(blob, 24, blob.length - 24);
        try (InputStream z = new GZIPInputStream(new java.io.ByteArrayInputStream(gz))) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = z.read(buf)) > 0; ) o.write(buf, 0, n);
            return o.toByteArray();
        }
    }

    private static boolean startsWith(byte[] a, byte[] p) {
        if (a.length < p.length) return false;
        for (int i = 0; i < p.length; i++) if (a[i] != p[i]) return false;
        return true;
    }

    private int nextId() { packetId = packetId % 65535 + 1; return packetId; }

    private static void str(ByteArrayOutputStream b, String s) {
        byte[] d = s.getBytes(StandardCharsets.UTF_8);
        b.write(d.length >> 8); b.write(d.length & 0xff); b.write(d, 0, d.length);
    }

    private void send(int head, byte[] body) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(head);
        int n = body.length;
        do { int d = n % 128; n /= 128; if (n > 0) d |= 0x80; b.write(d); } while (n > 0);
        b.write(body, 0, body.length);
        out.write(b.toByteArray());
        out.flush();
    }

    /** One packet: h[0] = its first byte; returns the rest. PINGs from us are not needed – a call every few seconds. */
    private byte[] read(int[] h) throws IOException {
        h[0] = in.readUnsignedByte();
        int len = 0, mul = 1, d;
        do { d = in.readUnsignedByte(); len += (d & 127) * mul; mul *= 128; if (mul > 128 * 128 * 128 * 128) throw new IOException("MQTT kaputt"); } while ((d & 128) != 0);
        if (len > 4 << 20) throw new IOException("MQTT zu groß");
        byte[] p = new byte[len];
        in.readFully(p);
        return p;
    }
}
