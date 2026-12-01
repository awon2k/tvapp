package de.awon2k.tvapp;

import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;

/**
 * Optional replacement for the Amazon home screen.
 *
 * When the Amazon launcher's home screen comes to the front (Home key, end of an app,
 * TV switched on), we bring our launcher to the front instead. Other Amazon screens
 * (settings, app details, search) are left alone. Nothing on screen is read or stored
 * except the name of the last screen, which the settings page shows for troubleshooting.
 * It can be paused from the launcher's settings.
 */
public class HomeOverrideService extends AccessibilityService {

    static final String PREF_PAUSED = "override_paused";
    static final String PREF_LAST_WINDOW = "last_window";

    private static final String[] AMAZON_LAUNCHERS = {
            "com.amazon.tv.launcher",
            "com.amazon.firehomestarter",
    };

    private long lastStart;
    private String lastSaved = "";

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkgCs = event.getPackageName();
        CharSequence clsCs = event.getClassName();
        if (pkgCs == null) return;
        String pkg = pkgCs.toString();
        String cls = clsCs == null ? "" : clsCs.toString();

        SharedPreferences prefs = getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE);
        String seen = pkg + "/" + cls;
        if (!seen.equals(lastSaved)) {
            lastSaved = seen;
            prefs.edit().putString(PREF_LAST_WINDOW, seen).apply();
        }

        if (prefs.getBoolean(PREF_PAUSED, false)) return;
        if (!isAmazonHome(pkg, cls)) return;

        long now = SystemClock.elapsedRealtime();
        if (now - lastStart < 1500) return;
        lastStart = now;

        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        startActivity(i);
    }

    static boolean isAmazonHome(String pkg, String cls) {
        boolean amazon = false;
        for (String p : AMAZON_LAUNCHERS) {
            if (p.equals(pkg)) {
                amazon = true;
                break;
            }
        }
        if (!amazon) return false;
        String c = cls.toLowerCase();
        // Only the home screen itself, not settings, search or detail pages.
        return c.contains("home") && !c.contains("setting") && !c.contains("search") && !c.contains("detail");
    }

    @Override
    public void onInterrupt() {
    }
}
