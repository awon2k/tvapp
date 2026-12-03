package de.awon2k.tvapp;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.SparseArray;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Govee lights that only speak Bluetooth (e.g. the H6125 strips behind the wardrobe), with the Fire TV as the
 * Bluetooth "phone". Govee's light protocol: 20-byte packets written to one characteristic, 0x33 + command + data,
 * zero-padded, last byte the XOR of the first 19. The packets are built in the page (govee.js); this class only finds
 * the lights and delivers packets.
 *
 * One operation at a time on its own thread. A connection is kept for a little while after a command (so dimming with
 * CH +/− does not reconnect for every step) and then closed, so the Govee app on a phone can still connect.
 */
@SuppressLint("MissingPermission")
final class GoveeBle {
    static final UUID SERVICE = UUID.fromString("00010203-0405-0607-0809-0a0b0c0d1910");
    static final UUID WRITE = UUID.fromString("00010203-0405-0607-0809-0a0b0c0d2b11");
    private static final Pattern MAC = Pattern.compile("^[0-9A-F]{2}(:[0-9A-F]{2}){5}$");
    private static final Pattern GOVEE_NAME = Pattern.compile("(?i)(govee|ihoment|gbk_|minger|_h6\\d{3}|^h6\\d{3})");
    private static final long IDLE_CLOSE_MS = 25_000;

    private static final ExecutorService ONE = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final Map<String, Link> LINKS = new LinkedHashMap<>();

    private GoveeBle() {}

    // ------------------------------------------------------------------ what is missing

    static BluetoothAdapter adapter(Context c) {
        BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    static boolean canScan(Context c) {
        return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    /** {"bluetooth":…, "on":…, "permission":…, "location":…} – shown in the phone app's setup. */
    static String status(Context c) {
        try {
            BluetoothAdapter a = adapter(c);
            boolean loc = true;
            LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null && Build.VERSION.SDK_INT >= 28) loc = lm.isLocationEnabled();
            return new JSONObject().put("bluetooth", a != null).put("on", a != null && a.isEnabled())
                    .put("permission", canScan(c)).put("location", loc).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ------------------------------------------------------------------ finding the lights

    /** Listens for Bluetooth lights for ms milliseconds; Govee ones first. JSON [{address, name, rssi, govee}]. */
    static String scan(Context c, int ms) throws Exception {
        BluetoothAdapter a = adapter(c);
        if (a == null) throw new Exception("Dieser Fire TV hat kein Bluetooth");
        if (!a.isEnabled()) throw new Exception("Bluetooth ist aus");
        if (!canScan(c)) throw new Exception("permission");
        BluetoothLeScanner sc = a.getBluetoothLeScanner();
        if (sc == null) throw new Exception("Bluetooth-Suche nicht verfügbar");
        final Map<String, JSONObject> found = new LinkedHashMap<>();
        final String[] failed = { null };
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                try {
                    BluetoothDevice d = r.getDevice();
                    String name = r.getScanRecord() != null ? r.getScanRecord().getDeviceName() : null;
                    if (name == null) name = d.getName();
                    boolean govee = (name != null && GOVEE_NAME.matcher(name).find());
                    SparseArray<byte[]> man = r.getScanRecord() != null ? r.getScanRecord().getManufacturerSpecificData() : null;
                    if (man != null) for (int i = 0; i < man.size(); i++) {           // Govee: "x3 88 EC 00 …" (id 0x88x3, then EC)
                        int id = man.keyAt(i);
                        byte[] v = man.valueAt(i);
                        if (id == 0xEC88 || ((id & 0xFF00) == 0x8800 && v != null && v.length > 0 && (v[0] & 0xFF) == 0xEC)) govee = true;
                    }
                    if (name == null && !govee) return;
                    synchronized (found) {                                            // keep the strongest signal seen
                        JSONObject old = found.get(d.getAddress());
                        int rssi = old == null ? r.getRssi() : Math.max(old.optInt("rssi", -127), r.getRssi());
                        found.put(d.getAddress(), new JSONObject().put("address", d.getAddress())
                                .put("name", name == null ? (old != null ? old.optString("name") : "") : name).put("rssi", rssi)
                                .put("govee", govee || (old != null && old.optBoolean("govee"))));
                    }
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onScanFailed(int code) { failed[0] = "Bluetooth-Suche fehlgeschlagen (" + code + ")"; }
        };
        ScanSettings set = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        MAIN.post(() -> { try { sc.startScan(null, set, cb); } catch (Exception e) { failed[0] = e.getMessage(); } });
        Thread.sleep(Math.max(2000, Math.min(25000, ms)));
        MAIN.post(() -> { try { sc.stopScan(cb); } catch (Exception ignored) { } });
        if (failed[0] != null) throw new Exception(failed[0].contains("(1)") ? "Es sucht schon – bitte kurz warten" : failed[0]);
        JSONArray out = new JSONArray();
        synchronized (found) {
            for (JSONObject o : found.values()) if (o.optBoolean("govee")) out.put(o);
            for (JSONObject o : found.values()) if (!o.optBoolean("govee")) out.put(o);
        }
        return out.toString();
    }

    // ------------------------------------------------------------------ sending

    /** Writes the packets (hex, comma separated, 20 bytes each) to the light; queued, one light at a time. */
    static void send(Context c, String address, String hex, Done done) {
        ONE.execute(() -> {
            String err = null;
            try {
                String mac = address.toUpperCase();
                if (!MAC.matcher(mac).matches()) throw new Exception("Ungültige Adresse");
                byte[][] packets = parse(hex);
                try {
                    write(c, mac, packets);
                } catch (Exception first) {                                    // a dropped link is common: once more, fresh
                    drop(mac);
                    Thread.sleep(400);
                    write(c, mac, packets);
                }
            } catch (Exception e) {
                err = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            }
            done.done(err);
        });
    }

    interface Done { void done(String error); }

    private static byte[][] parse(String hex) throws Exception {
        String[] parts = hex.split(",");
        if (parts.length == 0 || parts.length > 12) throw new Exception("Zu viele Pakete");
        byte[][] out = new byte[parts.length][];
        for (int i = 0; i < parts.length; i++) {
            String p = parts[i].trim();
            if (p.length() != 40) throw new Exception("Paket muss 20 Bytes haben");
            byte[] b = new byte[20];
            for (int k = 0; k < 20; k++) b[k] = (byte) Integer.parseInt(p.substring(k * 2, k * 2 + 2), 16);
            out[i] = b;
        }
        return out;
    }

    private static void write(Context c, String mac, byte[][] packets) throws Exception {
        Link l = link(c, mac);
        for (byte[] p : packets) {
            l.write(p);
            Thread.sleep(40);
        }
        l.touch();
    }

    private static Link link(Context c, String mac) throws Exception {
        Link l = LINKS.get(mac);
        if (l != null && l.ready()) return l;
        if (l != null) drop(mac);
        BluetoothAdapter a = adapter(c);
        if (a == null) throw new Exception("Dieser Fire TV hat kein Bluetooth");
        if (!a.isEnabled()) throw new Exception("Bluetooth ist aus");
        l = new Link(mac);
        l.open(c, a.getRemoteDevice(mac));
        LINKS.put(mac, l);
        return l;
    }

    private static void drop(String mac) {
        Link l = LINKS.remove(mac);
        if (l != null) l.close();
    }

    /** One GATT connection to one light. Callbacks come on a binder thread; the queue thread waits for them. */
    private static final class Link extends BluetoothGattCallback {
        final String mac;
        volatile BluetoothGatt gatt;
        volatile BluetoothGattCharacteristic ch;
        volatile boolean connected;
        volatile CountDownLatch connectWait, servicesWait, writeWait;
        volatile int lastStatus;
        final Runnable idle = this::idleClose;

        Link(String mac) { this.mac = mac; }

        boolean ready() { return connected && gatt != null && ch != null; }

        void open(Context c, BluetoothDevice d) throws Exception {
            connectWait = new CountDownLatch(1);
            gatt = Build.VERSION.SDK_INT >= 23 ? d.connectGatt(c, false, this, BluetoothDevice.TRANSPORT_LE) : d.connectGatt(c, false, this);
            if (gatt == null) throw new Exception("Verbindung nicht möglich");
            if (!connectWait.await(10, TimeUnit.SECONDS) || !connected) {
                close();
                throw new Exception("Licht antwortet nicht – in Reichweite? Ist die Govee-App auf dem Handy gerade damit verbunden?");
            }
            servicesWait = new CountDownLatch(1);
            if (!gatt.discoverServices() || !servicesWait.await(8, TimeUnit.SECONDS)) {
                close();
                throw new Exception("Licht meldet seine Dienste nicht");
            }
            BluetoothGattService s = gatt.getService(SERVICE);
            if (s != null) ch = s.getCharacteristic(WRITE);
            if (ch == null) for (BluetoothGattService any : gatt.getServices()) {   // some firmware puts it elsewhere
                BluetoothGattCharacteristic x = any.getCharacteristic(WRITE);
                if (x != null) { ch = x; break; }
            }
            if (ch == null) { close(); throw new Exception("Kein Govee-Licht (Steuer-Kanal fehlt)"); }
        }

        void write(byte[] p) throws Exception {
            if (!ready()) throw new Exception("Verbindung verloren");
            writeWait = new CountDownLatch(1);
            ch.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
            ch.setValue(p);
            boolean ok = gatt.writeCharacteristic(ch);
            if (!ok) {                                                          // busy: give it a moment, once
                Thread.sleep(120);
                ok = gatt.writeCharacteristic(ch);
            }
            if (!ok) throw new Exception("Senden abgelehnt");
            if (!writeWait.await(3, TimeUnit.SECONDS)) throw new Exception("Keine Bestätigung vom Licht");
            if (lastStatus != BluetoothGatt.GATT_SUCCESS) throw new Exception("Licht hat abgelehnt (" + lastStatus + ")");
        }

        void touch() {
            MAIN.removeCallbacks(idle);
            MAIN.postDelayed(idle, IDLE_CLOSE_MS);
        }

        void idleClose() { ONE.execute(() -> { if (LINKS.get(mac) == this) drop(mac); }); }

        void close() {
            MAIN.removeCallbacks(idle);
            connected = false;
            BluetoothGatt g = gatt;
            gatt = null;
            ch = null;
            if (g != null) {
                try { g.disconnect(); } catch (Exception ignored) { }
                try { g.close(); } catch (Exception ignored) { }
            }
        }

        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            connected = state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS;
            CountDownLatch w = connectWait;
            if (w != null) w.countDown();
            if (!connected) {
                CountDownLatch s = servicesWait, x = writeWait;
                if (s != null) s.countDown();
                if (x != null) { lastStatus = -1; x.countDown(); }
            }
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            CountDownLatch w = servicesWait;
            if (w != null) w.countDown();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            lastStatus = status;
            CountDownLatch w = writeWait;
            if (w != null) w.countDown();
        }
    }
}
