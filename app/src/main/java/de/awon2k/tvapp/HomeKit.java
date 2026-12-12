package de.awon2k.tvapp;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;

/**
 * v48 – TV2K in Apple Home: the HomeKit bridge (HapServer) on one TV of the house, announced over Bonjour
 * (_hap._tcp). The page (homekit.js) chooses which devices it shows and sends the accessory database; what Home
 * or Siri switch comes back to the page as "hap:{…}". The bridge's keys, the paired controllers and the setup code stay
 * in this TV's private storage ("homekit"); the setup code is shown only on this TV and on the phone (PIN).
 */
final class HomeKit {
    static final int PORT = 51830;
    private static HomeKit instance;

    private final Context ctx;
    private final SharedPreferences prefs;
    private PhoneServer.Listener listener;
    private HapServer server;
    private int port;
    private NsdManager.RegistrationListener reg;
    private String error = "";
    private String name = "TV2K";
    // v48.4: what Home sent, until the page confirms it (a reload in between must not lose a Siri command)
    private final java.util.ArrayDeque<long[]> pendingAt = new java.util.ArrayDeque<>();      // [seq, time]
    private final java.util.Map<Long, String> pending = new java.util.HashMap<>();
    private long seq;

    private HomeKit(Context c) {
        ctx = c.getApplicationContext();
        prefs = ctx.getSharedPreferences("homekit", Context.MODE_PRIVATE);
        if (!prefs.contains("tv")) prefs.edit().putString("tv", HapCrypto.hex(HapCrypto.random(6))).apply();
    }

    static synchronized HomeKit get(Context c) {
        if (instance == null) instance = new HomeKit(c);
        return instance;
    }

    void listener(PhoneServer.Listener l) { listener = l; }

    private HapServer.Store store() {
        return new HapServer.Store() {
            @Override public String get(String k) { return prefs.getString("hap_" + k, null); }
            @Override public void put(String k, String v) {
                if (v == null) prefs.edit().remove("hap_" + k).apply(); else prefs.edit().putString("hap_" + k, v).apply();
            }
        };
    }

    /** This TV's own id among the TVs (which one runs the bridge is in the shared hapCfg). */
    String tvId() { return prefs.getString("tv", ""); }

    private boolean wanted;                                           // v48.7: on, but no device list yet – start with the first one

    synchronized void enable(boolean on) {
        boolean before = wanted;
        wanted = on;
        if (on == (server != null)) return;
        if (!on) {
            unannounce();
            server.stop();
            server = null;
            EventLog.add(ctx, "HomeKit: Bridge aus");
            return;
        }
        // v48.7: never let Home see an empty or half-loaded device list (it would delete the missing devices and
        // their rooms). Start with the list kept from last time; without one, wait until the page sends it.
        String doc = prefs.getString("hap_model_doc", null);
        if (doc == null) { if (!before) EventLog.add(ctx, "HomeKit: wartet auf die Geräteliste"); return; }
        start(doc, prefs.getString("hap_model_sig", ""), prefs.getString("hap_model_values", ""));
    }

    private void start(String doc, String sig, String values) {
        server = new HapServer(store(), (aid, iid, value) -> {
            try {
                String msg;
                synchronized (pending) {
                    long n = ++seq;
                    msg = "{\"seq\":" + n + ",\"aid\":" + aid + ",\"iid\":" + iid + ",\"v\":" + HapServer.MiniJson.literal(value) + "}";
                    pending.put(n, msg);
                    pendingAt.add(new long[] { n, System.currentTimeMillis() });
                    while (pendingAt.size() > 60) pending.remove(pendingAt.poll()[0]);
                }
                if (listener != null) listener.changed("hap:" + msg);
            } catch (Exception ignored) { }
        }, this::reannounce);
        server.setModel(doc, sig, values);
        try {
            try { port = server.start(PORT); } catch (java.io.IOException busy) { port = server.start(0); }
            error = "";
            announce();
            EventLog.add(ctx, "HomeKit: Bridge an (Port " + port + ")");
        } catch (Exception e) {
            error = "Bridge startet nicht: " + e.getMessage();
            server = null;
        }
    }

    /** The name iPhones see when adding the bridge; a change is announced again. */
    synchronized void name(String n) {
        if (n == null) return;
        n = n.replaceAll("[^\\p{L}\\p{N} -]", "").trim();
        if (n.isEmpty() || n.length() > 40 || n.equals(name)) return;
        name = n;
        if (server != null) reannounce();
    }

    /** The page handled a command. */
    void ack(long n) { synchronized (pending) { pending.remove(n); } }

    /** Commands of the last 30 s the page has not confirmed (it was reloading) – the page replays them once. */
    String pending() {
        StringBuilder b = new StringBuilder("[");
        long now = System.currentTimeMillis();
        synchronized (pending) {
            for (long[] p : pendingAt) {
                String m = pending.get(p[0]);
                if (m == null || now - p[1] > 30000) continue;
                b.append(b.length() > 1 ? "," : "").append(m);
            }
            pending.clear();
            pendingAt.clear();
        }
        return b.append("]").toString();
    }

    synchronized void model(String accessories, String sig, String values) {
        if (!sig.equals(prefs.getString("hap_model_sig", null)))     // kept for the next start (only when the structure changed)
            prefs.edit().putString("hap_model_doc", accessories).putString("hap_model_sig", sig).putString("hap_model_values", values).apply();
        if (server != null) server.setModel(accessories, sig, values);
        else if (wanted) start(accessories, sig, values);
    }

    synchronized void reset() {
        if (server != null) { server.reset(); return; }
        SharedPreferences.Editor e = prefs.edit();
        for (String k : prefs.getAll().keySet()) if (k.startsWith("hap_")) e.remove(k);
        e.apply();
    }

    synchronized String info() {
        try {
            JSONObject o = new JSONObject().put("tv", tvId()).put("running", server != null).put("error", error);
            if (server != null) {
                o.put("code", server.code()).put("uri", server.setupUri()).put("port", port).put("cn", server.configNumber());
                JSONArray ps = new JSONArray();
                for (Map.Entry<String, String[]> e : server.pairings().entrySet())
                    ps.put(new JSONObject().put("id", e.getKey().length() > 8 ? e.getKey().substring(0, 8) : e.getKey()).put("admin", "1".equals(e.getValue()[1])));
                o.put("pairings", ps).put("paired", ps.length() > 0).put("sessions", server.sessions.size());
            }
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ------------------------------------------------------------------ Bonjour

    private void announce() {
        NsdManager nsd = (NsdManager) ctx.getSystemService(Context.NSD_SERVICE);
        if (nsd == null || server == null) return;
        NsdServiceInfo si = new NsdServiceInfo();
        si.setServiceName(name);
        si.setServiceType("_hap._tcp");
        si.setPort(port);
        si.setAttribute("c#", String.valueOf(server.configNumber()));
        si.setAttribute("ff", "0");
        si.setAttribute("id", server.id());
        si.setAttribute("md", "TV2K");
        si.setAttribute("pv", "1.1");
        si.setAttribute("s#", "1");
        si.setAttribute("sf", server.paired() ? "0" : "1");
        si.setAttribute("ci", "2");
        si.setAttribute("sh", server.setupHash());
        reg = new NsdManager.RegistrationListener() {
            @Override public void onServiceRegistered(NsdServiceInfo s) { EventLog.add(ctx, "HomeKit: im WLAN sichtbar als " + s.getServiceName()); }
            @Override public void onRegistrationFailed(NsdServiceInfo s, int code) { error = "Bonjour-Anmeldung fehlgeschlagen (" + code + ")"; }
            @Override public void onServiceUnregistered(NsdServiceInfo s) { }
            @Override public void onUnregistrationFailed(NsdServiceInfo s, int code) { }
        };
        try { nsd.registerService(si, NsdManager.PROTOCOL_DNS_SD, reg); } catch (Exception e) { error = "Bonjour: " + e.getMessage(); }
    }

    private void unannounce() {
        NsdManager nsd = (NsdManager) ctx.getSystemService(Context.NSD_SERVICE);
        if (nsd != null && reg != null) try { nsd.unregisterService(reg); } catch (Exception ignored) { }
        reg = null;
    }

    /** Paired or not, a new config number: the record is announced again (Android cannot change it in place). */
    private void reannounce() {
        new Thread(() -> {
            synchronized (HomeKit.this) {
                if (server == null) return;
                unannounce();
                try { Thread.sleep(400); } catch (InterruptedException ignored) { }
                announce();
            }
        }, "hap-announce").start();
    }
}
