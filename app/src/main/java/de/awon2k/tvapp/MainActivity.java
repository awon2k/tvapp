package de.awon2k.tvapp;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The launcher screen. The whole interface is HTML in assets/web; this class only hosts it
 * and hands remote-control events to it. The Back key never leaves the launcher.
 */
public class MainActivity extends Activity {

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#06070F"));
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new WebBridge(this, web), "Android");
        web.loadUrl("file:///android_asset/web/index.html");

        setContentView(web);
        web.requestFocus();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        // Media keys and the Menu key are passed to the page as named events,
        // because the WebView does not turn all of them into keyboard events.
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            String name = null;
            if (code == KeyEvent.KEYCODE_MENU) name = "menu";
            else if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) name = "playpause";
            else if (code == KeyEvent.KEYCODE_MEDIA_REWIND) name = "rewind";
            else if (code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) name = "forward";
            if (name != null) {
                js("window.tvKey && window.tvKey('" + name + "')");
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        // Never exit the launcher; let the page close panels or the screensaver instead.
        js("window.tvBack && window.tvBack()");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.requestFocus();
            js("window.tvResume && window.tvResume()");
        }
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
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
