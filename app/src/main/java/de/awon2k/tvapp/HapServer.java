package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * v48 – TV2K as a HomeKit bridge (HomeKit Accessory Protocol over IP, non-commercial spec R2): pair-setup with the setup
 * code, pair-verify, encrypted sessions, /accessories, /characteristics (read, write, events) and /pairings.
 * What the bridge holds comes from the page (homekit.js) as the accessory database plus a flat list of values; a write
 * from a controller goes back to the page through the writer. Pure Java – the Android parts (Bonjour, the page, storage)
 * are in HomeKit.java.
 */
final class HapServer {

    /** Where the bridge keeps its identity and the controllers it is paired with (app-private, never on the phone). */
    interface Store {
        String get(String key);
        void put(String key, String value);                       // null: remove
    }

    /** A controller changed a value: the page applies it. */
    interface Writer { void write(int aid, int iid, Object value); }

    /** Something the Bonjour record shows changed (paired or not, the config number). */
    interface Advert { void changed(); }

    private final Store store;
    private final Writer writer;
    private final Advert advert;
    private ServerSocket server;
    private volatile boolean running;
    private volatile int fails;                                         // wrong setup codes since the last reset (the spec stops at 100)
    final List<Session> sessions = new CopyOnWriteArrayList<>();

    // the database from the page
    private volatile String accessories = "{\"accessories\":[]}";
    private final Map<String, String> values = new HashMap<>();      // "aid.iid" → JSON literal
    private String sig = "";

    HapServer(Store store, Writer writer, Advert advert) {
        this.store = store;
        this.writer = writer;
        this.advert = advert;
        if (store.get("id") == null) {                                  // the bridge's identity, made once
            byte[] r = HapCrypto.random(6);
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < 6; i++) b.append(i > 0 ? ":" : "").append(String.format("%02X", r[i] & 0xff));
            store.put("id", b.toString());
            store.put("seed", HapCrypto.hex(HapCrypto.random(32)));
            store.put("code", newCode());
            store.put("setupId", newSetupId());
            store.put("cn", "1");
        }
    }

    static String newCode() {
        String[] bad = { "00000000", "11111111", "22222222", "33333333", "44444444", "55555555", "66666666", "77777777", "88888888", "99999999", "12345678", "87654321" };
        while (true) {
            StringBuilder d = new StringBuilder();
            for (int i = 0; i < 8; i++) d.append(HapCrypto.RNG.nextInt(10));
            boolean ok = true;
            for (String x : bad) if (x.equals(d.toString())) ok = false;
            if (ok) return d.substring(0, 3) + "-" + d.substring(3, 5) + "-" + d.substring(5);
        }
    }
    static String newSetupId() {
        String abc = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 4; i++) b.append(abc.charAt(HapCrypto.RNG.nextInt(abc.length())));
        return b.toString();
    }

    String id() { return store.get("id"); }
    String code() { return store.get("code"); }
    String setupId() { return store.get("setupId"); }
    int configNumber() { try { return Integer.parseInt(store.get("cn")); } catch (Exception e) { return 1; } }
    private byte[] seed() { return hexBytes(store.get("seed")); }
    private byte[] ltpk() { return HapCrypto.Nacl.edPublic(seed()); }
    boolean paired() { return !pairings().isEmpty(); }

    /** The X-HM:// link of the QR code (category 2: bridge, over IP). */
    String setupUri() {
        long code = Long.parseLong(code().replace("-", ""));
        long payload = (2L << 31) | (2L << 27) | code;                 // version 0, category bridge, flags: IP
        String b36 = Long.toString(payload, 36).toUpperCase();
        while (b36.length() < 9) b36 = "0" + b36;
        return "X-HM://" + b36 + setupId();
    }
    /** "sh" in the Bonjour record: the QR code's setup ID and the device ID, hashed. */
    String setupHash() {
        byte[] h = HapCrypto.sha512(HapCrypto.utf8(setupId() + id()));
        return HapCrypto.base64(java.util.Arrays.copyOf(h, 4));
    }

    // ------------------------------------------------------------------ the controllers it is paired with: id → [ltpk hex, admin 1/0]

    synchronized Map<String, String[]> pairings() {
        Map<String, String[]> m = new LinkedHashMap<>();
        String raw = store.get("pairings");
        if (raw != null) for (String e : raw.split(";")) {
            String[] p = e.split("=");
            if (p.length == 2) { String[] v = p[1].split(","); if (v.length == 2) m.put(new String(hexBytes(p[0]), StandardCharsets.UTF_8), v); }
        }
        return m;
    }
    private synchronized void savePairings(Map<String, String[]> m) {
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, String[]> e : m.entrySet())
            b.append(b.length() > 0 ? ";" : "").append(HapCrypto.hex(HapCrypto.utf8(e.getKey()))).append('=').append(e.getValue()[0]).append(',').append(e.getValue()[1]);
        store.put("pairings", b.length() > 0 ? b.toString() : null);
        advert.changed();
    }
    /** Forget every controller (the phone's "Kopplung zurücksetzen"); a new setup code and identity, so Home sees a new bridge. */
    synchronized void reset() {
        store.put("pairings", null);
        fails = 0;
        byte[] r = HapCrypto.random(6);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 6; i++) b.append(i > 0 ? ":" : "").append(String.format("%02X", r[i] & 0xff));
        store.put("id", b.toString());
        store.put("seed", HapCrypto.hex(HapCrypto.random(32)));
        store.put("code", newCode());
        store.put("setupId", newSetupId());
        for (Session s : sessions) s.close();
        advert.changed();
    }

    // ------------------------------------------------------------------ the database (from the page)

    /** The accessories JSON, its structure signature (a change bumps the config number) and the values "aid.iid=json" per line. */
    void setModel(String accessoriesJson, String structureSig, String valueLines) {
        Map<String, String> fresh = new HashMap<>();
        for (String line : valueLines.split("\n")) {
            int eq = line.indexOf('=');
            if (eq > 0) fresh.put(line.substring(0, eq), line.substring(eq + 1));
        }
        List<String> changed = new ArrayList<>();
        synchronized (values) {
            for (Map.Entry<String, String> e : fresh.entrySet()) if (!e.getValue().equals(values.get(e.getKey()))) changed.add(e.getKey());
            values.clear();
            values.putAll(fresh);
        }
        accessories = accessoriesJson;
        if (!structureSig.equals(sig)) {
            boolean first = sig.isEmpty() && structureSig.equals(store.get("sig"));
            sig = structureSig;
            if (!first && !structureSig.equals(store.get("sig"))) {
                int cn = configNumber() + 1;
                store.put("cn", String.valueOf(cn > 65535 ? 1 : cn));
                store.put("sig", structureSig);
                advert.changed();
            }
        }
        if (!changed.isEmpty()) notifyChanged(changed, null);
    }

    private void notifyChanged(List<String> keys, Session except) {
        for (Session s : sessions) {
            if (s == except || !s.secure) continue;
            StringBuilder body = new StringBuilder("{\"characteristics\":[");
            int n = 0;
            synchronized (values) {
                for (String k : keys) {
                    if (!s.events.contains(k)) continue;
                    String[] ai = k.split("\\.");
                    body.append(n++ > 0 ? "," : "").append("{\"aid\":").append(ai[0]).append(",\"iid\":").append(ai[1]).append(",\"value\":").append(values.get(k)).append('}');
                }
            }
            if (n == 0) continue;
            body.append("]}");
            s.event(body.toString());
        }
    }

    // ------------------------------------------------------------------ the server

    int start(int port) throws IOException {
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new java.net.InetSocketAddress((InetAddress) null, port));
        running = true;
        Thread t = new Thread(() -> {
            while (running) {
                try {
                    Socket s = server.accept();
                    Session ss = new Session(s);
                    sessions.add(ss);
                    Thread st = new Thread(ss, "hap-session");
                    st.setDaemon(true);
                    st.start();
                } catch (IOException e) {
                    if (!running) return;
                }
            }
        }, "hap-accept");
        t.setDaemon(true);
        t.start();
        return server.getLocalPort();
    }

    void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (IOException ignored) { }
        for (Session s : sessions) s.close();
    }

    // ------------------------------------------------------------------ one connection

    final class Session implements Runnable {
        private final Socket sock;
        private InputStream in;
        private OutputStream out;
        volatile boolean secure;
        private byte[] readKey, writeKey;                               // accessory → controller, controller → accessory
        private long inCount, outCount;
        final Set<String> events = new HashSet<>();
        String controller;                                              // the paired controller of this session
        // pairing in progress
        private HapCrypto.Srp srp;
        private byte[] verifyPriv, verifyPub, verifyPeer, verifyShared;

        Session(Socket s) { sock = s; }

        void close() { try { sock.close(); } catch (IOException ignored) { } sessions.remove(this); }

        @Override public void run() {
            try {
                sock.setSoTimeout(0);
                sock.setTcpNoDelay(true);
                in = sock.getInputStream();
                out = sock.getOutputStream();
                RequestReader rr = new RequestReader();
                while (true) {
                    byte[] chunk = secure ? readFrame() : readPlain();
                    if (chunk == null) break;
                    rr.feed(chunk);
                    Request req;
                    while ((req = rr.next()) != null) handle(req);
                }
            } catch (Exception ignored) {
            } finally {
                close();
            }
        }

        private byte[] readPlain() throws IOException {
            byte[] buf = new byte[4096];
            int n = in.read(buf);
            return n < 0 ? null : java.util.Arrays.copyOf(buf, n);
        }
        private byte[] readFully(int n) throws IOException {
            byte[] b = new byte[n];
            int o = 0;
            while (o < n) { int r = in.read(b, o, n - o); if (r < 0) return null; o += r; }
            return b;
        }
        private byte[] readFrame() throws IOException {
            byte[] len = readFully(2);
            if (len == null) return null;
            int n = (len[0] & 0xff) | (len[1] & 0xff) << 8;
            byte[] ct = readFully(n + 16);
            if (ct == null) return null;
            byte[] pt = HapCrypto.ChaCha.open(writeKey, HapCrypto.ChaCha.nonce(inCount++), len, ct);
            if (pt == null) throw new IOException("bad frame");
            return pt;
        }
        private synchronized void send(byte[] data) throws IOException {
            if (!secure) { out.write(data); out.flush(); return; }
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            for (int off = 0; off < data.length; off += 1024) {
                int n = Math.min(1024, data.length - off);
                byte[] len = { (byte) n, (byte) (n >> 8) };
                byte[] ct = HapCrypto.ChaCha.seal(readKey, HapCrypto.ChaCha.nonce(outCount++), len, java.util.Arrays.copyOfRange(data, off, off + n));
                o.write(len, 0, 2);
                o.write(ct, 0, ct.length);
            }
            out.write(o.toByteArray());
            out.flush();
        }
        private void respond(int code, String type, byte[] body) throws IOException {
            String reason = code == 200 ? "OK" : code == 204 ? "No Content" : code == 207 ? "Multi-Status" : code == 400 ? "Bad Request"
                    : code == 404 ? "Not Found" : code == 470 ? "Connection Authorization Required" : code == 422 ? "Unprocessable Entity" : "Error";
            StringBuilder h = new StringBuilder("HTTP/1.1 ").append(code).append(' ').append(reason).append("\r\n");
            if (body != null && body.length > 0) h.append("Content-Type: ").append(type).append("\r\n");
            h.append("Content-Length: ").append(body == null ? 0 : body.length).append("\r\n\r\n");
            byte[] head = h.toString().getBytes(StandardCharsets.UTF_8);
            send(body == null ? head : HapCrypto.concat(head, body));
        }
        private void tlv(HapCrypto.Tlv t) throws IOException { respond(200, "application/pairing+tlv8", t.encode()); }
        private void json(int code, String body) throws IOException { respond(code, "application/hap+json", body.getBytes(StandardCharsets.UTF_8)); }

        void event(String body) {
            try {
                byte[] b = body.getBytes(StandardCharsets.UTF_8);
                String h = "EVENT/1.0 200 OK\r\nContent-Type: application/hap+json\r\nContent-Length: " + b.length + "\r\n\r\n";
                send(HapCrypto.concat(h.getBytes(StandardCharsets.UTF_8), b));
            } catch (IOException e) { close(); }
        }

        private void handle(Request r) throws IOException {
            String path = r.path;
            if ("POST".equals(r.method) && "/pair-setup".equals(path)) { pairSetup(HapCrypto.Tlv.decode(r.body)); return; }
            if ("POST".equals(r.method) && "/pair-verify".equals(path)) { pairVerify(HapCrypto.Tlv.decode(r.body)); return; }
            if ("POST".equals(r.method) && "/identify".equals(path)) { if (paired()) json(400, "{\"status\":-70401}"); else respond(204, null, null); return; }
            if (!secure) { json(470, "{\"status\":-70401}"); return; }
            if ("GET".equals(r.method) && "/accessories".equals(path)) { json(200, accessories); return; }
            if ("GET".equals(r.method) && "/characteristics".equals(path)) { read(r.query); return; }
            if ("PUT".equals(r.method) && "/characteristics".equals(path)) { write(new String(r.body, StandardCharsets.UTF_8)); return; }
            if ("PUT".equals(r.method) && "/prepare".equals(path)) { json(200, "{\"status\":0}"); return; }
            if ("POST".equals(r.method) && "/pairings".equals(path)) { pairingsOp(HapCrypto.Tlv.decode(r.body)); return; }
            json(404, "{\"status\":-70409}");
        }

        // ---------------------------------------------------------------- pair-setup (M1–M6)
        private void pairSetup(HapCrypto.Tlv t) throws IOException {
            int state = t.getInt(HapCrypto.Tlv.STATE);
            if (state == 1) {
                if (paired()) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_UNAVAILABLE)); return; }
                if (fails >= 100) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_MAX_TRIES)); return; }
                srp = new HapCrypto.Srp(code());
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.PUBLIC_KEY, srp.B).add(HapCrypto.Tlv.SALT, srp.salt));
            } else if (state == 3) {
                if (srp == null || !srp.check(t.get(HapCrypto.Tlv.PUBLIC_KEY), t.get(HapCrypto.Tlv.PROOF))) {
                    srp = null;
                    fails++;
                    tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 4).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION));
                    return;
                }
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 4).add(HapCrypto.Tlv.PROOF, srp.proof()));
            } else if (state == 5) {
                if (srp == null || srp.key() == null) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 6).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION)); return; }
                byte[] k = srp.key(), encKey = HapCrypto.hkdf(k, "Pair-Setup-Encrypt-Salt", "Pair-Setup-Encrypt-Info", 32);
                byte[] plain = HapCrypto.ChaCha.open(encKey, HapCrypto.ChaCha.nonce("PS-Msg05"), new byte[0], t.get(HapCrypto.Tlv.ENCRYPTED_DATA));
                HapCrypto.Tlv sub = plain == null ? null : HapCrypto.Tlv.decode(plain);
                byte[] cid = sub == null ? null : sub.get(HapCrypto.Tlv.IDENTIFIER), cpk = sub == null ? null : sub.get(HapCrypto.Tlv.PUBLIC_KEY), csig = sub == null ? null : sub.get(HapCrypto.Tlv.SIGNATURE);
                byte[] cx = HapCrypto.hkdf(k, "Pair-Setup-Controller-Sign-Salt", "Pair-Setup-Controller-Sign-Info", 32);
                if (cid == null || cpk == null || !HapCrypto.Nacl.verify(cpk, HapCrypto.concat(cx, cid, cpk), csig)) {
                    srp = null;
                    tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 6).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION));
                    return;
                }
                Map<String, String[]> m = pairings();
                m.put(new String(cid, StandardCharsets.UTF_8), new String[] { HapCrypto.hex(cpk), "1" });
                byte[] ax = HapCrypto.hkdf(k, "Pair-Setup-Accessory-Sign-Salt", "Pair-Setup-Accessory-Sign-Info", 32);
                byte[] aid = HapCrypto.utf8(id()), apk = ltpk();
                byte[] asig = HapCrypto.Nacl.sign(seed(), apk, HapCrypto.concat(ax, aid, apk));
                byte[] enc = HapCrypto.ChaCha.seal(encKey, HapCrypto.ChaCha.nonce("PS-Msg06"), new byte[0],
                        new HapCrypto.Tlv().add(HapCrypto.Tlv.IDENTIFIER, aid).add(HapCrypto.Tlv.PUBLIC_KEY, apk).add(HapCrypto.Tlv.SIGNATURE, asig).encode());
                srp = null;
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 6).add(HapCrypto.Tlv.ENCRYPTED_DATA, enc));
                savePairings(m);                                        // after the answer: the record says "paired" now
            }
        }

        // ---------------------------------------------------------------- pair-verify (M1–M4), then encrypted
        private void pairVerify(HapCrypto.Tlv t) throws IOException {
            int state = t.getInt(HapCrypto.Tlv.STATE);
            if (state == 1) {
                verifyPeer = t.get(HapCrypto.Tlv.PUBLIC_KEY);
                if (verifyPeer == null || verifyPeer.length != 32) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_UNKNOWN)); return; }
                verifyPriv = HapCrypto.random(32);
                verifyPub = HapCrypto.Nacl.x25519Public(verifyPriv);
                verifyShared = HapCrypto.Nacl.x25519(verifyPriv, verifyPeer);
                byte[] aid = HapCrypto.utf8(id());
                byte[] sig = HapCrypto.Nacl.sign(seed(), ltpk(), HapCrypto.concat(verifyPub, aid, verifyPeer));
                byte[] key = HapCrypto.hkdf(verifyShared, "Pair-Verify-Encrypt-Salt", "Pair-Verify-Encrypt-Info", 32);
                byte[] enc = HapCrypto.ChaCha.seal(key, HapCrypto.ChaCha.nonce("PV-Msg02"), new byte[0],
                        new HapCrypto.Tlv().add(HapCrypto.Tlv.IDENTIFIER, aid).add(HapCrypto.Tlv.SIGNATURE, sig).encode());
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.PUBLIC_KEY, verifyPub).add(HapCrypto.Tlv.ENCRYPTED_DATA, enc));
            } else if (state == 3) {
                if (verifyShared == null) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 4).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION)); return; }
                byte[] key = HapCrypto.hkdf(verifyShared, "Pair-Verify-Encrypt-Salt", "Pair-Verify-Encrypt-Info", 32);
                byte[] plain = HapCrypto.ChaCha.open(key, HapCrypto.ChaCha.nonce("PV-Msg03"), new byte[0], t.get(HapCrypto.Tlv.ENCRYPTED_DATA));
                HapCrypto.Tlv sub = plain == null ? null : HapCrypto.Tlv.decode(plain);
                byte[] cid = sub == null ? null : sub.get(HapCrypto.Tlv.IDENTIFIER), csig = sub == null ? null : sub.get(HapCrypto.Tlv.SIGNATURE);
                String[] p = cid == null ? null : pairings().get(new String(cid, StandardCharsets.UTF_8));
                if (p == null || !HapCrypto.Nacl.verify(hexBytes(p[0]), HapCrypto.concat(verifyPeer, cid, verifyPub), csig)) {
                    tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 4).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION));
                    return;
                }
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 4));     // still in the clear
                readKey = HapCrypto.hkdf(verifyShared, "Control-Salt", "Control-Read-Encryption-Key", 32);
                writeKey = HapCrypto.hkdf(verifyShared, "Control-Salt", "Control-Write-Encryption-Key", 32);
                controller = new String(cid, StandardCharsets.UTF_8);
                secure = true;
                verifyPriv = verifyShared = null;
            }
        }

        // ---------------------------------------------------------------- /pairings
        private void pairingsOp(HapCrypto.Tlv t) throws IOException {
            Map<String, String[]> m = pairings();
            String[] me = m.get(controller);
            if (me == null || !"1".equals(me[1])) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_AUTHENTICATION)); return; }
            int method = t.getInt(HapCrypto.Tlv.METHOD);
            if (method == 3) {                                          // add
                byte[] id = t.get(HapCrypto.Tlv.IDENTIFIER), pk = t.get(HapCrypto.Tlv.PUBLIC_KEY);
                if (id == null || pk == null || pk.length != 32) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_UNKNOWN)); return; }
                String key = new String(id, StandardCharsets.UTF_8);
                String[] had = m.get(key);
                if (had != null && !had[0].equalsIgnoreCase(HapCrypto.hex(pk))) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_UNKNOWN)); return; }
                if (had == null && m.size() >= 16) { tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_MAX_PEERS)); return; }
                m.put(key, new String[] { HapCrypto.hex(pk), t.getInt(HapCrypto.Tlv.PERMISSIONS) == 1 ? "1" : "0" });
                savePairings(m);
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2));
            } else if (method == 4) {                                   // remove
                byte[] id = t.get(HapCrypto.Tlv.IDENTIFIER);
                String key = id == null ? "" : new String(id, StandardCharsets.UTF_8);
                m.remove(key);
                boolean admin = false;
                for (String[] v : m.values()) if ("1".equals(v[1])) admin = true;
                if (!admin) m.clear();                                  // the last admin gone: everyone goes
                tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2));
                savePairings(m);
                for (Session s : sessions) if (key.equals(s.controller)) s.close();
            } else if (method == 5) {                                   // list
                HapCrypto.Tlv r = new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2);
                boolean first = true;
                for (Map.Entry<String, String[]> e : m.entrySet()) {
                    if (!first) r.add(HapCrypto.Tlv.SEPARATOR, new byte[0]);
                    first = false;
                    r.add(HapCrypto.Tlv.IDENTIFIER, HapCrypto.utf8(e.getKey())).add(HapCrypto.Tlv.PUBLIC_KEY, hexBytes(e.getValue()[0]))
                            .add(HapCrypto.Tlv.PERMISSIONS, "1".equals(e.getValue()[1]) ? 1 : 0);
                }
                tlv(r);
            } else tlv(new HapCrypto.Tlv().add(HapCrypto.Tlv.STATE, 2).add(HapCrypto.Tlv.ERROR, HapCrypto.Tlv.ERR_UNKNOWN));
        }

        // ---------------------------------------------------------------- /characteristics
        private void read(Map<String, String> q) throws IOException {
            String ids = q.get("id");
            if (ids == null) { json(400, "{\"status\":-70409}"); return; }
            StringBuilder b = new StringBuilder("{\"characteristics\":[");
            boolean bad = false;
            int n = 0;
            synchronized (values) {
                for (String id : ids.split(",")) {
                    String v = values.get(id);
                    String[] ai = id.split("\\.");
                    if (ai.length != 2) continue;
                    b.append(n++ > 0 ? "," : "").append("{\"aid\":").append(ai[0]).append(",\"iid\":").append(ai[1]);
                    if (v == null) { b.append(",\"status\":-70409}"); bad = true; } else b.append(",\"value\":").append(v).append('}');
                }
            }
            b.append("]}");
            if (bad) {                                                   // with a failure every item carries a status
                json(207, b.toString().replace(",\"value\":", ",\"status\":0,\"value\":"));
            } else json(200, b.toString());
        }

        private void write(String body) throws IOException {
            Object parsed = MiniJson.parse(body);
            List<?> list = parsed instanceof Map ? (List<?>) ((Map<?, ?>) parsed).get("characteristics") : null;
            if (list == null) { json(400, "{\"status\":-70410}"); return; }
            List<String> results = new ArrayList<>(), changed = new ArrayList<>();
            boolean allOk = true;
            for (Object o : list) {
                if (!(o instanceof Map)) continue;
                Map<?, ?> c = (Map<?, ?>) o;
                int aid = ((Number) c.get("aid")).intValue(), iid = ((Number) c.get("iid")).intValue();
                String k = aid + "." + iid;
                int status = 0;
                boolean known;
                synchronized (values) { known = values.containsKey(k); }
                if (!known) status = -70409;
                else {
                    if (c.containsKey("ev")) { if (Boolean.TRUE.equals(c.get("ev"))) events.add(k); else events.remove(k); }
                    if (c.containsKey("value")) {
                        Object v = c.get("value");
                        String lit = MiniJson.literal(v);
                        boolean differs;
                        synchronized (values) { differs = !lit.equals(values.put(k, lit)); }
                        if (differs && !changed.contains(k)) changed.add(k);
                        try { writer.write(aid, iid, v); } catch (Exception e) { status = -70402; }
                    }
                }
                if (status != 0) allOk = false;
                results.add("{\"aid\":" + aid + ",\"iid\":" + iid + ",\"status\":" + status + "}");
            }
            if (allOk) respond(204, null, null);
            else {
                StringBuilder b = new StringBuilder("{\"characteristics\":[");
                for (int i = 0; i < results.size(); i++) b.append(i > 0 ? "," : "").append(results.get(i));
                json(207, b.append("]}").toString());
            }
            if (!changed.isEmpty()) notifyChanged(changed, this);
        }
    }

    // ------------------------------------------------------------------ HTTP requests out of a byte stream

    static final class Request {
        String method, path;
        Map<String, String> query = new HashMap<>();
        byte[] body = new byte[0];
    }

    static final class RequestReader {
        private final ByteArrayOutputStream buf = new ByteArrayOutputStream();
        void feed(byte[] b) { buf.write(b, 0, b.length); }
        Request next() {
            byte[] b = buf.toByteArray();
            int end = -1;
            for (int i = 0; i + 3 < b.length; i++) if (b[i] == '\r' && b[i + 1] == '\n' && b[i + 2] == '\r' && b[i + 3] == '\n') { end = i; break; }
            if (end < 0) return null;
            String head = new String(b, 0, end, StandardCharsets.UTF_8);
            String[] lines = head.split("\r\n");
            String[] first = lines[0].split(" ");
            int len = 0;
            for (int i = 1; i < lines.length; i++) {
                int c = lines[i].indexOf(':');
                if (c > 0 && lines[i].substring(0, c).trim().equalsIgnoreCase("content-length")) len = Integer.parseInt(lines[i].substring(c + 1).trim());
            }
            if (b.length < end + 4 + len) return null;
            Request r = new Request();
            r.method = first[0];
            String target = first.length > 1 ? first[1] : "/";
            int qi = target.indexOf('?');
            r.path = qi < 0 ? target : target.substring(0, qi);
            if (qi >= 0) for (String kv : target.substring(qi + 1).split("&")) {
                int e = kv.indexOf('=');
                if (e > 0) r.query.put(kv.substring(0, e), java.net.URLDecoder.decode(kv.substring(e + 1)));
            }
            r.body = java.util.Arrays.copyOfRange(b, end + 4, end + 4 + len);
            byte[] rest = java.util.Arrays.copyOfRange(b, end + 4 + len, b.length);
            buf.reset();
            buf.write(rest, 0, rest.length);
            return r;
        }
    }

    static byte[] hexBytes(String h) {
        if (h == null) return new byte[0];
        byte[] r = new byte[h.length() / 2];
        for (int i = 0; i < r.length; i++) r[i] = (byte) Integer.parseInt(h.substring(i * 2, i * 2 + 2), 16);
        return r;
    }

    // ------------------------------------------------------------------ just enough JSON for the controllers' writes

    static final class MiniJson {
        private final String s;
        private int i;
        private MiniJson(String s) { this.s = s; }
        static Object parse(String s) { try { MiniJson p = new MiniJson(s); return p.value(); } catch (RuntimeException e) { return null; } }
        private void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
        private Object value() {
            ws();
            char c = s.charAt(i);
            if (c == '{') {
                i++;
                Map<String, Object> m = new LinkedHashMap<>();
                ws();
                if (s.charAt(i) == '}') { i++; return m; }
                while (true) {
                    ws(); String k = string(); ws(); i++;              // ':'
                    m.put(k, value()); ws();
                    if (s.charAt(i++) == '}') return m;
                }
            }
            if (c == '[') {
                i++;
                List<Object> l = new ArrayList<>();
                ws();
                if (s.charAt(i) == ']') { i++; return l; }
                while (true) { l.add(value()); ws(); if (s.charAt(i++) == ']') return l; }
            }
            if (c == '"') return string();
            if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
            if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            int st = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            String n = s.substring(st, i);
            if (n.contains(".") || n.contains("e") || n.contains("E")) return Double.parseDouble(n);
            return Long.parseLong(n);
        }
        private String string() {
            StringBuilder b = new StringBuilder();
            i++;
            while (true) {
                char c = s.charAt(i++);
                if (c == '"') return b.toString();
                if (c == '\\') {
                    char e = s.charAt(i++);
                    if (e == 'n') b.append('\n'); else if (e == 't') b.append('\t'); else if (e == 'r') b.append('\r');
                    else if (e == 'u') { b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; }
                    else b.append(e);
                } else b.append(c);
            }
        }
        static String literal(Object v) {
            if (v == null) return "null";
            if (v instanceof Boolean) return v.toString();
            if (v instanceof Long) return v.toString();
            if (v instanceof Double) { double d = (Double) v; return d == Math.rint(d) && Math.abs(d) < 1e15 ? String.valueOf((long) d) : String.valueOf(d); }
            if (v instanceof Number) return v.toString();
            return HapCrypto.quote(String.valueOf(v));
        }
    }
}
