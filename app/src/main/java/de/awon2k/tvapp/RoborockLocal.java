package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.List;

/**
 * One robot in the home network, over TCP 58867: says hello once, then sends calls ("get_status", "app_start" …)
 * and waits for the answer with the same id. One call at a time; the connection is kept and rebuilt when it
 * breaks. Plain Java (no Android), returns the raw JSON text of the "result".
 */
final class RoborockLocal {
    static final int PORT = 58867;
    private static final SecureRandom RND = new SecureRandom();

    private final String host, localKey;
    private Socket sock;
    private InputStream in;
    private OutputStream out;
    private final ByteArrayOutputStream buf = new ByteArrayOutputStream();

    RoborockLocal(String host, String localKey) {
        this.host = host;
        this.localKey = localKey;
    }

    String host() { return host; }

    /** Is something answering the Roborock hello on this address (with this key)? */
    static boolean answers(String host, String localKey, int ms) {
        RoborockLocal r = new RoborockLocal(host, localKey);
        try { r.connect(ms); return true; } catch (Exception e) { return false; } finally { r.close(); }
    }

    /** v37.16: the hello with its CRC32 (as python-roborock sends it) first; the old one without as a fallback. */
    private static volatile boolean helloCrc = true;

    private void connect(int ms) throws Exception {
        try { connect(ms, helloCrc); }
        catch (Exception first) {
            try { connect(ms, !helloCrc); helloCrc = !helloCrc; }
            catch (Exception second) { throw first; }
        }
    }

    private void connect(int ms, boolean crc) throws Exception {
        close();
        Socket s = new Socket();
        s.connect(new InetSocketAddress(host, PORT), ms);
        s.setSoTimeout(ms);
        s.setTcpNoDelay(true);
        sock = s; in = s.getInputStream(); out = s.getOutputStream(); buf.reset();
        RoborockProto.Msg hello = new RoborockProto.Msg();
        hello.seq = 1;
        hello.random = 10000 + RND.nextInt(22767);
        hello.timestamp = (int) (System.currentTimeMillis() / 1000);
        hello.protocol = RoborockProto.HELLO_REQUEST;
        hello.crc = crc;
        out.write(RoborockProto.build(hello, localKey));
        out.flush();
        long until = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < until) {
            for (RoborockProto.Msg m : read()) if (m.protocol == RoborockProto.HELLO_RESPONSE) return;
        }
        throw new IOException("Roboter antwortet nicht");
    }

    private List<RoborockProto.Msg> read() throws Exception {
        byte[] chunk = new byte[4096];
        int n = in.read(chunk);
        if (n < 0) throw new IOException("Verbindung zu");
        buf.write(chunk, 0, n);
        return RoborockProto.parse(buf, localKey);
    }

    /** One call; returns the JSON text of its result (e.g. "[{...}]" or "[\"ok\"]"). */
    synchronized String call(String method, String paramsJson, int ms) throws Exception {
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (sock == null || sock.isClosed()) connect(ms);
                return send(method, paramsJson, ms);
            } catch (IOException e) {                                // connection dropped: once more with a new one
                close();
                if (attempt == 1) throw e;
            }
        }
        throw new IOException("Roboter nicht erreichbar");
    }

    private String send(String method, String paramsJson, int ms) throws Exception {
        long ts = System.currentTimeMillis() / 1000;
        int id = 10000 + RND.nextInt(22767);
        RoborockProto.Msg m = new RoborockProto.Msg();
        m.seq = 100000 + RND.nextInt(899999);
        m.random = 10000 + RND.nextInt(89999);
        m.timestamp = (int) ts;
        m.protocol = RoborockProto.GENERAL_REQUEST;
        m.payload = RoborockProto.rpcPayload(id, method, paramsJson, ts);
        out.write(RoborockProto.build(m, localKey));
        out.flush();
        long until = System.currentTimeMillis() + ms;
        String want = "\"id\":" + id;
        while (System.currentTimeMillis() < until) {
            for (RoborockProto.Msg r : read()) {
                if (r.payload == null || r.payload.length == 0) continue;
                String dps = dataPoint(new String(r.payload, StandardCharsets.UTF_8));
                if (dps != null && dps.replace(" ", "").contains(want)) return dps;
            }
        }
        throw new IOException("Keine Antwort auf " + method);
    }

    /** The inner JSON text of data point "102" (the answer) in a message payload, or null. */
    static String dataPoint(String payload) {
        int k = payload.indexOf("\"102\"");
        if (k < 0) return null;
        int q = payload.indexOf('"', payload.indexOf(':', k) + 1);
        if (q < 0) return null;
        StringBuilder b = new StringBuilder();
        for (int i = q + 1; i < payload.length(); i++) {                    // read the JSON string with its escapes
            char c = payload.charAt(i);
            if (c == '\\' && i + 1 < payload.length()) {
                char e = payload.charAt(++i);
                if (e == 'u' && i + 4 < payload.length()) { b.append((char) Integer.parseInt(payload.substring(i + 1, i + 5), 16)); i += 4; }
                else if (e == 'n') b.append('\n'); else if (e == 't') b.append('\t'); else b.append(e);
            } else if (c == '"') return b.toString();
            else b.append(c);
        }
        return null;
    }

    synchronized void close() {
        try { if (sock != null) sock.close(); } catch (IOException ignored) { }
        sock = null; in = null; out = null;
    }
}
