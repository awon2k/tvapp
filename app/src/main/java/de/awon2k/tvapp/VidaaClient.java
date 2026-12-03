package de.awon2k.tvapp;

import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocketFactory;

/**
 * One Hisense VIDAA TV: keeps a connection open while TV2K runs, pairs with the PIN the TV shows, keeps the
 * tokens fresh and passes on what the TV reports (input, standby, volume, list of inputs). Pure Java – the
 * Android side only supplies storage ({@link Store}). Commands are queued on one background thread.
 */
final class VidaaClient {

    interface Store {
        String get(String key);                 // "" when not set
        void put(String key, String value);     // null removes
        byte[] cert();                          // the client keystore (.p12), or null
        void cert(byte[] p12);
    }

    private static final Pattern IPV4 = Pattern.compile("^(10|172|192)\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$");
    private static final Pattern MAC = Pattern.compile("([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}");

    private final Store store;
    private final ExecutorService exec = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "vidaa"); t.setDaemon(true); return t; });
    private volatile VidaaMqtt.Conn conn;
    private volatile boolean connecting;
    private volatile long nextTry, lastRefresh, pinAt, lastMsg;
    private int fails;
    private volatile String clientId = "", loginUser = "", error = "", state = "", sources = "", tvinfo = "";
    private volatile VidaaMqtt.Auth auth;
    private volatile int volume = -1;
    private final java.util.ArrayDeque<String> log = new java.util.ArrayDeque<>();   // last messages both ways, for the phone's "Diagnose"
    private volatile int received;
    private volatile boolean muted, pinShowing;
    int port = VidaaMqtt.PORT;                  // tests use another port

    VidaaClient(Store store) { this.store = store; }

    // ------------------------------------------------------------------ status (polled by the page)

    String status() {
        ensure();
        boolean pin = pinShowing && System.currentTimeMillis() - pinAt < 180000;
        byte[] c = store.cert();
        return "{\"cert\":" + (c != null) +
                ",\"certName\":" + q(holder(c)) +
                ",\"ip\":" + q(store.get("ip")) +
                ",\"connected\":" + (conn != null && conn.isOpen()) +
                ",\"connecting\":" + connecting +
                ",\"paired\":" + paired() +
                ",\"pin\":" + pin +
                ",\"error\":" + q(error) +
                ",\"auth\":" + q(store.get("auth")) +
                ",\"mac\":" + !store.get("mac").isEmpty() +
                ",\"state\":" + (state.startsWith("{") ? state : "null") +
                ",\"sources\":" + (sources.startsWith("[") ? sources : "null") +
                ",\"volume\":" + volume + ",\"muted\":" + muted +
                ",\"lastMsg\":" + lastMsg + ",\"received\":" + received + ",\"log\":" + logJson() + "}";
    }

    private byte[] holderOf;
    private String holderName = "";
    /** Certificate holder, worked out once per certificate (opening the keystore is slow). */
    private synchronized String holder(byte[] c) {
        if (c == null) return "";
        if (c != holderOf) { holderOf = c; holderName = VidaaMqtt.holder(c); }
        return holderName;
    }

    private void note(String dir, String topic, String payload) {
        String t = topic.replace(clientId, "…");
        String line = dir + " " + t + (payload.isEmpty() ? "" : " " + (payload.length() > 140 ? payload.substring(0, 140) + "…" : payload));
        synchronized (log) { log.addLast(line); while (log.size() > 16) log.removeFirst(); }
    }
    private String logJson() {
        StringBuilder b = new StringBuilder("[");
        synchronized (log) { for (String l : log) b.append(b.length() > 1 ? "," : "").append(q(l)); }
        return b.append("]").toString();
    }

    boolean paired() { return "1".equals(store.get("paired")); }

    /** Opens the connection when it is down (with a growing pause after failures). */
    void ensure() {
        long now = System.currentTimeMillis();
        VidaaMqtt.Conn c = conn;
        if (c != null && c.isOpen()) {
            // renew the access token a day before it runs out (at most hourly)
            long until = num(store.get("accessUntil"));
            if (until > 0 && until - now < 86400000L && now - lastRefresh > 3600000L && !store.get("refresh").isEmpty()) {
                lastRefresh = now;
                send(base("tv", "platform_service") + "/data/gettoken", "{\"refreshtoken\":" + q(store.get("refresh")) + "}");
            }
            return;
        }
        if (connecting || store.get("ip").isEmpty() || store.cert() == null || now < nextTry) return;
        connecting = true;
        exec.execute(this::connect);
    }

    // ------------------------------------------------------------------ connecting

    private void connect() {
        long now = System.currentTimeMillis();
        if (conn != null && conn.isOpen()) { connecting = false; return; }
        try { auth = VidaaMqtt.Auth.valueOf(store.get("auth")); } catch (IllegalArgumentException e) { auth = null; }
        try {
            SSLSocketFactory f = VidaaMqtt.tls(store.cert());
            String ip = store.get("ip");
            boolean refresh = false;
            // 1. the token from the last pairing, 2. the refresh token, 3. a fresh login (then the PIN is needed)
            String access = store.get("access"), rt = store.get("refresh");
            if (!access.isEmpty() && now < num(store.get("accessUntil"))) {
                try { open(f, ip, store.get("client"), store.get("user"), access); } catch (VidaaMqtt.Refused r) { store.put("access", null); }
            }
            if (conn == null && !rt.isEmpty() && now < num(store.get("refreshUntil"))) {
                try { open(f, ip, store.get("client"), store.get("user"), rt); refresh = true; } catch (VidaaMqtt.Refused r) { forgetTokens(); }
            }
            if (conn == null) {
                IOException last = null;
                for (VidaaMqtt.Auth a : order(ip)) {
                    String[] cr = VidaaMqtt.credentials(uuid(), now / 1000, a);
                    try { open(f, ip, cr[0], cr[1], cr[2]); auth = a; store.put("auth", a.name()); break; }
                    catch (VidaaMqtt.Refused r) { last = r; }
                }
                if (conn == null) throw last != null ? last : new IOException("Keine Anmeldung möglich");
            }
            note("•", "verbunden · " + (auth == null ? "?" : auth.name()) + (refresh ? " · Refresh-Token" : store.get("access").isEmpty() ? " · ohne Token" : " · mit Token"), "");
            subscribeAll();
            if (refresh) { lastRefresh = now; send(base("tv", "platform_service") + "/data/gettoken", "{\"refreshtoken\":" + q(rt) + "}"); }
            ask();
            fails = 0;
            error = "";
        } catch (VidaaMqtt.Refused r) {
            error = r.code == 5 ? "Der Fernseher lässt TV2K nicht hinein (Uhrzeit am Fernseher prüfen)" : "Anmeldung abgelehnt (Code " + r.code + ")";
        } catch (SSLException e) {
            error = "Verschlüsselung abgelehnt – passt das Zertifikat? (" + e.getMessage() + ")";
        } catch (java.net.ConnectException | java.net.SocketTimeoutException | java.net.NoRouteToHostException e) {
            error = "Fernseher nicht erreichbar – aus oder andere Adresse?";
        } catch (Exception e) {
            error = e.getMessage() == null ? e.toString() : e.getMessage();
        } finally {
            connecting = false;
            if (conn == null) { fails++; nextTry = System.currentTimeMillis() + Math.min(60000, 4000L * fails); }
        }
    }

    /** Login variants to try: the one that worked before, else what the TV's description says, then newest first. */
    private List<VidaaMqtt.Auth> order(String ip) {
        List<VidaaMqtt.Auth> list = new ArrayList<>();
        try { list.add(VidaaMqtt.Auth.valueOf(store.get("auth"))); } catch (IllegalArgumentException ignored) { }
        if (list.isEmpty()) {
            int proto = protocol(ip);
            if (proto >= 3290) list.add(VidaaMqtt.Auth.MODERN);
            else if (proto >= 3000) list.add(VidaaMqtt.Auth.MIDDLE);
            else if (proto > 0) list.add(VidaaMqtt.Auth.LEGACY);
        }
        for (VidaaMqtt.Auth a : VidaaMqtt.Auth.values()) if (!list.contains(a)) list.add(a);
        return list;
    }

    private void open(SSLSocketFactory f, String ip, String client, String user, String pass) throws IOException {
        conn = VidaaMqtt.Conn.open(f, ip, port, client, user, pass, new VidaaMqtt.Handler() {
            @Override public void message(String topic, String payload) { onMessage(topic, payload); }
            @Override public void closed(String why) { conn = null; nextTry = System.currentTimeMillis() + 3000; }
        });
        clientId = client;
        loginUser = user;
        received = 0;
    }

    private void subscribeAll() throws IOException {
        String m = "/remoteapp/mobile/" + clientId;
        try { conn.subscribe("/remoteapp/mobile/#"); } catch (IOException ignored) { }
        conn.subscribe(
                "/remoteapp/mobile/broadcast/ui_service/state",
                "/remoteapp/mobile/broadcast/platform_service/actions/tvsleep",
                "/remoteapp/mobile/broadcast/ui_service/volume",
                "/remoteapp/mobile/broadcast/platform_service/actions/volumechange",
                m + "/ui_service/data/state",
                m + "/ui_service/data/sourcelist",
                m + "/ui_service/data/authentication",
                m + "/ui_service/data/authenticationcode",
                m + "/ui_service/data/vidaa_app_connect",
                m + "/platform_service/data/tokenissuance",
                m + "/platform_service/data/gettvinfo",
                m + "/platform_service/data/getdeviceinfo");
    }

    /** What the TV is doing, which inputs it has, how loud, and (once) its network address for waking it. */
    private void ask() {
        send(base("tv", "ui_service") + "/actions/gettvstate", "");
        send(base("tv", "ui_service") + "/actions/sourcelist", "");
        send(base("tv", "platform_service") + "/actions/getvolume", "");
        if (store.get("mac").isEmpty()) {
            send(base("tv", "platform_service") + "/actions/gettvinfo", "");
            send(base("tv", "platform_service") + "/actions/getdeviceinfo", "");
        }
    }

    private void onMessage(String topic, String payload) {
        long now = System.currentTimeMillis();
        lastMsg = now;
        received++;
        note("←", topic, payload);
        if (topic.endsWith("/actions/tvsleep")) { state = "{\"statetype\":\"fake_sleep_0\"}"; return; }
        if (topic.endsWith("/ui_service/data/authentication")) { pinShowing = true; pinAt = now; return; }
        if (topic.endsWith("/ui_service/data/authenticationcode")) {
            String r = field(payload, "result");
            if ("1".equals(r)) {
                pinShowing = false;
                if (auth == VidaaMqtt.Auth.STATIC) { store.put("paired", "1"); store.put("client", clientId); }
                else {
                    send(base("tv", "platform_service") + "/data/gettoken", "{\"refreshtoken\":\"\"}");
                    send(base("tv", "ui_service") + "/actions/authenticationcodeclose", "");
                }
                error = "";
            } else if (r != null) error = "PIN stimmt nicht – bitte noch einmal";
            return;
        }
        if (topic.contains("tokenissuance")) {
            String at = field(payload, "accesstoken"), rt = field(payload, "refreshtoken");
            if (at == null || at.isEmpty()) return;
            long ad = num(field(payload, "accesstoken_duration_day")), rd = num(field(payload, "refreshtoken_duration_day"));
            store.put("access", at);
            if (rt != null && !rt.isEmpty()) store.put("refresh", rt);
            store.put("accessUntil", String.valueOf(now + (ad > 0 ? ad : 7) * 86400000L - 3600000L));
            if (rt != null && !rt.isEmpty()) store.put("refreshUntil", String.valueOf(now + (rd > 0 ? rd : 30) * 86400000L - 3600000L));
            store.put("client", clientId);
            store.put("user", loginUser);
            store.put("paired", "1");
            pinShowing = false;
            error = "";
            return;
        }
        if (topic.endsWith("/ui_service/state") || topic.endsWith("/ui_service/data/state")) { if (payload.trim().startsWith("{")) state = payload.trim(); return; }
        if (topic.endsWith("/data/sourcelist")) { if (payload.trim().startsWith("[")) sources = payload.trim(); return; }
        if (topic.contains("volume")) {
            long type = num(field(payload, "volume_type"));
            String v = field(payload, "volume_value");
            if (v == null) return;
            if (type == 0) volume = (int) num(v);
            else if (type == 2) muted = "1".equals(v);
            return;
        }
        if (topic.contains("gettvinfo") || topic.contains("getdeviceinfo")) {
            tvinfo = payload;
            Matcher m = MAC.matcher(payload);
            while (m.find()) {
                String mac = m.group().replace('-', ':').toUpperCase(Locale.ROOT);
                if (!mac.equalsIgnoreCase(uuid()) && !mac.equals("00:00:00:00:00:00")) { store.put("mac", mac); break; }
            }
        }
    }

    // ------------------------------------------------------------------ commands

    /** Asks the TV to show a PIN (Hisense's pairing dialog). */
    void pair() {
        exec.execute(() -> {
            if (!up()) return;
            pinShowing = false;
            if (auth == VidaaMqtt.Auth.STATIC) send(base("tv", "ui_service") + "/actions/gettvstate", "");
            else send(base("tv", "ui_service") + "/actions/vidaa_app_connect", "{\"app_version\":2,\"connect_result\":0,\"device_type\":\"Mobile App\"}");
        });
    }

    void pin(String code) {
        if (code == null || !code.matches("^\\d{4,6}$")) { error = "PIN: 4 Ziffern"; return; }
        exec.execute(() -> { if (up()) send(base("tv", "ui_service") + "/actions/authenticationcode", "{\"authNum\":" + Integer.parseInt(code) + "}"); });
    }

    /** Switches the input. {@code src} is one entry of the TV's own source list (sent back as the TV wrote it). */
    void source(String src) {
        if (src == null || !src.startsWith("{") || src.length() > 800 || field(src, "sourceid") == null) return;
        exec.execute(() -> { if (up()) send(base("tv", "ui_service") + "/actions/changesource", src); });
    }

    void key(String k) {
        if (k == null || !k.matches("^KEY_[A-Z0-9_]{1,24}$")) return;
        exec.execute(() -> { if (up()) send(base("tv", "remote_service") + "/actions/sendkey", k); });
    }

    void volume(int v) {
        int level = Math.max(0, Math.min(100, v));
        exec.execute(() -> { if (up()) send(base("tv", "platform_service") + "/actions/changevolume", String.valueOf(level)); });
    }

    /** On: wake-on-LAN (when the TV told us its address) and the power key if it is only in quick standby. */
    void power(boolean on) {
        exec.execute(() -> {
            boolean sleeping = sleeping();
            if (on) {
                wakeOnLan();
                if (up() && sleeping) send(base("tv", "remote_service") + "/actions/sendkey", "KEY_POWER");
            } else if (up() && !sleeping) send(base("tv", "remote_service") + "/actions/sendkey", "KEY_POWER");
        });
    }

    boolean sleeping() { return state.contains("fake_sleep_0"); }

    /** A new address (found on the network or typed on the phone): reconnect there. */
    boolean setIp(String ip) {
        if (ip == null || !IPV4.matcher(ip).matches()) return false;
        if (ip.equals(store.get("ip"))) return true;
        store.put("ip", ip);
        store.put("proto", null);
        drop();
        return true;
    }

    /** Reads the VIDAA app file from the phone; keeps only its client keystore. */
    String importCert(InputStream in) {
        try {
            byte[] p12 = VidaaMqtt.findClientP12(in);
            if (p12 == null) return "{\"ok\":false,\"error\":\"In der Datei war kein Hisense-Zertifikat. Bitte die Android-App „VIDAA“ (APK) wählen.\"}";
            store.cert(p12);
            error = "";
            drop();
            return "{\"ok\":true,\"name\":" + q(VidaaMqtt.holder(p12)) + "}";
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":" + q("Datei nicht lesbar: " + e.getMessage()) + "}";
        }
    }

    /** Unpair (and remove the certificate when {@code all}). */
    void forget(boolean all) {
        forgetTokens();
        store.put("paired", null);
        store.put("client", null);
        store.put("user", null);
        store.put("auth", null);
        if (all) { store.cert(null); store.put("ip", null); store.put("mac", null); }
        state = ""; sources = ""; error = "";
        drop();
    }

    private void forgetTokens() {
        store.put("access", null); store.put("refresh", null);
        store.put("accessUntil", null); store.put("refreshUntil", null);
    }

    private void drop() {
        VidaaMqtt.Conn c = conn;
        conn = null;
        if (c != null) c.close();
        fails = 0;
        nextTry = 0;
    }

    /** Connected now? (connects first if needed – runs on the command thread). */
    private boolean up() {
        VidaaMqtt.Conn c = conn;
        if (c != null && c.isOpen()) return true;
        if (store.get("ip").isEmpty() || store.cert() == null) { error = "Hisense ist noch nicht eingerichtet"; return false; }
        connecting = true;
        connect();
        c = conn;
        return c != null && c.isOpen();
    }

    private void send(String topic, String payload) {
        VidaaMqtt.Conn c = conn;
        if (c == null) return;
        try { c.publish(topic, payload); note("→", topic, payload); } catch (IOException e) { c.close(); conn = null; note("✕", topic, String.valueOf(e.getMessage())); }
    }

    private String base(String side, String service) { return "/remoteapp/" + side + "/" + service + "/" + clientId; }

    private void wakeOnLan() {
        String mac = store.get("mac"), ip = store.get("ip");
        if (mac.isEmpty()) return;
        byte[] p = new byte[102];
        for (int i = 0; i < 6; i++) p[i] = (byte) 0xff;
        String[] h = mac.split(":");
        for (int r = 0; r < 16; r++) for (int i = 0; i < 6; i++) p[6 + r * 6 + i] = (byte) Integer.parseInt(h[i], 16);
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            String subnet = ip.substring(0, ip.lastIndexOf('.')) + ".255";
            for (String to : new String[]{"255.255.255.255", subnet})
                for (int port : new int[]{9, 7}) s.send(new DatagramPacket(p, p.length, InetAddress.getByName(to), port));
        } catch (Exception ignored) { }
    }

    /** VIDAA's "transport_protocol" from the TV's UPnP description (decides the login variant). */
    private int protocol(String ip) {
        String saved = store.get("proto");
        if (!saved.isEmpty()) return (int) num(saved);
        for (int p : new int[]{38400, 18400}) {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("http://" + ip + ":" + p + "/MediaServer/rendererdevicedesc.xml").openConnection();
                h.setConnectTimeout(2500); h.setReadTimeout(2500);
                try (InputStream in = h.getInputStream()) {
                    byte[] b = new byte[64 * 1024];
                    int n = 0, r;
                    while (n < b.length && (r = in.read(b, n, b.length - n)) > 0) n += r;
                    Matcher m = Pattern.compile("transport_protocol[=:>\\s]*(\\d+)", Pattern.CASE_INSENSITIVE).matcher(new String(b, 0, n, StandardCharsets.UTF_8));
                    if (m.find()) { store.put("proto", m.group(1)); return Integer.parseInt(m.group(1)); }
                }
            } catch (Exception ignored) { }
        }
        return 0;
    }

    /** Our own identity towards the TV: a random, locally administered MAC address, made once. */
    private String uuid() {
        String u = store.get("uuid");
        if (u.isEmpty()) {
            byte[] b = new byte[6];
            new SecureRandom().nextBytes(b);
            b[0] = (byte) ((b[0] & 0xfc) | 0x02);
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < 6; i++) s.append(i > 0 ? ":" : "").append(String.format(Locale.ROOT, "%02x", b[i] & 0xff));
            u = s.toString();
            store.put("uuid", u);
        }
        return u;
    }

    // ------------------------------------------------------------------ tiny JSON helpers (payloads are small and flat)

    /** Value of a top-level field in a flat JSON object: string or number, as text; null when missing. */
    static String field(String json, String name) {
        if (json == null) return null;
        Matcher m = Pattern.compile("\"" + Pattern.quote(name) + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|-?[0-9.]+|true|false)").matcher(json);
        if (!m.find()) return null;
        return m.group(2) != null ? m.group(2).replace("\\\"", "\"").replace("\\/", "/").replace("\\\\", "\\") : m.group(1);
    }

    static String q(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : (s == null ? "" : s).toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    private static long num(String s) {
        try { return s == null || s.isEmpty() ? 0 : (long) Double.parseDouble(s); } catch (NumberFormatException e) { return 0; }
    }
}
