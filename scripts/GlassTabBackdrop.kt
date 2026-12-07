package expo.modules.androidglassview

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import kotlin.math.ceil

/** A Dock-sized frost sample with room for the lens to swell beyond the track. */
internal class GlassTabBackdrop(private val source: SourceBackdrop) {
  private val frost = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) RenderNode("DockLensFrost") else null
  private var lastRadius = -1f

  fun draw(canvas: Canvas, bounds: RectF, radius: Float) {
    val node = frost ?: return
    if (radius <= 0f) {
      source.draw(canvas)
      return
    }
    // Match the track's blur in screen pixels, before the lens transform and refraction.
    val margin = ceil(radius * 2f)
    val left = bounds.left - margin
    val top = bounds.top - margin
    node.setPosition(0, 0, ceil(bounds.width() + 2f * margin).toInt(), ceil(bounds.height() + 2f * margin).toInt())
    if (lastRadius != radius) {
      node.setRenderEffect(RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP))
      lastRadius = radius
    }
    val recording = node.beginRecording()
    val available = try {
      recording.translate(-left, -top)
      source.draw(recording)
    } finally {
      node.endRecording()
    }
    if (!available) return
    val save = canvas.save()
    canvas.translate(left, top)
    canvas.drawRenderNode(node)
    canvas.restoreToCount(save)
  }
}

/** Local proximity light. Draw directly into the Dock's display list without touching its shader. */
internal class GlassTabRim(private val density: Float) {
  private val capsule = Path()
  private val bounds = RectF()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }

  fun draw(canvas: Canvas, width: Int, height: Int, x: Float, y: Float, progress: Float) {
    if (progress <= 0.004f) return
    val r = minOf(width, height) / 2f
    bounds.set(0f, 0f, width.toFloat(), height.toFloat())
    capsule.rewind()
    capsule.addRoundRect(bounds, r, r, Path.Direction.CW)
    val save = canvas.save()
    canvas.clipPath(capsule)
    paint.shader = RadialGradient(
      x.coerceIn(0f, width.toFloat()), y.coerceIn(0f, height.toFloat()), 62f * density,
      intArrayOf(0xFFFFFFFF.toInt(), 0x60ECF6FF, 0x00ECF6FF),
      floatArrayOf(0f, 0.46f, 1f), Shader.TileMode.CLAMP,
    )
    paint.alpha = (115f * progress).toInt().coerceIn(0, 255)
    paint.strokeWidth = 7f * density
    canvas.drawPath(capsule, paint)
    paint.alpha = (225f * progress).toInt().coerceIn(0, 255)
    paint.strokeWidth = 2.3f * density
    canvas.drawPath(capsule, paint)
    canvas.restoreToCount(save)
  }
}
