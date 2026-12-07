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

/**
 * Native Telegram-style circular reveal transition for light/dark theme switches.
 *
 * Uses a fast 0.35x hardware PixelCopy snapshot (~1.7MB, <6ms GPU readback) and settles
 * any active AndroidGlassTabs springs before capture so buttons never freeze mid-press.
 */
internal object ThemeRevealOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeView: RevealView? = null
  private var activeAnimator: ValueAnimator? = null
  private var failsafe: Runnable? = null
  private var completeAnimation: ((Boolean) -> Unit)? = null

  fun capture(activity: Activity, originNativeId: String?, onComplete: (Boolean) -> Unit) {
    clearNow()
    GlassProximity.settleAllTabs()

    val window = activity.window
    val decor = window?.decorView as? ViewGroup
    if (window == null || decor == null || decor.width <= 0 || decor.height <= 0) {
      onComplete(false)
      return
    }

    val width = decor.width
    val height = decor.height
    val copyW = (width * 0.35f).toInt().coerceAtLeast(1)
    val copyH = (height * 0.35f).toInt().coerceAtLeast(1)

    // Read the visible segment in root-view pixels, including native scroll and transforms.
    val origin = originNativeId?.let { nativeId ->
      val segment = ReactFindViewUtil.findView(decor, nativeId) ?: return@let null
      val position = IntArray(2)
      segment.getLocationInWindow(position)
      val x = position[0] + segment.width * 0.5f
      val y = position[1] + segment.height * 0.5f
      decor.getLocationInWindow(position)
      PointF(x - position[0], y - position[1])
    }

    val attachOverlay: (Bitmap?) -> Unit = { bmp ->
      val snapshot = bmp ?: try {
        Bitmap.createBitmap(copyW, copyH, Bitmap.Config.ARGB_8888).also { fallback ->
          val canvas = Canvas(fallback)
          canvas.scale(copyW.toFloat() / width.toFloat(), copyH.toFloat() / height.toFloat())
          decor.draw(canvas)
        }
      } catch (_: Throwable) {
        null
      }

      if (snapshot == null) {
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

    val copy = Runnable {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        attachOverlay(null)
        return@Runnable
      }
      val bmp = try {
        Bitmap.createBitmap(copyW, copyH, Bitmap.Config.ARGB_8888)
      } catch (_: Throwable) {
        attachOverlay(null)
        return@Runnable
      }
      try {
        PixelCopy.request(window, bmp, { result ->
          if (result == PixelCopy.SUCCESS) attachOverlay(bmp)
          else {
            bmp.recycle()
            attachOverlay(null)
          }
        }, mainHandler)
      } catch (_: Throwable) {
        bmp.recycle()
        attachOverlay(null)
      }
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && decor.isHardwareAccelerated) {
      // PixelCopy must see the submitted frame with the native tab springs already settled.
      var requested = false
      val requestCopy = Runnable {
        if (!requested) {
          requested = true
          copy.run()
        }
      }
      decor.viewTreeObserver.registerFrameCommitCallback(requestCopy)
      mainHandler.postDelayed(requestCopy, 64L)
      decor.invalidate()
    } else {
      decor.postOnAnimation(copy)
    }
  }

  fun play(
    activity: Activity, xDp: Float, yDp: Float, durationMs: Long, contract: Boolean,
    onComplete: (Boolean) -> Unit,
  ) {
    val overlay = activeView
    if (overlay == null || !overlay.isAttachedToWindow) {
      clearNow()
      onComplete(false)
      return
    }
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    completeAnimation = onComplete

    val density = activity.resources.displayMetrics.density
    val decor = activity.window?.decorView
    val width = overlay.width.takeIf { it > 0 } ?: decor?.width ?: 1
    val height = overlay.height.takeIf { it > 0 } ?: decor?.height ?: 1
    val xPx = overlay.origin?.let { it.x - overlay.left } ?: xDp * density
    val yPx = overlay.origin?.let { it.y - overlay.top } ?: yDp * density
    val cx = xPx.coerceIn(0f, width.toFloat())
    val cy = yPx.coerceIn(0f, height.toFloat())
    val maxRadius = hypot(
      max(cx, width - cx).toDouble(),
      max(cy, height - cy).toDouble(),
    ).toFloat().coerceAtLeast(1f)

    overlay.configure(cx, cy, maxRadius, contract, density)
    val duration = durationMs.coerceIn(320L, 1200L)
    val animator = ValueAnimator.ofFloat(0f, 1f).apply {
      this.duration = duration
      interpolator = PathInterpolator(0.28f, 0f, 0.14f, 1f)
      addUpdateListener { anim ->
        overlay.setProgress(anim.animatedValue as Float)
      }
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) {
          clearNow(finished = true)
        }
      })
    }
    activeAnimator = animator
    val cleanup = Runnable { clearNow() }
    failsafe = cleanup
    mainHandler.postDelayed(cleanup, duration + 350L)
    animator.start()
  }

  private fun clearNow(finished: Boolean = false) {
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    val animator = activeAnimator
    activeAnimator = null
    animator?.removeAllListeners()
    animator?.cancel()
    val overlay = activeView
    activeView = null
    if (overlay != null) {
      val bmp = overlay.snapshot
      (overlay.parent as? ViewGroup)?.removeView(overlay)
      if (!bmp.isRecycled) {
        mainHandler.postDelayed({ if (!bmp.isRecycled) bmp.recycle() }, 100L)
      }
    }
    val complete = completeAnimation
    completeAnimation = null
    complete?.invoke(finished)
  }

  private class RevealView(context: Context, val snapshot: Bitmap, val origin: PointF?) : View(context) {
    private val path = Path()
    private val dst = RectF()
    private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      color = 0x30FFFFFF
    }
    private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      color = 0x80FFFFFF.toInt()
    }
    private var cx = 0f
    private var cy = 0f
    private var maxRadius = 1f
    private var contract = false
    private var progress = 0f
    private var animStarted = false

    init {
      isClickable = true
      isFocusable = false
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    fun configure(x: Float, y: Float, maxR: Float, isContract: Boolean, density: Float) {
      cx = x
      cy = y
      maxRadius = maxR
      contract = isContract
      haloPaint.strokeWidth = 6f * density
      rimPaint.strokeWidth = 1.6f * density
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
      val radius = if (contract) maxRadius * (1f - progress) else maxRadius * progress
      if (radius <= 0.5f) {
        if (!contract) canvas.drawBitmap(snapshot, null, dst, bitmapPaint)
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
      canvas.drawBitmap(snapshot, null, dst, bitmapPaint)
      canvas.restoreToCount(save)

      val fade = (1f - progress * 0.85f).coerceIn(0f, 1f)
      val haloAlpha = (fade * 52f).toInt().coerceIn(0, 52)
      val rimAlpha = (fade * 135f).toInt().coerceIn(0, 135)
      if (haloAlpha > 3) {
        haloPaint.color = (haloAlpha shl 24) or 0xCFE8FF
        canvas.drawCircle(cx, cy, radius, haloPaint)
      }
      if (rimAlpha > 4) {
        rimPaint.color = (rimAlpha shl 24) or 0xFFFFFF
        canvas.drawCircle(cx, cy, radius, rimPaint)
      }
    }
  }
}
