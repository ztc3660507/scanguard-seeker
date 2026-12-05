package expo.modules.androidglassview

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import kotlin.math.hypot
import kotlin.math.max

/**
 * Native Telegram-style circular reveal transition overlay for light/dark theme switches.
 * Captures the current window before React flips theme, then clips the snapshot with an
 * expanding or contracting circle centered on the user's tap point.
 */
internal object ThemeRevealOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeView: RevealView? = null
  private var activeAnimator: ValueAnimator? = null
  private var failsafe: Runnable? = null

  fun capture(activity: Activity): Boolean {
    clearNow()
    val decor = activity.window?.decorView as? ViewGroup ?: return false
    val width = decor.width
    val height = decor.height
    if (width <= 0 || height <= 0) return false

    val snapshot = try {
      Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { bmp ->
        val canvas = Canvas(bmp)
        decor.draw(canvas)
      }
    } catch (_: Throwable) {
      return false
    }

    val overlay = RevealView(activity, snapshot)
    overlay.layoutParams = ViewGroup.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    )
    decor.addView(overlay)
    activeView = overlay

    val cleanup = Runnable { clearNow() }
    failsafe = cleanup
    mainHandler.postDelayed(cleanup, 1600L)
    return true
  }

  fun play(activity: Activity, xDp: Float, yDp: Float, durationMs: Long, contract: Boolean): Boolean {
    val overlay = activeView ?: return false
    if (!overlay.isAttachedToWindow) {
      clearNow()
      return false
    }
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    activeAnimator?.cancel()
    activeAnimator = null

    val density = activity.resources.displayMetrics.density
    val width = overlay.width.takeIf { it > 0 } ?: overlay.snapshot.width
    val height = overlay.height.takeIf { it > 0 } ?: overlay.snapshot.height
    val cx = (xDp * density).coerceIn(0f, width.toFloat())
    val cy = (yDp * density).coerceIn(0f, height.toFloat())
    val maxRadius = hypot(
      max(cx, width - cx).toDouble(),
      max(cy, height - cy).toDouble(),
    ).toFloat().coerceAtLeast(1f)

    overlay.configure(cx, cy, maxRadius, contract, density)
    val duration = durationMs.coerceIn(220L, 900L)
    val animator = ValueAnimator.ofFloat(0f, 1f).apply {
      this.duration = duration
      interpolator = PathInterpolator(0.4f, 0f, 0.2f, 1f)
      addUpdateListener { anim ->
        overlay.setProgress(anim.animatedValue as Float)
      }
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) {
          clearNow()
        }

        override fun onAnimationCancel(animation: Animator) {
          clearNow()
        }
      })
    }
    activeAnimator = animator
    val cleanup = Runnable { clearNow() }
    failsafe = cleanup
    mainHandler.postDelayed(cleanup, duration + 350L)
    animator.start()
    return true
  }

  fun clearNow() {
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    val animator = activeAnimator
    activeAnimator = null
    animator?.cancel()
    val overlay = activeView
    activeView = null
    if (overlay != null) {
      (overlay.parent as? ViewGroup)?.removeView(overlay)
    }
  }

  private class RevealView(context: Context, val snapshot: Bitmap) : View(context) {
    private val path = Path()
    private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      color = 0x55FFFFFF
    }
    private var cx = 0f
    private var cy = 0f
    private var maxRadius = 1f
    private var contract = false
    private var progress = 0f
    private var animStarted = false

    init {
      isClickable = false
      isFocusable = false
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    fun configure(x: Float, y: Float, maxR: Float, isContract: Boolean, density: Float) {
      cx = x
      cy = y
      maxRadius = maxR
      contract = isContract
      rimPaint.strokeWidth = 1.5f * density
      animStarted = true
      progress = 0f
      invalidate()
    }

    fun setProgress(value: Float) {
      progress = value.coerceIn(0f, 1f)
      invalidate()
    }

    override fun onDraw(canvas: Canvas) {
      if (snapshot.isRecycled) return
      if (!animStarted) {
        canvas.drawBitmap(snapshot, 0f, 0f, null)
        return
      }
      val radius = if (contract) maxRadius * (1f - progress) else maxRadius * progress
      if (radius <= 0.5f) {
        if (!contract) canvas.drawBitmap(snapshot, 0f, 0f, null)
        return
      }
      path.reset()
      path.addCircle(cx, cy, radius, Path.Direction.CW)
      val save = canvas.save()
      if (contract) {
        canvas.clipPath(path)
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        canvas.clipOutPath(path)
      } else {
        @Suppress("DEPRECATION")
        canvas.clipPath(path, android.graphics.Region.Op.DIFFERENCE)
      }
      canvas.drawBitmap(snapshot, 0f, 0f, null)
      canvas.restoreToCount(save)

      val rimAlpha = ((1f - progress) * 95f).toInt().coerceIn(0, 95)
      if (rimAlpha > 4) {
        rimPaint.color = (rimAlpha shl 24) or 0xFFFFFF
        canvas.drawCircle(cx, cy, radius, rimPaint)
      }
    }
  }
}
