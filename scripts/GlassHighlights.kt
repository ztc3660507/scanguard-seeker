package expo.modules.androidglassview

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.min
import kotlin.math.roundToInt

/** Finishes the glass on its owning canvas, outside the backdrop's offscreen effects. */
internal class GlassHighlights(private val density: Float) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val bounds = RectF()
  private val clip = Path()

  fun drawProximity(canvas: Canvas, width: Float, height: Float, radius: Float,
    x: Float, y: Float, strength: Float) {
    if (strength <= 0f) return
    val r = min(radius, min(width, height) / 2f)
    val centerX = x.coerceIn(0f, width)
    val centerY = y.coerceIn(0f, height)
    clip.rewind()
    clip.addRoundRect(0f, 0f, width, height, r, r, Path.Direction.CW)
    paint.shader = RadialGradient(centerX, centerY, height * 1.25f,
      withAlpha(0xD4EAFF, strength * 0.30f), Color.TRANSPARENT, Shader.TileMode.CLAMP)
    paint.style = Paint.Style.FILL
    val save = canvas.save()
    canvas.clipPath(clip)
    canvas.drawRect(0f, 0f, width, height, paint)
    canvas.restoreToCount(save)
    paint.shader = null
  }

  fun drawLift(canvas: Canvas, cx: Float, cy: Float, width: Float, height: Float,
    progress: Float) {
    if (progress <= 0.01f) return
    val save = canvas.save()
    canvas.translate(cx, cy + density)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 2.5f * density
    paint.color = withAlpha(0x14243C, 0.09f * progress)
    canvas.drawRoundRect(-width / 2f, -height / 2f, width / 2f, height / 2f,
      height / 2f, height / 2f, paint)
    paint.strokeWidth = 5f * density
    paint.color = withAlpha(0x14243C, 0.035f * progress)
    canvas.drawRoundRect(-width / 2f, -height / 2f, width / 2f, height / 2f,
      height / 2f, height / 2f, paint)
    canvas.restoreToCount(save)
  }

  fun drawRim(canvas: Canvas, cx: Float, cy: Float, width: Float, height: Float,
    sx: Float, sy: Float, progress: Float) {
    val p = progress.coerceIn(0f, 1f)
    if (p <= 0.01f) return
    val inset = 0.55f * density
    val r = (height / 2f - inset).coerceAtLeast(0f)
    bounds.set(-width / 2f + inset, -height / 2f + inset, width / 2f - inset, height / 2f - inset)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 0.9f * density
    paint.color = Color.WHITE
    paint.shader = LinearGradient(0f, bounds.top, width * 0.2f, bounds.bottom,
      intArrayOf(withAlpha(0xFFFFFF, 0.96f * p), withAlpha(0xC5E3FF, 0.21f * p),
        withAlpha(0xEDF8FF, 0.78f * p)), floatArrayOf(0f, 0.50f, 1f), Shader.TileMode.CLAMP)
    val save = canvas.save()
    canvas.translate(cx, cy)
    canvas.scale(sx, sy)
    canvas.drawRoundRect(bounds, r, r, paint)
    canvas.restoreToCount(save)
    paint.shader = null
  }

  private fun withAlpha(rgb: Int, opacity: Float) =
    ((opacity * 255f).roundToInt().coerceIn(0, 255) shl 24) or rgb
}
