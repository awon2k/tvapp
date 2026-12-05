package de.awon2k.tvapp;

import android.app.Activity;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.MutableContextWrapper;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The control center on top of another app (Netflix, YouTube …): a see-through window with only the
 * control center of Zuhause in it. The app behind stays on screen and keeps playing. Opened by ☰ in other
 * apps (through {@link HomeOverrideService}) or from the phone remote; Back or ☰ closes it.
 *
 * v35: the page is kept loaded between openings (and loaded ahead while Zuhause sits idle), so opening it
 * only shows it – no new web page each time. While hidden it does nothing (no polling, no drawing).
 */
public class OverlayActivity extends Activity {

    private static final String PAGE = "file:///android_asset/web/index.html?overlay";

    // the kept page (main thread only)
    private static WebView kept;
    private static MutableContextWrapper keptCtx;
    private static WebBridge keptBridge;
    private static boolean shown;
    private static OverlayActivity current;

    private WebView web;

    static void open(Context c) {
        MainActivity front = Remote.front;
        if (front != null) {                                    // Zuhause is in front: its own control center, never a second one on top
            front.runOnUiThread(() -> front.openControl());
            return;
        }
        Intent i = new Intent(c, OverlayActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        try { c.startActivity(i); } catch (Exception ignored) { }
    }

    /** Loads the control center ahead of time (called by Zuhause when it sits idle). Main thread. */
    static void prepare(Activity host) {
        if (kept != null || host == null || host.isFinishing()) return;
        build(host);
    }

    /** Frees the kept page when the system runs short of memory (it is simply loaded again next time). */
    static void release(int level) {
        if (kept == null || shown) return;
        if (level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL) {
            drop(kept);
        }
    }

    private static void drop(WebView w) {
        if (w == kept) {
            if (keptBridge != null) keptBridge.shutdown();
            kept = null; keptBridge = null; keptCtx = null;
        }
        if (w.getParent() instanceof ViewGroup) ((ViewGroup) w.getParent()).removeView(w);
        w.removeJavascriptInterface("Android");
        w.destroy();
    }

    private static void build(Activity host) {
        keptCtx = new MutableContextWrapper(host.getApplicationContext());
        WebView w = new WebView(keptCtx);
        w.setBackgroundColor(Color.TRANSPARENT);
        w.setFocusable(true);
        w.setFocusableInTouchMode(true);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith("file:///android_asset/web/");
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith("file:///android_asset/web/");
            }

            // v35: its drawing process can be ended under memory pressure – drop the page instead of crashing
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                OverlayActivity a = current;
                boolean wasShown = view == kept && shown && a != null;
                if (wasShown) a.web = null;
                drop(view);
                if (wasShown) a.finish();
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!shown) view.evaluateJavascript("window.tvHide && window.tvHide()", null);   // loaded ahead: stay quiet
            }
        });
        w.setWebChromeClient(new WebChromeClient());
        keptBridge = new WebBridge(host, w);
        w.addJavascriptInterface(keptBridge, "Android");
        w.loadUrl(PAGE);
        kept = w;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean fresh = kept == null;
        if (fresh) build(this);
        if (kept.getParent() instanceof ViewGroup) ((ViewGroup) kept.getParent()).removeView(kept);
        keptCtx.setBaseContext(this);
        keptBridge.attach(this);
        web = kept;
        shown = true;
        current = this;
        setContentView(web);
        web.requestFocus();
        if (!fresh) js("window.tvShow && window.tvShow()");     // a fresh page opens the control center by itself
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_MENU) {                 // ☰ again closes it
            if (event.getAction() == KeyEvent.ACTION_UP) finish();
            return true;
        }
        String name = null;
        if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) name = "playpause";
        else if (code == KeyEvent.KEYCODE_MEDIA_REWIND) name = "rewind";
        else if (code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) name = "forward";
        if (name != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) js("window.tvKey && window.tvKey('" + name + "')");
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        js("window.tvBack && window.tvBack()");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) { web.resumeTimers(); web.onResume(); }
    }

    @Override
    protected void onPause() {
        if (web != null) { js("window.tvHide && window.tvHide()"); web.onPause(); }
        super.onPause();
        finish();                                               // leaving (Home, another app): gone, the page is kept hidden
    }

    @Override
    protected void onDestroy() {
        if (current == this) { current = null; shown = false; }
        if (web != null && web != kept) web = null;            // its page is already gone
        if (web != null) {
            ViewGroup parent = web.getParent() instanceof ViewGroup ? (ViewGroup) web.getParent() : null;
            if (parent != null) parent.removeView(web);
            if (web == kept) {
                shown = false;
                if (keptCtx != null) keptCtx.setBaseContext(getApplicationContext());
                MainActivity front = Remote.front;
                if (front != null && keptBridge != null) keptBridge.attach(front);
            }
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        release(level);
    }

    private void js(String script) {
        if (web != null) web.evaluateJavascript(script, null);
    }
}
