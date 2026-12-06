package expo.modules.androidglassview

import android.view.View
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max

/**
 * Coordinates iOS 26-style proximity illumination between neighboring glass capsules
 * (e.g. bottom Dock <-> floating QR orb, top Brand <-> Connect pills, camera HUD pairs).
 *
 * When a user presses or drags one glass view, nearby sibling glass views sharing the same
 * window and backdropSource catch a soft directional specular bloom on their facing rim.
 */
internal object GlassProximity {
  private val views = LinkedHashSet<AndroidGlassView>()
  private val emitterLoc = IntArray(2)
  private val targetLoc = IntArray(2)

  fun register(view: AndroidGlassView) {
    views.add(view)
  }

  fun unregister(view: AndroidGlassView) {
    clear(view)
    views.remove(view)
  }

  fun clear(emitter: AndroidGlassView) {
    for (target in views) {
      if (target !== emitter) target.clearProximityLight(emitter)
    }
  }

  fun settleAllTabs() {
    for (view in views) {
      if (view is AndroidGlassTabs) view.settleImmediately()
    }
  }

  fun emit(emitter: AndroidGlassView, localX: Float, localY: Float, intensity: Float) {
    if (!emitter.participatesInProximity || !emitter.isAttachedToWindow ||
      emitter.width <= 0 || emitter.height <= 0 || intensity <= 0.002f) {
      clear(emitter)
      return
    }
    val density = emitter.resources.displayMetrics.density
    val maxGapPx = 88f * density
    val maxReachPx = 156f * density
    val token = emitter.windowToken
    val sourceName = emitter.backdropSource

    emitter.getLocationInWindow(emitterLoc)
    val eLeft = emitterLoc[0].toFloat()
    val eTop = emitterLoc[1].toFloat()
    val eWidth = emitter.width * emitter.scaleX
    val eHeight = emitter.height * emitter.scaleY
    val eRight = eLeft + eWidth
    val eBottom = eTop + eHeight

    // Map the view-local touch/droplet coordinate into window coordinates.
    val winX = eLeft + localX * emitter.scaleX
    val winY = eTop + localY * emitter.scaleY

    for (target in views) {
      if (target === emitter) continue
      if (!target.isAttachedToWindow || target.visibility != View.VISIBLE || target.width <= 0 || target.height <= 0) {
        target.clearProximityLight(emitter)
        continue
      }
      if (!target.participatesInProximity || target.windowToken != token || target.backdropSource != sourceName) {
        target.clearProximityLight(emitter)
        continue
      }

      target.getLocationInWindow(targetLoc)
      val tLeft = targetLoc[0].toFloat()
      val tTop = targetLoc[1].toFloat()
      val tWidth = target.width * target.scaleX
      val tHeight = target.height * target.scaleY
      val tRight = tLeft + tWidth
      val tBottom = tTop + tHeight

      val dxGap = max(0f, max(tLeft - eRight, eLeft - tRight))
      val dyGap = max(0f, max(tTop - eBottom, eTop - tBottom))
      val edgeGap = hypot(dxGap.toDouble(), dyGap.toDouble()).toFloat()
      if (edgeGap > maxGapPx) {
        target.clearProximityLight(emitter)
        continue
      }

      // Distance from the finger / droplet to the nearest edge of the neighboring glass capsule.
      val clampedX = winX.coerceIn(tLeft, tRight)
      val clampedY = winY.coerceIn(tTop, tBottom)
      val fingerDist = hypot((winX - clampedX).toDouble(), (winY - clampedY).toDouble()).toFloat()
      val proximity = (1f - fingerDist / maxReachPx).coerceIn(0f, 1f)
      val spill = (intensity.coerceIn(0f, 1.15f) * proximity * proximity).coerceIn(0f, 1f)

      if (spill <= 0.004f) {
        target.clearProximityLight(emitter)
      } else {
        val sx = target.scaleX.let { if (abs(it) < 0.001f) 1f else it }
        val sy = target.scaleY.let { if (abs(it) < 0.001f) 1f else it }
        val targetLocalX = (winX - tLeft) / sx
        val targetLocalY = (winY - tTop) / sy
        target.setProximityLight(emitter, spill, targetLocalX, targetLocalY)
      }
    }
  }
}
