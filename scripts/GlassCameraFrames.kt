package expo.modules.camera.analyzers

import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.os.SystemClock
import android.util.Log
import android.util.Size
import androidx.camera.core.ImageProxy
import kotlin.math.roundToInt

internal class GlassCameraFrames(
  private val viewport: () -> Size?,
  private val publish: (Bitmap) -> Unit
) {
  private var nextSampleMs: Long? = null
  private var reportedFailure = false
  private var pixels = IntArray(0)

  fun offer(image: ImageProxy) {
    val size = viewport() ?: return
    val now = SystemClock.uptimeMillis()
    val due = nextSampleMs
    if (due != null && now < due) return
    nextSampleMs = (if (due == null || now - due >= FRAME_INTERVAL_MS) now else due) + FRAME_INTERVAL_MS

    val sampleCount = size.width * size.height
    if (pixels.size != sampleCount) pixels = IntArray(sampleCount)
    val frame = try {
      if (sample(image, size, pixels)) {
        Bitmap.createBitmap(pixels, size.width, size.height, Bitmap.Config.ARGB_8888)
      } else {
        null
      }
    } catch (error: RuntimeException) {
      if (!reportedFailure) Log.w("GlassCameraFrames", "Unable to sample camera analysis frame", error)
      reportedFailure = true
      null
    }
    frame?.let(publish)
  }

  companion object {
    private const val FRAME_INTERVAL_MS = 45L

    fun sizeForViewport(width: Int, height: Int): Size? {
      if (width <= 0 || height <= 0) return null
      val scale = minOf(192f / width, 384f / height, 1f)
      return Size(maxOf(1, (width * scale).roundToInt()), maxOf(1, (height * scale).roundToInt()))
    }

    internal fun sample(image: ImageProxy, size: Size, pixels: IntArray): Boolean {
      if (image.format != ImageFormat.YUV_420_888) return false
      val planes = image.planes
      if (planes.size != 3) return false
      val crop = image.cropRect
      if (crop.isEmpty || crop.left < 0 || crop.top < 0 || crop.right > image.width || crop.bottom > image.height) {
        return false
      }

      val luma = Plane(planes[0])
      val blueChroma = Plane(planes[1])
      val redChroma = Plane(planes[2])
      val lastX = crop.right - 1
      val lastY = crop.bottom - 1
      if (!luma.contains(lastX, lastY) ||
        !blueChroma.contains(lastX / 2, lastY / 2) || !redChroma.contains(lastX / 2, lastY / 2)
      ) return false

      val rotation = image.imageInfo.rotationDegrees
      if (rotation != 0 && rotation != 90 && rotation != 180 && rotation != 270) return false
      val rotated = rotation == 90 || rotation == 270
      val uprightWidth = if (rotated) crop.height() else crop.width()
      val uprightHeight = if (rotated) crop.width() else crop.height()
      val outputWidth = size.width
      val outputHeight = size.height
      val fillScale = maxOf(outputWidth.toDouble() / uprightWidth, outputHeight.toDouble() / uprightHeight)
      val offsetX = (uprightWidth - outputWidth / fillScale) / 2
      val offsetY = (uprightHeight - outputHeight / fillScale) / 2
      val columns = IntArray(outputWidth) { (offsetX + (it + 0.5) / fillScale).toInt().coerceIn(0, uprightWidth - 1) }

      var index = 0
      for (row in 0 until outputHeight) {
        val uprightY = (offsetY + (row + 0.5) / fillScale).toInt().coerceIn(0, uprightHeight - 1)
        for (uprightX in columns) {
          val sourceX = when (rotation) {
            90 -> crop.left + uprightY
            180 -> lastX - uprightX
            270 -> lastX - uprightY
            else -> crop.left + uprightX
          }
          val sourceY = when (rotation) {
            90 -> lastY - uprightX
            180 -> lastY - uprightY
            270 -> crop.top + uprightX
            else -> crop.top + uprightY
          }
          val light = luma.read(sourceX, sourceY)
          val blue = blueChroma.read(sourceX / 2, sourceY / 2) - 128
          val red = redChroma.read(sourceX / 2, sourceY / 2) - 128
          val rgbRed = (light + ((359 * red + 128) shr 8)).coerceIn(0, 255)
          val rgbGreen = (light - ((88 * blue + 183 * red + 128) shr 8)).coerceIn(0, 255)
          val rgbBlue = (light + ((454 * blue + 128) shr 8)).coerceIn(0, 255)
          pixels[index++] = (0xff shl 24) or (rgbRed shl 16) or (rgbGreen shl 8) or rgbBlue
        }
      }
      return true
    }
  }

  private class Plane(plane: ImageProxy.PlaneProxy) {
    private val buffer = plane.buffer.duplicate()
    private val start = buffer.position()
    private val rowStride = plane.rowStride
    private val pixelStride = plane.pixelStride

    fun contains(column: Int, row: Int): Boolean = rowStride > 0 && pixelStride > 0 &&
      start + row.toLong() * rowStride + column.toLong() * pixelStride < buffer.limit()

    fun read(column: Int, row: Int): Int = buffer.get(start + row * rowStride + column * pixelStride).toInt() and 0xff
  }
}
