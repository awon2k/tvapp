package de.awon2k.tvapp;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.PKCS8EncodedKeySpec;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * The TV's own small certificate authority, so the phone page can run over HTTPS – iPhone Safari only hands
 * motion sensors (laser pointer) to secure pages. The CA certificate is installed on the phone once
 * (it is offered at http://<tv>:8770/zuhause.crt); the server certificate for the TV's current address is
 * issued from it and renewed whenever the address changes. Keys never leave the app's private storage.
 */
final class Cert {
    private Cert() { }

    private static SSLContext context;
    private static String contextIp;

    /** DER bytes of the CA certificate (what the phone installs). */
    static synchronized byte[] caCertificate(Context c) throws Exception {
        ensureCa(c);
        return read(new File(dir(c), "ca.der"));
    }

    /** TLS for the current address; rebuilt when the TV's address changed. */
    static synchronized SSLContext context(Context c) throws Exception {
        String ip = SelfSetup.ownIp();
        if (ip.isEmpty()) throw new java.io.IOException("Kein WLAN");
        if (context != null && ip.equals(contextIp)) return context;
        ensureCa(c);
        File d = dir(c);
        File leafCert = new File(d, "leaf.der"), leafKey = new File(d, "leaf.key"), leafIp = new File(d, "leaf.ip");
        if (!leafCert.exists() || !leafIp.exists() || !ip.equals(new String(read(leafIp), StandardCharsets.UTF_8))) {
            PrivateKey caKey = privateKey(read(new File(d, "ca.key")));
            X509Certificate ca = x509(read(new File(d, "ca.der")));
            KeyPair kp = keys();
            byte[] der = certificate(name("Zuhause " + ip), kp.getPublic(), ca.getSubjectX500Principal().getEncoded(), caKey, false, ip, 800);
            write(leafCert, der);
            write(leafKey, kp.getPrivate().getEncoded());
            write(leafIp, ip.getBytes(StandardCharsets.UTF_8));
        }
        KeyStore ks = KeyStore.getInstance(KeyStore.getDefaultType());
        ks.load(null, null);
        char[] pass = "zuhause".toCharArray();
        ks.setKeyEntry("tls", privateKey(read(leafKey)), pass,
                new Certificate[] { x509(read(leafCert)), x509(read(new File(d, "ca.der"))) });
        KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        kmf.init(ks, pass);
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(kmf.getKeyManagers(), null, new SecureRandom());
        context = ctx;
        contextIp = ip;
        return ctx;
    }

    private static void ensureCa(Context c) throws Exception {
        File d = dir(c), cert = new File(d, "ca.der"), key = new File(d, "ca.key");
        if (cert.exists() && key.exists()) return;
        KeyPair kp = keys();
        byte[] subject = name("Zuhause " + PhoneServer.deviceName(c));
        write(cert, certificate(subject, kp.getPublic(), subject, kp.getPrivate(), true, null, 3650));
        write(key, kp.getPrivate().getEncoded());
    }

    // ------------------------------------------------------------------ X.509 by hand (DER)

    private static byte[] certificate(byte[] subject, PublicKey pub, byte[] issuer, PrivateKey signer, boolean ca, String ip, int days)
            throws Exception {
        byte[] alg = seq(oid("1.2.840.113549.1.1.11"), new byte[] { 0x05, 0x00 });          // sha256WithRSAEncryption
        long now = System.currentTimeMillis();
        byte[] validity = seq(time(new Date(now - 86_400_000L)), time(new Date(now + days * 86_400_000L)));
        byte[] ext;
        if (ca) {
            ext = seq(
                    extension("2.5.29.19", true, seq(new byte[] { 0x01, 0x01, (byte) 0xFF })),   // CA: true
                    extension("2.5.29.15", true, new byte[] { 0x03, 0x02, 0x01, 0x06 }));       // keyCertSign, cRLSign
        } else {
            byte[] addr = InetAddress.getByName(ip).getAddress();
            ext = seq(
                    extension("2.5.29.19", false, seq()),
                    extension("2.5.29.15", true, new byte[] { 0x03, 0x02, 0x05, (byte) 0xA0 }), // digitalSignature, keyEncipherment
                    extension("2.5.29.37", false, seq(oid("1.3.6.1.5.5.7.3.1"))),               // serverAuth
                    extension("2.5.29.17", false, seq(tlv(0x87, addr))));                      // subjectAltName: IP
        }
        byte[] serial = tlv(0x02, new BigInteger(64, new SecureRandom()).setBit(62).toByteArray());
        byte[] tbs = seq(tlv(0xA0, tlv(0x02, new byte[] { 2 })), serial, alg, issuer, validity, subject, pub.getEncoded(), tlv(0xA3, ext));
        Signature s = Signature.getInstance("SHA256withRSA");
        s.initSign(signer);
        s.update(tbs);
        byte[] sig = s.sign();
        byte[] bits = new byte[sig.length + 1];
        System.arraycopy(sig, 0, bits, 1, sig.length);
        return seq(tbs, alg, tlv(0x03, bits));
    }

    private static byte[] name(String cn) {
        return seq(tlv(0x31, seq(oid("2.5.4.3"), tlv(0x0C, cn.getBytes(StandardCharsets.UTF_8)))));
    }

    private static byte[] extension(String id, boolean critical, byte[] value) {
        return critical ? seq(oid(id), new byte[] { 0x01, 0x01, (byte) 0xFF }, tlv(0x04, value)) : seq(oid(id), tlv(0x04, value));
    }

    private static byte[] time(Date d) {
        SimpleDateFormat f = new SimpleDateFormat("yyMMddHHmmss'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return tlv(0x17, f.format(d).getBytes(StandardCharsets.US_ASCII));
    }

    private static byte[] oid(String dotted) {
        String[] p = dotted.split("\\.");
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(Integer.parseInt(p[0]) * 40 + Integer.parseInt(p[1]));
        for (int i = 2; i < p.length; i++) {
            long v = Long.parseLong(p[i]);
            byte[] tmp = new byte[10];
            int n = 0;
            do { tmp[n++] = (byte) (v & 0x7F); v >>= 7; } while (v > 0);
            for (int k = n - 1; k >= 0; k--) b.write(tmp[k] | (k > 0 ? 0x80 : 0));
        }
        return tlv(0x06, b.toByteArray());
    }

    private static byte[] seq(byte[]... parts) { return tlv(0x30, concat(parts)); }

    private static byte[] tlv(int tag, byte[] value) {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(tag);
        int len = value.length;
        if (len < 128) b.write(len);
        else if (len < 256) { b.write(0x81); b.write(len); }
        else if (len < 65536) { b.write(0x82); b.write(len >> 8); b.write(len & 0xFF); }
        else { b.write(0x83); b.write(len >> 16); b.write((len >> 8) & 0xFF); b.write(len & 0xFF); }
        b.write(value, 0, len);
        return b.toByteArray();
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        for (byte[] p : parts) b.write(p, 0, p.length);
        return b.toByteArray();
    }

    // ------------------------------------------------------------------ files and keys

    private static KeyPair keys() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");
        g.initialize(2048, new SecureRandom());
        return g.generateKeyPair();
    }

    private static PrivateKey privateKey(byte[] pkcs8) throws Exception {
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
    }

    private static X509Certificate x509(byte[] der) throws Exception {
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new java.io.ByteArrayInputStream(der));
    }

    private static File dir(Context c) {
        File d = new File(c.getFilesDir(), "tls");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    private static byte[] read(File f) throws IOException {
        try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toByteArray();
        }
    }

    private static void write(File f, byte[] b) throws IOException {
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); }
    }
}
