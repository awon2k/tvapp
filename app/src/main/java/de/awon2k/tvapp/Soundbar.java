package de.awon2k.tvapp;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Samsung soundbars (2024 and newer) in the home network, without the cloud: once "IP control" is switched on
 * for the soundbar in the SmartThings app, it answers JSON-RPC 2.0 over HTTPS on port 1516.
 * The soundbar uses a self-signed certificate, so certificate checks are skipped – but only for this one
 * port on literal private IPv4 addresses, never for anything on the internet.
 */
final class Soundbar {
    static final int PORT = 1516;
    private static SSLSocketFactory lenient;

    private Soundbar() { }

    /** Addresses in the own /24 network with port 1516 open, as a JSON array of strings. */
    static String scan() throws Exception {
        String me = SelfSetup.ownIp();
        if (me.isEmpty()) throw new IOException("Kein WLAN");
        final String base = me.substring(0, me.lastIndexOf('.') + 1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(48);
        java.util.List<java.util.concurrent.Future<String>> jobs = new java.util.ArrayList<>();
        for (int i = 1; i < 255; i++) {
            final String ip = base + i;
            if (ip.equals(me)) continue;
            jobs.add(pool.submit(() -> open(ip, 400) ? ip : null));
        }
        StringBuilder b = new StringBuilder("[");
        for (java.util.concurrent.Future<String> f : jobs) {
            String r = f.get();
            if (r == null) continue;
            if (b.length() > 1) b.append(',');
            b.append('"').append(r).append('"');
        }
        pool.shutdown();
        return b.append(']').toString();
    }

    private static boolean open(String ip, int ms) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip, PORT), ms);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /**
     * One JSON-RPC call. Result: {"status": 200, "body": "..."} (the soundbar answers a stale token with 400).
     * One call at a time over one kept-alive connection: the soundbar drops new TLS handshakes that come
     * too quickly ("connection closed"), so a dropped handshake is retried once after a short pause.
     */
    static synchronized String rpc(String ip, String body) throws Exception {
        long gap = 150 - (android.os.SystemClock.elapsedRealtime() - lastCall);
        if (gap > 0) Thread.sleep(gap);
        try {
            return once(ip, body);
        } catch (IOException e) {
            if (e instanceof java.net.ConnectException || e instanceof java.net.SocketTimeoutException) throw e;   // off or gone
            Thread.sleep(900);
            return once(ip, body);
        } finally {
            lastCall = android.os.SystemClock.elapsedRealtime();
        }
    }
    private static long lastCall;

    private static String once(String ip, String body) throws Exception {
        if (ip == null || !ip.matches("\\d{1,3}(\\.\\d{1,3}){3}") || !InetAddress.getByName(ip).isSiteLocalAddress())
            throw new SecurityException("Nur Soundbars im eigenen WLAN");
        if (body == null || body.length() > 4096) throw new IllegalArgumentException("Anfrage zu groß");
        JSONObject check = new JSONObject(body);                     // only JSON-RPC, nothing else goes out
        if (!"2.0".equals(check.optString("jsonrpc")) || !check.optString("method").matches("[A-Za-z]{3,40}"))
            throw new IllegalArgumentException("Keine gültige Anfrage");
        HttpsURLConnection c = (HttpsURLConnection) new URL("https://" + ip + ":" + PORT + "/").openConnection();
        try {
            c.setSSLSocketFactory(lenient());
            c.setHostnameVerifier((h, s) -> h.equals(ip));
            c.setConnectTimeout(3000);
            c.setReadTimeout(6000);
            c.setRequestMethod("POST");
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("Connection", "keep-alive");
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream os = c.getOutputStream()) { os.write(bytes); }
            int status = c.getResponseCode();
            InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
            String text = "";
            if (is != null) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n, total = 0;
                while ((n = is.read(buf)) > 0) {
                    total += n;
                    if (total > 65536) throw new IOException("Antwort zu groß");
                    bos.write(buf, 0, n);
                }
                is.close();
                text = bos.toString("UTF-8");
            }
            return new JSONObject().put("status", status).put("body", text).toString();
        } catch (IOException e) {
            c.disconnect();                                         // a broken connection is not reused
            throw e;
        }
    }

    private static synchronized SSLSocketFactory lenient() throws Exception {
        if (lenient != null) return lenient;
        TrustManager[] all = { new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] chain, String type) { }
            public void checkServerTrusted(X509Certificate[] chain, String type) { }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, all, new java.security.SecureRandom());
        return lenient = ctx.getSocketFactory();
    }
}
