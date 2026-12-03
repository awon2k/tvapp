package de.awon2k.tvapp;

import android.content.Context;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;

import org.json.JSONObject;

/**
 * The phone remote: pointer, arrows, Back/Home, typing, playback and volume.
 *
 * Where a command goes depends on what is on screen:
 *  - Zuhause in front: everything goes to Zuhause itself (pointer drawn by the page). Works without a computer.
 *  - another app in front and the accessibility switch is on (set once from a computer): pointer, taps,
 *    scrolling, Back/Home, arrows and typing go to that app through {@link HomeOverrideService}.
 *  - otherwise: only playback and volume, which Android lets every app send.
 */
final class Remote {

    static final String ZUHAUSE = "zuhause", SYSTEM = "system", LIMITED = "limited";

    /** Set while Zuhause is in front. */
    static volatile MainActivity front;
    /** Set while the accessibility switch is on. */
    static volatile HomeOverrideService service;

    /** Pointer position as a fraction of the screen, shared by Zuhause and other apps. */
    static float px = .5f, py = .5f;

    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Remote() { }

    static String mode() {
        if (front != null) return ZUHAUSE;
        if (service != null) return SYSTEM;
        return LIMITED;
    }

    /** Checked on the server thread; carried out on the main thread. Returns the mode it was sent to. */
    static String handle(Context ctx, JSONObject c) {
        final String type = c.optString("type");
        final String mode = mode();
        final Context app = ctx.getApplicationContext();
        switch (type) {
            case "move": case "point": {                      // straight to the pointer layer, no queue on the main thread
                synchronized (Remote.class) {
                    if ("point".equals(type)) {
                        px = (float) clamp(c.optDouble("x", .5), 0, 1);
                        py = (float) clamp(c.optDouble("y", .5), 0, 1);
                    } else {
                        double dx = clamp(c.optDouble("dx", 0), -4000, 4000), dy = clamp(c.optDouble("dy", 0), -4000, 4000);
                        px = (float) clamp(px + dx / 1920.0, 0, 1);
                        py = (float) clamp(py + dy / 1080.0, 0, 1);
                    }
                }
                int st = c.optBoolean("target") ? PointerLayer.TARGET : c.optBoolean("laser") ? PointerLayer.LASER : PointerLayer.RING;
                MainActivity a = front;
                HomeOverrideService s = service;
                if (a != null) a.pointer(px, py, st);
                else if (s != null) s.pointer(px, py, st);
                return mode;
            }
            case "click": case "scroll": case "text": case "key":
                break;
            default:
                return mode;
        }
        MAIN.post(() -> run(app, type, c, mode()));
        return mode;
    }

    private static void run(Context ctx, String type, JSONObject c, String mode) {
        if ("key".equals(type)) {
            String key = c.optString("key");
            if (media(ctx, key) || volume(ctx, key)) return;
        }
        MainActivity a = front;
        HomeOverrideService s = service;
        if (a != null) a.remote(type, c, px, py);
        else if (s != null) s.remote(type, c, px, py);
    }

    /** Play/pause and skipping go to whatever is playing, in any app. */
    private static boolean media(Context ctx, String key) {
        int code;
        switch (key) {
            case "playpause": code = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; break;
            case "rewind": code = KeyEvent.KEYCODE_MEDIA_REWIND; break;
            case "forward": code = KeyEvent.KEYCODE_MEDIA_FAST_FORWARD; break;
            default: return false;
        }
        if (front != null) {                                  // Zuhause handles these itself (Sonos, now playing)
            front.remoteKey(code);
            return true;
        }
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        long now = SystemClock.uptimeMillis();
        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0));
        am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0));
        return true;
    }

    /** Volume of this TV (and the soundbar on HDMI via CEC), like the remote's volume keys. */
    private static boolean volume(Context ctx, String key) {
        int adj;
        switch (key) {
            case "volup": adj = AudioManager.ADJUST_RAISE; break;
            case "voldown": adj = AudioManager.ADJUST_LOWER; break;
            case "mute": adj = AudioManager.ADJUST_TOGGLE_MUTE; break;
            default: return false;
        }
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        am.adjustStreamVolume(AudioManager.STREAM_MUSIC, adj, AudioManager.FLAG_SHOW_UI);
        return true;
    }

    static int dpad(String key) {
        switch (key) {
            case "up": return KeyEvent.KEYCODE_DPAD_UP;
            case "down": return KeyEvent.KEYCODE_DPAD_DOWN;
            case "left": return KeyEvent.KEYCODE_DPAD_LEFT;
            case "right": return KeyEvent.KEYCODE_DPAD_RIGHT;
            case "ok": return KeyEvent.KEYCODE_DPAD_CENTER;
            case "back": return KeyEvent.KEYCODE_BACK;
            case "menu": return KeyEvent.KEYCODE_MENU;
            default: return 0;
        }
    }

    static double clamp(double v, double lo, double hi) {
        return Double.isNaN(v) ? lo : Math.max(lo, Math.min(hi, v));
    }
}
