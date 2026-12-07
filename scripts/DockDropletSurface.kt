package expo.modules.androidglassview

import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.roundToInt

internal class DockDropletSurface(private val density: Float) {
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = density * 0.8f
  }
  private val sheen = LinearGradient(
    0f, 0f, 0f, 1f,
    intArrayOf(0xEDFAFFFF.toInt(), 0x66D9EDFF, 0xB6F4FAFF.toInt()),
    floatArrayOf(0f, 0.52f, 1f), Shader.TileMode.CLAMP,
  )
  private val rim = LinearGradient(
    0f, 0f, 0f, 1f,
    intArrayOf(0xFFFFFFFF.toInt(), 0x66E7F3FF, 0xD6E6F7FF.toInt()),
    null, Shader.TileMode.CLAMP,
  )
  private val gradientMatrix = Matrix()

  fun draw(canvas: Canvas, bounds: RectF, theme: GlassTheme, progress: Float) {
    val light = theme == GlassTheme.LIGHT
    val level = progress.coerceIn(0f, 1f)
    val radius = bounds.height() / 2f
    val restAlpha = ((1f - level) * (if (light) 18 else 46)).roundToInt()
    fill.shader = null
    fill.color = (restAlpha shl 24) or (theme.droplet and 0xFFFFFF)
    canvas.drawRoundRect(bounds, radius, radius, fill)
    if (level <= 0.005f) return

    gradientMatrix.setScale(1f, bounds.height())
    gradientMatrix.postTranslate(0f, bounds.top)
    sheen.setLocalMatrix(gradientMatrix)
    rim.setLocalMatrix(gradientMatrix)
    fill.shader = sheen
    fill.alpha = (level * (if (light) 155 else 97)).roundToInt()
    canvas.drawRoundRect(bounds, radius, radius, fill)
    stroke.shader = rim
    stroke.alpha = (level * 235).roundToInt()
    canvas.drawRoundRect(bounds, radius, radius, stroke)
  }
}
