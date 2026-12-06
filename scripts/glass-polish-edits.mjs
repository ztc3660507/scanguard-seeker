export const tabsPolishEdits = [
  [
    `import android.graphics.Color
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import android.util.Log
import android.view.MotionEvent`,
    `import android.graphics.Color
import android.graphics.RectF
import android.view.MotionEvent`,
  ],
  [
    '  private companion object {\n    const val TAG = "GlassTabs"\n    const val PADDING_DP = 4f',
    '  private companion object {\n    const val PADDING_DP = 4f',
  ],
  [
    '  protected override val handlesOwnPress: Boolean get() = true',
    `  protected override val handlesOwnPress: Boolean get() = true
  protected override val drawsGlassSurface: Boolean get() = !frameless
  internal override val participatesInProximity: Boolean get() = !frameless
  protected override val shaderLighting: Boolean get() = false
  var frameless = false
  var lensBackdropColor = Color.TRANSPARENT

  override fun onProximityChanged() {
    invalidate()
  }`,
  ],
  [
    `    fill = { p ->
      val opacity = if (theme == GlassTheme.LIGHT) 0.06f + 0.02f * p else 0.14f - 0.02f * p
      val alpha = (255 * opacity).roundToInt().coerceIn(0, 255)
      (alpha shl 24) or (theme.droplet and 0xFFFFFF)
    },
    shadow = false,
    frost = ::backdropParams,
  )
  private val tintPaint = Paint()`,
    `    fill = ::dropletColor,
    shadow = false,
    frost = ::dropletFrost,
  )
  private val glassHighlights = GlassHighlights(density)

  private fun dropletColor(progress: Float): Int {
    val p = progress.coerceIn(0f, 1f)
    val opacity = when {
      theme == GlassTheme.DARK -> 0.11f + 0.055f * p
      frameless -> 0.83f - 0.49f * p
      else -> 0.30f + 0.15f * p
    }
    val rgb = if (theme == GlassTheme.DARK) 0xC0E1FF else 0xF8FCFF
    return ((255f * opacity).roundToInt() shl 24) or rgb
  }

  private fun dropletFrost(): EffectParams {
    val base = backdropParams()
    val dark = theme == GlassTheme.DARK
    return base.copy(
      radius = maxOf(base.radius, (if (frameless) 3f else 4.25f) * density),
      uniforms = base.uniforms + mapOf(
        "tintR" to (if (dark) 0.63f else 0.96f),
        "tintG" to (if (dark) 0.77f else 0.985f),
        "tintB" to 1f,
        "tintA" to (if (dark) 0.13f else 0.30f),
        "gain" to 1.04f,
        "lift" to (if (dark) 0.01f else 0.03f),
      ),
    )
  }`,
  ],
  [
    `    if (gesture != Gesture.None) return
    resetAnimation()
    if (isAttachedToWindow && width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (t: Throwable) {
        Log.w(TAG, "settling tab backdrop failed", t)
      }
    }
  }

  private fun resetAnimation()`,
    `    if (gesture != Gesture.None) return
    resetAnimation()
  }

  private fun resetAnimation()`,
  ],
  [
    '    val swell = if (width > 0) 1f + 3f * density / width * pressProgress.value else 1f',
    `    // Keep Wallet's nativeID anchors still while only the lens swims and stretches.
    if (frameless) return
    val swell = if (width > 0) 1f + 3f * density / width * pressProgress.value else 1f`,
  ],
  [
    `    try {
      applyBackdrop() // the bar's highlight follows the droplet
    } catch (t: Throwable) {
      Log.w(TAG, "bar frame failed", t)
    }
    GlassProximity.emit(this, dropletCenterX(), height / 2f, pressProgress.value)`,
    '    if (!frameless) GlassProximity.emit(this, dropletCenterX(), height / 2f, pressProgress.value)',
  ],
  [
    `        gesture = if (onDroplet) Gesture.Droplet else Gesture.Undecided
        lastHoveredIndex = (if (onDroplet) startValue else valueAt(startLocalX)).roundToInt()
        press()`,
    `        gesture = if (onDroplet && !frameless) Gesture.Droplet else Gesture.Undecided
        lastHoveredIndex = (if (onDroplet) startValue else valueAt(startLocalX)).roundToInt()
        if (!onDroplet) moveToValue(lastHoveredIndex.toFloat())
        press()`,
  ],
  [
    `    if (BackdropRecording.active || !canvas.isHardwareAccelerated) {
      dropletFillPaint.color = if (theme == GlassTheme.LIGHT) 0x16000000 else 0x22FFFFFF
      canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
    } else {
      val under: ((Canvas) -> Unit)? = if (mode == BackdropMode.CAPTURE) {
        { sourceBackdrop.draw(it) }
      } else {
        null
      }
      droplet.draw(canvas, cx, cy, w, h, progress, sx, sy, under)
    }

    // Draw each foreground once, after the lens, so glyphs stay intact as the droplet passes.
    val accent = accentColor ?: theme.accent
    val time = drawingTime
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      if (child.visibility != VISIBLE) continue
      val center = (child.left + child.right) / 2f
      val weight = (1f - abs(center - cx) / w).coerceIn(0f, 1f)
      if (weight <= 0f) {
        drawChild(canvas, child, time)
        continue
      }
      val save = canvas.save()
      val magnify = 1f + 0.2f * progress * weight
      canvas.scale(magnify, magnify, center, cy)
      val alpha = (Color.alpha(accent) * weight).roundToInt()
      tintPaint.colorFilter = PorterDuffColorFilter(
        (accent and 0xFFFFFF) or (alpha shl 24), PorterDuff.Mode.SRC_ATOP,
      )
      canvas.saveLayer(child.left.toFloat(), child.top.toFloat(), child.right.toFloat(), child.bottom.toFloat(), tintPaint)
      drawChild(canvas, child, time)
      canvas.restoreToCount(save)
    }`,
    `    val live = canvas.isHardwareAccelerated && !BackdropRecording.active
    if (live) {
      if (!frameless) {
        glassHighlights.drawProximity(canvas, width.toFloat(), height.toFloat(), height / 2f,
          proximityX, proximityY, proximityStrength)
      }
      val under: ((Canvas) -> Unit)? = if (mode == BackdropMode.CAPTURE) {
        { lensCanvas ->
          sourceBackdrop.draw(lensCanvas)
          // Inline lenses sample the isolated ambient canvas plus the Wallet card material.
          if (frameless) lensCanvas.drawColor(lensBackdropColor)
        }
      } else {
        null
      }
      droplet.draw(canvas, cx, cy, w, h, progress, sx, sy, under)
    } else {
      dropletFillPaint.color = dropletColor(0f)
      if (frameless) {
        val restX = dropletCenterX(currentIndex.toFloat())
        canvas.drawRoundRect(restX - w / 2f, cy - h / 2f, restX + w / 2f, cy + h / 2f,
          h / 2f, h / 2f, dropletFillPaint)
      } else {
        canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
      }
    }

    // Keep the foreground out of the optical buffer. Scale glyphs without an offscreen tint layer.
    val time = drawingTime
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      if (child.visibility != VISIBLE) continue
      val center = (child.left + child.right) / 2f
      val weight = (1f - abs(center - cx) / w).coerceIn(0f, 1f)
      val save = canvas.save()
      val magnify = if (live) 1f + 0.14f * progress * weight else 1f
      canvas.scale(magnify, magnify, center, cy)
      drawChild(canvas, child, time)
      canvas.restoreToCount(save)
    }`,
  ],
]

export const viewPolishEdits = [
  [
    '  protected fun applyBackdrop() {\n    when (mode)',
    `  protected open val drawsGlassSurface: Boolean get() = true
  protected open val shaderLighting: Boolean get() = true
  internal open val participatesInProximity: Boolean get() = true

  protected fun applyBackdrop() {
    if (!drawsGlassSurface) {
      if (mode == BackdropMode.PLATFORM) BackdropApi.set(this, null)
      return
    }
    when (mode)`,
  ],
  ['    val surface = when {\n      mode', '    val surface = when {\n      !drawsGlassSurface -> 0\n      mode'],
  [
    '    if (BackdropRecording.active) {\n      // Avoid nesting',
    '    if (!drawsGlassSurface) {\n      super.draw(canvas)\n      return\n    }\n    if (BackdropRecording.active) {\n      // Avoid nesting',
  ],
  [
    '  private var spillY = 0f\n',
    `  private var spillY = 0f
  protected val proximityStrength: Float get() = spillProgress
  protected val proximityX: Float get() = spillX
  protected val proximityY: Float get() = spillY

  protected open fun onProximityChanged() {
    if (width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (_: Throwable) {
      }
    }
  }
`,
  ],
  [
    `    spillY = localY
    if (width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (_: Throwable) {
      }
    }`,
    '    spillY = localY\n    onProximityChanged()',
  ],
  [
    `    if (spillProgress <= 0f) return
    spillProgress = 0f
    if (width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (_: Throwable) {
      }
    }`,
    '    if (spillProgress <= 0f) return\n    spillProgress = 0f\n    onProximityChanged()',
  ],
  ['    press = highlightProgress,', '    press = if (shaderLighting) highlightProgress else 0f,'],
  ['    spill = spillProgress,', '    spill = if (shaderLighting) spillProgress else 0f,'],
]

export const thumbPolishEdits = [
  [
    '  private val frostClip = Path()',
    '  private val highlights = GlassHighlights(density)\n  private val frostClip = Path()',
  ],
  [
    '    if (under != null && !BackdropApi.hasRenderNodeSetter) drawLens',
    `    if (frost != null) highlights.drawLift(canvas, cx, cy, w * sx, h * sy, progress)
    if (under != null && !BackdropApi.hasRenderNodeSetter) drawLens`,
  ],
  [
    '    canvas.drawRenderNode(node)\n  }\n\n  private fun place(',
    `    canvas.drawRenderNode(node)
    if (frost != null) highlights.drawRim(canvas, cx, cy, w, h, sx, sy, progress)
  }

  private fun place(`,
  ],
  [
    `          "opacity" to opacity, "lensRefraction" to 0.07f, "lensMirror" to 0f,
          "lensXRatio" to 0.55f, "dispersion" to 0f, "ringStrength" to 0.065f * progress,`,
    `          "opacity" to opacity, "lensRefraction" to (0.08f + 0.08f * progress),
          "lensMirror" to 0.16f, "lensXRatio" to 0.5f, "dispersion" to 0.0008f,
          "ringWidth" to 0.018f, "ringStrength" to 0.1f * progress, "ringFalloff" to 0.18f,`,
  ],
]

export const sourcePolishEdits = [
  [
    `      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        // The screen is sampled by several surfaces during a press. Rasterize its
        // display list once into a shared layer for those sampling passes.
        captureNode?.setUseCompositingLayer(value == "screen" && !BackdropApi.isSupported, null)
      }
      if (isAttachedToWindow) {
        value?.let { GlassSources.register(it, this) }
        startLiveRefresh()`,
    `      // Keep independent consumers from sharing an offscreen compositor layer.
      if (isAttachedToWindow) {
        value?.let { GlassSources.register(it, this) }
        startLiveRefresh()`,
  ],
]

export const modulePolishEdits = [
  [
    '      Events("onBackdropStatus", "onTabSelected")\n',
    `      Events("onBackdropStatus", "onTabSelected")
      Prop("frameless") { view: AndroidGlassTabs, value: Boolean? -> view.frameless = value ?: false }
      Prop("lensBackdropColor") { view: AndroidGlassTabs, value: Int? -> view.lensBackdropColor = value ?: 0 }
`,
  ],
]

export const tabsTypePolishEdits = [
  [
    '    /** Fired when the user taps a tab or drops the droplet on one. */',
    `    /** Draw only the selected lens. Use an isolated backdrop for inline controls. */
    frameless?: boolean;
    lensBackdropColor?: ColorValue;
    /** Fired when the user taps a tab or drops the droplet on one. */`,
  ],
]

export const tabsWrapperPolishEdits = [
  [
    "'onTabSelected' | 'accentColor' | 'tintColor' | 'fallbackColor'",
    "'onTabSelected' | 'accentColor' | 'tintColor' | 'fallbackColor' | 'lensBackdropColor'",
  ],
  ['  fallbackColor?: number | null;', '  fallbackColor?: number | null;\n  lensBackdropColor?: number | null;'],
  ['  fallbackColor,\n  children,', '  fallbackColor,\n  lensBackdropColor,\n  children,'],
  [
    '      fallbackColor={toNative(fallbackColor)}',
    '      fallbackColor={toNative(fallbackColor)}\n      lensBackdropColor={toNative(lensBackdropColor)}',
  ],
]

export const tabsBuildPolishEdits = [
  ['fallbackColor, children, style', 'fallbackColor, lensBackdropColor, children, style'],
  [
    'fallbackColor={toNative(fallbackColor)}',
    'fallbackColor={toNative(fallbackColor)} lensBackdropColor={toNative(lensBackdropColor)}',
  ],
]
