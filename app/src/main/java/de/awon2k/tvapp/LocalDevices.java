package de.awon2k.tvapp;

import android.content.Context;
import android.net.wifi.WifiManager;

import org.json.JSONArray;

import java.net.DatagramPacket;
import java.net.InetAddress;
import java.net.MulticastSocket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** Finds devices in the home network with SSDP (the discovery Sonos and many TVs answer to). */
final class LocalDevices {

    private LocalDevices() {
    }

    /**
     * Sends an SSDP M-SEARCH for the given search target and returns the LOCATION URLs that answer,
     * as a JSON array of strings.
     */
    static String ssdp(Context ctx, String searchTarget, int timeoutMs) throws Exception {
        WifiManager wifi = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        WifiManager.MulticastLock lock = wifi == null ? null : wifi.createMulticastLock("zuhause-ssdp");
        Set<String> locations = new LinkedHashSet<>();
        MulticastSocket socket = null;
        try {
            if (lock != null) {
                lock.setReferenceCounted(false);
                lock.acquire();
            }
            socket = new MulticastSocket();
            socket.setSoTimeout(400);
            String msg = "M-SEARCH * HTTP/1.1\r\n"
                    + "HOST: 239.255.255.250:1900\r\n"
                    + "MAN: \"ssdp:discover\"\r\n"
                    + "MX: 1\r\n"
                    + "ST: " + searchTarget + "\r\n\r\n";
            byte[] out = msg.getBytes(StandardCharsets.US_ASCII);
            InetAddress group = InetAddress.getByName("239.255.255.250");
            long end = System.currentTimeMillis() + timeoutMs;
            long nextSend = 0;
            byte[] buf = new byte[2048];
            while (System.currentTimeMillis() < end) {
                if (System.currentTimeMillis() >= nextSend) {
                    socket.send(new DatagramPacket(out, out.length, group, 1900));
                    nextSend = System.currentTimeMillis() + 1000;
                }
                try {
                    DatagramPacket in = new DatagramPacket(buf, buf.length);
                    socket.receive(in);
                    String text = new String(in.getData(), 0, in.getLength(), StandardCharsets.US_ASCII);
                    for (String line : text.split("\r\n")) {
                        if (line.toLowerCase(Locale.ROOT).startsWith("location:")) {
                            locations.add(line.substring(9).trim());
                        }
                    }
                } catch (SocketTimeoutException ignored) {
                }
            }
        } finally {
            if (socket != null) socket.close();
            if (lock != null && lock.isHeld()) lock.release();
        }
        JSONArray arr = new JSONArray();
        for (String l : locations) arr.put(l);
        return arr.toString();
    }
}
