package de.awon2k.tvapp;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;

/**
 * v40.2 – reads the robot's map ("rr" format, as python-roborock / vacuum-map-parser read it) into what the TV draws:
 * where the robot is, the dock, the way it went (thinned out) and each room's middle and size. Coordinates stay in
 * the robot's own units (mm-like; one map pixel = 50); the TV fits them onto its own floor plan.
 */
final class RoborockMapData {
    private RoborockMapData() { }

    static final int CHARGER = 1, IMAGE = 2, PATH = 3, ROBOT = 8, NO_GO = 9, WALLS = 10, NO_MOP = 12;   // v49.1: + the app's no-go zones and walls

    static int i16(byte[] a, int p) { return (a[p] & 0xff) | (a[p + 1] & 0xff) << 8; }
    static int i32(byte[] a, int p) { return (a[p] & 0xff) | (a[p + 1] & 0xff) << 8 | (a[p + 2] & 0xff) << 16 | (a[p + 3] & 0xff) << 24; }

    /** {robot:[x,y,a], charger:[x,y], path:[[x,y]…], rooms:{"16":[cx,cy,x0,y0,x1,y1,pixels]}, room: 16,
     *  v49.1: walls:[[x0,y0,x1,y1]…], nogo:[[x0,y0,…,x3,y3]…], nomop:[[…]…] (all in robot units)} */
    static JSONObject summary(byte[] raw, int maxPath) throws Exception {
        if (raw.length < 20 || raw[0] != 'r' || raw[1] != 'r') throw new IOException("Unbekanntes Kartenformat");
        JSONObject out = new JSONObject();
        int pos = i16(raw, 2);
        int imgStart = -1;
        int[] path = null;
        while (pos + 8 <= raw.length) {
            int hl = i16(raw, pos + 2), type = i16(raw, pos), dl = i32(raw, pos + 4), ds = pos + hl;
            if (hl < 8 || dl < 0 || ds + dl > raw.length) break;
            switch (type) {
                case CHARGER: case ROBOT: {
                    JSONArray p = new JSONArray().put(i32(raw, ds)).put(i32(raw, ds + 4));
                    if (dl > 8) { int a = i32(raw, ds + 8); if (a > 0xff) a = (a & 0xff) - 256; p.put(a); }
                    out.put(type == ROBOT ? "robot" : "charger", p);
                    break;
                }
                case IMAGE: imgStart = pos; break;
                case PATH: {
                    int n = dl / 4;
                    path = new int[n * 2];
                    for (int i = 0; i < n; i++) { path[2 * i] = i16(raw, pos + 0x14 + 4 * i); path[2 * i + 1] = i16(raw, pos + 0x14 + 4 * i + 2); }
                    break;
                }
                case WALLS: case NO_GO: case NO_MOP: {                              // v49.1: count at header +8; walls 4 int16, zones 8 int16
                    int cnt = i16(raw, pos + 8), each = type == WALLS ? 4 : 8;
                    JSONArray list = new JSONArray();
                    for (int i = 0; i < cnt && ds + (i + 1) * each * 2 <= ds + dl; i++) {
                        JSONArray z = new JSONArray();
                        for (int j = 0; j < each; j++) z.put(i16(raw, ds + (i * each + j) * 2));
                        list.put(z);
                    }
                    out.put(type == WALLS ? "walls" : type == NO_GO ? "nogo" : "nomop", list);
                    break;
                }
                default: break;
            }
            pos = ds + dl;
        }
        if (path != null) out.put("path", thin(path, maxPath));
        if (imgStart >= 0) rooms(raw, imgStart, out);
        return out;
    }

    /** Every point at least 120 apart; at most max points (the newest kept). */
    static JSONArray thin(int[] p, int max) {
        JSONArray all = new JSONArray();
        int lx = Integer.MIN_VALUE, ly = 0;
        for (int i = 0; i + 1 < p.length; i += 2) {
            int x = p[i], y = p[i + 1];
            if (lx != Integer.MIN_VALUE && Math.hypot(x - lx, y - ly) < 120 && i + 2 < p.length) continue;
            all.put(new JSONArray().put(x).put(y));
            lx = x; ly = y;
        }
        if (all.length() <= max) return all;
        JSONArray tail = new JSONArray();
        for (int i = all.length() - max; i < all.length(); i++) tail.put(all.opt(i));
        return tail;
    }

    /** The image: one byte a pixel; (b & 7) == 7 is room b >> 3 (not 0xff "inside", not 0x07 "scanned"). */
    private static void rooms(byte[] raw, int start, JSONObject out) throws Exception {
        int hl = i16(raw, start + 2), dl = i32(raw, start + 4), ds = start + hl;
        int top = i32(raw, start + hl - 16), left = i32(raw, start + hl - 12), h = i32(raw, start + hl - 8), w = i32(raw, start + hl - 4);
        if (w <= 0 || h <= 0 || (long) w * h > dl) return;
        long[] sx = new long[32], sy = new long[32];
        int[] n = new int[32], x0 = new int[32], y0 = new int[32], x1 = new int[32], y1 = new int[32];
        for (int y = 0; y < h; y++) {
            int row = ds + y * w;
            for (int x = 0; x < w; x++) {
                int b = raw[row + x] & 0xff;
                if (b == 0xff || b == 0x07 || (b & 7) != 7) continue;
                int r = b >> 3;
                if (n[r] == 0) { x0[r] = x1[r] = x; y0[r] = y1[r] = y; }
                else { if (x < x0[r]) x0[r] = x; if (x > x1[r]) x1[r] = x; if (y < y0[r]) y0[r] = y; if (y > y1[r]) y1[r] = y; }
                n[r]++; sx[r] += x; sy[r] += y;
            }
        }
        JSONObject rooms = new JSONObject();
        for (int r = 1; r < 32; r++) {
            if (n[r] < 20) continue;                                            // a few stray pixels are no room
            rooms.put(String.valueOf(r), new JSONArray().put(Math.round((sx[r] / (double) n[r] + left) * 50)).put(Math.round((sy[r] / (double) n[r] + top) * 50))
                    .put((x0[r] + left) * 50).put((y0[r] + top) * 50).put((x1[r] + left) * 50).put((y1[r] + top) * 50).put(n[r]));
        }
        out.put("rooms", rooms);
        JSONArray rb = out.optJSONArray("robot");
        if (rb != null) {                                                       // which room it is in now
            int px = (int) Math.round(rb.getInt(0) / 50.0) - left, py = (int) Math.round(rb.getInt(1) / 50.0) - top;
            if (px >= 0 && py >= 0 && px < w && py < h) {
                int b = raw[ds + py * w + px] & 0xff;
                if (b != 0xff && b != 0x07 && (b & 7) == 7) out.put("room", b >> 3);
            }
        }
    }
}
