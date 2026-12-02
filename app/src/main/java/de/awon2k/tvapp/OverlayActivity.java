package de.awon2k.tvapp;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The control center on top of another app (Netflix, YouTube …): a see-through window with only the
 * control center of Zuhause in it. The app behind stays on screen and keeps playing. Opened by ☰ in other
 * apps (through {@link HomeOverrideService}) or from the phone remote; Back or ☰ closes it.
 */
public class OverlayActivity extends Activity {

    private static final String PAGE = "file:///android_asset/web/index.html?overlay";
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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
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
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new WebBridge(this, web), "Android");
        web.loadUrl(PAGE);
        setContentView(web);
        web.requestFocus();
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
        if (web != null) { web.resumeTimers(); web.onResume(); js("window.tvResume && window.tvResume()"); }
    }

    @Override
    protected void onPause() {
        if (web != null) { js("window.tvPause && window.tvPause()"); web.onPause(); }
        super.onPause();
        finish();                                               // leaving (Home, another app): gone, not kept around
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.removeJavascriptInterface("Android"); web.destroy(); web = null; }
        super.onDestroy();
    }

    private void js(String script) {
        if (web != null) web.evaluateJavascript(script, null);
    }
}
