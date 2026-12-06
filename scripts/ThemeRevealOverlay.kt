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
import android.graphics.Rect
import android.graphics.RectF
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import java.lang.ref.WeakReference
import kotlin.math.hypot
import kotlin.math.max

/**
 * Native Telegram-style circular reveal transition for light/dark theme switches.
 *
 * Uses hardware PixelCopy so button borders, drop shadows, and Wallet liquid-glass
 * controls never flicker or disappear. Renders the circular reveal directly inside
 * the "screen" GlassBackdropSource (and into its RenderNode capture), while keeping
 * floating top/bottom glass pills live on top so they refract the passing Day/Night
 * wave boundary in real time at 60/120fps.
 */
internal object ThemeRevealOverlay {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeView: RevealView? = null
  private var activeAnimator: ValueAnimator? = null
  private var failsafe: Runnable? = null

  private var backdropSourceRef: WeakReference<GlassBackdropSource>? = null
  private var backdropSnapshot: Bitmap? = null
  private val backdropPath = Path()
  private val backdropDst = RectF()
  private val backdropPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val backdropRimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    color = 0x55FFFFFF
  }
  private var backdropCx = 0f
  private var backdropCy = 0f
  private var backdropMaxRadius = 1f
  private var backdropContract = false
  private var backdropProgress = 0f
  private var backdropAnimStarted = false
  private var backdropOffsetX = 0f
  private var backdropOffsetY = 0f

  fun isBackdropRevealActive(source: GlassBackdropSource): Boolean {
    val snap = backdropSnapshot ?: return false
    return !snap.isRecycled && backdropSourceRef?.get() === source
  }

  fun drawBackdropReveal(canvas: Canvas, source: GlassBackdropSource) {
    val snap = backdropSnapshot ?: return
    if (snap.isRecycled || backdropSourceRef?.get() !== source) return
    backdropDst.set(0f, 0f, source.width.toFloat(), source.height.toFloat())
    if (!backdropAnimStarted) {
      canvas.drawBitmap(snap, null, backdropDst, backdropPaint)
      return
    }
    val radius = if (backdropContract) {
      backdropMaxRadius * (1f - backdropProgress)
    } else {
      backdropMaxRadius * backdropProgress
    }
    if (radius <= 0.5f) {
      if (!backdropContract) canvas.drawBitmap(snap, null, backdropDst, backdropPaint)
      return
    }
    backdropPath.reset()
    backdropPath.addCircle(backdropCx, backdropCy, radius, Path.Direction.CW)
    val save = canvas.save()
    if (backdropContract) {
      canvas.clipPath(backdropPath)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      canvas.clipOutPath(backdropPath)
    } else {
      @Suppress("DEPRECATION")
      canvas.clipPath(backdropPath, android.graphics.Region.Op.DIFFERENCE)
    }
    canvas.drawBitmap(snap, null, backdropDst, backdropPaint)
    canvas.restoreToCount(save)

    val rimAlpha = ((1f - backdropProgress) * 110f).toInt().coerceIn(0, 110)
    if (rimAlpha > 4) {
      backdropRimPaint.color = (rimAlpha shl 24) or 0xFFFFFF
      canvas.drawCircle(backdropCx, backdropCy, radius, backdropRimPaint)
    }
  }

  fun capture(activity: Activity, onComplete: (Boolean) -> Unit) {
    clearNow()
    val window = activity.window
    val decor = window?.decorView as? ViewGroup
    if (window == null || decor == null || decor.width <= 0 || decor.height <= 0) {
      onComplete(false)
      return
    }

    val screenSource = GlassSources.find("screen")
    if (screenSource != null && screenSource.isAttachedToWindow && screenSource.width > 0 && screenSource.height > 0) {
      captureForBackdropSource(activity, window, decor, screenSource, onComplete)
      return
    }

    captureForDecorFallback(activity, window, decor, onComplete)
  }

  private fun captureForBackdropSource(
    activity: Activity,
    window: android.view.Window,
    decor: ViewGroup,
    screenSource: GlassBackdropSource,
    onComplete: (Boolean) -> Unit,
  ) {
    val srcWidth = screenSource.width
    val srcHeight = screenSource.height
    val srcLoc = IntArray(2)
    screenSource.getLocationInWindow(srcLoc)
    backdropOffsetX = srcLoc[0].toFloat()
    backdropOffsetY = srcLoc[1].toFloat()

    val left = srcLoc[0].coerceIn(0, decor.width - 1)
    val top = srcLoc[1].coerceIn(0, decor.height - 1)
    val right = (srcLoc[0] + srcWidth).coerceIn(left + 1, decor.width)
    val bottom = (srcLoc[1] + srcHeight).coerceIn(top + 1, decor.height)
    val copyRect = Rect(left, top, right, bottom)
    val density = activity.resources.displayMetrics.density

    val finishWithBitmap: (Bitmap?) -> Unit = { gpuBitmap ->
      val finalBitmap = try {
        val base = gpuBitmap ?: Bitmap.createBitmap(srcWidth, srcHeight, Bitmap.Config.ARGB_8888).also { bmp ->
          screenSource.draw(Canvas(bmp))
        }
        // Replace ONLY the pixels behind floating "screen" glass pills with clean
        // backdrop-only content so the live floating pills never ghost old pill text
        // while keeping PixelCopy's crisp borders/shadows/Wallet glass everywhere else.
        val floatingWatchers = GlassSources.watcherViews("screen")
        if (gpuBitmap != null && floatingWatchers.isNotEmpty()) {
          val cleanBackdrop = Bitmap.createBitmap(srcWidth, srcHeight, Bitmap.Config.ARGB_8888)
          screenSource.draw(Canvas(cleanBackdrop))
          val composite = Canvas(base)
          val pad = (14f * density).toInt()
          val vLoc = IntArray(2)
          val patchRect = Rect()
          val scaleX = base.width.toFloat() / srcWidth.toFloat()
          val scaleY = base.height.toFloat() / srcHeight.toFloat()
          val dstRect = Rect()
          for (watcher in floatingWatchers) {
            if (!watcher.isAttachedToWindow || watcher.visibility != View.VISIBLE || watcher.width <= 0 || watcher.height <= 0) {
              continue
            }
            watcher.getLocationInWindow(vLoc)
            val rx = vLoc[0] - srcLoc[0]
            val ry = vLoc[1] - srcLoc[1]
            patchRect.set(
              (rx - pad).coerceIn(0, srcWidth),
              (ry - pad).coerceIn(0, srcHeight),
              (rx + watcher.width + pad).coerceIn(0, srcWidth),
              (ry + watcher.height + pad).coerceIn(0, srcHeight),
            )
            if (patchRect.width() > 0 && patchRect.height() > 0) {
              dstRect.set(
                (patchRect.left * scaleX).toInt(),
                (patchRect.top * scaleY).toInt(),
                (patchRect.right * scaleX).toInt(),
                (patchRect.bottom * scaleY).toInt(),
              )
              composite.drawBitmap(cleanBackdrop, patchRect, dstRect, backdropPaint)
            }
          }
          cleanBackdrop.recycle()
        }
        base
      } catch (_: Throwable) {
        null
      }

      if (finalBitmap == null) {
        onComplete(false)
      } else {
        backdropSourceRef = WeakReference(screenSource)
        backdropSnapshot = finalBitmap
        backdropAnimStarted = false
        backdropProgress = 0f
        backdropRimPaint.strokeWidth = 1.6f * density
        screenSource.invalidate()
        GlassSources.sourceRedrawn("screen")

        val cleanup = Runnable { clearNow() }
        failsafe = cleanup
        mainHandler.postDelayed(cleanup, 1800L)
        onComplete(true)
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val bmp = try {
        Bitmap.createBitmap(copyRect.width(), copyRect.height(), Bitmap.Config.ARGB_8888)
      } catch (_: Throwable) {
        finishWithBitmap(null)
        return
      }
      try {
        PixelCopy.request(
          window,
          copyRect,
          bmp,
          { copyResult ->
            if (copyResult == PixelCopy.SUCCESS) {
              finishWithBitmap(bmp)
            } else {
              if (!bmp.isRecycled) bmp.recycle()
              finishWithBitmap(null)
            }
          },
          mainHandler,
        )
        return
      } catch (_: Throwable) {
        if (!bmp.isRecycled) bmp.recycle()
      }
    }
    finishWithBitmap(null)
  }

  private fun captureForDecorFallback(
    activity: Activity,
    window: android.view.Window,
    decor: ViewGroup,
    onComplete: (Boolean) -> Unit,
  ) {
    val width = decor.width
    val height = decor.height
    val attachOverlay: (Bitmap?) -> Unit = { bmp ->
      val snapshot = bmp ?: try {
        Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { fallback ->
          decor.draw(Canvas(fallback))
        }
      } catch (_: Throwable) {
        null
      }
      if (snapshot == null) {
        onComplete(false)
      } else {
        val overlay = RevealView(activity, snapshot)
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
        Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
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

  fun play(activity: Activity, xDp: Float, yDp: Float, durationMs: Long, contract: Boolean): Boolean {
    val density = activity.resources.displayMetrics.density
    val duration = durationMs.coerceIn(220L, 900L)

    val source = backdropSourceRef?.get()
    val snap = backdropSnapshot
    if (source != null && snap != null && !snap.isRecycled && source.isAttachedToWindow) {
      failsafe?.let(mainHandler::removeCallbacks)
      failsafe = null
      activeAnimator?.cancel()
      activeAnimator = null

      val width = source.width.takeIf { it > 0 } ?: snap.width
      val height = source.height.takeIf { it > 0 } ?: snap.height
      backdropCx = (xDp * density - backdropOffsetX).coerceIn(0f, width.toFloat())
      backdropCy = (yDp * density - backdropOffsetY).coerceIn(0f, height.toFloat())
      backdropMaxRadius = hypot(
        max(backdropCx, width - backdropCx).toDouble(),
        max(backdropCy, height - backdropCy).toDouble(),
      ).toFloat().coerceAtLeast(1f)
      backdropContract = contract
      backdropAnimStarted = true
      backdropProgress = 0f
      backdropRimPaint.strokeWidth = 1.6f * density
      source.invalidate()

      val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        this.duration = duration
        interpolator = PathInterpolator(0.4f, 0f, 0.2f, 1f)
        addUpdateListener { anim ->
          backdropProgress = (anim.animatedValue as Float).coerceIn(0f, 1f)
          source.invalidate()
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

    val overlay = activeView ?: return false
    if (!overlay.isAttachedToWindow) {
      clearNow()
      return false
    }
    failsafe?.let(mainHandler::removeCallbacks)
    failsafe = null
    activeAnimator?.cancel()
    activeAnimator = null

    val width = overlay.width.takeIf { it > 0 } ?: overlay.snapshot.width
    val height = overlay.height.takeIf { it > 0 } ?: overlay.snapshot.height
    val cx = (xDp * density).coerceIn(0f, width.toFloat())
    val cy = (yDp * density).coerceIn(0f, height.toFloat())
    val maxRadius = hypot(
      max(cx, width - cx).toDouble(),
      max(cy, height - cy).toDouble(),
    ).toFloat().coerceAtLeast(1f)

    overlay.configure(cx, cy, maxRadius, contract, density)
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

    val source = backdropSourceRef?.get()
    backdropSourceRef = null
    backdropAnimStarted = false
    backdropProgress = 0f
    val oldBackdrop = backdropSnapshot
    backdropSnapshot = null
    if (source != null) {
      source.invalidate()
      GlassSources.sourceRedrawn("screen")
    }
    if (oldBackdrop != null && !oldBackdrop.isRecycled) {
      mainHandler.postDelayed({ if (!oldBackdrop.isRecycled) oldBackdrop.recycle() }, 120L)
    }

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
