package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * v44.9: the VeSync cloud, for the Levoit Eleva 300X air purifier (LAP-C341S). Levoit offers no control in the
 * own Wi-Fi, so this is the app's cloud API as the open-source pyvesync library (3.6) documents it:
 *   login  = authByPWDOrOTM (e-mail + MD5 of the password) → authorizeCode → loginByAuthorizeCode4Vesync → token,
 *            retried once in the region the server names (EU accounts live on smartapi.vesync.eu);
 *   devices = /cloud/v1/deviceManaged/devices;  commands = /cloud/v2/deviceManaged/bypassV2.
 * The password itself never leaves this class: login() takes its MD5 (which is what the server wants), and the
 * web side keeps only that hash and the token, in the app's private storage. Pure JDK, so it can be tested on a
 * desktop against a fake server (base URLs can be changed for that).
 */
public final class VeSync {

    public static String baseUs = "https://smartapi.vesync.com";
    public static String baseEu = "https://smartapi.vesync.eu";
    static final String APP_VERSION = "5.6.60", APP_ID = "eldodkfj", PHONE_BRAND = "TV2K", PHONE_OS = "Android";
    static final String TZ = "Europe/Berlin";
    private static int calls;

    static String base(String region) { return "EU".equalsIgnoreCase(region) ? baseEu : baseUs; }
    static String regionOf(String country) {
        return country != null && country.toUpperCase().matches("US|CA|MX|JP") ? "US" : "EU";
    }
    public static String md5Hex(String s) { return KasaHub.hex(KasaHub.md5(s.getBytes(StandardCharsets.UTF_8))); }

    private static String trace(String terminal) {
        calls++;
        String t = terminal.length() >= 6 ? terminal.substring(terminal.length() - 5, terminal.length() - 1) : "0000";
        return "APP" + t + (System.currentTimeMillis() / 1000) + "-" + String.format("%05d", calls);
    }

    /** Login with the account's e-mail and the MD5 of its password. Returns {token, accountId, country, region}. */
    public static String login(String email, String pwMd5, String country, String terminal) throws Exception {
        String region = regionOf(country);
        String common = ",\"acceptLanguage\":\"de\",\"accountID\":\"\",\"clientInfo\":" + KasaHub.q(PHONE_BRAND) + ",\"clientType\":\"vesyncApp\""
                + ",\"clientVersion\":\"VeSync " + APP_VERSION + "\",\"debugMode\":false,\"osInfo\":" + KasaHub.q(PHONE_OS)
                + ",\"terminalId\":" + KasaHub.q(terminal) + ",\"timeZone\":" + KasaHub.q(TZ) + ",\"token\":\"\"";
        String a = "{\"email\":" + KasaHub.q(email) + ",\"method\":\"authByPWDOrOTM\",\"password\":" + KasaHub.q(pwMd5) + common
                + ",\"authProtocolType\":\"generic\",\"userCountryCode\":" + KasaHub.q(country) + ",\"appID\":\"" + APP_ID + "\",\"sourceAppID\":\"" + APP_ID
                + "\",\"traceId\":" + KasaHub.q(trace(terminal)) + "}";
        String r1 = post(base(region) + "/globalPlatform/api/accountAuth/v1/authByPWDOrOTM", a, null);
        int c1 = KasaHub.num(KasaHub.raw(r1, "code"), -1);
        if (c1 != 0) throw new Exception(loginError(c1, KasaHub.str(r1, "msg")));
        String code = KasaHub.str(r1, "authorizeCode");
        if (code.isEmpty()) throw new Exception("VeSync: keine Antwort auf die Anmeldung");
        String biz = null;
        for (int round = 0; round < 2; round++) {
            String b = "{\"method\":\"loginByAuthorizeCode4Vesync\",\"authorizeCode\":" + KasaHub.q(code) + common + ",\"emailSubscriptions\":false"
                    + (biz != null ? ",\"bizToken\":" + KasaHub.q(biz) + ",\"regionChange\":\"lastRegion\"" : "")
                    + ",\"userCountryCode\":" + KasaHub.q(country) + ",\"traceId\":" + KasaHub.q(trace(terminal)) + "}";
            String r2 = post(base(region) + "/user/api/accountManage/v1/loginByAuthorizeCode4Vesync", b, null);
            int c2 = KasaHub.num(KasaHub.raw(r2, "code"), -1);
            if (c2 == -11260022 && biz == null) {                      // the account lives in the other region: once more there
                String cc = KasaHub.str(r2, "countryCode"), reg = KasaHub.str(r2, "currentRegion");
                if (!cc.isEmpty()) country = cc;
                if (!reg.isEmpty()) region = reg;
                biz = KasaHub.str(r2, "bizToken");
                continue;
            }
            if (c2 != 0) throw new Exception(loginError(c2, KasaHub.str(r2, "msg")));
            String token = KasaHub.str(r2, "token"), acc = KasaHub.str(r2, "accountID"), cc = KasaHub.str(r2, "countryCode");
            if (token.isEmpty() || acc.isEmpty()) throw new Exception("VeSync: kein Token erhalten");
            if (!cc.isEmpty()) country = cc;
            return "{\"token\":" + KasaHub.q(token) + ",\"accountId\":" + KasaHub.q(acc) + ",\"country\":" + KasaHub.q(country) + ",\"region\":" + KasaHub.q(region) + "}";
        }
        throw new Exception("VeSync: Region-Wechsel klappt nicht");
    }

    static String loginError(int code, String msg) {
        String c = String.valueOf(code);
        if (c.startsWith("-11201")) return "auth:Passwort stimmt nicht (VeSync)";
        if (c.startsWith("-11202") || c.startsWith("-11200")) return "auth:VeSync-Konto nicht gefunden – E-Mail prüfen";
        return "VeSync-Anmeldung: Fehler " + code + (msg == null || msg.isEmpty() ? "" : " (" + msg + ")");
    }

    /** The account's devices (raw JSON of the server). auth = {token, accountId, country, region, terminal}. */
    public static String devices(String auth) throws Exception {
        String body = "{\"token\":" + KasaHub.q(KasaHub.str(auth, "token")) + ",\"accountID\":" + KasaHub.q(KasaHub.str(auth, "accountId"))
                + ",\"timeZone\":" + KasaHub.q(TZ) + ",\"method\":\"devices\",\"pageNo\":1,\"pageSize\":100,\"appVersion\":\"" + APP_VERSION
                + "\",\"phoneBrand\":" + KasaHub.q(PHONE_BRAND) + ",\"phoneOS\":" + KasaHub.q(PHONE_OS) + ",\"acceptLanguage\":\"de\",\"traceId\":\""
                + (System.currentTimeMillis() / 1000) + "\"}";
        return checked(post(base(KasaHub.str(auth, "region")) + "/cloud/v1/deviceManaged/devices", body, null));
    }

    /** One bypassV2 command to a device, e.g. getPurifierStatus, setSwitch, setPurifierMode, setLevel, addTimerV2. */
    public static String bypass(String auth, String cid, String configModule, String method, String dataJson) throws Exception {
        String terminal = KasaHub.str(auth, "terminal");
        String body = "{\"acceptLanguage\":\"de\",\"accountID\":" + KasaHub.q(KasaHub.str(auth, "accountId")) + ",\"appVersion\":\"VeSync " + APP_VERSION
                + "\",\"cid\":" + KasaHub.q(cid) + ",\"configModule\":" + KasaHub.q(configModule) + ",\"debugMode\":false,\"method\":\"bypassV2\""
                + ",\"phoneBrand\":" + KasaHub.q(PHONE_BRAND) + ",\"phoneOS\":" + KasaHub.q(PHONE_OS) + ",\"traceId\":" + KasaHub.q(trace(terminal))
                + ",\"timeZone\":" + KasaHub.q(TZ) + ",\"token\":" + KasaHub.q(KasaHub.str(auth, "token")) + ",\"userCountryCode\":" + KasaHub.q(KasaHub.str(auth, "country"))
                + ",\"deviceId\":" + KasaHub.q(cid) + ",\"configModel\":" + KasaHub.q(configModule)
                + ",\"payload\":{\"method\":" + KasaHub.q(method) + ",\"source\":\"APP\",\"data\":" + (dataJson == null || dataJson.isEmpty() ? "{}" : dataJson) + "}}";
        return checked(post(base(KasaHub.str(auth, "region")) + "/cloud/v2/deviceManaged/bypassV2", body, null));
    }

    /** A rejected token is reported as "token:" so the web side logs in again (with the stored hash) and retries. */
    static String checked(String r) throws Exception {
        int code = KasaHub.num(KasaHub.raw(r, "code"), 0);
        if (String.valueOf(code).startsWith("-11001") || code == -11012022 || code == 4001004) throw new Exception("token:VeSync-Anmeldung abgelaufen");
        if (code != 0) throw new Exception("VeSync meldet Fehler " + code + " " + KasaHub.str(r, "msg"));
        return r;
    }

    static String post(String url, String json, String unused) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(12000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        c.setRequestProperty("User-Agent", "okhttp/3.12.1");
        byte[] data = json.getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(data.length);
        try (OutputStream o = c.getOutputStream()) { o.write(data); }
        int status = c.getResponseCode();
        InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        if (in != null) try (InputStream i = in) {
            byte[] buf = new byte[8192];
            for (int n; (n = i.read(buf)) > 0 && b.size() < 1024 * 1024; ) b.write(buf, 0, n);
        }
        c.disconnect();
        if (status == 429) throw new Exception("VeSync: zu viele Anfragen – gleich nochmal");
        if (status >= 500) throw new Exception("VeSync-Server: HTTP " + status);
        if (status != 200 && b.size() == 0) throw new Exception("VeSync: HTTP " + status);
        return new String(b.toByteArray(), StandardCharsets.UTF_8);
    }
}
