package de.awon2k.tvapp;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Functions the HTML interface may call as window.Android.* */
public class WebBridge {

    private static final String PREFS = "zuhause";

    private final Activity activity;
    private final WebView web;
    private final Map<String, String> imageCache = new HashMap<>();

    WebBridge(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    /** Installed TV apps as JSON: [{pkg, label, banner, icon}] — images as data URLs. */
    @JavascriptInterface
    public String getApps() {
        PackageManager pm = activity.getPackageManager();
        Map<String, ResolveInfo> found = new LinkedHashMap<>();
        collect(pm, Intent.CATEGORY_LEANBACK_LAUNCHER, found);
        collect(pm, Intent.CATEGORY_LAUNCHER, found);

        JSONArray out = new JSONArray();
        for (ResolveInfo ri : found.values()) {
            String pkg = ri.activityInfo.packageName;
            if (pkg.equals(activity.getPackageName())) continue;
            try {
                JSONObject o = new JSONObject();
                o.put("pkg", pkg);
                o.put("label", String.valueOf(ri.loadLabel(pm)));
                o.put("banner", image(pkg + ":banner", loadBanner(pm, ri), 320));
                o.put("icon", image(pkg + ":icon", ri.loadIcon(pm), 128));
                out.put(o);
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    @JavascriptInterface
    public boolean launch(String pkg) {
        PackageManager pm = activity.getPackageManager();
        Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
        if (i == null) i = pm.getLaunchIntentForPackage(pkg);
        if (i == null) return false;
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        return startSafely(i);
    }

    /** Opens the Fire TV system settings. */
    @JavascriptInterface
    public void openSystemSettings() {
        startSafely(new Intent(Settings.ACTION_SETTINGS));
    }

    @JavascriptInterface
    public void openAccessibilitySettings() {
        if (!startSafely(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))) {
            startSafely(new Intent(Settings.ACTION_SETTINGS));
        }
    }

    /** True when the Home-button override (accessibility service) is switched on. */
    @JavascriptInterface
    public boolean isOverrideServiceOn() {
        String enabled = Settings.Secure.getString(activity.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(activity, HomeOverrideService.class);
        return enabled.contains(me.flattenToString()) || enabled.contains(me.flattenToShortString());
    }

    /** The last screen the override service saw — helps to adjust it to new Fire OS versions. */
    @JavascriptInterface
    public String lastSeenWindow() {
        return prefs().getString("last_window", "");
    }

    @JavascriptInterface
    public String getVersion() {
        try {
            PackageInfo pi = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return pi.versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    /** Small key-value store shared with the native side. */
    @JavascriptInterface
    public String getPref(String key) {
        return prefs().getString("web_" + key, null);
    }

    @JavascriptInterface
    public void setPref(String key, String value) {
        prefs().edit().putString("web_" + key, value).apply();
    }

    // ---------------------------------------------------------------------

    private SharedPreferences prefs() {
        return activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private boolean startSafely(Intent i) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(i);
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    private static void collect(PackageManager pm, String category, Map<String, ResolveInfo> into) {
        Intent q = new Intent(Intent.ACTION_MAIN).addCategory(category);
        List<ResolveInfo> list = pm.queryIntentActivities(q, 0);
        for (ResolveInfo ri : list) {
            String pkg = ri.activityInfo.packageName;
            if (!into.containsKey(pkg)) into.put(pkg, ri);
        }
    }

    private static Drawable loadBanner(PackageManager pm, ResolveInfo ri) {
        Drawable d = ri.activityInfo.loadBanner(pm);
        if (d == null) {
            ApplicationInfo ai = ri.activityInfo.applicationInfo;
            d = ai.loadBanner(pm);
        }
        return d;
    }

    private String image(String key, Drawable d, int maxWidth) {
        if (d == null) return "";
        String cached = imageCache.get(key);
        if (cached != null) return cached;
        Bitmap bmp = toBitmap(d, maxWidth);
        if (bmp == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG, 100, bos);
        String url = "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
        imageCache.put(key, url);
        return url;
    }

    private static Bitmap toBitmap(Drawable d, int maxWidth) {
        int w = d.getIntrinsicWidth();
        int h = d.getIntrinsicHeight();
        if (w <= 0 || h <= 0) {
            w = maxWidth;
            h = maxWidth * 9 / 16;
        }
        if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null && w <= maxWidth) {
            return ((BitmapDrawable) d).getBitmap();
        }
        float scale = Math.min(1f, (float) maxWidth / w);
        int bw = Math.max(1, Math.round(w * scale));
        int bh = Math.max(1, Math.round(h * scale));
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        d.setBounds(0, 0, bw, bh);
        d.draw(c);
        return bmp;
    }
}
