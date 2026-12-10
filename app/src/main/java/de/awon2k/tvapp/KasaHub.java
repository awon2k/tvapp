package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.CRC32;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * v44.8: the TP-Link Kasa hub (KH100) with its radiator thermostats (KE100), in our own Wi-Fi.
 *
 * The hub speaks TP-Link's "SMART" protocol over HTTP, wrapped in one of two encryptions, as the open-source
 * python-kasa library documents it: KLAP (two hashed handshakes, then AES-CBC with a signature per message) or
 * AES (an RSA handshake, then a login inside "securePassthrough"). Discovery on UDP 20002 tells which one. Both
 * need the TP-Link account's e-mail and password – they never leave this class except as hashes, and they are
 * kept by the web side in the app's private storage. Pure JDK on purpose (no Android classes), so it can be
 * tested on a desktop against a fake hub.
 *
 * Results are JSON strings for the web side; this class only reads the few fields it needs itself.
 */
public final class KasaHub {

    public static int discoveryPort = 20002;            // tests change these
    public static int timeoutMs = 4000;

    private final String ip;
    private final String user, pass;
    private String scheme = "";                          // "KLAP" or "AES", from discovery (or found by trying)
    private boolean https;
    private int port = 80;
    private int loginVersion = 2;

    // KLAP session
    private byte[] klapKey, klapIv, klapSig;
    private int klapSeq;
    // AES session
    private byte[] aesKey, aesIv;
    private String token;
    // both
    private String cookie;
    private long sessionUntil;
    private final String terminal = b64(md5(randomBytes(16)));
    /** What the last connection did, step by step – for the test report (no secrets in it). */
    public final List<String> log = new ArrayList<>();

    public KasaHub(String ip, String user, String pass) {
        this.ip = ip;
        this.user = user == null ? "" : user;
        this.pass = pass == null ? "" : pass;
    }

    // ------------------------------------------------------------------ discovery

    /** Ask on UDP 20002 (broadcast, or one address) who is a TP-Link "SMART" device. Returns a JSON array of
     *  {ip, type, model, scheme, https, port, lv} – the MAC and the device id are left out. */
    public static String discover(String target, int ms) throws Exception {
        byte[] query = discoveryQuery();
        StringBuilder out = new StringBuilder("[");
        Set<String> seen = new LinkedHashSet<>();
        try (DatagramSocket s = new DatagramSocket(null)) {
            s.setReuseAddress(true);
            s.setBroadcast(true);
            s.bind(new InetSocketAddress(0));
            InetAddress to = InetAddress.getByName(target == null || target.isEmpty() ? "255.255.255.255" : target);
            for (int i = 0; i < 2; i++) s.send(new DatagramPacket(query, query.length, to, discoveryPort));
            long end = System.currentTimeMillis() + Math.max(300, ms);
            byte[] buf = new byte[4096];
            while (System.currentTimeMillis() < end) {
                s.setSoTimeout((int) Math.max(1, end - System.currentTimeMillis()));
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try { s.receive(p); } catch (SocketTimeoutException e) { break; }
                if (p.getLength() <= 16) continue;
                String from = p.getAddress().getHostAddress();
                if (!seen.add(from)) continue;
                String js = new String(buf, 16, p.getLength() - 16, StandardCharsets.UTF_8);
                if (out.length() > 1) out.append(',');
                out.append(describe(from, js));
            }
        }
        return out.append(']').toString();
    }

    /** One discovery answer as {ip, type, model, scheme, https, port, lv}. */
    static String describe(String from, String js) {
        String scheme = str(js, "encrypt_type");
        if (scheme.isEmpty()) scheme = str(js, "sym_schm");
        return "{\"ip\":" + q(from) + ",\"type\":" + q(str(js, "device_type")) + ",\"model\":" + q(str(js, "device_model"))
                + ",\"scheme\":" + q(scheme) + ",\"https\":" + "true".equals(raw(js, "is_support_https"))
                + ",\"port\":" + num(raw(js, "http_port"), 80) + ",\"lv\":" + num(raw(js, "lv"), 0) + "}";
    }

    /** The probe python-kasa sends: a 16-byte TDP header (version 2, probe, CRC) and our RSA public key. */
    static byte[] discoveryQuery() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048);
        String pem = pem(g.generateKeyPair().getPublic().getEncoded());
        byte[] body = ("{\"params\":{\"rsa_key\":" + q(pem) + "}}").getBytes(StandardCharsets.UTF_8);
        ByteBuffer b = ByteBuffer.allocate(16 + body.length);
        b.put((byte) 2).put((byte) 0).putShort((short) 1).putShort((short) body.length).put((byte) 17).put((byte) 0)
                .putInt(ByteBuffer.wrap(randomBytes(4)).getInt()).putInt(0x5A6B7C8D).put(body);
        byte[] out = b.array();
        CRC32 crc = new CRC32();
        crc.update(out);
        ByteBuffer.wrap(out, 12, 4).putInt((int) crc.getValue());
        return out;
    }

    /** Use what discovery said about this hub (else connect() tries KLAP, then AES). */
    public KasaHub use(String scheme, boolean https, int port, int lv) {
        this.scheme = scheme == null ? "" : scheme.toUpperCase();
        this.https = https;
        this.port = port > 0 ? port : https ? 4433 : 80;
        if (lv > 0) this.loginVersion = lv;
        return this;
    }

    // ------------------------------------------------------------------ requests

    /** Send one SMART request ({"method":…, "params":…}) and return the hub's JSON answer. Connects first if
     *  needed and once more if the session was dropped. */
    public synchronized String request(String method, String paramsJson) throws Exception {
        String body = "{\"method\":" + q(method) + (paramsJson == null || paramsJson.isEmpty() ? "" : ",\"params\":" + paramsJson)
                + ",\"request_time_milis\":" + System.currentTimeMillis() + ",\"terminal_uuid\":" + q(terminal) + "}";
        if (System.currentTimeMillis() > sessionUntil) connect();
        try {
            return send(body);
        } catch (Retry e) {
            connect();
            return send(body);
        }
    }

    /** All thermostats and sensors behind the hub (the list is paged by 10). */
    public String children() throws Exception {
        StringBuilder all = new StringBuilder("[");
        int start = 0, sum = -1;
        for (int guard = 0; guard < 10; guard++) {
            String r = request("get_child_device_list", "{\"start_index\":" + start + "}");
            checkError(r);
            String list = array(r, "child_device_list");
            int n = 0;
            if (list.length() > 2) {
                if (all.length() > 1) all.append(',');
                all.append(list, 1, list.length() - 1);
                n = countTopLevel(list);
            }
            sum = num(raw(r, "sum"), -1);
            start += n;
            if (n == 0 || sum < 0 || start >= sum) break;
        }
        return all.append(']').toString();
    }

    /** One setting on one thermostat, e.g. {"target_temp":21} or {"frost_protection_on":false}. */
    public String setChild(String deviceId, String paramsJson) throws Exception {
        String r = request("control_child", "{\"device_id\":" + q(deviceId) + ",\"requestData\":{\"method\":\"set_device_info\",\"params\":" + paramsJson + "}}");
        checkError(r);
        String inner = obj(r, "responseData");
        if (!inner.isEmpty()) checkError(inner);
        return r;
    }

    public String hubInfo() throws Exception { String r = request("get_device_info", null); checkError(r); return r; }

    private String send(String body) throws Exception {
        return "AES".equals(scheme) ? aesSend(body) : klapSend(body);
    }

    private void connect() throws Exception {
        if ("AES".equals(scheme)) { aesConnect(); return; }
        if ("KLAP".equals(scheme)) { klapConnect(); return; }
        try { klapConnect(); scheme = "KLAP"; }
        catch (AuthError a) { throw a; }
        catch (Exception e) { log.add("KLAP: " + e.getMessage()); aesConnect(); scheme = "AES"; }
    }

    // ------------------------------------------------------------------ KLAP (v2 hashes)

    private void klapConnect() throws Exception {
        cookie = null;
        byte[] local = randomBytes(16);
        Http h1 = post("/app/handshake1", local, "application/octet-stream", null);
        if (h1.status != 200) throw new Exception("KLAP Handshake 1: HTTP " + h1.status);
        if (h1.body.length != 48) throw new Exception("KLAP Handshake 1: " + h1.body.length + " Bytes statt 48");
        byte[] remote = slice(h1.body, 0, 16), server = slice(h1.body, 16, 48);
        cookie = h1.cookie("TP_SESSIONID");
        byte[] auth = null;
        String[][] tries = {
                { user, pass, "Konto" },
                { user.trim().toLowerCase(), pass, "Konto (kleingeschrieben)" },
                { user, "kasaSetup", "Konto mit Einrichtungs-Passwort" },
                { "kasa@tp-link.net", "kasaSetup", "Kasa-Standard" },
                { "test@tp-link.net", "test", "Tapo-Standard" },
                { "", "", "leer" } };
        for (String[] t : tries) {
            byte[] a = sha256(sha1(t[0].getBytes(StandardCharsets.UTF_8)), sha1(t[1].getBytes(StandardCharsets.UTF_8)));
            if (MessageDigest.isEqual(sha256(local, remote, a), server)) { auth = a; log.add("KLAP: Anmeldung passt (" + t[2] + ")"); break; }
        }
        if (auth == null) throw new AuthError("Der Hub lehnt die TP-Link-Anmeldung ab – E-Mail und Passwort prüfen (Groß-/Kleinschreibung)");
        Http h2 = post("/app/handshake2", sha256(remote, local, auth), "application/octet-stream", cookie);
        if (h2.status != 200) throw new Exception("KLAP Handshake 2: HTTP " + h2.status);
        klapKey = slice(sha256("lsk".getBytes(StandardCharsets.US_ASCII), local, remote, auth), 0, 16);
        byte[] iv = sha256("iv".getBytes(StandardCharsets.US_ASCII), local, remote, auth);
        klapIv = slice(iv, 0, 12);
        klapSeq = ByteBuffer.wrap(iv, 28, 4).getInt();
        klapSig = slice(sha256("ldk".getBytes(StandardCharsets.US_ASCII), local, remote, auth), 0, 28);
        sessionUntil = System.currentTimeMillis() + (num(h1.cookie("TIMEOUT"), 86400) - 1200) * 1000L;
        log.add("KLAP: verbunden");
    }

    private String klapSend(String body) throws Exception {
        klapSeq++;
        int seq = klapSeq;
        Cipher c = Cipher.getInstance("AES/CBC/PKCS5Padding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(klapKey, "AES"), new IvParameterSpec(ivFor(seq)));
        byte[] ct = c.doFinal(body.getBytes(StandardCharsets.UTF_8));
        byte[] sig = sha256(klapSig, intBytes(seq), ct);
        Http r = post("/app/request?seq=" + seq, concat(sig, ct), "application/octet-stream", cookie);
        if (r.status == 403) { sessionUntil = 0; throw new Retry(); }
        if (r.status != 200) throw new Exception("KLAP: HTTP " + r.status);
        if (r.body.length < 48 || (r.body.length - 32) % 16 != 0) throw new Exception("KLAP: unerwartete Antwort (" + r.body.length + " Bytes)");
        if (!MessageDigest.isEqual(slice(r.body, 0, 32), sha256(klapSig, intBytes(seq), slice(r.body, 32, r.body.length))))
            throw new Exception("KLAP: Antwort mit falscher Signatur");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(klapKey, "AES"), new IvParameterSpec(ivFor(seq)));
        return new String(c.doFinal(r.body, 32, r.body.length - 32), StandardCharsets.UTF_8);
    }

    private byte[] ivFor(int seq) { return concat(klapIv, intBytes(seq)); }

    // ------------------------------------------------------------------ AES (RSA handshake + login)

    private void aesConnect() throws Exception {
        cookie = null; token = null;
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(1024);
        KeyPair kp = g.generateKeyPair();
        String hs = "{\"method\":\"handshake\",\"params\":{\"key\":" + q(pem(kp.getPublic().getEncoded())) + "}}";
        Http r = post("/app", hs.getBytes(StandardCharsets.UTF_8), "application/json", null);
        if (r.status != 200) throw new Exception("AES Handshake: HTTP " + r.status);
        String js = r.text();
        checkError(js);
        byte[] enc = unb64(str(js, "key"));
        Cipher rsa = Cipher.getInstance("RSA/ECB/PKCS1Padding");
        rsa.init(Cipher.DECRYPT_MODE, KeyFactory.getInstance("RSA").generatePrivate(new java.security.spec.PKCS8EncodedKeySpec(kp.getPrivate().getEncoded())));
        byte[] kv = rsa.doFinal(enc);
        aesKey = slice(kv, 0, 16);
        aesIv = slice(kv, 16, 32);
        cookie = r.cookie("TP_SESSIONID");
        if (cookie == null) cookie = r.cookie("SESSIONID");
        sessionUntil = System.currentTimeMillis() + (num(r.cookie("TIMEOUT"), 86400) - 1200) * 1000L;
        log.add("AES: Handshake ok");
        String u = b64(hex(sha1(user.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.US_ASCII));
        String[] pw = loginVersion == 2
                ? new String[] { "password2", b64(hex(sha1(pass.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.US_ASCII)) }
                : new String[] { "password", b64(pass.getBytes(StandardCharsets.UTF_8)) };
        String login = aesPassthrough("{\"method\":\"login_device\",\"params\":{" + q(pw[0]) + ":" + q(pw[1]) + ",\"username\":" + q(u) + "},\"request_time_milis\":" + System.currentTimeMillis() + "}");
        int code = num(raw(login, "error_code"), 0);
        if (code == -1501) throw new AuthError("Der Hub lehnt die TP-Link-Anmeldung ab – E-Mail und Passwort prüfen (Groß-/Kleinschreibung)");
        if (code != 0) throw new Exception("AES Anmeldung: Fehler " + code);
        token = str(login, "token");
        if (token.isEmpty()) throw new Exception("AES Anmeldung: kein Token");
        log.add("AES: angemeldet");
    }

    private String aesSend(String body) throws Exception {
        String r = aesPassthrough(body);
        int code = num(raw(r, "error_code"), 0);
        if (code == 9999 || code == -1501 || code == 1002 || code == -40401) { sessionUntil = 0; throw new Retry(); }
        return r;
    }

    private String aesPassthrough(String inner) throws Exception {
        Cipher c = Cipher.getInstance("AES/CBC/PKCS5Padding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(aesKey, "AES"), new IvParameterSpec(aesIv));
        String enc = b64(c.doFinal(inner.getBytes(StandardCharsets.UTF_8)));
        String req = "{\"method\":\"securePassthrough\",\"params\":{\"request\":" + q(enc) + "}}";
        Http r = post(token == null ? "/app" : "/app?token=" + token, req.getBytes(StandardCharsets.UTF_8), "application/json", cookie);
        if (r.status != 200) throw new Exception("AES: HTTP " + r.status);
        String js = r.text();
        int code = num(raw(js, "error_code"), 0);
        if (code != 0) { if (code == 9999 || code == 1002) { sessionUntil = 0; throw new Retry(); } throw new Exception("AES: Fehler " + code); }
        String resp = str(js, "response");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(aesKey, "AES"), new IvParameterSpec(aesIv));
        try { return new String(c.doFinal(unb64(resp)), StandardCharsets.UTF_8); }
        catch (Exception e) { return resp; }               // some firmware answers in plain JSON
    }

    // ------------------------------------------------------------------ HTTP

    static final class Http {
        int status; byte[] body = new byte[0]; List<String> cookies = new ArrayList<>();
        String text() { return new String(body, StandardCharsets.UTF_8); }
        String cookie(String name) {
            for (String c : cookies) for (String part : c.split(";")) {
                String p = part.trim();
                if (p.startsWith(name + "=")) return p.substring(name.length() + 1);
            }
            return null;
        }
    }

    private Http post(String path, byte[] data, String type, String sessionCookie) throws Exception {
        URL url = new URL((https ? "https://" : "http://") + ip + ":" + port + path);
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        if (c instanceof HttpsURLConnection) trustThisHub((HttpsURLConnection) c);
        c.setConnectTimeout(timeoutMs);
        c.setReadTimeout(timeoutMs);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setUseCaches(false);
        c.setRequestProperty("Content-Type", type);
        c.setRequestProperty("Accept", type.equals("application/json") ? "application/json" : "*/*");
        c.setRequestProperty("requestByApp", "true");
        if (sessionCookie != null) c.setRequestProperty("Cookie", "TP_SESSIONID=" + sessionCookie);
        c.setFixedLengthStreamingMode(data.length);
        try (OutputStream o = c.getOutputStream()) { o.write(data); }
        Http h = new Http();
        h.status = c.getResponseCode();
        List<String> sc = c.getHeaderFields().get("Set-Cookie");
        if (sc != null) h.cookies.addAll(sc);
        InputStream in = h.status < 400 ? c.getInputStream() : c.getErrorStream();
        if (in != null) try (InputStream i = in) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = i.read(buf)) > 0; ) b.write(buf, 0, n);
            h.body = b.toByteArray();
        }
        c.disconnect();
        return h;
    }

    /** The hub's HTTPS (if it uses it) has a self-signed certificate: trusted for this one LAN address only. */
    private void trustThisHub(HttpsURLConnection c) throws Exception {
        TrustManager[] all = { new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] a, String b) { }
            public void checkServerTrusted(X509Certificate[] a, String b) { }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, all, new SecureRandom());
        c.setSSLSocketFactory(ctx.getSocketFactory());
        final String host = ip;
        c.setHostnameVerifier(new HostnameVerifier() { public boolean verify(String h, javax.net.ssl.SSLSession s) { return host.equals(h); } });
    }

    // ------------------------------------------------------------------ errors

    static final class Retry extends Exception { Retry() { super("Sitzung abgelaufen"); } }
    public static final class AuthError extends Exception { AuthError(String m) { super(m); } }

    static void checkError(String js) throws Exception {
        int code = num(raw(js, "error_code"), 0);
        if (code != 0) throw new Exception("Hub meldet Fehler " + code);
    }

    // ------------------------------------------------------------------ tiny JSON helpers (first match wins)

    static String q(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char ch : (s == null ? "" : s).toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch == '\n') b.append("\\n");
            else if (ch == '\r') b.append("\\r");
            else if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch));
            else b.append(ch);
        }
        return b.append('"').toString();
    }
    static String str(String js, String key) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(js);
        return m.find() ? m.group(1).replace("\\/", "/").replace("\\n", "\n").replace("\\\"", "\"").replace("\\\\", "\\") : "";
    }
    static String raw(String js, String key) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*(-?[0-9.]+|true|false|null)").matcher(js);
        return m.find() ? m.group(1) : "";
    }
    static int num(String s, int def) { try { return s == null || s.isEmpty() ? def : (int) Double.parseDouble(s); } catch (Exception e) { return def; } }
    /** The JSON value (array or object) after "key", by bracket counting. */
    static String block(String js, String key, char open, char close) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*\\" + open).matcher(js);
        if (!m.find()) return "";
        int start = m.end() - 1, depth = 0;
        boolean inStr = false;
        for (int i = start; i < js.length(); i++) {
            char ch = js.charAt(i);
            if (inStr) { if (ch == '\\') i++; else if (ch == '"') inStr = false; continue; }
            if (ch == '"') inStr = true;
            else if (ch == open) depth++;
            else if (ch == close && --depth == 0) return js.substring(start, i + 1);
        }
        return "";
    }
    static String array(String js, String key) { String a = block(js, key, '[', ']'); return a.isEmpty() ? "[]" : a; }
    static String obj(String js, String key) { return block(js, key, '{', '}'); }
    static int countTopLevel(String arr) {
        int depth = 0, n = 0;
        boolean inStr = false;
        for (int i = 0; i < arr.length(); i++) {
            char ch = arr.charAt(i);
            if (inStr) { if (ch == '\\') i++; else if (ch == '"') inStr = false; continue; }
            if (ch == '"') inStr = true;
            else if (ch == '{' || ch == '[') { if (++depth == 2 && ch == '{') n++; }
            else if (ch == '}' || ch == ']') depth--;
        }
        return n;
    }

    // ------------------------------------------------------------------ bytes

    static byte[] randomBytes(int n) { byte[] b = new byte[n]; new SecureRandom().nextBytes(b); return b; }
    static byte[] slice(byte[] b, int from, int to) { byte[] o = new byte[to - from]; System.arraycopy(b, from, o, 0, o.length); return o; }
    static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (byte[] p : parts) o.write(p, 0, p.length);
        return o.toByteArray();
    }
    static byte[] intBytes(int v) { return ByteBuffer.allocate(4).putInt(v).array(); }
    static byte[] digest(String alg, byte[]... parts) {
        try { MessageDigest d = MessageDigest.getInstance(alg); for (byte[] p : parts) d.update(p); return d.digest(); }
        catch (Exception e) { throw new RuntimeException(e); }
    }
    static byte[] sha256(byte[]... p) { return digest("SHA-256", p); }
    static byte[] sha1(byte[]... p) { return digest("SHA-1", p); }
    static byte[] md5(byte[]... p) { return digest("MD5", p); }
    static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x & 0xff)); return s.toString(); }

    private static final char[] B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();
    /** Base64 without Android classes (java.util.Base64 needs API 26; TV2K runs from 25). */
    static String b64(byte[] d) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int n = (d[i] & 0xff) << 16 | (i + 1 < d.length ? (d[i + 1] & 0xff) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 0xff : 0);
            s.append(B64[n >> 18 & 63]).append(B64[n >> 12 & 63]).append(i + 1 < d.length ? B64[n >> 6 & 63] : '=').append(i + 2 < d.length ? B64[n & 63] : '=');
        }
        return s.toString();
    }
    static byte[] unb64(String s) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        int buf = 0, bits = 0;
        for (char ch : s.toCharArray()) {
            int v = ch >= 'A' && ch <= 'Z' ? ch - 'A' : ch >= 'a' && ch <= 'z' ? ch - 'a' + 26 : ch >= '0' && ch <= '9' ? ch - '0' + 52 : ch == '+' || ch == '-' ? 62 : ch == '/' || ch == '_' ? 63 : -1;
            if (v < 0) continue;
            buf = buf << 6 | v; bits += 6;
            if (bits >= 8) { bits -= 8; o.write(buf >> bits & 0xff); }
        }
        return o.toByteArray();
    }
    static String pem(byte[] der) {
        String b = b64(der);
        StringBuilder s = new StringBuilder("-----BEGIN PUBLIC KEY-----\n");
        for (int i = 0; i < b.length(); i += 64) s.append(b, i, Math.min(b.length(), i + 64)).append('\n');
        return s.append("-----END PUBLIC KEY-----\n").toString();
    }
}
