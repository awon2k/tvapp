package de.awon2k.tvapp;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.Enumeration;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * The way Hisense's own phone app talks to a VIDAA TV: MQTT 3.1.1 over TLS on port 36669, with the app's client
 * certificate and a login made from the clock. Protocol and login scheme as documented by the pyvidaa project
 * (MIT licence, github.com/warrenrees/myhisense-tv). Pure Java, so it is tested on a desktop JVM.
 *
 * The client certificate is not part of TV2K: it is read once from the VIDAA app file the user picks on the phone
 * and kept in the app's private storage.
 */
final class VidaaMqtt {
    private VidaaMqtt() { }

    static final int PORT = 36669;
    private static final String PATTERN = "38D65DC30F45109A369A86FCE866A85B";
    private static final String SUFFIX_MODERN = "h!i@s#$v%i^d&a*a";
    private static final String SUFFIX_LEGACY = "h*i&s%e!r^v0i1c9";
    private static final long TIME_XOR = 0x569814772b03a968L;
    /** Password of the keystore inside the VIDAA app (public knowledge, see above). */
    static final char[] P12_PASSWORD = "186e990688070325a1c4b0ce275d2388".toCharArray();

    /** Login variants by firmware age (newest first). */
    enum Auth { MODERN, MIDDLE, LEGACY, STATIC }

    static String md5(String s) {
        try {
            byte[] d = MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format(Locale.ROOT, "%02X", x & 0xff));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    /** {clientId, username, password} for a login at time {@code ts} (seconds). */
    static String[] credentials(String uuid, long ts, Auth auth) {
        if (auth == Auth.STATIC) return new String[]{"tv2k_" + uuid.replace(":", "").toLowerCase(Locale.ROOT), "hisenseservice", "multimqttservice"};
        String race = md5(PATTERN + "$" + uuid).substring(0, 6);
        String clientId = uuid + "$his$" + race + "_vidaacommon_001";
        String user = auth == Auth.LEGACY ? "his$" + ts : "his$" + (ts ^ TIME_XOR);
        int sum = 0;
        for (char c : Long.toString(ts).toCharArray()) sum += c - '0';
        String value = md5("his" + (sum % 10) + (auth == Auth.MODERN ? SUFFIX_MODERN : SUFFIX_LEGACY)).substring(0, 6);
        return new String[]{clientId, user, md5(ts + "$" + value)};
    }

    // ------------------------------------------------------------------ client certificate

    /** A keystore that opens with the app password and holds a private key. */
    static KeyStore keyStore(byte[] p12) {
        try {
            KeyStore ks = KeyStore.getInstance("PKCS12");
            ks.load(new ByteArrayInputStream(p12), P12_PASSWORD);
            for (Enumeration<String> e = ks.aliases(); e.hasMoreElements(); ) if (ks.isKeyEntry(e.nextElement())) return ks;
        } catch (Exception ignored) { }
        return null;
    }

    /** Name of the certificate holder ("VidaaAppAndroidV01"), for the phone page. */
    static String holder(byte[] p12) {
        try {
            KeyStore ks = keyStore(p12);
            if (ks == null) return "";
            for (Enumeration<String> e = ks.aliases(); e.hasMoreElements(); ) {
                String a = e.nextElement();
                if (ks.getCertificate(a) instanceof X509Certificate) {
                    String dn = ((X509Certificate) ks.getCertificate(a)).getSubjectX500Principal().getName();
                    int i = dn.indexOf("CN=");
                    return i < 0 ? dn : dn.substring(i + 3).split(",")[0];
                }
            }
        } catch (Exception ignored) { }
        return "";
    }

    /**
     * Finds the client keystore in what the user picked: the VIDAA app as .apk, a bundle of APKs (.apkm, .xapk,
     * .zip – searched inside, APK within APK) or the .p12 itself. Streams through, nothing is stored.
     */
    static byte[] findClientP12(InputStream in) throws IOException {
        byte[] head = new byte[4];
        int n = 0;
        while (n < 4) { int r = in.read(head, n, 4 - n); if (r < 0) break; n += r; }
        if (n < 4) return null;
        InputStream all = new SequenceInput(head, n, in);
        if (head[0] == 'P' && head[1] == 'K') return scanZip(new ZipInputStream(all), 0);
        byte[] raw = readAll(all, 256 * 1024);
        return raw != null && keyStore(raw) != null ? raw : null;
    }

    private static byte[] scanZip(ZipInputStream z, int depth) throws IOException {
        ZipEntry e;
        while ((e = z.getNextEntry()) != null) {
            String name = e.getName().toLowerCase(Locale.ROOT);
            if (e.isDirectory()) continue;
            if (name.endsWith(".p12") || name.endsWith(".pfx")) {
                byte[] b = readAll(z, 256 * 1024);
                if (b != null && keyStore(b) != null) return b;
            } else if (depth < 2 && (name.endsWith(".apk") || name.endsWith(".zip"))) {
                byte[] found = scanZip(new ZipInputStream(new NoClose(z)), depth + 1);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[16 * 1024];
        int r;
        while ((r = in.read(buf)) > 0) { b.write(buf, 0, r); if (b.size() > max) return null; }
        return b.toByteArray();
    }

    /** TLS with the app's client certificate. The TV's own certificate is self-signed (CN=RemoteCA) and only ever
     *  reached on a literal private address, so it is not checked – same as Hisense's app. */
    static SSLSocketFactory tls(byte[] p12) throws Exception {
        KeyStore ks = keyStore(p12);
        if (ks == null) throw new IOException("Zertifikat unlesbar");
        KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        kmf.init(ks, P12_PASSWORD);
        TrustManager[] any = {new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] c, String a) { }
            @Override public void checkServerTrusted(X509Certificate[] c, String a) { }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        }};
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(kmf.getKeyManagers(), any, null);
        return ctx.getSocketFactory();
    }

    // ------------------------------------------------------------------ MQTT 3.1.1 (QoS 0)

    /** The TV said no (CONNACK return code: 4 bad login, 5 not authorised). */
    static final class Refused extends IOException {
        final int code;
        Refused(int code) { super("CONNACK " + code); this.code = code; }
    }

    interface Handler {
        void message(String topic, String payload);
        void closed(String why);
    }

    static final class Conn {
        private final SSLSocket sock;
        private final InputStream in;
        private final OutputStream out;
        private final Handler handler;
        private volatile boolean open = true;
        private int packetId = 1;

        private Conn(SSLSocket s, Handler h) throws IOException {
            sock = s; handler = h;
            in = new java.io.BufferedInputStream(s.getInputStream());
            out = s.getOutputStream();
        }

        static Conn open(SSLSocketFactory f, String host, int port, String clientId, String user, String pass, Handler h) throws IOException {
            SSLSocket s = (SSLSocket) f.createSocket();
            try {
                s.connect(new InetSocketAddress(host, port), 4000);
                s.setSoTimeout(8000);
                s.startHandshake();
                Conn c = new Conn(s, h);
                ByteArrayOutputStream v = new ByteArrayOutputStream();
                str(v, "MQTT");
                v.write(4);                                   // 3.1.1
                v.write(0x80 | 0x40 | 0x02);                  // user, password, clean session
                v.write(0); v.write(30);                      // keep-alive 30 s
                str(v, clientId); str(v, user); str(v, pass);
                c.packet(0x10, v.toByteArray());
                int type = c.in.read();
                int len = c.length();
                byte[] ack = new byte[len];
                c.fully(ack);
                if (type != 0x20 || len < 2) throw new IOException("Keine MQTT-Antwort");
                if (ack[1] != 0) throw new Refused(ack[1]);
                s.setSoTimeout(75000);                        // pings every 20 s keep it talking
                c.start();
                return c;
            } catch (IOException e) {
                try { s.close(); } catch (IOException ignored) { }
                throw e;
            }
        }

        boolean isOpen() { return open; }

        synchronized void publish(String topic, String payload) throws IOException {
            ByteArrayOutputStream v = new ByteArrayOutputStream();
            str(v, topic);
            v.write(payload.getBytes(StandardCharsets.UTF_8));
            packet(0x30, v.toByteArray());
        }

        synchronized void subscribe(String... topics) throws IOException {
            ByteArrayOutputStream v = new ByteArrayOutputStream();
            int id = packetId++ & 0xffff;
            v.write(id >> 8); v.write(id & 0xff);
            for (String t : topics) { str(v, t); v.write(0); }
            packet(0x82, v.toByteArray());
        }

        void close() {
            if (!open) return;
            open = false;
            try { synchronized (this) { out.write(new byte[]{(byte) 0xE0, 0}); out.flush(); } } catch (IOException ignored) { }
            try { sock.close(); } catch (IOException ignored) { }
        }

        private void start() {
            Thread reader = new Thread(() -> {
                String why = "getrennt";
                try {
                    while (open) {
                        int type = in.read();
                        if (type < 0) { why = "Fernseher hat getrennt"; break; }
                        byte[] body = new byte[length()];
                        fully(body);
                        if ((type & 0xF0) == 0x30) {
                            int qos = (type >> 1) & 3;
                            int tl = ((body[0] & 0xff) << 8) | (body[1] & 0xff);
                            String topic = new String(body, 2, tl, StandardCharsets.UTF_8);
                            int p = 2 + tl;
                            if (qos > 0) {
                                int id = ((body[p] & 0xff) << 8) | (body[p + 1] & 0xff);
                                p += 2;
                                if (qos == 1) synchronized (this) { out.write(new byte[]{0x40, 2, (byte) (id >> 8), (byte) id}); out.flush(); }
                            }
                            try { handler.message(topic, new String(body, p, body.length - p, StandardCharsets.UTF_8)); } catch (RuntimeException ignored) { }
                        }
                    }
                } catch (IOException e) {
                    why = e.getMessage() == null ? e.toString() : e.getMessage();
                }
                boolean was = open;
                close();
                if (was) handler.closed(why);
            }, "vidaa-read");
            reader.setDaemon(true);
            reader.start();
            Thread pinger = new Thread(() -> {
                while (open) {
                    try { Thread.sleep(20000); } catch (InterruptedException e) { return; }
                    try { synchronized (this) { out.write(new byte[]{(byte) 0xC0, 0}); out.flush(); } } catch (IOException e) { close(); handler.closed("Ping fehlgeschlagen"); return; }
                }
            }, "vidaa-ping");
            pinger.setDaemon(true);
            pinger.start();
        }

        private void packet(int type, byte[] body) throws IOException {
            ByteArrayOutputStream p = new ByteArrayOutputStream();
            p.write(type);
            int len = body.length;
            do { int d = len % 128; len /= 128; if (len > 0) d |= 0x80; p.write(d); } while (len > 0);
            p.write(body);
            out.write(p.toByteArray());
            out.flush();
        }

        private int length() throws IOException {
            int mult = 1, value = 0, d;
            do {
                d = in.read();
                if (d < 0) throw new IOException("closed");
                value += (d & 127) * mult;
                mult *= 128;
                if (mult > 128 * 128 * 128 * 128) throw new IOException("bad length");
            } while ((d & 128) != 0);
            if (value > 4 * 1024 * 1024) throw new IOException("too big");
            return value;
        }

        private void fully(byte[] b) throws IOException {
            int off = 0;
            while (off < b.length) { int r = in.read(b, off, b.length - off); if (r < 0) throw new IOException("closed"); off += r; }
        }
    }

    private static void str(ByteArrayOutputStream o, String s) {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        o.write(b.length >> 8); o.write(b.length & 0xff);
        o.write(b, 0, b.length);
    }

    /** The first bytes already read, then the rest of the stream. */
    private static final class SequenceInput extends InputStream {
        private final byte[] head; private final int n; private int pos; private final InputStream rest;
        SequenceInput(byte[] head, int n, InputStream rest) { this.head = head; this.n = n; this.rest = rest; }
        @Override public int read() throws IOException { return pos < n ? head[pos++] & 0xff : rest.read(); }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (pos < n) { int k = Math.min(len, n - pos); System.arraycopy(head, pos, b, off, k); pos += k; return k; }
            return rest.read(b, off, len);
        }
    }

    /** An inner zip read through the outer one without closing it. */
    private static final class NoClose extends FilterInputStream {
        NoClose(InputStream in) { super(in); }
        @Override public void close() { }
    }
}
