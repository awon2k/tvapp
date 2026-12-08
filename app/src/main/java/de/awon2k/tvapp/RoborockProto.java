package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.CRC32;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * The Roborock message format, protocol "1.0" (the S5 Max and most robots of its time), as spoken by the
 * robot on TCP port 58867 in the home network. Follows the open-source python-roborock library.
 *
 * One message: version "1.0" (3 bytes) · sequence (4) · random (4) · timestamp (4) · protocol (2)
 * · [payload length (2) · payload, AES-128-ECB with key md5(scrambled timestamp + local key + salt) · CRC32 (4)],
 * on TCP prefixed by its length (4). Plain Java, no Android – so it can be checked against the library on a PC.
 */
final class RoborockProto {
    static final String VERSION = "1.0";
    static final int HELLO_REQUEST = 0, HELLO_RESPONSE = 1, PING_REQUEST = 2, PING_RESPONSE = 3,
            GENERAL_REQUEST = 4, GENERAL_RESPONSE = 5, RPC_REQUEST = 101, RPC_RESPONSE = 102;
    private static final byte[] SALT = "TXdfu$jyZ#TZHsg4".getBytes(StandardCharsets.US_ASCII);

    private RoborockProto() { }

    static final class Msg {
        String version = VERSION;
        int seq, random, timestamp, protocol;
        byte[] payload;                                         // plain (decrypted); null = none
        boolean crc = true;                                     // v37.16: python-roborock adds the CRC32 also without payload
    }

    /** The robot scrambles the hex digits of the timestamp before hashing it into the key. */
    static String encodeTimestamp(long ts) {
        String h = String.format("%08x", ts & 0xffffffffL);
        int[] order = { 5, 6, 3, 7, 1, 2, 0, 4 };
        StringBuilder b = new StringBuilder(8);
        for (int i : order) b.append(h.charAt(i));
        return b.toString();
    }

    static byte[] messageKey(long ts, String localKey) throws Exception {
        MessageDigest md = MessageDigest.getInstance("MD5");
        md.update(encodeTimestamp(ts).getBytes(StandardCharsets.US_ASCII));
        md.update(localKey.getBytes(StandardCharsets.UTF_8));
        md.update(SALT);
        return md.digest();
    }

    private static byte[] aes(int mode, byte[] key, byte[] data) throws Exception {
        Cipher c = Cipher.getInstance("AES/ECB/PKCS5Padding");
        c.init(mode, new SecretKeySpec(key, "AES"));
        return c.doFinal(data);
    }

    /** v40.2: one message without the length (as sent over the cloud's MQTT). */
    static byte[] buildRaw(Msg m, String localKey) throws Exception {
        byte[] p = build(m, localKey);
        return java.util.Arrays.copyOfRange(p, 4, p.length);
    }

    /** v40.2: one message as it comes over MQTT (no length in front); null if it is not one. */
    static Msg parseRaw(byte[] frame, String localKey) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(ByteBuffer.allocate(4).putInt(frame.length).array());
        b.write(frame);
        List<Msg> l = parse(b, localKey);
        return l.isEmpty() ? null : l.get(0);
    }

    /** One message, length-prefixed for TCP. */
    static byte[] build(Msg m, String localKey) throws Exception {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(m.version.getBytes(StandardCharsets.US_ASCII), 0, 3);
        body.write(ByteBuffer.allocate(14).putInt(m.seq).putInt(m.random).putInt(m.timestamp).putShort((short) m.protocol).array());
        if (m.payload != null) {
            byte[] enc = m.payload.length == 0 ? new byte[0] : aes(Cipher.ENCRYPT_MODE, messageKey(m.timestamp, localKey), m.payload);
            body.write(ByteBuffer.allocate(2).putShort((short) enc.length).array());
            body.write(enc);
        }
        byte[] msg = body.toByteArray();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        boolean crc = m.payload != null || m.crc;
        int len = msg.length + (crc ? 4 : 0);
        out.write(ByteBuffer.allocate(4).putInt(len).array());
        out.write(msg);
        if (crc) {
            CRC32 c32 = new CRC32(); c32.update(msg);
            out.write(ByteBuffer.allocate(4).putInt((int) c32.getValue()).array());
        }
        return out.toByteArray();
    }

    /**
     * Takes whole messages off the front of {@code buf} (bytes received so far); returns them and leaves the rest in
     * the buffer for the next read. Broken or foreign data is skipped up to the next "1.0".
     */
    static List<Msg> parse(ByteArrayOutputStream buf, String localKey) throws Exception {
        List<Msg> out = new ArrayList<>();
        byte[] all = buf.toByteArray();
        int p = 0;
        while (all.length - p >= 4) {
            int len = ByteBuffer.wrap(all, p, 4).getInt();
            if (len < 17 || len > 1 << 20 || !isVersion(all, p + 4)) {         // out of step: find the next message
                int next = -1;
                for (int i = p + 1; i + 3 <= all.length; i++) if (isVersion(all, i)) { next = i - 4; break; }
                if (next < p + 1) { p = all.length; break; }
                p = next;
                continue;
            }
            if (all.length - p - 4 < len) break;                                    // not complete yet
            ByteBuffer b = ByteBuffer.wrap(all, p + 4, len);
            Msg m = new Msg();
            byte[] v = new byte[3]; b.get(v); m.version = new String(v, StandardCharsets.US_ASCII);
            m.seq = b.getInt(); m.random = b.getInt(); m.timestamp = b.getInt(); m.protocol = b.getShort() & 0xffff;
            if (b.remaining() >= 2) {
                int pl = b.getShort() & 0xffff;
                if (pl > 0 && b.remaining() >= pl) {
                    byte[] enc = new byte[pl]; b.get(enc);
                    m.payload = aes(Cipher.DECRYPT_MODE, messageKey(m.timestamp & 0xffffffffL, localKey), enc);
                } else m.payload = new byte[0];
            }
            out.add(m);
            p += 4 + len;
        }
        byte[] rest = java.util.Arrays.copyOfRange(all, Math.min(p, all.length), all.length);
        buf.reset();
        buf.write(rest, 0, rest.length);
        return out;
    }

    private static boolean isVersion(byte[] a, int i) {
        return i >= 0 && i + 3 <= a.length && a[i] == '1' && a[i + 1] == '.' && a[i + 2] == '0';
    }

    /** The JSON payload of one call: {"dps":{"101":"{\"id\":…,\"method\":…,\"params\":…}"},"t":…}. */
    static byte[] rpcPayload(int id, String method, String paramsJson, long ts) {
        String inner = "{\"id\":" + id + ",\"method\":" + quote(method) + ",\"params\":" + (paramsJson == null || paramsJson.isEmpty() ? "[]" : paramsJson) + "}";
        return ("{\"dps\":{\"101\":" + quote(inner) + "},\"t\":" + ts + "}").getBytes(StandardCharsets.UTF_8);
    }

    /** v40.2: a call that answers with a blob over MQTT (the map): with the "security" the robot encrypts it for. */
    static byte[] rpcPayload(int id, String method, String paramsJson, long ts, String endpoint, String nonceHex) {
        String inner = "{\"id\":" + id + ",\"method\":" + quote(method) + ",\"params\":" + (paramsJson == null || paramsJson.isEmpty() ? "[]" : paramsJson)
                + ",\"security\":{\"endpoint\":" + quote(endpoint) + ",\"nonce\":" + quote(nonceHex) + "}}";
        return ("{\"dps\":{\"101\":" + quote(inner) + "},\"t\":" + ts + "}").getBytes(StandardCharsets.UTF_8);
    }

    static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    // ------------------------------------------------------------------ the cloud (sign-in, list of robots)

    /** Plain Base64 (java.util.Base64 needs Android 8, the older sticks run 7.1). */
    static String base64(byte[] d) {
        String t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int n = (d[i] & 0xff) << 16 | (i + 1 < d.length ? (d[i + 1] & 0xff) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 0xff : 0);
            b.append(t.charAt(n >> 18 & 63)).append(t.charAt(n >> 12 & 63));
            b.append(i + 1 < d.length ? t.charAt(n >> 6 & 63) : '=').append(i + 2 < d.length ? t.charAt(n & 63) : '=');
        }
        return b.toString();
    }

    static String md5hex(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x & 0xff));
        return b.toString();
    }

    /** The "Hawk" header for requests to the Roborock IoT API (u, s, h from the sign-in; only GET without a body here). */
    static String hawk(String u, String s, String h, String path, long ts, String nonce) throws Exception {
        String pre = u + ":" + s + ":" + nonce + ":" + ts + ":" + md5hex(path) + "::";
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(h.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String m = base64(mac.doFinal(pre.getBytes(StandardCharsets.UTF_8)));
        return "Hawk id=\"" + u + "\",s=\"" + s + "\",ts=\"" + ts + "\",nonce=\"" + nonce + "\",mac=\"" + m + "\"";
    }
}
