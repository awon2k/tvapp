package de.awon2k.tvapp;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.view.Choreographer;
import android.view.View;
import android.widget.FrameLayout;

/**
 * The phone's pointer, drawn natively and in step with the display.
 *
 * Messages from the phone arrive over Wi-Fi in uneven bursts. Instead of jumping to each one (stutter) or
 * redrawing the page for each (lag), the latest target is kept here and the dot glides to it once per frame
 * (Choreographer, i.e. every VSYNC) with a short time constant. The dot is a small view that is only moved
 * (translation on the RenderThread) – nothing is laid out or repainted per frame. Used over the WebView in
 * Zuhause and as an overlay over other apps.
 */
final class PointerLayer extends FrameLayout implements Choreographer.FrameCallback {
    static final int RING = 0, LASER = 1, TARGET = 2;

    private final Dot dot;
    private volatile float tx = .5f, ty = .5f;                 // target, as a fraction of the screen
    private float x = -1, y = -1;                              // shown
    private long lastFrame, lastInput;
    private boolean running;
    private int style = -1;
    private Runnable idle;

    PointerLayer(Context c) {
        super(c);
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        dot = new Dot(c);
        dot.setVisibility(GONE);
        addView(dot);
    }

    /** From any thread: where the pointer should be. Starts the frame loop if needed (on the main thread). */
    void target(float fx, float fy, int newStyle) {
        tx = fx;
        ty = fy;
        lastInput = System.nanoTime();
        final int st = newStyle;
        post(() -> {
            if (st != style) { style = st; dot.setStyle(st, getHeight()); if (st == TARGET) { x = tx; y = ty; } }
            dot.setVisibility(VISIBLE);
            if (!running) { running = true; lastFrame = 0; Choreographer.getInstance().postFrameCallback(this); }
        });
    }

    void hide() {
        post(() -> { dot.setVisibility(GONE); running = false; x = -1; });
    }

    /** Called when the pointer has been still for a while (e.g. to fade it out). */
    void onIdle(Runnable r) { idle = r; }

    boolean visible() { return dot.getVisibility() == VISIBLE; }

    @Override
    public void doFrame(long now) {
        if (!running) return;
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0) { Choreographer.getInstance().postFrameCallback(this); return; }
        float dt = lastFrame == 0 ? .016f : Math.min(.1f, (now - lastFrame) / 1e9f);
        lastFrame = now;
        if (x < 0) { x = tx; y = ty; }
        // Glide towards the target: ~12 ms time constant for the laser (hides Wi-Fi bursts), almost direct otherwise.
        float tau = style == LASER ? .008f : style == TARGET ? .001f : .006f;
        float k = 1f - (float) Math.exp(-dt / tau);
        x += (tx - x) * k;
        y += (ty - y) * k;
        float d = dot.getWidth();
        dot.setTranslationX(x * w - d / 2f);
        dot.setTranslationY(y * h - d / 2f);
        if ((now - lastInput) > (style == TARGET ? 60_000_000_000L : 8_000_000_000L)) {   // still for 8 s (calibration rings: 60 s): fade away
            running = false;
            dot.setVisibility(GONE);
            x = -1;
            if (idle != null) idle.run();
            return;
        }
        Choreographer.getInstance().postFrameCallback(this);
    }

    /** The dot itself: ring (touch pointer), red laser with glow, or calibration rings. Drawn once per style. */
    private static final class Dot extends View {
        private int style = RING;
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        Dot(Context c) { super(c); setLayerType(LAYER_TYPE_HARDWARE, null); }

        void setStyle(int s, int screenH) {
            style = s;
            int d = Math.max(16, Math.round(screenH / (s == TARGET ? 7f : s == LASER ? 20f : 30f)));
            setLayoutParams(new FrameLayout.LayoutParams(d, d));
            invalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            float r = getWidth() / 2f;
            p.setShader(null);
            if (style == TARGET) {
                p.setStyle(Paint.Style.STROKE);
                p.setColor(0xDDFFFFFF);
                p.setStrokeWidth(r * .04f);
                c.drawCircle(r, r, r * .92f, p);
                c.drawCircle(r, r, r * .5f, p);
                p.setStyle(Paint.Style.FILL);
                p.setColor(0xFFFF2D2D);
                c.drawCircle(r, r, r * .1f, p);
            } else if (style == LASER) {                              // the touch pointer's ring, in red, with a soft glow
                p.setStyle(Paint.Style.FILL);
                p.setShader(new RadialGradient(r, r, r, new int[] { 0x00FF3B3B, 0x00FF3B3B, 0x66FF3B3B, 0x00FF3B3B },
                        new float[] { 0f, .5f, .7f, 1f }, Shader.TileMode.CLAMP));
                c.drawCircle(r, r, r, p);
                p.setShader(null);
                p.setColor(0xE6FFFFFF);
                c.drawCircle(r, r, r * .44f, p);
                p.setStyle(Paint.Style.STROKE);
                p.setColor(0xFFFF3B3B);
                p.setStrokeWidth(r * .14f);
                c.drawCircle(r, r, r * .52f, p);
            } else {
                p.setStyle(Paint.Style.FILL);
                p.setColor(0xCCFFFFFF);
                c.drawCircle(r, r, r * .62f, p);
                p.setStyle(Paint.Style.STROKE);
                p.setColor(0xFF3B72ED);
                p.setStrokeWidth(r * .2f);
                c.drawCircle(r, r, r * .72f, p);
            }
        }
    }
}
