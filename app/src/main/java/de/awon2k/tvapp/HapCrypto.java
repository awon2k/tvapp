package de.awon2k.tvapp;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * v48 – the cryptography of Apple's HomeKit Accessory Protocol, in plain Java so it runs on every Fire TV (minSdk 25 has
 * neither X25519, Ed25519 nor ChaCha20-Poly1305): SRP-6a (3072-bit group, SHA-512) for pair-setup, X25519 for pair-verify,
 * Ed25519 for the long-term keys, ChaCha20-Poly1305 (RFC 8439) for the sessions, HKDF-SHA512 and TLV8.
 * X25519/Ed25519 follow TweetNaCl (public domain).
 */
final class HapCrypto {
    private HapCrypto() { }

    static final SecureRandom RNG = new SecureRandom();

    static byte[] random(int n) { byte[] b = new byte[n]; RNG.nextBytes(b); return b; }

    static byte[] sha512(byte[]... parts) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-512");
            for (byte[] p : parts) md.update(p);
            return md.digest();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (byte[] p : parts) o.write(p, 0, p.length);
        return o.toByteArray();
    }

    static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x & 0xff)); return s.toString(); }

    static String base64(byte[] d) {
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder o = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int n = (d[i] & 0xff) << 16 | (i + 1 < d.length ? (d[i + 1] & 0xff) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 0xff : 0);
            o.append(abc.charAt(n >> 18 & 63)).append(abc.charAt(n >> 12 & 63));
            o.append(i + 1 < d.length ? abc.charAt(n >> 6 & 63) : '=').append(i + 2 < d.length ? abc.charAt(n & 63) : '=');
        }
        return o.toString();
    }

    /** A JSON string literal. */
    static String quote(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    static byte[] utf8(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    static boolean equal(byte[] a, byte[] b) {
        if (a == null || b == null || a.length != b.length) return false;
        int d = 0;
        for (int i = 0; i < a.length; i++) d |= a[i] ^ b[i];
        return d == 0;
    }

    // ------------------------------------------------------------------ HKDF-SHA512

    static byte[] hkdf(byte[] ikm, String salt, String info, int len) {
        try {
            Mac mac = Mac.getInstance("HmacSHA512");
            mac.init(new SecretKeySpec(utf8(salt).length == 0 ? new byte[64] : utf8(salt), "HmacSHA512"));
            byte[] prk = mac.doFinal(ikm);
            mac.init(new SecretKeySpec(prk, "HmacSHA512"));
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] t = new byte[0];
            for (int i = 1; out.size() < len; i++) {
                mac.update(t);
                mac.update(utf8(info));
                mac.update((byte) i);
                t = mac.doFinal();
                out.write(t, 0, t.length);
            }
            byte[] r = new byte[len];
            System.arraycopy(out.toByteArray(), 0, r, 0, len);
            return r;
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    // ------------------------------------------------------------------ TLV8

    static final class Tlv {
        static final int METHOD = 0, IDENTIFIER = 1, SALT = 2, PUBLIC_KEY = 3, PROOF = 4, ENCRYPTED_DATA = 5, STATE = 6, ERROR = 7,
                RETRY_DELAY = 8, CERTIFICATE = 9, SIGNATURE = 10, PERMISSIONS = 11, FRAGMENT_DATA = 12, FRAGMENT_LAST = 13, SEPARATOR = 255;
        static final int ERR_UNKNOWN = 1, ERR_AUTHENTICATION = 2, ERR_BACKOFF = 3, ERR_MAX_PEERS = 4, ERR_MAX_TRIES = 5, ERR_UNAVAILABLE = 6, ERR_BUSY = 7;

        /** Items in order; the same type twice in a row (a list) needs a separator item between them. */
        final List<int[]> types = new ArrayList<>();
        final List<byte[]> values = new ArrayList<>();

        Tlv add(int type, byte[] v) { types.add(new int[] { type }); values.add(v == null ? new byte[0] : v); return this; }
        Tlv add(int type, int b) { return add(type, new byte[] { (byte) b }); }

        byte[] get(int type) {
            for (int i = 0; i < types.size(); i++) if (types.get(i)[0] == type) return values.get(i);
            return null;
        }
        int getInt(int type) { byte[] v = get(type); return v == null || v.length == 0 ? -1 : v[0] & 0xff; }

        byte[] encode() {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            for (int i = 0; i < types.size(); i++) {
                int t = types.get(i)[0];
                byte[] v = values.get(i);
                int off = 0;
                do {                                                // longer than 255 bytes: in pieces of the same type
                    int n = Math.min(255, v.length - off);
                    o.write(t);
                    o.write(n);
                    o.write(v, off, n);
                    off += n;
                } while (off < v.length);
            }
            return o.toByteArray();
        }

        static Tlv decode(byte[] b) {
            Tlv r = new Tlv();
            int i = 0, last = -1;
            while (i + 2 <= b.length) {
                int t = b[i] & 0xff, n = b[i + 1] & 0xff;
                if (i + 2 + n > b.length) break;
                byte[] v = new byte[n];
                System.arraycopy(b, i + 2, v, 0, n);
                if (t == last && r.values.size() > 0 && r.values.get(r.values.size() - 1).length % 255 == 0 && r.values.get(r.values.size() - 1).length > 0) {
                    r.values.set(r.values.size() - 1, concat(r.values.get(r.values.size() - 1), v));   // a continued piece
                } else r.add(t, v);
                last = t;
                i += 2 + n;
            }
            return r;
        }
    }

    // ------------------------------------------------------------------ ChaCha20-Poly1305 (RFC 8439)

    static final class ChaCha {
        private static int rotl(int v, int c) { return (v << c) | (v >>> (32 - c)); }
        private static int le32(byte[] b, int o) { return (b[o] & 0xff) | (b[o + 1] & 0xff) << 8 | (b[o + 2] & 0xff) << 16 | (b[o + 3] & 0xff) << 24; }

        static void block(byte[] key, int counter, byte[] nonce, byte[] out) {
            int[] s = new int[16];
            s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
            for (int i = 0; i < 8; i++) s[4 + i] = le32(key, i * 4);
            s[12] = counter;
            for (int i = 0; i < 3; i++) s[13 + i] = le32(nonce, i * 4);
            int[] x = s.clone();
            for (int i = 0; i < 10; i++) {
                qr(x, 0, 4, 8, 12); qr(x, 1, 5, 9, 13); qr(x, 2, 6, 10, 14); qr(x, 3, 7, 11, 15);
                qr(x, 0, 5, 10, 15); qr(x, 1, 6, 11, 12); qr(x, 2, 7, 8, 13); qr(x, 3, 4, 9, 14);
            }
            for (int i = 0; i < 16; i++) {
                int v = x[i] + s[i];
                out[i * 4] = (byte) v; out[i * 4 + 1] = (byte) (v >>> 8); out[i * 4 + 2] = (byte) (v >>> 16); out[i * 4 + 3] = (byte) (v >>> 24);
            }
        }
        private static void qr(int[] x, int a, int b, int c, int d) {
            x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 16);
            x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 12);
            x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 8);
            x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 7);
        }
        static byte[] xor(byte[] key, int counter, byte[] nonce, byte[] in, int off, int len) {
            byte[] out = new byte[len], ks = new byte[64];
            for (int i = 0; i < len; i += 64) {
                block(key, counter + i / 64, nonce, ks);
                for (int j = 0; j < 64 && i + j < len; j++) out[i + j] = (byte) (in[off + i + j] ^ ks[j]);
            }
            return out;
        }

        private static final BigInteger P = BigInteger.ONE.shiftLeft(130).subtract(BigInteger.valueOf(5));
        private static BigInteger leNum(byte[] b, int off, int len) {
            byte[] be = new byte[len + 1];
            for (int i = 0; i < len; i++) be[len - i] = b[off + i];
            return new BigInteger(be);
        }
        static byte[] poly1305(byte[] key32, byte[] msg) {
            byte[] rb = new byte[16];
            System.arraycopy(key32, 0, rb, 0, 16);
            rb[3] &= 15; rb[7] &= 15; rb[11] &= 15; rb[15] &= 15; rb[4] &= (byte) 252; rb[8] &= (byte) 252; rb[12] &= (byte) 252;
            BigInteger r = leNum(rb, 0, 16), s = leNum(key32, 16, 16), acc = BigInteger.ZERO;
            for (int i = 0; i < msg.length; i += 16) {
                int n = Math.min(16, msg.length - i);
                byte[] blk = new byte[n + 1];
                System.arraycopy(msg, i, blk, 0, n);
                blk[n] = 1;
                acc = acc.add(leNum(blk, 0, n + 1)).multiply(r).mod(P);
            }
            acc = acc.add(s);
            byte[] be = acc.toByteArray(), tag = new byte[16];
            for (int i = 0; i < 16; i++) { int j = be.length - 1 - i; tag[i] = j >= 0 ? be[j] : 0; }
            return tag;
        }
        private static byte[] macData(byte[] aad, byte[] ct, int ctLen) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            o.write(aad, 0, aad.length);
            o.write(new byte[(16 - aad.length % 16) % 16], 0, (16 - aad.length % 16) % 16);
            o.write(ct, 0, ctLen);
            o.write(new byte[(16 - ctLen % 16) % 16], 0, (16 - ctLen % 16) % 16);
            for (int i = 0; i < 8; i++) o.write((int) ((long) aad.length >>> (8 * i)) & 0xff);
            for (int i = 0; i < 8; i++) o.write((int) ((long) ctLen >>> (8 * i)) & 0xff);
            return o.toByteArray();
        }
        /** ciphertext || 16-byte tag */
        static byte[] seal(byte[] key, byte[] nonce12, byte[] aad, byte[] plain) {
            byte[] otk = new byte[64];
            block(key, 0, nonce12, otk);
            byte[] ct = xor(key, 1, nonce12, plain, 0, plain.length);
            byte[] tag = poly1305(java.util.Arrays.copyOf(otk, 32), macData(aad, ct, ct.length));
            return concat(ct, tag);
        }
        /** null if the tag does not match */
        static byte[] open(byte[] key, byte[] nonce12, byte[] aad, byte[] sealed) {
            if (sealed.length < 16) return null;
            int n = sealed.length - 16;
            byte[] otk = new byte[64];
            block(key, 0, nonce12, otk);
            byte[] tag = poly1305(java.util.Arrays.copyOf(otk, 32), macData(aad, sealed, n));
            if (!equal(tag, java.util.Arrays.copyOfRange(sealed, n, sealed.length))) return null;
            return xor(key, 1, nonce12, sealed, 0, n);
        }
        /** HAP's nonces: 4 zero bytes, then a text ("PS-Msg05") or the 64-bit little-endian counter. */
        static byte[] nonce(String label) { byte[] l = utf8(label), n = new byte[12]; System.arraycopy(l, 0, n, 12 - l.length, l.length); return n; }
        static byte[] nonce(long counter) { byte[] n = new byte[12]; for (int i = 0; i < 8; i++) n[4 + i] = (byte) (counter >>> (8 * i)); return n; }
    }

    // ------------------------------------------------------------------ X25519 and Ed25519 (TweetNaCl)

    static final class Nacl {
        private static long[] gf(long... init) { long[] r = new long[16]; System.arraycopy(init, 0, r, 0, init.length); return r; }
        private static final long[] GF0 = gf(), GF1 = gf(1), C121665 = gf(0xDB41, 1);
        private static final long[] D = gf(0x78a3, 0x1359, 0x4dca, 0x75eb, 0xd8ab, 0x4141, 0x0a4d, 0x0070, 0xe898, 0x7779, 0x4079, 0x8cc7, 0xfe73, 0x2b6f, 0x6cee, 0x5203);
        private static final long[] D2 = gf(0xf159, 0x26b2, 0x9b94, 0xebd6, 0xb156, 0x8283, 0x149a, 0x00e0, 0xd130, 0xeef3, 0x80f2, 0x198e, 0xfce7, 0x56df, 0xd9dc, 0x2406);
        private static final long[] X = gf(0xd51a, 0x8f25, 0x2d60, 0xc956, 0xa7b2, 0x9525, 0xc760, 0x692c, 0xdc5c, 0xfdd6, 0xe231, 0xc0a4, 0x53fe, 0xcd6e, 0x36d3, 0x2169);
        private static final long[] Y = gf(0x6658, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666);
        private static final long[] I = gf(0xa0b0, 0x4a0e, 0x1b27, 0xc4ee, 0xe478, 0xad2f, 0x1806, 0x2f43, 0xd7a7, 0x3dfb, 0x0099, 0x2b4d, 0xdf0b, 0x4fc1, 0x2480, 0x2b83);
        private static final long[] L = { 0xed, 0xd3, 0xf5, 0x5c, 0x1a, 0x63, 0x12, 0x58, 0xd6, 0x9c, 0xf7, 0xa2, 0xde, 0xf9, 0xde, 0x14, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x10 };

        private static void set(long[] r, long[] a) { System.arraycopy(a, 0, r, 0, 16); }
        private static void car(long[] o) {
            for (int i = 0; i < 16; i++) {
                o[i] += 1L << 16;
                long c = o[i] >> 16;
                o[(i + 1) * (i < 15 ? 1 : 0)] += c - 1 + 37 * (c - 1) * (i == 15 ? 1 : 0);
                o[i] -= c << 16;
            }
        }
        private static void sel(long[] p, long[] q, int b) {
            long c = ~(b - 1);
            for (int i = 0; i < 16; i++) { long t = c & (p[i] ^ q[i]); p[i] ^= t; q[i] ^= t; }
        }
        private static void pack25519(byte[] o, long[] n) {
            long[] m = new long[16], t = n.clone();
            car(t); car(t); car(t);
            for (int j = 0; j < 2; j++) {
                m[0] = t[0] - 0xffed;
                for (int i = 1; i < 15; i++) { m[i] = t[i] - 0xffff - ((m[i - 1] >> 16) & 1); m[i - 1] &= 0xffff; }
                m[15] = t[15] - 0x7fff - ((m[14] >> 16) & 1);
                int b = (int) ((m[15] >> 16) & 1);
                m[14] &= 0xffff;
                sel(t, m, 1 - b);
            }
            for (int i = 0; i < 16; i++) { o[2 * i] = (byte) t[i]; o[2 * i + 1] = (byte) (t[i] >> 8); }
        }
        private static boolean neq(long[] a, long[] b) { byte[] c = new byte[32], d = new byte[32]; pack25519(c, a); pack25519(d, b); return !equal(c, d); }
        private static int par(long[] a) { byte[] d = new byte[32]; pack25519(d, a); return d[0] & 1; }
        private static void unpack25519(long[] o, byte[] n) {
            for (int i = 0; i < 16; i++) o[i] = (n[2 * i] & 0xff) + ((long) (n[2 * i + 1] & 0xff) << 8);
            o[15] &= 0x7fff;
        }
        private static void A(long[] o, long[] a, long[] b) { for (int i = 0; i < 16; i++) o[i] = a[i] + b[i]; }
        private static void Z(long[] o, long[] a, long[] b) { for (int i = 0; i < 16; i++) o[i] = a[i] - b[i]; }
        private static void M(long[] o, long[] a, long[] b) {
            long[] t = new long[31];
            for (int i = 0; i < 16; i++) for (int j = 0; j < 16; j++) t[i + j] += a[i] * b[j];
            for (int i = 0; i < 15; i++) t[i] += 38 * t[i + 16];
            System.arraycopy(t, 0, o, 0, 16);
            car(o); car(o);
        }
        private static void S(long[] o, long[] a) { M(o, a, a); }
        private static void inv(long[] o, long[] i) {
            long[] c = i.clone();
            for (int a = 253; a >= 0; a--) { S(c, c); if (a != 2 && a != 4) M(c, c, i); }
            set(o, c);
        }
        private static void pow2523(long[] o, long[] i) {
            long[] c = i.clone();
            for (int a = 250; a >= 0; a--) { S(c, c); if (a != 1) M(c, c, i); }
            set(o, c);
        }

        /** X25519: the shared secret of a private scalar and a public point (both 32 bytes). */
        static byte[] x25519(byte[] n, byte[] p) {
            byte[] z = n.clone(), q = new byte[32];
            z[31] = (byte) ((n[31] & 127) | 64);
            z[0] &= (byte) 248;
            long[] x = new long[16], a = gf(), b = gf(), c = gf(), d = gf(), e = gf(), f = gf();
            unpack25519(x, p);
            set(b, x);
            a[0] = d[0] = 1;
            for (int i = 254; i >= 0; --i) {
                int r = ((z[i >>> 3] & 0xff) >>> (i & 7)) & 1;
                sel(a, b, r); sel(c, d, r);
                A(e, a, c); Z(a, a, c); A(c, b, d); Z(b, b, d); S(d, e); S(f, a); M(a, c, a); M(c, b, e); A(e, a, c); Z(a, a, c);
                S(b, a); Z(c, d, f); M(a, c, C121665); A(a, a, d); M(c, c, a); M(a, d, f); M(d, b, x); S(b, e);
                sel(a, b, r); sel(c, d, r);
            }
            inv(c, c);
            M(a, a, c);
            pack25519(q, a);
            return q;
        }
        private static final byte[] BASE9 = new byte[32];
        static { BASE9[0] = 9; }
        static byte[] x25519Public(byte[] priv) { return x25519(priv, BASE9); }

        private static void add(long[][] p, long[][] q) {
            long[] a = gf(), b = gf(), c = gf(), d = gf(), t = gf(), e = gf(), f = gf(), g = gf(), h = gf();
            Z(a, p[1], p[0]); Z(t, q[1], q[0]); M(a, a, t);
            A(b, p[0], p[1]); A(t, q[0], q[1]); M(b, b, t);
            M(c, p[3], q[3]); M(c, c, D2);
            M(d, p[2], q[2]); A(d, d, d);
            Z(e, b, a); Z(f, d, c); A(g, d, c); A(h, b, a);
            M(p[0], e, f); M(p[1], h, g); M(p[2], g, f); M(p[3], e, h);
        }
        private static void cswap(long[][] p, long[][] q, int b) { for (int i = 0; i < 4; i++) sel(p[i], q[i], b); }
        private static void pack(byte[] r, long[][] p) {
            long[] tx = gf(), ty = gf(), zi = gf();
            inv(zi, p[2]); M(tx, p[0], zi); M(ty, p[1], zi);
            pack25519(r, ty);
            r[31] ^= (byte) (par(tx) << 7);
        }
        private static void scalarmult(long[][] p, long[][] q, byte[] s, int off) {
            set(p[0], GF0); set(p[1], GF1); set(p[2], GF1); set(p[3], GF0);
            for (int i = 255; i >= 0; --i) {
                int b = ((s[off + (i >>> 3)] & 0xff) >>> (i & 7)) & 1;
                cswap(p, q, b); add(q, p); add(p, p); cswap(p, q, b);
            }
        }
        private static long[][] pt() { return new long[][] { gf(), gf(), gf(), gf() }; }
        private static void scalarbase(long[][] p, byte[] s, int off) {
            long[][] q = pt();
            set(q[0], X); set(q[1], Y); set(q[2], GF1); M(q[3], X, Y);
            scalarmult(p, q, s, off);
        }
        private static void modL(byte[] r, int roff, long[] x) {
            long carry;
            for (int i = 63; i >= 32; --i) {
                carry = 0;
                int j;
                for (j = i - 32; j < i - 12; ++j) {
                    x[j] += carry - 16 * x[i] * L[j - (i - 32)];
                    carry = (x[j] + 128) >> 8;
                    x[j] -= carry << 8;
                }
                x[j] += carry;
                x[i] = 0;
            }
            carry = 0;
            for (int j = 0; j < 32; j++) { x[j] += carry - (x[31] >> 4) * L[j]; carry = x[j] >> 8; x[j] &= 255; }
            for (int j = 0; j < 32; j++) x[j] -= carry * L[j];
            for (int i = 0; i < 32; i++) { x[i + 1] += x[i] >> 8; r[roff + i] = (byte) (x[i] & 255); }
        }
        private static void reduce(byte[] r) {
            long[] x = new long[64];
            for (int i = 0; i < 64; i++) x[i] = r[i] & 0xff;
            java.util.Arrays.fill(r, (byte) 0);
            modL(r, 0, x);
        }

        /** Ed25519 public key (32 bytes) of a 32-byte seed. */
        static byte[] edPublic(byte[] seed) {
            byte[] d = sha512(seed), pk = new byte[32];
            d[0] &= (byte) 248; d[31] &= 127; d[31] |= 64;
            long[][] p = pt();
            scalarbase(p, d, 0);
            pack(pk, p);
            return pk;
        }

        /** Ed25519 signature (64 bytes) of msg with the 32-byte seed (and its public key). */
        static byte[] sign(byte[] seed, byte[] pk, byte[] msg) {
            byte[] d = sha512(seed);
            d[0] &= (byte) 248; d[31] &= 127; d[31] |= 64;
            byte[] r = sha512(java.util.Arrays.copyOfRange(d, 32, 64), msg);
            reduce(r);
            long[][] p = pt();
            scalarbase(p, r, 0);
            byte[] sig = new byte[64];
            pack(sig, p);
            byte[] h = sha512(java.util.Arrays.copyOf(sig, 32), pk, msg);
            reduce(h);
            long[] x = new long[64];
            for (int i = 0; i < 32; i++) x[i] = r[i] & 0xff;
            for (int i = 0; i < 32; i++) for (int j = 0; j < 32; j++) x[i + j] += (long) (h[i] & 0xff) * (d[j] & 0xff);
            modL(sig, 32, x);
            return sig;
        }

        private static boolean unpackneg(long[][] r, byte[] p) {
            long[] t = gf(), chk = gf(), num = gf(), den = gf(), den2 = gf(), den4 = gf(), den6 = gf();
            set(r[2], GF1);
            unpack25519(r[1], p);
            S(num, r[1]); M(den, num, D); Z(num, num, r[2]); A(den, r[2], den);
            S(den2, den); S(den4, den2); M(den6, den4, den2); M(t, den6, num); M(t, t, den);
            pow2523(t, t); M(t, t, num); M(t, t, den); M(t, t, den); M(r[0], t, den);
            S(chk, r[0]); M(chk, chk, den);
            if (neq(chk, num)) M(r[0], r[0], I);
            S(chk, r[0]); M(chk, chk, den);
            if (neq(chk, num)) return false;
            if (par(r[0]) == ((p[31] & 0xff) >>> 7)) Z(r[0], GF0, r[0]);
            M(r[3], r[0], r[1]);
            return true;
        }

        /** Checks an Ed25519 signature. */
        static boolean verify(byte[] pk, byte[] msg, byte[] sig) {
            if (pk == null || sig == null || pk.length != 32 || sig.length != 64) return false;
            long[][] p = pt(), q = pt();
            if (!unpackneg(q, pk)) return false;
            byte[] h = sha512(java.util.Arrays.copyOf(sig, 32), pk, msg);
            reduce(h);
            scalarmult(p, q, h, 0);
            scalarbase(q, sig, 32);
            add(p, q);
            byte[] t = new byte[32];
            pack(t, p);
            return equal(java.util.Arrays.copyOf(sig, 32), t);
        }
    }

    // ------------------------------------------------------------------ SRP-6a, the accessory side (RFC 5054, HomeKit's variant)

    static final class Srp {
        static final BigInteger N = new BigInteger(
                "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B"
                + "302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE6"
                + "49286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D"
                + "670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF695581718"
                + "3995497CEA956AE515D2261898FA051015728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7D"
                + "B3970F85A6E1E4C7ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C"
                + "BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF", 16);
        static final BigInteger G = BigInteger.valueOf(5);
        static final int LEN = 384;
        static final String USER = "Pair-Setup";

        static byte[] bytes(BigInteger v) {                       // unsigned, minimal
            byte[] b = v.toByteArray();
            return b.length > 1 && b[0] == 0 ? java.util.Arrays.copyOfRange(b, 1, b.length) : b;
        }
        static byte[] pad(BigInteger v, int len) {
            byte[] b = bytes(v), r = new byte[len];
            System.arraycopy(b, 0, r, len - b.length, b.length);
            return r;
        }
        static BigInteger num(byte[] b) { return new BigInteger(1, b); }

        static final BigInteger K = num(sha512(bytes(N), pad(G, LEN)));

        final byte[] salt = random(16);
        private final BigInteger v, b = num(random(32));
        final byte[] B;
        private byte[] key, m1;

        Srp(String code) {
            BigInteger x = num(sha512(salt, sha512(utf8(USER + ":" + code))));
            v = G.modPow(x, N);
            B = pad(K.multiply(v).add(G.modPow(b, N)).mod(N), LEN);
        }

        /** The controller's public key A and proof M1: true when they fit (then key() and proof() are set). */
        boolean check(byte[] aBytes, byte[] m1Given) {
            BigInteger A = num(aBytes);
            if (A.mod(N).signum() == 0) return false;
            byte[] Ab = pad(A, LEN);
            BigInteger u = num(sha512(Ab, B));
            BigInteger S = A.multiply(v.modPow(u, N)).modPow(b, N);
            byte[] k = sha512(pad(S, LEN));
            byte[] hn = sha512(bytes(N)), hg = sha512(bytes(G)), hx = new byte[64];
            for (int i = 0; i < 64; i++) hx[i] = (byte) (hn[i] ^ hg[i]);
            byte[] want = sha512(hx, sha512(utf8(USER)), salt, Ab, B, k);
            if (!equal(want, m1Given)) return false;
            key = k;
            m1 = sha512(Ab, want, k);
            return true;
        }
        byte[] key() { return key; }
        byte[] proof() { return m1; }
    }
}
