package de.awon2k.tvapp;

import android.app.Activity;
import android.graphics.Color;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/**
 * The launcher screen. The whole interface is HTML in assets/web; this class only hosts it
 * and hands remote-control events to it. The Back key never leaves the launcher.
 */
public class MainActivity extends Activity {

    private static final String START_PAGE = "file:///android_asset/web/index.html";

    private WebView web;
    private WebBridge bridge;
    private PhoneServer phone;

    private android.widget.FrameLayout root;

    private void makeWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#06070F"));
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);

        // The page may never navigate away: a remote page must not get access to the native bridge.
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith("file:///android_asset/web/");
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith("file:///android_asset/web/");
            }

            @Override
            public void onPageFinished(WebView view, String url) {   // rebuilt while another app is in front: stay quiet
                if (view == web && Remote.front != MainActivity.this) { view.onPause(); js("window.tvPause && window.tvPause()"); }
            }

            // v35: Fire OS may end the page's drawing process when memory runs short (e.g. behind Netflix).
            // Unhandled, that takes the whole app down; now the page is simply built again.
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                EventLog.add(MainActivity.this, "TV2K-Seite neu aufgebaut (Speicher)");
                if (view == web) rebuildWeb();
                else view.destroy();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);           // v35: no edge glow to draw

        bridge = new WebBridge(this, web);
        web.addJavascriptInterface(bridge, "Android");
        web.loadUrl(START_PAGE);
    }

    private void rebuildWeb() {
        WebView old = web;
        if (bridge != null) bridge.shutdown();
        if (root != null) root.removeView(old);
        old.destroy();
        makeWeb();
        if (root != null) root.addView(web, 0);
        if (Remote.front == this) web.requestFocus();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EventLog.add(this, "TV2K gestartet");
        super.onCreate(savedInstanceState);
        wakeIfAsked(getIntent());

        makeWeb();

        // Phone page (photos, folders): tells the launcher when something changed
        PhoneServer.Listener toPage = what -> {
            final String script = "window.__phoneChanged && window.__phoneChanged(" + org.json.JSONObject.quote(what) + ")";
            if (web != null) web.post(() -> js(script));
        };
        phone = new PhoneServer(this, toPage);
        phone.start();
        HomeKit.get(this).listener(toPage);                    // v48: what Apple Home / Siri switch goes to the page

        root = new android.widget.FrameLayout(this);
        root.addView(web);
        pointerLayer = new PointerLayer(this);                 // the phone's pointer, drawn natively above the page
        root.addView(pointerLayer, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        web.requestFocus();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        lastKeyAt = android.os.SystemClock.uptimeMillis();
        int code = event.getKeyCode();
        // Media keys and the Menu key are passed to the page as named events,
        // because the WebView does not turn all of them into keyboard events.
        String name = null;
        // Volume keys go to the focused card (light → brightness, speaker → its volume);
        // with nothing such selected they keep doing what they always do (TV / soundbar volume).
        if ((code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)
                && bridge != null && bridge.volumeContext) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                js("window.tvKey && window.tvKey('" + (code == KeyEvent.KEYCODE_VOLUME_UP ? "volup" : "voldown") + "')");
            }
            return true;
        }
        // CH +/− (opposite the volume keys): on a light it dims, on a speaker it changes the volume
        if (code == KeyEvent.KEYCODE_CHANNEL_UP || code == KeyEvent.KEYCODE_PAGE_UP) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) js("window.tvKey && window.tvKey('chup')");
            return true;
        }
        if (code == KeyEvent.KEYCODE_CHANNEL_DOWN || code == KeyEvent.KEYCODE_PAGE_DOWN) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) js("window.tvKey && window.tvKey('chdown')");
            return true;
        }
        if (code == KeyEvent.KEYCODE_MENU) name = "menu";
        else if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) name = "playpause";
        else if (code == KeyEvent.KEYCODE_MEDIA_REWIND) name = "rewind";
        else if (code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) name = "forward";
        if (name != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                js("window.tvKey && window.tvKey('" + name + "')");
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        // Never exit the launcher; let the page close panels or the screensaver instead.
        js("window.tvBack && window.tvBack()");
    }

    /** Sleep or kitchen timer went off while Zuhause is in front. */
    void alarm(String kind) {
        if (web != null) web.post(() -> js("window.__alarm && window.__alarm(" + JSONObject.quote(kind) + ")"));
    }

    // ------------------------------------------------------------------ phone remote (Zuhause in front)

    /** Control center of the page itself (☰ or the phone's control-center key while Zuhause is in front). */
    void openControl() { js("window.Z && Z.openControl && Z.openControl()"); }

    private PointerLayer pointerLayer;
    private long lastHover;
    private final Runnable hoverLater = () -> hover(true);

    /** From the server thread: the native dot follows at once; the page hears about it at most ~14× a second. */
    void hidePointer() { if (pointerLayer != null) pointerLayer.hide(); }

    void pointer(float fx, float fy, int style) {
        if (pointerLayer != null) pointerLayer.target(fx, fy, style);
        runOnUiThread(() -> {
            long now = SystemClock.uptimeMillis();
            web.removeCallbacks(hoverLater);
            if (now - lastHover >= 70) hover(false);
            else web.postDelayed(hoverLater, 75);                // the last position always arrives
            lastStyle = style;
        });
    }
    private int lastStyle;

    /** Tells the page where the pointer is: it selects what is underneath and scrolls at the edges. */
    private void hover(boolean last) {
        lastHover = SystemClock.uptimeMillis();
        try {
            JSONObject o = new JSONObject();
            o.put("t", "move");
            o.put("x", Remote.px);
            o.put("y", Remote.py);
            o.put("native", true);
            if (lastStyle == PointerLayer.LASER) o.put("laser", true);
            if (lastStyle == PointerLayer.TARGET) o.put("target", true);
            js("window.__remote && window.__remote(" + o + ")");
        } catch (Exception ignored) {
        }
    }

    /** A key from the phone, as if pressed on the TV remote. */
    void remoteKey(int code) {
        long now = SystemClock.uptimeMillis();
        dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0));
        dispatchKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0));
    }

    /** Pointer, taps, scrolling and typing are drawn and carried out by the page. */
    void remote(String type, JSONObject c, float x, float y) {
        if ("key".equals(type)) {
            String key = c.optString("key");
            if ("home".equals(key)) { js("window.tvHome && window.tvHome()"); return; }
            if ("cc".equals(key)) { js("window.Z && Z.openControl && Z.openControl()"); return; }
            if ("back".equals(key)) { onBackPressed(); return; }
            int code = Remote.dpad(key);
            if (code != 0) remoteKey(code);
            return;
        }
        try {
            JSONObject o = new JSONObject();
            o.put("t", type);
            o.put("x", x);
            o.put("y", y);
            o.put("native", pointerLayer != null);
            if (c.optBoolean("laser")) o.put("laser", true);
            if (c.optBoolean("target")) o.put("target", true);
            if ("scroll".equals(type)) o.put("dy", Remote.clamp(c.optDouble("dy", 0), -3000, 3000));
            if ("text".equals(type)) { o.put("text", c.optString("text", "")); o.put("mode", c.optString("mode", "set")); }
            js("window.__remote && window.__remote(" + o + ")");
        } catch (Exception ignored) {
        }
    }

    /** Set when we come back because of the Home button: then the start page, not the last page used. */
    private boolean goHome;

    static final String EXTRA_WAKE = "wake";

    /** Started by the phone's on/off button while the TV sleeps: turn the screen on (the TV follows over HDMI-CEC). */
    private void wakeIfAsked(Intent i) {
        if (i == null || !i.getBooleanExtra(EXTRA_WAKE, false) || android.os.Build.VERSION.SDK_INT < 27) return;
        setTurnScreenOn(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        wakeIfAsked(intent);
        if (intent != null && (intent.getBooleanExtra(EXTRA_HOME, false) || intent.hasCategory(Intent.CATEGORY_HOME))) goHome = true;
        String page = intent == null ? null : intent.getStringExtra(EXTRA_PAGE);
        if ("settings".equals(page) || (page != null && page.startsWith("saver:"))) openPage = page;
    }
    private String openPage;

    @Override
    protected void onResume() {
        super.onResume();
        Remote.front = this;
        if (web != null) {
            web.resumeTimers();
            web.onResume();
            web.requestFocus();
            js("window.tvResume && window.tvResume(" + goHome + ")");
            if ("settings".equals(openPage)) js("window.Z && Z.openSettings()");
            // v35.8: started by the service after a while without keys over Spotify / the Amazon home
            if (openPage != null && openPage.startsWith("saver:")) js("window.Z && Z.showSaver(" + JSONObject.quote(openPage.substring(6)) + ")");
        }
        goHome = false;
        openPage = null;
        prepareOverlaySoon();
    }

    // v35: the control center over other apps is loaded ahead once, while Zuhause sits idle (no key for a few seconds)
    private long lastKeyAt;
    private final Runnable prepareOverlay = new Runnable() {
        @Override public void run() {
            if (Remote.front != MainActivity.this || isFinishing()) return;
            if (android.os.SystemClock.uptimeMillis() - lastKeyAt < 4000) { prepareOverlaySoon(); return; }
            OverlayActivity.prepare(MainActivity.this);
        }
    };
    private void prepareOverlaySoon() {
        if (web == null) return;
        web.removeCallbacks(prepareOverlay);
        web.postDelayed(prepareOverlay, 6000);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_RUNNING_LOW && level < TRIM_MEMORY_UI_HIDDEN || level >= TRIM_MEMORY_MODERATE)
            EventLog.add(this, "Speicher knapp (Stufe " + level + ")");
        OverlayActivity.release(level);
    }

    static final String EXTRA_HOME = "de.awon2k.tvapp.HOME";
    static final String EXTRA_PAGE = "de.awon2k.tvapp.PAGE";

    @Override
    protected void onPause() {
        if (Remote.front == this) Remote.front = null;
        if (web != null) {
            js("window.tvPause && window.tvPause()");
            web.onPause();
            // No clocks, polling or screensaver timers while another app is in front.
            // No pauseTimers(): the page must still answer the phone (lights, music) while Netflix is open.
            // Zuhause's own polling stops through tvPause.
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) bridge.shutdown();
        if (phone != null) phone.stop();
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void js(String script) {
        if (web != null) web.evaluateJavascript(script, null);
    }
}
