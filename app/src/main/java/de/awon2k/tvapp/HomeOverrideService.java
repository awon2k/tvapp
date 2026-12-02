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
        if (isAmazonHome(pkg, cls)) bringHome(0);
    }

    /**
     * The Home key itself: Fire OS still lets an accessibility service see it (it is not swallowed here, the
     * Amazon home opens as usual and Zuhause comes to the front right after). Covers Fire OS versions whose
     * home screen does not announce itself as a window with "home" in its name.
     */
    @Override
    protected boolean onKeyEvent(KeyEvent e) {
        // ☰ in another app: the control center on top of it (the app keeps playing behind)
        if (e.getKeyCode() == KeyEvent.KEYCODE_MENU && ccOnMenu() && !zuhauseInFront()) {
            if (e.getAction() == KeyEvent.ACTION_UP) { remember("Taste ☰ → Kontrollzentrum"); OverlayActivity.open(this); }
            return true;                                   // the app behind does not get this ☰
        }
        if (e.getKeyCode() == KeyEvent.KEYCODE_HOME && e.getAction() == KeyEvent.ACTION_UP && !paused()) {
            remember("Taste HOME");
            bringHome(350);
            bringHome(1400);                      // once more, in case the Amazon home took a moment to open
        }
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
    }

    @Override
    public boolean onUnbind(Intent intent) {
        if (Remote.service == this) Remote.service = null;
        hideCursor();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        if (Remote.service == this) Remote.service = null;
        hideCursor();
        super.onDestroy();
    }

    // ------------------------------------------------------------------ phone remote (another app in front)

    private final Handler main = new Handler(Looper.getMainLooper());
    private CursorView cursor;
    private WindowManager.LayoutParams cursorParams;
    private final Runnable hide = this::hideCursor;

    void remote(String type, JSONObject c, float fx, float fy) {
        Point size = screen();
        float x = fx * size.x, y = fy * size.y;
        switch (type) {
            case "move":
                laser = c.optBoolean("laser");
                target = c.optBoolean("target");
                showCursor(x, y);
                edgeScroll();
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

    // ------------------------------------------------------------------ edge scrolling
    /** Resting near the top or bottom edge scrolls the app below – faster the closer to the edge. */
    private boolean laser, target, edgeRunning;
    private long edgeSince;
    private final Runnable edgeTick = this::edgeTick;

    private void edgeScroll() {
        float depth = edgeDepth();
        if (depth == 0 || target) { edgeSince = 0; return; }
        if (edgeSince == 0) edgeSince = SystemClock.elapsedRealtime();
        if (!edgeRunning) { edgeRunning = true; main.postDelayed(edgeTick, 350); }
    }

    /** -1 … 1: how deep the pointer sits in the top (negative) or bottom (positive) edge zone; 0 outside. */
    private float edgeDepth() {
        float zone = .08f, y = Remote.py;
        if (y < zone) return -(zone - y) / zone;
        if (y > 1 - zone) return (y - (1 - zone)) / zone;
        return 0;
    }

    private void edgeTick() {
        float depth = edgeDepth();
        if (depth == 0 || cursor == null || SystemClock.elapsedRealtime() - edgeSince > 30_000) { edgeRunning = false; return; }
        Point size = screen();
        float x = Remote.px * size.x, cy = size.y / 2f;
        float dist = size.y * (.12f + .28f * Math.abs(depth));              // swipe length: closer = further
        if (depth > 0) gesture(x, cy + dist / 2, x, cy - dist / 2, 220);    // finger up = content moves up = scroll down
        else gesture(x, cy - dist / 2, x, cy + dist / 2, 220);
        main.postDelayed(edgeTick, 520);
    }

    /** A small ring drawn above every app; it fades away after a few seconds without movement. */
    private void showCursor(float x, float y) {
        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        int d = Math.round(screen().y / (target ? 7f : laser ? 22f : 30f));
        if (cursor != null && (cursor.laser != laser || cursor.target != target)) hideCursor();   // style changed: draw it new
        if (cursor == null) {
            cursor = new CursorView(this, laser, target);
            cursorParams = new WindowManager.LayoutParams(d, d, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                            | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    PixelFormat.TRANSLUCENT);
            cursorParams.gravity = Gravity.TOP | Gravity.START;
            cursorParams.x = Math.round(x - d / 2f);
            cursorParams.y = Math.round(y - d / 2f);
            try { wm.addView(cursor, cursorParams); } catch (Exception e) { cursor = null; return; }
        } else {
            cursorParams.x = Math.round(x - d / 2f);
            cursorParams.y = Math.round(y - d / 2f);
            try { wm.updateViewLayout(cursor, cursorParams); } catch (Exception ignored) { }
        }
        main.removeCallbacks(hide);
        main.postDelayed(hide, 5000);
    }

    private void hideCursor() {
        main.removeCallbacks(hide);
        if (cursor == null) return;
        try { ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(cursor); } catch (Exception ignored) { }
        cursor = null;
    }

    private static final class CursorView extends View {
        private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG), ring = new Paint(Paint.ANTI_ALIAS_FLAG), glow = new Paint(Paint.ANTI_ALIAS_FLAG);
        final boolean laser, target;

        CursorView(Context c, boolean laser, boolean target) {
            super(c);
            this.laser = laser;
            this.target = target;
            fill.setColor(laser ? 0xFFFFF4F2 : 0xCCFFFFFF);
            ring.setColor(laser ? 0xFFFF2D2D : 0xFF3B72ED);
            ring.setStyle(laser ? Paint.Style.FILL : Paint.Style.STROKE);
        }

        @Override
        protected void onDraw(Canvas c) {
            float r = getWidth() / 2f;
            if (target) {                                                   // calibration: rings to aim at
                Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
                p.setStyle(Paint.Style.STROKE);
                p.setColor(0xCCFFFFFF);
                p.setStrokeWidth(r * .04f);
                c.drawCircle(r, r, r * .92f, p);
                c.drawCircle(r, r, r * .55f, p);
                p.setColor(0xFFFF2D2D);
                p.setStyle(Paint.Style.FILL);
                c.drawCircle(r, r, r * .12f, p);
                return;
            }
            if (laser) {                                                    // red laser dot with a soft glow
                glow.setShader(new android.graphics.RadialGradient(r, r, r, new int[] { 0xAAFF2D2D, 0x44FF2D2D, 0x00FF2D2D },
                        new float[] { 0f, .45f, 1f }, android.graphics.Shader.TileMode.CLAMP));
                c.drawCircle(r, r, r, glow);
                c.drawCircle(r, r, r * .26f, ring);
                c.drawCircle(r, r, r * .11f, fill);
                return;
            }
            ring.setStrokeWidth(r * .28f);
            c.drawCircle(r, r, r * .62f, fill);
            c.drawCircle(r, r, r * .7f, ring);
        }
    }
}
