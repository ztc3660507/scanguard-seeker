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
import android.graphics.PointF
import android.graphics.RectF
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import com.facebook.react.uimanager.util.ReactFindViewUtil
import kotlin.math.hypot
import kotlin.math.max

internal object ThemeRevealOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeView: RevealView? = null
  private var activeAnimator: ValueAnimator? = null
  private var failsafe: Runnable? = null
  private var captureGeneration = 0

  fun capture(activity: Activity, originNativeId: String?, onComplete: (Boolean) -> Unit) {
    clearNow()
    val generation = ++captureGeneration

    val window = activity.window
    val decor = window?.decorView as? ViewGroup
    if (window == null || decor == null || decor.width <= 0 || decor.height <= 0) {
      onComplete(false)
      return
    }

    val width = decor.width
    val height = decor.height
    val copyW = (width * 0.42f).toInt().coerceAtLeast(1)
    val copyH = (height * 0.42f).toInt().coerceAtLeast(1)

    val origin = originNativeId?.let { nativeId ->
      val segment = ReactFindViewUtil.findView(decor, nativeId)
      if (segment == null || !segment.isShown || segment.width == 0 || segment.height == 0) {
        null
      } else {
        val location = IntArray(2)
        segment.getLocationInWindow(location)
        PointF(location[0] + segment.width / 2f, location[1] + segment.height / 2f)
      }
    }

    val attachOverlay: (Bitmap?) -> Unit = { snapshot ->
      if (snapshot == null || generation != captureGeneration || !decor.isAttachedToWindow) {
        snapshot?.recycle()
        onComplete(false)
      } else {
        val overlay = RevealView(activity, snapshot, origin)
        overlay.layoutParams = ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
        decor.addView(overlay)
        activeView = overlay

        val cleanup = Runnable { clearNow() }
        failsafe = cleanup
        mainHandler.postDelayed(cleanup, 1800L)
        onComplete(true)
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val bmp = try {
        Bitmap.createBitmap(copyW, copyH, Bitmap.Config.ARGB_8888)
      } catch (_: Throwable) {
        attachOverlay(null)
        return
      }
      try {
        PixelCopy.request(
          window,
          bmp,
          { copyResult ->
            if (copyResult == PixelCopy.SUCCESS) {
              attachOverlay(bmp)
            } else {
              if (!bmp.isRecycled) bmp.recycle()
              attachOverlay(null)
            }
          },
          mainHandler,
        )
        return
      } catch (_: Throwable) {
        if (!bmp.isRecycled) bmp.recycle()
      }
    }
    attachOverlay(null)
  }

  fun play(activity: Activity, xDp: Float, yDp: Float, durationMs: Long): Boolean {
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
    val decor = activity.window?.decorView
    val width = overlay.width.takeIf { it > 0 } ?: decor?.width ?: 1
    val height = overlay.height.takeIf { it > 0 } ?: decor?.height ?: 1
    val location = IntArray(2)
    overlay.getLocationInWindow(location)
    val xPx = (overlay.origin?.x ?: xDp * density) - location[0]
    val yPx = (overlay.origin?.y ?: yDp * density) - location[1]
    val cx = xPx.coerceIn(0f, width.toFloat())
    val cy = yPx.coerceIn(0f, height.toFloat())
    val maxRadius = hypot(
      max(cx, width - cx).toDouble(),
      max(cy, height - cy).toDouble(),
    ).toFloat().coerceAtLeast(1f)

    overlay.configure(cx, cy, maxRadius, density)
    val duration = durationMs.coerceIn(320L, 1200L)
    val animator = ValueAnimator.ofFloat(0f, 1f).apply {
      this.duration = duration
      interpolator = PathInterpolator(0.28f, 0f, 0.14f, 1f)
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
    overlay.postOnAnimation {
      if (activeView === overlay && activeAnimator === animator) animator.start()
    }
    return true
  }

  fun clearNow() {
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    val overlay = activeView
    activeView = null
    val animator = activeAnimator
    activeAnimator = null
    animator?.cancel()
    if (overlay != null) {
      val bmp = overlay.snapshot
      (overlay.parent as? ViewGroup)?.removeView(overlay)
      if (!bmp.isRecycled) {
        mainHandler.postDelayed({ if (!bmp.isRecycled) bmp.recycle() }, 100L)
      }
    }
  }

  private class RevealView(context: Context, val snapshot: Bitmap, val origin: PointF?) : View(context) {
    private val path = Path()
    private val dst = RectF()
    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      color = 0x80FFFFFF.toInt()
    }
    private var cx = 0f
    private var cy = 0f
    private var maxRadius = 1f
    private var progress = 0f
    private var animStarted = false

    init {
      isClickable = false
      isFocusable = false
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    fun configure(x: Float, y: Float, maxR: Float, density: Float) {
      cx = x
      cy = y
      maxRadius = maxR
      rimPaint.strokeWidth = density
      animStarted = true
      progress = 0f
      invalidate()
    }

    fun setProgress(value: Float) {
      progress = value.coerceIn(0f, 1f)
      invalidate()
    }

    override fun onDraw(canvas: Canvas) {
      if (snapshot.isRecycled || width <= 0 || height <= 0) return
      dst.set(0f, 0f, width.toFloat(), height.toFloat())
      if (!animStarted) {
        canvas.drawBitmap(snapshot, null, dst, bitmapPaint)
        return
      }
      val radius = maxRadius * progress
      if (radius <= 0.5f) {
        canvas.drawBitmap(snapshot, null, dst, bitmapPaint)
        return
      }
      path.reset()
      path.addCircle(cx, cy, radius, Path.Direction.CW)
      val save = canvas.save()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        canvas.clipOutPath(path)
      } else {
        @Suppress("DEPRECATION")
        canvas.clipPath(path, android.graphics.Region.Op.DIFFERENCE)
      }
      canvas.drawBitmap(snapshot, null, dst, bitmapPaint)
      canvas.restoreToCount(save)

      val fade = (1f - progress * 0.85f).coerceIn(0f, 1f)
      val rimAlpha = (fade * 135f).toInt().coerceIn(0, 135)
      if (rimAlpha > 4) {
        rimPaint.color = (rimAlpha shl 24) or 0xFFFFFF
        canvas.drawCircle(cx, cy, radius, rimPaint)
      }
    }
  }
}
