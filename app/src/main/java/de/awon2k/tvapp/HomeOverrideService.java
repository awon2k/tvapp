package de.awon2k.tvapp;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import org.json.JSONObject;

/**
 * Optional replacement for the Amazon home screen.
 *
 * When the Amazon launcher's home screen comes to the front (Home key, end of an app,
 * TV switched on), we bring our launcher to the front instead. Other Amazon screens
 * (settings, app details, search) are left alone. Nothing on screen is read or stored
 * except the name of the last screen, which the settings page shows for troubleshooting.
 * It can be paused from the launcher's settings.
 *
 * The same switch lets the phone remote work in other apps: a pointer drawn on top, taps and scrolling
 * as touch gestures, Back/Home, arrows (moving the focus) and typing into the selected text field.
 * Only the selected element is looked at, and only when a remote command arrives; nothing is stored.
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

    /** v33.3: when TV2K just started an app (and which), so a short flash of the Amazon home during its start is ignored. */
    private static volatile long launchAt;
    private static volatile String launchPkg = "";
    static void launching(String pkg) { launchAt = SystemClock.elapsedRealtime(); launchPkg = pkg == null ? "" : pkg; }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkgCs = event.getPackageName();
        CharSequence clsCs = event.getClassName();
        if (pkgCs == null) return;
        String pkg = pkgCs.toString();
        String cls = clsCs == null ? "" : clsCs.toString();
        remember(pkg + "/" + cls);
        if (paused()) return;
        if (!isAmazonHome(pkg, cls)) return;
        // Newer Fire OS versions start apps through a short screen of the Amazon home. Coming back at once killed
        // those starts (Netflix went straight back to TV2K). So: never within a few seconds of starting an app
        // ourselves, and otherwise only if the Amazon home is still in front a moment later.
        if (SystemClock.elapsedRealtime() - launchAt < 6000) { remember("Start von " + launchPkg + " – Amazon kurz gesehen, ignoriert"); return; }
        bringHomeIfStill(450);
    }

    /** Brings TV2K to the front only if the Amazon home is still the screen in front after the delay. */
    private void bringHomeIfStill(long delay) {
        main.postDelayed(() -> {
            if (SystemClock.elapsedRealtime() - launchAt < 6000) return;
            String front = "";
            try {
                AccessibilityNodeInfo root = getRootInActiveWindow();
                CharSequence p = root == null ? null : root.getPackageName();
                front = p == null ? "" : p.toString();
            } catch (Exception ignored) { }
            boolean amazon = false;
            for (String l : AMAZON_LAUNCHERS) if (l.equals(front)) amazon = true;
            if (!front.isEmpty() && !amazon) { remember("Amazon kurz gesehen, dann " + front + " – bleibt"); return; }
            bringHome(0);
        }, delay);
    }

    /**
     * The Home key itself: Fire OS still lets an accessibility service see it (it is not swallowed here, the
     * Amazon home opens as usual and Zuhause comes to the front right after). Covers Fire OS versions whose
     * home screen does not announce itself as a window with "home" in its name.
     */
    @Override
    protected boolean onKeyEvent(KeyEvent e) {
        lastInputAt = SystemClock.uptimeMillis();
        saverStarted = false;
        // ☰ in another app: the control center on top of it (the app keeps playing behind)
        if (e.getKeyCode() == KeyEvent.KEYCODE_MENU && ccOnMenu() && !zuhauseInFront()) {
            if (e.getAction() == KeyEvent.ACTION_UP) { remember("Taste ☰ → Kontrollzentrum"); OverlayActivity.open(this); }
            return true;                                   // the app behind does not get this ☰
        }
        // v35.4: ⏪ ⏩ (left and right of ⏯) in Spotify: previous / next track instead of seeking
        int code = e.getKeyCode();
        if (code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD || code == KeyEvent.KEYCODE_MEDIA_REWIND) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) {
                if (e.getRepeatCount() > 0) return skipKey == code;
                skipKey = 0;
                if (!zuhauseInFront() && skipTrack(code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD)) skipKey = code;
                return skipKey == code;
            }
            if (e.getAction() == KeyEvent.ACTION_UP && skipKey == code) { skipKey = 0; return true; }
        }
        if (e.getKeyCode() == KeyEvent.KEYCODE_HOME && e.getAction() == KeyEvent.ACTION_UP && !paused()) {
            remember("Taste HOME");
            bringHome(350);
            bringHome(1400);                      // once more, in case the Amazon home took a moment to open
        }
        return false;
    }

    private int skipKey;
    private static final String[] SKIP_APPS = { "com.spotify.tv.android", "com.spotify.music" };

    /** Next / previous track in the music app in front (Spotify), through its media session. */
    private boolean skipTrack(boolean next) {
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            CharSequence front = root == null ? null : root.getPackageName();
            if (front == null) return false;
            boolean music = false;
            for (String p : SKIP_APPS) if (p.contentEquals(front)) music = true;
            if (!music) return false;
            android.media.session.MediaSessionManager msm = (android.media.session.MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            for (android.media.session.MediaController c : msm.getActiveSessions(new android.content.ComponentName(this, MediaListener.class))) {
                if (!front.toString().equals(c.getPackageName())) continue;
                if (next) c.getTransportControls().skipToNext(); else c.getTransportControls().skipToPrevious();
                remember(next ? "⏩ → nächster Titel" : "⏪ → voriger Titel");
                return true;
            }
        } catch (Exception ignored) { }                         // no media access: the app gets the key as before
        return false;
    }

    private boolean ccOnMenu() {
        return !"false".equals(getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString("web_ccMenu", "true"));
    }

    private boolean zuhauseInFront() {
        if (Remote.front != null) return true;
        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            CharSequence p = root == null ? null : root.getPackageName();
            return p != null && getPackageName().contentEquals(p);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean paused() {
        return getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getBoolean(PREF_PAUSED, false);
    }

    private void bringHome(long delay) {
        main.postDelayed(() -> {
            long now = SystemClock.elapsedRealtime();
            if (now - lastStart < 900) return;
            lastStart = now;
            Intent i = new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_HOME, true);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            try { startActivity(i); } catch (Exception ignored) { }
        }, delay);
    }

    /** The last few screens (and Home presses), newest first – shown in Einstellungen for troubleshooting. */
    private void remember(String seen) {
        if (seen.equals(lastSaved)) return;
        lastSaved = seen;
        history.addFirst(seen);
        while (history.size() > 6) history.removeLast();
        getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).edit()
                .putString(PREF_LAST_WINDOW, android.text.TextUtils.join("  ←  ", history)).apply();
    }

    private final java.util.ArrayDeque<String> history = new java.util.ArrayDeque<>();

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
        if (c.contains("setting") || c.contains("search") || c.contains("detail") || c.contains("profile")) return false;
        // The home screen itself – some Fire OS versions report only a plain view class for it.
        return c.contains("home") || c.isEmpty() || c.startsWith("android.");
    }

    @Override
    public void onInterrupt() {
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        Remote.service = this;
        main.removeCallbacks(saverCheck);
        main.postDelayed(saverCheck, 20000);
        startWatching();
    }

    // ------------------------------------------------------------------ v37.7: event log (why did it sleep, why did the music cut?)

    private android.content.BroadcastReceiver watcher;
    private android.media.session.MediaSessionManager.OnActiveSessionsChangedListener sessionsListener;
    private final java.util.Map<String, android.media.session.MediaController.Callback> sessionCallbacks = new java.util.HashMap<>();
    private final java.util.Map<String, Integer> sessionStates = new java.util.HashMap<>();

    private void startWatching() {
        if (watcher != null) return;
        EventLog.add(this, "TV2K-Dienst läuft");
        watcher = new android.content.BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                String a = i.getAction();
                if (a == null) return;
                switch (a) {
                    case Intent.ACTION_SCREEN_OFF: EventLog.add(c, "Bildschirm AUS (Fire TV schläft)" + musicNote()); break;
                    case Intent.ACTION_SCREEN_ON: EventLog.add(c, "Bildschirm an"); break;
                    case Intent.ACTION_DREAMING_STARTED: EventLog.add(c, "Fire-TV-Bildschirmschoner (Ambient) startet"); break;
                    case Intent.ACTION_DREAMING_STOPPED: EventLog.add(c, "Fire-TV-Bildschirmschoner endet"); break;
                    case Intent.ACTION_SHUTDOWN: EventLog.add(c, "Fire TV fährt herunter"); break;
                    case android.media.AudioManager.ACTION_HDMI_AUDIO_PLUG:
                        int st = i.getIntExtra(android.media.AudioManager.EXTRA_AUDIO_PLUG_STATE, -1);
                        EventLog.add(c, "HDMI-Ton neu verbunden (" + (st == 1 ? "steht" : st == 0 ? "getrennt" : "?") + ") – kurze Tonlücke möglich");
                        break;
                    default: break;
                }
            }
        };
        android.content.IntentFilter f = new android.content.IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_DREAMING_STARTED);
        f.addAction(Intent.ACTION_DREAMING_STOPPED);
        f.addAction(Intent.ACTION_SHUTDOWN);
        f.addAction(android.media.AudioManager.ACTION_HDMI_AUDIO_PLUG);
        try { registerReceiver(watcher, f); } catch (Exception ignored) { }
        watchSessions();
    }

    private String musicNote() {
        for (java.util.Map.Entry<String, Integer> e : sessionStates.entrySet())
            if (e.getValue() == android.media.session.PlaybackState.STATE_PLAYING) return " – " + shortName(e.getKey()) + " spielte noch";
        return "";
    }

    private static String shortName(String pkg) {
        if (pkg.contains("spotify")) return "Spotify";
        int i = pkg.lastIndexOf('.');
        return i >= 0 ? pkg.substring(i + 1) : pkg;
    }

    private static String stateName(int s) {
        switch (s) {
            case android.media.session.PlaybackState.STATE_PLAYING: return "spielt";
            case android.media.session.PlaybackState.STATE_PAUSED: return "pausiert";
            case android.media.session.PlaybackState.STATE_BUFFERING: return "PUFFERT (Netz zu langsam?)";
            case android.media.session.PlaybackState.STATE_STOPPED: return "gestoppt";
            case android.media.session.PlaybackState.STATE_ERROR: return "FEHLER";
            case android.media.session.PlaybackState.STATE_SKIPPING_TO_NEXT: return "nächster Titel";
            case android.media.session.PlaybackState.STATE_SKIPPING_TO_PREVIOUS: return "voriger Titel";
            case android.media.session.PlaybackState.STATE_CONNECTING: return "verbindet";
            default: return "Zustand " + s;
        }
    }

    /** Music apps: playing / paused / buffering / error, as the app reports it (needs the media access TV2K already has). */
    private void watchSessions() {
        try {
            final android.media.session.MediaSessionManager msm = (android.media.session.MediaSessionManager) getSystemService(Context.MEDIA_SESSION_SERVICE);
            final android.content.ComponentName me = new android.content.ComponentName(this, MediaListener.class);
            sessionsListener = list -> attach(list);
            msm.addOnActiveSessionsChangedListener(sessionsListener, me, main);
            attach(msm.getActiveSessions(me));
        } catch (Exception e) {
            EventLog.add(this, "Musik-Zustand nicht lesbar (Medienzugriff fehlt)");
        }
    }

    private void attach(java.util.List<android.media.session.MediaController> list) {
        if (list == null) return;
        for (final android.media.session.MediaController mc : list) {
            final String pkg = mc.getPackageName();
            if (sessionCallbacks.containsKey(pkg)) continue;
            android.media.session.MediaController.Callback cb = new android.media.session.MediaController.Callback() {
                @Override public void onPlaybackStateChanged(android.media.session.PlaybackState ps) {
                    int s = ps == null ? -1 : ps.getState();
                    Integer was = sessionStates.put(pkg, s);
                    if (was != null && was == s) return;
                    EventLog.add(HomeOverrideService.this, shortName(pkg) + ": " + stateName(s));
                }
                @Override public void onSessionDestroyed() {
                    sessionCallbacks.remove(pkg);
                    sessionStates.remove(pkg);
                    EventLog.add(HomeOverrideService.this, shortName(pkg) + ": Wiedergabe beendet (App zu)");
                }
                @Override public void onMetadataChanged(android.media.MediaMetadata m) {
                    if (m == null) return;
                    String t = m.getString(android.media.MediaMetadata.METADATA_KEY_TITLE);
                    if (t != null) EventLog.add(HomeOverrideService.this, shortName(pkg) + " Titel: " + t);
                }
            };
            try {
                mc.registerCallback(cb, main);
                sessionCallbacks.put(pkg, cb);
                android.media.session.PlaybackState ps = mc.getPlaybackState();
                if (ps != null) sessionStates.put(pkg, ps.getState());
            } catch (Exception ignored) { }
        }
    }

    // v35.8: TV2K's screensaver also over Spotify and the Amazon home, before Fire OS shows its own Ambient picture.
    // Not over video apps (Netflix & co. are watched without pressing keys).
    private static final String[] SAVER_OVER = { "com.spotify.tv.android", "com.spotify.music", "com.amazon.tv.launcher", "com.amazon.firehomestarter" };
    private long lastInputAt = SystemClock.uptimeMillis();
    private boolean saverStarted;
    private final Runnable saverCheck = new Runnable() {
        @Override public void run() {
            try { checkSaver(); } catch (Exception ignored) { }
            main.postDelayed(this, 20000);
        }
    };
    private void checkSaver() {
        if (saverStarted || paused()) return;
        int minutes = 5;
        try {
            String v = getSharedPreferences(WebBridge.PREFS, Context.MODE_PRIVATE).getString("web_saverMinutes", null);
            if (v != null) minutes = (int) Double.parseDouble(v);
        } catch (Exception ignored) { }
        if (minutes <= 0 || SystemClock.uptimeMillis() - lastInputAt < minutes * 60000L) return;
        android.os.PowerManager pm = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null && !pm.isInteractive()) return;
        if (zuhauseInFront()) return;                              // there the page itself starts it
        AccessibilityNodeInfo root = getRootInActiveWindow();
        CharSequence front = root == null ? null : root.getPackageName();
        if (front == null) return;
        boolean ok = false;
        for (String p : SAVER_OVER) if (p.contentEquals(front)) ok = true;
        if (!ok) return;
        saverStarted = true;
        remember("Bildschirmschoner über " + front);
        EventLog.add(this, "TV2K-Bildschirmschoner startet über " + shortName(front.toString()) + " (" + minutes + " Min ohne Taste)");
        Intent i = new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_PAGE, "saver:" + front)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        try { startActivity(i); } catch (Exception ignored) { saverStarted = false; }
    }

    @Override
    public boolean onUnbind(Intent intent) {
        if (Remote.service == this) Remote.service = null;
        hideCursor();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        main.removeCallbacks(saverCheck);
        if (watcher != null) { try { unregisterReceiver(watcher); } catch (Exception ignored) { } watcher = null; }
        EventLog.add(this, "TV2K-Dienst beendet");
        if (Remote.service == this) Remote.service = null;
        hideCursor();
        super.onDestroy();
    }

    // ------------------------------------------------------------------ phone remote (another app in front)

    private final Handler main = new Handler(Looper.getMainLooper());
    private PointerLayer cursor;

    void remote(String type, JSONObject c, float fx, float fy) {
        Point size = screen();
        float x = fx * size.x, y = fy * size.y;
        switch (type) {
            case "move":                                      // (moves normally arrive via pointer(); this is the fallback)
                pointer(fx, fy, c.optBoolean("target") ? PointerLayer.TARGET : c.optBoolean("laser") ? PointerLayer.LASER : PointerLayer.RING);
                break;
            case "click":
                showCursor(x, y);
                gesture(x, y, x, y, 40);
                break;
            case "scroll": {
                float dy = (float) Remote.clamp(c.optDouble("dy", 0), -3000, 3000) * 1.6f;
                float from = Math.max(2, Math.min(size.y - 2, y)), to = Math.max(2, Math.min(size.y - 2, y - dy));
                showCursor(x, y);
                if (Math.abs(to - from) > 4) gesture(x, from, x, to, 180);
                break;
            }
            case "key":
                key(c.optString("key"));
                break;
            case "text":
                type(c.optString("text", ""), c.optString("mode", "set"));
                break;
            default:
        }
    }

    private void key(String key) {
        switch (key) {
            case "back": performGlobalAction(GLOBAL_ACTION_BACK); return;
            case "home": {
                Intent i = new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_HOME, true);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                startActivity(i);
                return;
            }
            case "menu": return;                                // no Menu key for other apps
            case "cc": OverlayActivity.open(this); return;
            default:
        }
        // Arrows and OK: move the focus to the next element in that direction, or press the focused one.
        AccessibilityNodeInfo focus = findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (focus == null) focus = findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
        if (focus == null) return;
        if ("ok".equals(key)) {
            AccessibilityNodeInfo n = focus;
            while (n != null && !n.isClickable()) n = n.getParent();
            if (n != null) n.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            return;
        }
        int dir = "up".equals(key) ? View.FOCUS_UP : "down".equals(key) ? View.FOCUS_DOWN
                : "left".equals(key) ? View.FOCUS_LEFT : "right".equals(key) ? View.FOCUS_RIGHT : 0;
        if (dir == 0) return;
        AccessibilityNodeInfo next = focus.focusSearch(dir);
        if (next != null) next.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
    }

    /** Typing from the phone into the text field that is selected on the TV. */
    private void type(String text, String mode) {
        AccessibilityNodeInfo f = findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (f == null || !f.isEditable()) return;
        if ("enter".equals(mode)) {
            if (Build.VERSION.SDK_INT >= 30) f.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
            return;
        }
        CharSequence now = f.getText();
        String value = text;
        if ("backspace".equals(mode)) {
            String cur = now == null || (Build.VERSION.SDK_INT >= 26 && f.isShowingHintText()) ? "" : now.toString();
            value = cur.isEmpty() ? "" : cur.substring(0, cur.length() - 1);
        }
        if (value.length() > 500) value = value.substring(0, 500);
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value);
        f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
    }

    private void gesture(float x1, float y1, float x2, float y2, long ms) {
        Path p = new Path();
        p.moveTo(x1, y1);
        if (x1 != x2 || y1 != y2) p.lineTo(x2, y2);
        try {
            dispatchGesture(new GestureDescription.Builder()
                    .addStroke(new GestureDescription.StrokeDescription(p, 0, ms)).build(), null, null);
        } catch (Exception ignored) {
        }
    }

    private Point screen() {
        Point p = new Point();
        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        //noinspection deprecation
        wm.getDefaultDisplay().getRealSize(p);
        return p;
    }

    // ------------------------------------------------------------------ pointer and edge scrolling

    private int style = PointerLayer.RING;

    /** From the server thread: move the pointer (drawn in step with the display) and check the screen edges. */
    void pointer(float fx, float fy, int st) {
        style = st;
        main.post(() -> {
            if (!ensureLayer()) return;
            cursor.target(fx, fy, st);
            edgeScroll();
        });
    }

    /** One full-screen, see-through, untouchable overlay – added once, the dot inside only glides. */
    private boolean ensureLayer() {
        if (cursor != null) return true;
        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        PointerLayer l = new PointerLayer(this);
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        try { wm.addView(l, lp); } catch (Exception e) { return false; }
        l.onIdle(this::hideCursor);
        cursor = l;
        return true;
    }

    private void showCursor(float x, float y) {
        Point size = screen();
        pointer(x / size.x, y / size.y, style);
    }

    void hidePointer() { main.post(this::hideCursor); }

    private void hideCursor() {
        if (cursor == null) return;
        try { ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(cursor); } catch (Exception ignored) { }
        cursor = null;
    }

    /** Resting near an edge scrolls the app below – faster the closer to the edge; left/right for rows. */
    private boolean edgeRunning;
    private long edgeSince;
    private final Runnable edgeTick = this::edgeTick;
    private static final float ZONE = .1f, ZONE_X = .05f;           // sideways only right at the edge (side menus)

    private void edgeScroll() {
        if (style == PointerLayer.TARGET || (edgeDepth(Remote.py, ZONE) == 0 && edgeDepth(Remote.px, ZONE_X) == 0)) { edgeSince = 0; return; }
        if (edgeSince == 0) edgeSince = SystemClock.elapsedRealtime();
        if (!edgeRunning) { edgeRunning = true; main.postDelayed(edgeTick, 250); }
    }

    /** -1 … 1: how deep a coordinate sits in the low (negative) or high (positive) edge zone; 0 outside. */
    private static float edgeDepth(float v, float zone) {
        if (v < zone) return -(zone - v) / zone;
        if (v > 1 - zone) return (v - (1 - zone)) / zone;
        return 0;
    }

    private void edgeTick() {
        float dy = edgeDepth(Remote.py, ZONE), dx = edgeDepth(Remote.px, ZONE_X);
        if ((dy == 0 && dx == 0) || cursor == null || !cursor.visible() || SystemClock.elapsedRealtime() - edgeSince > 30_000) { edgeRunning = false; return; }
        Point size = screen();
        if (dy != 0) {                                              // vertical: swipe the page, finger opposite to the scroll
            float x = Remote.px * size.x, cy = size.y / 2f, dist = size.y * (.12f + .28f * Math.abs(dy));
            if (dy > 0) gesture(x, cy + dist / 2, x, cy - dist / 2, 220); else gesture(x, cy - dist / 2, x, cy + dist / 2, 220);
        } else {                                                    // horizontal: rows of tiles (Netflix, YouTube …)
            float y = Remote.py * size.y, cx = size.x / 2f, dist = size.x * (.12f + .25f * Math.abs(dx));
            if (dx > 0) gesture(cx + dist / 2, y, cx - dist / 2, y, 220); else gesture(cx - dist / 2, y, cx + dist / 2, y, 220);
        }
        main.postDelayed(edgeTick, 480);
    }
}
