package expo.modules.camera.analyzers

import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.graphics.Matrix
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
  private var yBytes = ByteArray(0)
  private var uBytes = ByteArray(0)
  private var vBytes = ByteArray(0)
  private val pool = arrayOfNulls<Bitmap>(3)
  private var poolIndex = 0
  private var poolWidth = 0
  private var poolHeight = 0

  fun offer(image: ImageProxy) {
    val size = viewport() ?: return
    val now = SystemClock.uptimeMillis()
    val due = nextSampleMs
    if (due != null && now < due) return
    nextSampleMs = (if (due == null || now - due >= FRAME_INTERVAL_MS) now else due) + FRAME_INTERVAL_MS

    val width = size.width
    val height = size.height
    val sampleCount = width * height
    if (pixels.size != sampleCount) pixels = IntArray(sampleCount)

    val frame = try {
      if (sample(image, width, height)) {
        nextPooledBitmap(width, height).also { bmp ->
          bmp.setPixels(pixels, 0, width, 0, 0, width, height)
        }
      } else {
        sampleViaToBitmap(image, size)
      }
    } catch (error: RuntimeException) {
      if (!reportedFailure) Log.w("GlassCameraFrames", "Unable to sample camera analysis frame", error)
      reportedFailure = true
      try {
        sampleViaToBitmap(image, size)
      } catch (_: Throwable) {
        null
      }
    }
    frame?.let(publish)
  }

  private fun nextPooledBitmap(width: Int, height: Int): Bitmap {
    if (poolWidth != width || poolHeight != height) {
      for (i in pool.indices) pool[i] = null
      poolWidth = width
      poolHeight = height
      poolIndex = 0
    }
    val idx = poolIndex
    poolIndex = (poolIndex + 1) % pool.size
    val existing = pool[idx]
    if (existing != null && !existing.isRecycled && existing.width == width && existing.height == height) {
      return existing
    }
    val created = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    pool[idx] = created
    return created
  }

  private fun copyPlane(plane: ImageProxy.PlaneProxy, cache: ByteArray): Pair<ByteArray, Int> {
    val buffer = plane.buffer.duplicate()
    val len = buffer.remaining()
    val arr = if (cache.size >= len) cache else ByteArray(len)
    buffer.get(arr, 0, len)
    return arr to len
  }

  private fun sample(image: ImageProxy, outputWidth: Int, outputHeight: Int): Boolean {
    if (image.format != ImageFormat.YUV_420_888) return false
    val planes = image.planes
    if (planes.size != 3) return false
    val crop = image.cropRect
    if (crop.isEmpty || crop.left < 0 || crop.top < 0 || crop.right > image.width || crop.bottom > image.height) {
      return false
    }

    val yPlane = planes[0]
    val uPlane = planes[1]
    val vPlane = planes[2]
    val yRowStride = yPlane.rowStride
    val yPixelStride = yPlane.pixelStride
    val uRowStride = uPlane.rowStride
    val uPixelStride = uPlane.pixelStride
    val vRowStride = vPlane.rowStride
    val vPixelStride = vPlane.pixelStride
    if (yRowStride <= 0 || yPixelStride <= 0 || uRowStride <= 0 || uPixelStride <= 0 || vRowStride <= 0 || vPixelStride <= 0) {
      return false
    }

    val (yArr, yLen) = copyPlane(yPlane, yBytes)
    yBytes = yArr
    val (uArr, uLen) = copyPlane(uPlane, uBytes)
    uBytes = uArr
    val (vArr, vLen) = copyPlane(vPlane, vBytes)
    vBytes = vArr

    val lastX = crop.right - 1
    val lastY = crop.bottom - 1
    val maxYIndex = lastY.toLong() * yRowStride + lastX.toLong() * yPixelStride
    val maxUIndex = (lastY / 2).toLong() * uRowStride + (lastX / 2).toLong() * uPixelStride
    val maxVIndex = (lastY / 2).toLong() * vRowStride + (lastX / 2).toLong() * vPixelStride
    if (maxYIndex >= yLen || maxUIndex >= uLen || maxVIndex >= vLen) return false

    val rotation = image.imageInfo.rotationDegrees
    if (rotation != 0 && rotation != 90 && rotation != 180 && rotation != 270) return false
    val rotated = rotation == 90 || rotation == 270
    val uprightWidth = if (rotated) crop.height() else crop.width()
    val uprightHeight = if (rotated) crop.width() else crop.height()
    val fillScale = maxOf(outputWidth.toDouble() / uprightWidth, outputHeight.toDouble() / uprightHeight)
    val offsetX = (uprightWidth - outputWidth / fillScale) / 2.0
    val offsetY = (uprightHeight - outputHeight / fillScale) / 2.0

    val cols = IntArray(outputWidth) {
      (offsetX + (it + 0.5) / fillScale).toInt().coerceIn(0, uprightWidth - 1)
    }
    val rows = IntArray(outputHeight) {
      (offsetY + (it + 0.5) / fillScale).toInt().coerceIn(0, uprightHeight - 1)
    }

    val cropLeft = crop.left
    val cropTop = crop.top
    val out = pixels
    var index = 0

    when (rotation) {
      90 -> {
        val srcYForCol = IntArray(outputWidth) { lastY - cols[it] }
        val yRowOffForCol = IntArray(outputWidth) { srcYForCol[it] * yRowStride }
        val uRowOffForCol = IntArray(outputWidth) { (srcYForCol[it] ushr 1) * uRowStride }
        val vRowOffForCol = IntArray(outputWidth) { (srcYForCol[it] ushr 1) * vRowStride }
        for (r in 0 until outputHeight) {
          val srcX = cropLeft + rows[r]
          val yColOff = srcX * yPixelStride
          val chromaX = srcX ushr 1
          val uColOff = chromaX * uPixelStride
          val vColOff = chromaX * vPixelStride
          for (c in 0 until outputWidth) {
            val light = yArr[yRowOffForCol[c] + yColOff].toInt() and 0xff
            val blue = (uArr[uRowOffForCol[c] + uColOff].toInt() and 0xff) - 128
            val red = (vArr[vRowOffForCol[c] + vColOff].toInt() and 0xff) - 128
            out[index++] = yuvToArgb(light, blue, red)
          }
        }
      }
      270 -> {
        val srcYForCol = IntArray(outputWidth) { cropTop + cols[it] }
        val yRowOffForCol = IntArray(outputWidth) { srcYForCol[it] * yRowStride }
        val uRowOffForCol = IntArray(outputWidth) { (srcYForCol[it] ushr 1) * uRowStride }
        val vRowOffForCol = IntArray(outputWidth) { (srcYForCol[it] ushr 1) * vRowStride }
        for (r in 0 until outputHeight) {
          val srcX = lastX - rows[r]
          val yColOff = srcX * yPixelStride
          val chromaX = srcX ushr 1
          val uColOff = chromaX * uPixelStride
          val vColOff = chromaX * vPixelStride
          for (c in 0 until outputWidth) {
            val light = yArr[yRowOffForCol[c] + yColOff].toInt() and 0xff
            val blue = (uArr[uRowOffForCol[c] + uColOff].toInt() and 0xff) - 128
            val red = (vArr[vRowOffForCol[c] + vColOff].toInt() and 0xff) - 128
            out[index++] = yuvToArgb(light, blue, red)
          }
        }
      }
      180 -> {
        val srcXForCol = IntArray(outputWidth) { lastX - cols[it] }
        val yColOffForCol = IntArray(outputWidth) { srcXForCol[it] * yPixelStride }
        val uColOffForCol = IntArray(outputWidth) { (srcXForCol[it] ushr 1) * uPixelStride }
        val vColOffForCol = IntArray(outputWidth) { (srcXForCol[it] ushr 1) * vPixelStride }
        for (r in 0 until outputHeight) {
          val srcY = lastY - rows[r]
          val yRowOff = srcY * yRowStride
          val chromaY = srcY ushr 1
          val uRowOff = chromaY * uRowStride
          val vRowOff = chromaY * vRowStride
          for (c in 0 until outputWidth) {
            val light = yArr[yRowOff + yColOffForCol[c]].toInt() and 0xff
            val blue = (uArr[uRowOff + uColOffForCol[c]].toInt() and 0xff) - 128
            val red = (vArr[vRowOff + vColOffForCol[c]].toInt() and 0xff) - 128
            out[index++] = yuvToArgb(light, blue, red)
          }
        }
      }
      else -> {
        val srcXForCol = IntArray(outputWidth) { cropLeft + cols[it] }
        val yColOffForCol = IntArray(outputWidth) { srcXForCol[it] * yPixelStride }
        val uColOffForCol = IntArray(outputWidth) { (srcXForCol[it] ushr 1) * uPixelStride }
        val vColOffForCol = IntArray(outputWidth) { (srcXForCol[it] ushr 1) * vPixelStride }
        for (r in 0 until outputHeight) {
          val srcY = cropTop + rows[r]
          val yRowOff = srcY * yRowStride
          val chromaY = srcY ushr 1
          val uRowOff = chromaY * uRowStride
          val vRowOff = chromaY * vRowStride
          for (c in 0 until outputWidth) {
            val light = yArr[yRowOff + yColOffForCol[c]].toInt() and 0xff
            val blue = (uArr[uRowOff + uColOffForCol[c]].toInt() and 0xff) - 128
            val red = (vArr[vRowOff + vColOffForCol[c]].toInt() and 0xff) - 128
            out[index++] = yuvToArgb(light, blue, red)
          }
        }
      }
    }
    return true
  }

  companion object {
    // Allow up to 60fps live glass updates without artificial throttling.
    private const val FRAME_INTERVAL_MS = 15L

    private fun yuvToArgb(light: Int, blue: Int, red: Int): Int {
      var r = light + ((359 * red + 128) shr 8)
      var g = light - ((88 * blue + 183 * red + 128) shr 8)
      var b = light + ((454 * blue + 128) shr 8)
      if (r < 0) r = 0 else if (r > 255) r = 255
      if (g < 0) g = 0 else if (g > 255) g = 255
      if (b < 0) b = 0 else if (b > 255) b = 255
      return (0xff shl 24) or (r shl 16) or (g shl 8) or b
    }

    fun sizeForViewport(width: Int, height: Int): Size? {
      if (width <= 0 || height <= 0) return null
      // 120x216 (~25k px) is blurred & bilinear-filtered under AGSL liquid glass:
      // 2.85x faster than 192x384 with visually identical frosted refraction.
      val scale = minOf(120f / width, 216f / height, 1f)
      return Size(maxOf(1, (width * scale).roundToInt()), maxOf(1, (height * scale).roundToInt()))
    }

    internal fun sampleViaToBitmap(image: ImageProxy, size: Size): Bitmap? {
      val raw = try {
        image.toBitmap()
      } catch (_: Throwable) {
        return null
      }
      val rotation = image.imageInfo.rotationDegrees
      val upright = if (rotation != 0) {
        val matrix = Matrix().apply { postRotate(rotation.toFloat()) }
        Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true).also {
          if (it !== raw && !raw.isRecycled) raw.recycle()
        }
      } else {
        raw
      }
      val targetAspect = size.width.toFloat() / size.height.toFloat()
      val sourceAspect = upright.width.toFloat() / upright.height.toFloat()
      val cropW: Int
      val cropH: Int
      if (sourceAspect > targetAspect) {
        cropH = upright.height
        cropW = (cropH * targetAspect).roundToInt().coerceIn(1, upright.width)
      } else {
        cropW = upright.width
        cropH = (cropW / targetAspect).roundToInt().coerceIn(1, upright.height)
      }
      val cropX = ((upright.width - cropW) / 2).coerceAtLeast(0)
      val cropY = ((upright.height - cropH) / 2).coerceAtLeast(0)
      val cropped = if (cropX > 0 || cropY > 0 || cropW != upright.width || cropH != upright.height) {
        Bitmap.createBitmap(upright, cropX, cropY, cropW, cropH).also {
          if (it !== upright && !upright.isRecycled) upright.recycle()
        }
      } else {
        upright
      }
      return if (cropped.width != size.width || cropped.height != size.height) {
        Bitmap.createScaledBitmap(cropped, size.width, size.height, true).also {
          if (it !== cropped && !cropped.isRecycled) cropped.recycle()
        }
      } else {
        cropped
      }
    }
  }
}
