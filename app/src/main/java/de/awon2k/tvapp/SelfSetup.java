package de.awon2k.tvapp;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;

import javax.crypto.Cipher;

/**
 * "Einrichtung ohne Computer": Zuhause on one Fire TV talks to the debugging port (ADB, port 5555) of the
 * other Fire TV in the flat and runs the few commands that otherwise need a computer. (Since Fire OS 8.1
 * Amazon refuses ADB connections a Fire TV makes to itself, so each TV sets up the other one.)
 *  - switch on the accessibility service (Home button → Zuhause, phone remote in all apps, sleep timer),
 *  - allow the media listener ("Läuft gerade"),
 *  - allow installing updates.
 * The TV asks once whether to allow this connection ("USB-Debugging zulassen?"); nothing happens without that.
 * Afterwards ADB debugging is switched off again, so no other device in the Wi-Fi can use it.
 *
 * A minimal ADB client: connect, authenticate with our own RSA key, open "shell:" streams.
 */
final class SelfSetup {

    interface Progress { void step(String text); }

    private static final int CNXN = 0x4e584e43, AUTH = 0x48545541, OPEN = 0x4e45504f, OKAY = 0x59414b4f, CLSE = 0x45534c43, WRTE = 0x45545257;
    private static final int VERSION = 0x01000000, MAX_DATA = 256 * 1024;
    private static final int AUTH_TOKEN = 1, AUTH_SIGNATURE = 2, AUTH_RSAPUBLICKEY = 3;
    private static final String PREF_PRIV = "adb_key_private", PREF_PUB = "adb_key_public";

    private final Context ctx;
    private final String host;
    private Socket socket;
    private InputStream in;
    private OutputStream out;
    private int nextLocalId = 1;

    SelfSetup(Context ctx, String host) { this.ctx = ctx.getApplicationContext(); this.host = host; }

    /** Private IPv4 address of this device in the home network, or "". */
    static String ownIp() {
        try {
            for (java.net.NetworkInterface ni : java.util.Collections.list(java.net.NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (java.net.InetAddress a : java.util.Collections.list(ni.getInetAddresses())) {
                    if (a instanceof java.net.Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    static boolean isLan(String ip) {
        return ip != null && ip.matches("^(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}(\\.\\d{1,3})?$");
    }

    /**
     * Fire TVs (and other devices) in the home network with the debugging port open, as JSON:
     * [{"ip": "192.168.1.107", "zuhause": true}] – zuhause: Zuhause's phone page answers there too.
     */
    static String scan() throws Exception {
        String me = ownIp();
        if (me.isEmpty()) throw new IOException("Kein WLAN");
        final String base = me.substring(0, me.lastIndexOf('.') + 1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(48);
        java.util.List<java.util.concurrent.Future<String>> jobs = new java.util.ArrayList<>();
        for (int i = 1; i < 255; i++) {
            final String ip = base + i;
            if (ip.equals(me)) continue;
            jobs.add(pool.submit(() -> {
                if (!open(ip, 5555, 350)) return null;
                return "{\"ip\":\"" + ip + "\",\"zuhause\":" + open(ip, 8770, 350) + "}";
            }));
        }
        StringBuilder b = new StringBuilder("[");
        for (java.util.concurrent.Future<String> f : jobs) {
            String r = f.get();
            if (r == null) continue;
            if (b.length() > 1) b.append(',');
            b.append(r);
        }
        pool.shutdown();
        return b.append(']').toString();
    }

    private static boolean open(String ip, int port, int ms) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip, port), ms);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** Runs the whole setup. Returns a short German report; throws with a message the TV can show. */
    String run(boolean adbOffAfterwards, Progress p) throws Exception {
        p.step("Verbinde mit " + host + " …");
        IOException last = null;
        for (int attempt = 1; attempt <= 4; attempt++) {     // adbd sometimes drops the first connection (e.g. right after "Zulassen")
            try {
                connect(p);
                last = null;
                break;
            } catch (IOException e) {
                last = e;
                close();
                if (e instanceof Refused) throw e;
                log("Versuch " + attempt + ": " + e.getMessage());
                p.step("Neuer Versuch (" + (attempt + 1) + "/4) …");
                Thread.sleep(1500L * attempt);
            }
        }
        if (last != null) throw new IOException("Verbinden mit " + host + ": " + last.getMessage() + "\n" + trace());
        String pkg = ctx.getPackageName();
        p.step("Ist Zuhause dort installiert? …");
        if (!cmd("pm path " + pkg).contains("package:")) {
            close();
            throw new IOException("Zuhause ist auf diesem Fire TV noch nicht installiert – erst dort installieren (Downloader), dann noch einmal.");
        }
        String service = new ComponentName(ctx, HomeOverrideService.class).flattenToString();
        String listener = new ComponentName(ctx, MediaListener.class).flattenToString();
        StringBuilder report = new StringBuilder();

        p.step("Bedienungshilfe einschalten …");
        String current = cmd("settings get secure enabled_accessibility_services").trim();
        if (!current.contains(service)) {
            String value = current.isEmpty() || "null".equals(current) ? service : current + ":" + service;
            cmd("settings put secure enabled_accessibility_services " + quote(value));
        }
        cmd("settings put secure accessibility_enabled 1");
        report.append("Home-Taste, Fernbedienung, Sleep-Timer: an\n");

        p.step("„Läuft gerade“ erlauben …");
        cmd("cmd notification allow_listener " + listener);
        report.append("Läuft gerade: an\n");

        p.step("Updates erlauben …");
        cmd("appops set " + pkg + " REQUEST_INSTALL_PACKAGES allow");
        report.append("Updates ohne Nachfrage: an\n");

        if (adbOffAfterwards) {
            p.step("ADB-Debugging dort wieder ausschalten …");
            try { shell("settings put global adb_enabled 0"); } catch (Exception ignored) { /* connection ends with it */ }
            report.append("ADB-Debugging: wieder aus\n");
        }
        close();
        return report.toString().trim();
    }

    /** Exceptions say which command failed, with the last protocol steps, so a photo of the TV helps. */
    private String cmd(String command) throws IOException {
        try {
            return shell(command);
        } catch (IOException e) {
            throw new IOException("Befehl „" + command.split(" ")[0] + " " + command.split(" ")[1] + "“: " + e.getMessage() + "\n" + trace());
        }
    }

    static final class Refused extends IOException { Refused(String m) { super(m); } }

    private final java.util.ArrayDeque<String> trace = new java.util.ArrayDeque<>();
    private void log(String line) { if (trace.size() >= 14) trace.removeFirst(); trace.addLast(line); }
    private String trace() { return "Ablauf: " + android.text.TextUtils.join(" · ", trace); }
    private static String name(int cmd) {
        switch (cmd) { case CNXN: return "CNXN"; case AUTH: return "AUTH"; case OPEN: return "OPEN"; case OKAY: return "OKAY"; case CLSE: return "CLSE"; case WRTE: return "WRTE"; default: return Integer.toHexString(cmd); }
    }

    // ------------------------------------------------------------------ connection

    private void connect(Progress p) throws Exception {
        socket = new Socket();
        socket.setTcpNoDelay(true);
        try {
            socket.connect(new InetSocketAddress(host, 5555), 4000);
        } catch (IOException e) {
            throw new Refused("Der Fire TV " + host + " antwortet nicht. Dort: Einstellungen → Mein Fire TV → Entwickleroptionen → ADB-Debugging an.");
        }
        socket.setSoTimeout(180_000);                      // time to walk over and choose "Zulassen" on that TV
        in = socket.getInputStream();
        out = socket.getOutputStream();
        send(CNXN, VERSION, MAX_DATA, "host::features=shell_v2,cmd\0".getBytes(StandardCharsets.UTF_8));
        KeyPair keys = keys();
        boolean signed = false;
        while (true) {
            Msg m;
            try {
                m = read();
            } catch (SocketTimeoutException e) {
                throw new Refused("Keine Antwort – am anderen Fernseher „Zulassen“ wählen und es noch einmal versuchen.");
            } catch (IOException e) {
                throw new IOException((signed ? "Verbindung beendet (dort „Zulassen“ gewählt?)" : "Verbindung beendet") + " – " + e.getMessage());
            }
            if (m.cmd == CNXN) return;
            if (m.cmd != AUTH || m.arg0 != AUTH_TOKEN) continue;
            if (!signed) {
                send(AUTH, AUTH_SIGNATURE, 0, sign(keys.getPrivate(), m.data));
                signed = true;
            } else {
                p.step("Jetzt am anderen Fernseher (" + host + ") „Immer zulassen“ ankreuzen und OK – du hast 3 Minuten");
                send(AUTH, AUTH_RSAPUBLICKEY, 0, publicKey((RSAPublicKey) keys.getPublic()));
            }
        }
    }

    private void close() {
        try { if (socket != null) socket.close(); } catch (IOException ignored) { }
    }

    /** Runs one shell command and returns what it printed. */
    private String shell(String command) throws IOException {
        int local = nextLocalId++;
        send(OPEN, local, 0, ("shell:" + command + "\0").getBytes(StandardCharsets.UTF_8));
        ByteArrayOutputStream result = new ByteArrayOutputStream();
        int remote = 0;
        while (true) {
            Msg m = read();
            if (m.arg1 != local) continue;
            if (m.cmd == OKAY) { remote = m.arg0; continue; }
            if (m.cmd == WRTE) {
                result.write(m.data);
                send(OKAY, local, m.arg0, new byte[0]);
                continue;
            }
            if (m.cmd == CLSE) {
                if (remote != 0) send(CLSE, local, m.arg0, new byte[0]);
                break;
            }
        }
        return result.toString("UTF-8");
    }

    private static String quote(String v) { return "'" + v.replace("'", "") + "'"; }

    // ------------------------------------------------------------------ messages

    private static final class Msg { int cmd, arg0, arg1; byte[] data; }

    private void send(int cmd, int arg0, int arg1, byte[] data) throws IOException {
        int sum = 0;
        for (byte b : data) sum += b & 0xff;
        ByteBuffer h = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN);
        h.putInt(cmd).putInt(arg0).putInt(arg1).putInt(data.length).putInt(sum).putInt(~cmd);
        log("→" + name(cmd) + (cmd == AUTH ? arg0 : ""));
        out.write(h.array());
        out.write(data);
        out.flush();
    }

    private Msg read() throws IOException {
        DataInputStream d = new DataInputStream(in);
        byte[] head = new byte[24];
        d.readFully(head);
        ByteBuffer h = ByteBuffer.wrap(head).order(ByteOrder.LITTLE_ENDIAN);
        Msg m = new Msg();
        m.cmd = h.getInt(); m.arg0 = h.getInt(); m.arg1 = h.getInt();
        int len = h.getInt();
        if (len < 0 || len > MAX_DATA) throw new IOException("ADB: ungültige Antwort");
        m.data = new byte[len];
        d.readFully(m.data);
        log("←" + name(m.cmd) + (m.cmd == AUTH ? m.arg0 : m.cmd == CNXN ? " " + Integer.toHexString(m.arg0) : ""));
        return m;
    }

    // ------------------------------------------------------------------ key (made once, kept in the app's private storage)

    private KeyPair keys() throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
        String priv = p.getString(PREF_PRIV, null), pub = p.getString(PREF_PUB, null);
        KeyFactory kf = KeyFactory.getInstance("RSA");
        if (priv != null && pub != null) {
            return new KeyPair(kf.generatePublic(new X509EncodedKeySpec(Base64.decode(pub, Base64.NO_WRAP))),
                    kf.generatePrivate(new PKCS8EncodedKeySpec(Base64.decode(priv, Base64.NO_WRAP))));
        }
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        KeyPair k = g.generateKeyPair();
        p.edit().putString(PREF_PRIV, Base64.encodeToString(k.getPrivate().getEncoded(), Base64.NO_WRAP))
                .putString(PREF_PUB, Base64.encodeToString(k.getPublic().getEncoded(), Base64.NO_WRAP)).apply();
        return k;
    }

    /** PKCS#1 v1.5 signature of the 20-byte token as if it were a SHA-1 digest (what adbd checks). */
    private static byte[] sign(PrivateKey key, byte[] token) throws Exception {
        byte[] prefix = { 0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14 };
        byte[] block = new byte[256];
        block[0] = 0; block[1] = 1;
        int ff = 256 - 3 - prefix.length - token.length;
        for (int i = 0; i < ff; i++) block[2 + i] = (byte) 0xff;
        block[2 + ff] = 0;
        System.arraycopy(prefix, 0, block, 3 + ff, prefix.length);
        System.arraycopy(token, 0, block, 3 + ff + prefix.length, token.length);
        Cipher c = Cipher.getInstance("RSA/ECB/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key);
        return c.doFinal(block);
    }

    /** The public key in adbd's own format (mincrypt RSAPublicKey, little-endian), base64, plus a name. */
    private static byte[] publicKey(RSAPublicKey key) {
        final int words = 64;
        BigInteger r32 = BigInteger.ONE.shiftLeft(32), n = key.getModulus();
        BigInteger n0inv = r32.subtract(n.mod(r32).modInverse(r32));
        BigInteger rr = BigInteger.ONE.shiftLeft(4096).mod(n);
        ByteBuffer b = ByteBuffer.allocate(4 + 4 + words * 4 + words * 4 + 4).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(words).putInt(n0inv.intValue());
        BigInteger t = n;
        for (int i = 0; i < words; i++) { b.putInt(t.mod(r32).intValue()); t = t.shiftRight(32); }
        t = rr;
        for (int i = 0; i < words; i++) { b.putInt(t.mod(r32).intValue()); t = t.shiftRight(32); }
        b.putInt(key.getPublicExponent().intValue());
        String s = Base64.encodeToString(b.array(), Base64.NO_WRAP) + " zuhause@firetv\0";
        return s.getBytes(StandardCharsets.UTF_8);
    }
}
