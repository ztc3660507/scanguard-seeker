import { readFileSync, writeFileSync } from 'node:fs'
import {
  modulePolishEdits,
  sourcePolishEdits,
  tabsBuildPolishEdits,
  tabsPolishEdits,
  tabsTypePolishEdits,
  tabsWrapperPolishEdits,
  thumbPolishEdits,
  viewPolishEdits,
} from './glass-polish-edits.mjs'

const glass = 'expo-android-glass-view/android/src/main/java/expo/modules/androidglassview'
const camera = 'expo-camera/android/src/main/java/expo/modules/camera'
const cameraFrameTag = '0x76CA0001'
const glassModule = `${glass}/ExpoAndroidGlassViewModule.kt`
const glassTabs = `${glass}/AndroidGlassTabs.kt`
const glassThumb = `${glass}/GlassThumb.kt`
const glassView = `${glass}/AndroidGlassView.kt`
const polishEdits = new Map([
  [glassModule, modulePolishEdits],
  [glassTabs, tabsPolishEdits],
  [glassThumb, thumbPolishEdits],
  [glassView, viewPolishEdits],
  [`${glass}/GlassBackdropSource.kt`, sourcePolishEdits],
  ['expo-android-glass-view/src/AndroidGlassTabs.android.tsx', tabsWrapperPolishEdits],
  ['expo-android-glass-view/build/AndroidGlassTabs.android.js', tabsBuildPolishEdits],
  [
    'expo-android-glass-view/src/AndroidGlassView.types.ts',
    tabsTypePolishEdits.map((edit) => edit.map((part) => part.replace(/^  /gm, ''))),
  ],
  ['expo-android-glass-view/build/AndroidGlassView.types.d.ts', tabsTypePolishEdits],
])

const themeSnapshotBridge = `    AsyncFunction("captureThemeSnapshot") { originNativeId: String?, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      activity.runOnUiThread {
        ThemeRevealOverlay.capture(activity, originNativeId) { ok ->
          promise.resolve(ok)
        }
      }
    }`
const previousThemeSnapshotBridge = themeSnapshotBridge
  .replace('originNativeId: String?, promise: Promise', 'promise: Promise')
  .replace('capture(activity, originNativeId)', 'capture(activity)')

// Apply the same changes to the upstream patch output and to v1.9.2 installations.
function restoreDockTapMotion(content) {
  return content
    .replace(
      '  private val barStretchY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)',
      `  private val barStretchY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)
  private val minimumTapScale = 1.12f
  private var tapRecoilPending = false`,
    )
    .replace(
      '    GlassProximity.clear(this)\n    trackVelocity = false',
      '    GlassProximity.clear(this)\n    tapRecoilPending = false\n    trackVelocity = false',
    )
    .replace(
      '  private fun release() {\n    pressProgress.target = 0f',
      '  private fun release() {\n    tapRecoilPending = false\n    pressProgress.target = 0f',
    )
    .replace(
      '    scaleYSpring.target = PRESSED_SCALE\n    loop.start()',
      '    scaleYSpring.target = PRESSED_SCALE\n    tapRecoilPending = false\n    loop.start()',
    )
    .replace(
      '    barOffsetX.step(seconds)\n    barOffsetY.step(seconds)',
      `    // An up event can arrive before the first animation frame. Show a small swell first.
    if (tapRecoilPending && scaleXSpring.value >= minimumTapScale) release()
    barOffsetX.step(seconds)
    barOffsetY.step(seconds)`,
    )
    .replace(
      '        // A tap on a different tab leaves the selected droplet at rest until selection.\n        if (onDroplet) press()',
      '        press()',
    )
    .replace('    finishGesture()\n    if (changed)', '    finishGesture(showPress = true)\n    if (changed)')
    .replace('  private fun finishGesture() {', '  private fun finishGesture(showPress: Boolean = false) {')
    .replace(
      '    moveToValue(currentIndex.toFloat())\n    release()',
      `    moveToValue(currentIndex.toFloat())
    if (showPress && scaleXSpring.value < minimumTapScale) tapRecoilPending = true else release()`,
    )
}

const glassTouchTargetEdit = [
  '    background = if (surface == 0) null else GradientDrawable().apply {',
  `    // Gesture Handler skips a handlerless ViewGroup with a null background. Keep the transparent
    // drawable on interactive glass so it receives touches over gestures behind the glass.
    background = if (surface == 0 && !interactive && !handlesOwnPress) null else GradientDrawable().apply {`,
]

const dockFrostEdits = [
  [
    ` * - the droplet (selection indicator) is a [RenderNode] drawn over the tabs, with its own
 *   \`RenderNode.setBackdropRenderEffect\`: a dark capsule at rest, a liquid glass lens while pressed,
 *   swelling to 78/56 and stretching with its speed;
 * - under the droplet the tabs are drawn again in the accent colour (and magnified ×1.2 while
 *   pressed), so the lens refracts an accent copy of the selected tab.`,
    ` * - the droplet uses the bar's frosted backdrop material, swelling to 78/56 while pressed;
 * - tab icons and labels are drawn above the lens and smoothly accent as it passes.`,
  ],
  ['import android.graphics.Path\n', 'import android.graphics.Color\n'],
  [
    'import android.graphics.RectF\nimport android.os.Build\nimport android.util.Log',
    'import android.graphics.RectF\nimport android.util.Log',
  ],
  [
    `    fill = { p ->
      val opacity = if (theme == GlassTheme.LIGHT) 0.06f * (1f - p) + 0.02f * p else 0.14f * (1f - p) + 0.04f * p
      val alpha = (255 * opacity).roundToInt().coerceIn(0, 255)
      (alpha shl 24) or (theme.droplet and 0xFFFFFF)
    },
    shadow = false,`,
    `    fill = { p ->
      val opacity = if (theme == GlassTheme.LIGHT) 0.06f + 0.02f * p else 0.14f - 0.02f * p
      val alpha = (255 * opacity).roundToInt().coerceIn(0, 255)
      (alpha shl 24) or (theme.droplet and 0xFFFFFF)
    },
    shadow = false,
    frost = ::backdropParams,`,
  ],
  [
    '  private val clipPath = Path()\n  private val dropletFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)',
    '  // Flat capsule for nested backdrop captures.\n  private val dropletFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)',
  ],
  [
    `    clipPath.reset()
    clipPath.addRoundRect(dropletRect, r, r, Path.Direction.CW)

    // The tabs (and the lab outline), except under the droplet: like LiquidBottomTabs, the
    // droplet only shows the accent copy, never the plain tab underneath.
    val plain = canvas.save()
    canvas.clipOutPath(clipPath)
    super.dispatchDraw(canvas)
    canvas.restoreToCount(plain)

    // The tabs again in the accent colour, only inside the droplet, magnified while pressed.
    drawAccentCopy(canvas, cx, cy, progress)

    // The droplet: dark capsule at rest, glass lens while pressed. On the capture path its lens
    // bends this bar's processed backdrop and the accent copy (what lies under it here).
    if (BackdropRecording.active) {
      val pillColor = if (theme == GlassTheme.LIGHT) 0x16000000 else 0x22FFFFFF
      dropletFillPaint.color = pillColor
      canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
      return
    }
    val under: ((Canvas) -> Unit)? =
      if (!BackdropApi.hasRenderNodeSetter && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        { c ->
          // Sample the shared backdrop once. The bar has already drawn its own effect.
          sourceBackdrop.draw(c)
          drawAccentCopy(c, cx, cy, progress)
        }
      } else {
        null
      }
    droplet.draw(canvas, cx, cy, w, h, progress, sx, sy, under)
  }

  private fun drawAccentCopy(canvas: Canvas, cx: Float, cy: Float, progress: Float) {
    tintPaint.colorFilter = PorterDuffColorFilter(accentColor ?: theme.accent, PorterDuff.Mode.SRC_IN)
    val save = canvas.save()
    canvas.clipPath(clipPath)
    val magnify = 1f + 0.2f * progress
    canvas.scale(magnify, magnify, cx, cy)
    canvas.saveLayer(null, tintPaint)
    val time = drawingTime
    for (i in 0 until childCount) {
      val child = getChildAt(i)
      if (child.visibility == VISIBLE) drawChild(canvas, child, time)
    }
    canvas.restoreToCount(save)
  }`,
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
    }
  }`,
  ],
]

const frostedThumbEdits = [
  [
    'import android.graphics.Paint\n',
    'import android.graphics.Paint\nimport android.graphics.Path\nimport android.graphics.RectF\nimport android.graphics.RenderEffect\n',
  ],
  ['import kotlin.math.abs\n', 'import kotlin.math.abs\nimport kotlin.math.ceil\n'],
  [
    '  private val shadow: Boolean,\n',
    '  private val shadow: Boolean,\n  private val frost: (() -> EffectParams)? = null,\n',
  ],
  [
    '  private val lensOutline = Outline()',
    `  private val lensOutline = Outline()
  private val frostClip = Path()
  private val frostBounds = RectF()`,
  ],
  [
    `    if (progress <= 0.01f || effectFailed) return
    val effect = liquid(w, h, progress) ?: return`,
    `    if (effectFailed) return
    val surface = frost?.invoke()
    val alpha = if (surface == null) 1f else frostVisibility(progress, sx, sy)
    if (alpha <= 0.01f || (surface == null && progress <= 0.01f)) return
    // Leave actual source pixels around the capsule for the blur, even when it
    // swells beyond the bar. Compensating for scale keeps the blur in screen pixels.
    val margin = if (surface == null) 0 else ceil(surface.radius * 2f / minOf(sx, sy)).toInt()
    val effect = liquid(w, h, progress, surface, margin, sx, sy) ?: return`,
  ],
  [
    `    lens.setClipToOutline(true)
    val recording = lens.beginRecording()`,
    `    lens.setClipToOutline(surface == null)
    lens.alpha = alpha
    if (surface != null) {
      lens.setPosition(-margin, -margin, iw + margin, ih + margin)
      lens.setPivotX(w / 2f + margin)
      lens.setPivotY(h / 2f + margin)
    }
    val recording = lens.beginRecording()`,
  ],
  ['      recording.translate(w / 2f, h / 2f)', '      recording.translate(w / 2f + margin, h / 2f + margin)'],
  [
    `    lens.setRenderEffect(effect)
    canvas.drawRenderNode(lens)
  }

  private fun liquid(w: Float, h: Float, progress: Float) = try {`,
    `    lens.setRenderEffect(effect)
    val save = canvas.save()
    if (surface != null) {
      // Clip the output, leaving the padded input available to the blur.
      frostBounds.set(cx - w * sx / 2f, cy - h * sy / 2f, cx + w * sx / 2f, cy + h * sy / 2f)
      frostClip.rewind()
      frostClip.addRoundRect(frostBounds, h * sx / 2f, h * sy / 2f, Path.Direction.CW)
      canvas.clipPath(frostClip)
    }
    canvas.drawRenderNode(lens)
    canvas.restoreToCount(save)
  }

  private fun frostVisibility(progress: Float, sx: Float, sy: Float) =
    maxOf(progress * 3f, (maxOf(sx, sy) - 1f) * 8f).coerceIn(0f, 1f)

  private fun liquid(
    w: Float, h: Float, progress: Float, frost: EffectParams? = null,
    margin: Int = 0, sx: Float = 1f, sy: Float = 1f, opacity: Float = 1f,
  ): RenderEffect? = try {
    if (frost != null) {
      val lens = BackdropEffects.build(frost.copy(
        name = "liquid", width = w, heightPx = h, cornerRadius = h / 2f,
        origin = margin.toFloat(), press = 0f, spill = 0f,
        uniforms = frost.uniforms + mapOf(
          "opacity" to opacity, "lensRefraction" to 0.07f, "lensMirror" to 0f,
          "lensXRatio" to 0.55f, "dispersion" to 0f, "ringStrength" to 0.065f * progress,
        ),
      ))
      if (lens != null && frost.radius > 0f) {
        RenderEffect.createChainEffect(
          lens, RenderEffect.createBlurEffect(frost.radius / sx, frost.radius / sy, frost.tileMode),
        )
      } else {
        lens
      }
    } else {`,
  ],
  [
    `    )
  } catch (t: Throwable) {
    // e.g. no RuntimeShader below API 33`,
    `    )
    }
  } catch (t: Throwable) {
    // e.g. no RuntimeShader below API 33`,
  ],
  [
    `    if (BackdropApi.hasRenderNodeSetter) applyPlatformBackdrop(node, w, h, progress)`,
    `    if (BackdropApi.hasRenderNodeSetter) applyPlatformBackdrop(node, w, h, progress, sx, sy)`,
  ],
  [
    `  private fun applyPlatformBackdrop(node: RenderNode, w: Float, h: Float, progress: Float) {
    if (effectFailed) return
    try {
      BackdropApi.set(node, if (progress > 0.01f) liquid(w, h, progress) else null)`,
    `  private fun applyPlatformBackdrop(node: RenderNode, w: Float, h: Float, progress: Float, sx: Float, sy: Float) {
    if (effectFailed) return
    try {
      val surface = frost?.invoke()
      val opacity = if (surface == null) progress else frostVisibility(progress, sx, sy)
      BackdropApi.set(node, if (opacity > 0.01f) liquid(w, h, progress, surface, sx = sx, sy = sy, opacity = opacity) else null)`,
  ],
]

const patches = [
  [
    glassTabs,
    [
      ['import kotlin.math.roundToInt\n', 'import kotlin.math.roundToInt\nimport kotlin.math.tanh\n'],
      [
        '  private val onTabSelected by EventDispatcher<Map<String, Any?>>()',
        `  private val onTabSelected by EventDispatcher<Map<String, Any?>>()
  protected override val handlesOwnPress: Boolean get() = true`,
      ],
      [
        `  /** Release the droplet once it is close to its target (DampedDragAnimation.release). */
  private var releasePending = false`,
        `  private val barOffsetX = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.05f)
  private val barOffsetY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.05f)
  private val barStretchX = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)
  private val barStretchY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)`,
      ],
      [
        `  // LiquidBottomTabs' droplet surface: black (dark theme: white) 10% at rest, 3% while pressed.
  private val droplet = GlassThumb(
    density = resources.displayMetrics.density,
    fill = { p ->
      val alpha = (255 * (0.10f * (1f - p) + 0.03f * p)).roundToInt().coerceIn(0, 255)`,
        `  private val droplet = GlassThumb(
    density = resources.displayMetrics.density,
    fill = { p ->
      val opacity = if (theme == GlassTheme.LIGHT) 0.06f * (1f - p) + 0.02f * p else 0.14f * (1f - p) + 0.04f * p
      val alpha = (255 * opacity).roundToInt().coerceIn(0, 255)`,
      ],
      [
        `  private fun valueAt(x: Float): Float {
    if (tabWidth <= 0f) return 0f
    val slot = ((x - padding) / tabWidth - 0.5f).coerceIn(0f, lastIndex)
    return if (isRtl) lastIndex - slot else slot
  }`,
        `  private fun rawValueAt(x: Float): Float {
    if (tabWidth <= 0f) return 0f
    val slot = (x - padding) / tabWidth - 0.5f
    return if (isRtl) lastIndex - slot else slot
  }

  private fun valueAt(x: Float): Float = rawValueAt(x).coerceIn(0f, lastIndex)

  private fun dragBar(dx: Float, dy: Float, requested: Float) {
    val direction = if (isRtl) -1f else 1f
    val excess = (requested - requested.coerceIn(0f, lastIndex)) * tabWidth * direction
    val overdrag = tanh(excess / (44f * density))
    val leanX = tanh((dx + 24f * density * overdrag) / (86f * density))
    val leanY = tanh(dy / (42f * density))
    barOffsetX.target = (4.5f * leanX + 1.5f * overdrag) * density
    barOffsetY.target = 5f * density * leanY
    barStretchX.target = 0.026f * abs(leanX)
    barStretchY.target = 0.055f * abs(leanY)
  }

  private fun updateBarTransform() {
    val swell = if (width > 0) 1f + 3f * density / width * pressProgress.value else 1f
    translationX = barOffsetX.value
    translationY = barOffsetY.value
    scaleX = swell + barStretchX.value - 0.22f * barStretchY.value
    scaleY = swell + barStretchY.value - 0.28f * barStretchX.value
  }`,
      ],
      [
        `  fun setSelectedIndex(index: Int) {
    val target = index.coerceIn(0, (tabsCount - 1).coerceAtLeast(0))
    if (target == currentIndex) return
    currentIndex = target
    if (width == 0 || gesture != Gesture.None) {
      if (gesture == Gesture.None) snapToSelection()
      return
    }
    animateToValue(target.toFloat())
  }`,
        `  // A repeated Fabric prop can still describe the page before a native selection.
  private var lastSelectedIndexProp: Int? = null
  private val dispatchSelection = Runnable {
    if (isAttachedToWindow) onTabSelected(mapOf("index" to currentIndex))
  }

  internal fun settleImmediately() {
    if (gesture != Gesture.None) return
    resetAnimation()
    if (isAttachedToWindow && width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (t: Throwable) {
        Log.w(TAG, "settling tab backdrop failed", t)
      }
    }
  }

  private fun resetAnimation() {
    loop.stop()
    GlassProximity.clear(this)
    trackVelocity = false
    velocity.snapTo(0f)
    pressProgress.snapTo(0f)
    scaleXSpring.snapTo(1f)
    scaleYSpring.snapTo(1f)
    barOffsetX.snapTo(0f)
    barOffsetY.snapTo(0f)
    barStretchX.snapTo(0f)
    barStretchY.snapTo(0f)
    snapToSelection()
    updateBarTransform()
  }

  fun setSelectedIndex(index: Int) {
    if (index == lastSelectedIndexProp) return
    lastSelectedIndexProp = index
    val target = index.coerceIn(0, lastIndex.toInt())
    if (target == currentIndex) return
    removeCallbacks(dispatchSelection)
    currentIndex = target
    if (gesture != Gesture.None) return
    if (width == 0 || !isAttachedToWindow) snapToSelection() else moveToValue(target.toFloat())
  }`,
      ],
      [
        `  private fun release() {
    releasePending = true
    loop.start()
  }`,
        `  private fun release() {
    pressProgress.target = 0f
    scaleXSpring.target = 1f
    scaleYSpring.target = 1f
    barOffsetX.target = 0f
    barOffsetY.target = 0f
    barStretchX.target = 0f
    barStretchY.target = 0f
    loop.start()
  }`,
      ],
      [
        `    scaleYSpring.target = PRESSED_SCALE
    releasePending = false
    loop.start()`,
        `    scaleYSpring.target = PRESSED_SCALE
    loop.start()`,
      ],
      [
        `  /** Press, move to [v], release on arrival: how a tap moves the droplet. */
  private fun animateToValue(v: Float) {
    press()
    moveToValue(v)
    release()
  }

  private fun snapToSelection() {`,
        `  // Keep the velocity sample in sync with the position after a layout reset.
  private fun snapToSelection() {`,
      ],
      [
        `    // LiquidBottomTabs: the bar swells by 16dp in width while the droplet is pressed.
    val barScale = if (width > 0) 1f + 16f * density / width * pressProgress.value else 1f
    scaleX = barScale
    scaleY = barScale`,
        `    barOffsetX.step(seconds)
    barOffsetY.step(seconds)
    barStretchX.step(seconds)
    barStretchY.step(seconds)
    updateBarTransform()`,
      ],
      [
        `    return releasePending || gesture != Gesture.None ||
      !(value.isAtRest && velocity.isAtRest && pressProgress.isAtRest &&
        scaleXSpring.isAtRest && scaleYSpring.isAtRest)`,
        `    return !(value.isAtRest && velocity.isAtRest && pressProgress.isAtRest &&
        scaleXSpring.isAtRest && scaleYSpring.isAtRest && barOffsetX.isAtRest &&
        barOffsetY.isAtRest && barStretchX.isAtRest && barStretchY.isAtRest)`,
      ],
      [
        `  private var startValue = 0f

  private val claim = GestureClaim(this)

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled || tabsCount == 0) return false
    claim.onEvent(event)`,
        `  private var startValue = 0f
  private var startLocalX = 0f
  private var lastHoveredIndex = -1

  private val claim = GestureClaim(this)

  override fun onTouchEvent(event: MotionEvent): Boolean {
    val action = event.actionMasked
    if (action == MotionEvent.ACTION_CANCEL) {
      if (gesture != Gesture.None) finishGesture()
      claim.onEvent(event)
      return true
    }
    if (!isEnabled || tabsCount == 0) {
      cancelGesture()
      return false
    }
    if (action != MotionEvent.ACTION_DOWN && gesture == Gesture.None) return false`,
      ],
      [
        `        startX = event.x
        startY = event.y
        startValue = value.value
        val half = tabWidth / 2f
        val onDroplet = abs(event.x - dropletCenterX()) <= half && event.y in padding..(height - padding)
        gesture = if (onDroplet) Gesture.Droplet else Gesture.Undecided
        if (onDroplet) press()
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = abs(event.x - startX)
        val dy = abs(event.y - startY)
        when (gesture) {
          Gesture.Droplet -> {
            val direction = if (isRtl) -1f else 1f
            updateValue(startValue + direction * (event.x - startX) / tabWidth.coerceAtLeast(1f))
          }
          Gesture.Scrub -> updateValue(valueAt(event.x))
          Gesture.Undecided -> when {
            dy > touchSlop && dy >= dx -> gesture = Gesture.Vertical
            dx > touchSlop && dx > dy -> {
              gesture = Gesture.Scrub
              press()
              moveToValue(valueAt(event.x)) // jump under the finger without stretching
            }
          }
          else -> Unit
        }
      }
      MotionEvent.ACTION_UP -> {
        when (gesture) {
          Gesture.Droplet, Gesture.Scrub -> select(value.target.roundToInt())
          Gesture.Undecided -> select(valueAt(event.x).roundToInt())
          else -> Unit
        }
        gesture = Gesture.None
        if (pressProgress.target > 0f && !releasePending) release()
      }
      MotionEvent.ACTION_CANCEL -> {
        val wasMoving = gesture == Gesture.Droplet || gesture == Gesture.Scrub
        gesture = Gesture.None
        if (wasMoving) moveToValue(currentIndex.toFloat())
        release()
      }`,
        `        cancelGesture()
        claim.onEvent(event)
        startX = event.rawX
        startY = event.rawY
        startLocalX = event.x
        startValue = value.value
        val half = tabWidth / 2f
        val onDroplet = abs(event.x - dropletCenterX()) <= half && event.y in padding..(height - padding)
        gesture = if (onDroplet) Gesture.Droplet else Gesture.Undecided
        lastHoveredIndex = (if (onDroplet) startValue else valueAt(startLocalX)).roundToInt()
        // A tap on a different tab leaves the selected droplet at rest until selection.
        if (onDroplet) press()
        vibrateTactile(16L, 210)
      }
      MotionEvent.ACTION_MOVE -> {
        claim.onEvent(event)
        val dx = event.rawX - startX
        val dy = event.rawY - startY
        var startedScrub = false
        if (gesture == Gesture.Undecided) {
          if (abs(dy) > touchSlop && abs(dy) >= abs(dx)) {
            gesture = Gesture.Vertical
            release()
          } else if (abs(dx) > touchSlop && abs(dx) > abs(dy)) {
            gesture = Gesture.Scrub
            startedScrub = true
            press()
          }
        }
        if (gesture == Gesture.Droplet || gesture == Gesture.Scrub) {
          val direction = if (isRtl) -1f else 1f
          val requested = if (gesture == Gesture.Droplet) {
            startValue + direction * dx / tabWidth.coerceAtLeast(1f)
          } else {
            rawValueAt(startLocalX + dx)
          }
          dragBar(dx, dy, requested)
          if (startedScrub) moveToValue(requested) else updateValue(requested)
          val hovered = requested.coerceIn(0f, lastIndex).roundToInt()
          if (hovered != lastHoveredIndex) {
            lastHoveredIndex = hovered
            vibrateTactile(22L, 240)
          }
        }
      }
      MotionEvent.ACTION_UP -> {
        val target = when (gesture) {
          Gesture.Droplet, Gesture.Scrub -> value.target.roundToInt()
          Gesture.Undecided -> valueAt(startLocalX + event.rawX - startX).roundToInt()
          else -> null
        }
        if (target == null) finishGesture() else select(target)
        claim.onEvent(event)
      }
      MotionEvent.ACTION_POINTER_DOWN -> cancelGesture()`,
      ],
      [
        `  var tabsCount: Int = 0
    set(value) {
      field = value.coerceAtLeast(0)
      snapToSelection()
    }`,
        `  var tabsCount: Int = 0
    set(value) {
      val next = value.coerceAtLeast(0)
      if (field == next) return
      val wasEmpty = field == 0
      field = next
      if (wasEmpty) currentIndex = lastSelectedIndexProp ?: currentIndex
      cancelGesture()
      resetAnimation()
    }`,
      ],
      [
        `    velocity.step(seconds)

    if (releasePending && abs(value.value - value.target) < 0.025f * range) {
      releasePending = false
      pressProgress.target = 0f
      scaleXSpring.target = 1f
      scaleYSpring.target = 1f
    }
    pressProgress.step(seconds)`,
        `    velocity.step(seconds)
    pressProgress.step(seconds)`,
      ],
      [
        `  private fun select(index: Int) {
    val target = index.coerceIn(0, (tabsCount - 1).coerceAtLeast(0))
    if (target != currentIndex) {
      currentIndex = target
      onTabSelected(mapOf("index" to target))
    }
    animateToValue(target.toFloat())
  }`,
        `  private fun select(index: Int) {
    val target = index.coerceIn(0, lastIndex.toInt())
    val changed = target != currentIndex
    currentIndex = target
    finishGesture()
    if (changed) {
      // Emit after Android finishes dispatching the touch through the view hierarchy.
      removeCallbacks(dispatchSelection)
      post(dispatchSelection)
    }
    vibrateTactile(26L, 255)
  }

  private fun finishGesture() {
    gesture = Gesture.None
    lastHoveredIndex = -1
    moveToValue(currentIndex.toFloat())
    release()
  }

  private fun cancelGesture() {
    if (gesture == Gesture.None) return
    finishGesture()
    claim.cancel()
  }`,
      ],
      [
        `    val under: ((Canvas) -> Unit)? =
      if (!BackdropApi.hasRenderNodeSetter && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {`,
        `    if (BackdropRecording.active) {
      val pillColor = if (theme == GlassTheme.LIGHT) 0x16000000 else 0x22FFFFFF
      dropletFillPaint.color = pillColor
      canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
      return
    }
    val under: ((Canvas) -> Unit)? =
      if (!BackdropApi.hasRenderNodeSetter && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {`,
      ],
      [
        '  private val clipPath = Path()',
        '  private val clipPath = Path()\n  private val dropletFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)',
      ],
      ['(stretch * 0.75f).coerceIn(-0.2f, 0.2f)', '(stretch * 0.6f).coerceIn(-0.16f, 0.16f)'],
      [
        `        { c ->
          drawProcessedBackdrop(c)
          drawAccentCopy(c, cx, cy, progress)
        }`,
        `        { c ->
          // Sample the shared backdrop once. The bar has already drawn its own effect.
          sourceBackdrop.draw(c)
          drawAccentCopy(c, cx, cy, progress)
        }`,
      ],
      [
        `    try {
      applyBackdrop() // the bar's highlight follows the droplet
    } catch (t: Throwable) {
      Log.w(TAG, "bar frame failed", t)
    }`,
        `    try {
      applyBackdrop() // the bar's highlight follows the droplet
    } catch (t: Throwable) {
      Log.w(TAG, "bar frame failed", t)
    }
    GlassProximity.emit(this, dropletCenterX(), height / 2f, pressProgress.value)`,
      ],
      [
        `    super.onSizeChanged(w, h, oldw, oldh)
    snapToSelection()
  }`,
        `    if (w == 0 || h == 0) {
      cancelGesture()
      resetAnimation()
    } else if (gesture == Gesture.None) {
      resetAnimation()
    } else if (oldw > 0) {
      startLocalX *= w.toFloat() / oldw
    }
    super.onSizeChanged(w, h, oldw, oldh)
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (!hasWindowFocus) {
      cancelGesture()
      settleImmediately()
    }
  }`,
      ],
      [
        `  override fun onDetachedFromWindow() {
    loop.stop()
    super.onDetachedFromWindow()
  }`,
        `  override fun onDetachedFromWindow() {
    removeCallbacks(dispatchSelection)
    cancelGesture()
    lastSelectedIndexProp?.let { currentIndex = it }
    resetAnimation()
    super.onDetachedFromWindow()
  }`,
      ],
    ],
  ],
  [
    `${glass}/GestureClaim.kt`,
    [
      ['import android.view.MotionEvent\n', 'import android.os.SystemClock\nimport android.view.MotionEvent\n'],
      [
        `      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (claimed) runCatching { NativeGestureUtil.notifyNativeGestureEnded(view, event) }
        claimed = false
      }
    }
  }
}`,
        `      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> end(event)
    }
  }

  private fun end(event: MotionEvent) {
    if (!claimed) return
    claimed = false
    runCatching { NativeGestureUtil.notifyNativeGestureEnded(view, event) }
  }

  fun cancel() {
    if (!claimed) return
    val now = SystemClock.uptimeMillis()
    val event = MotionEvent.obtain(now, now, MotionEvent.ACTION_CANCEL, startX, startY, 0)
    try {
      end(event)
      view.parent?.requestDisallowInterceptTouchEvent(false)
    } finally {
      event.recycle()
    }
  }
}`,
      ],
    ],
  ],
  [
    'expo-android-glass-view/src/AndroidGlassTabs.android.tsx',
    [
      [
        '        setOwnIndex(event.nativeEvent.index);',
        '        if (selectedIndex == null) setOwnIndex(event.nativeEvent.index);',
      ],
    ],
  ],
  [
    'expo-android-glass-view/build/AndroidGlassTabs.android.js',
    [
      [
        '            setOwnIndex(event.nativeEvent.index);',
        '            if (selectedIndex == null) setOwnIndex(event.nativeEvent.index);',
      ],
    ],
  ],
  [
    glassView,
    [
      [
        `    if (width > 0 && reportedMode != null && mode != reportedMode) {
      commit()
      return
    }
    if (mode == BackdropMode.CAPTURE && !captureReady && width > 0) {`,
        `    val nextMode = mode
    if (width > 0 && reportedMode != null && nextMode != reportedMode) {
      commit()
      return
    }
    if (nextMode != BackdropMode.CAPTURE) return
    if (!captureReady && width > 0) {`,
      ],
      [
        'import android.content.Context\n',
        'import android.Manifest\nimport android.content.Context\nimport android.content.pm.PackageManager\n',
      ],
      [
        'import android.os.Build\nimport android.util.Log\n',
        `import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.view.HapticFeedbackConstants
`,
      ],
      ['pressed, it swells by 4dp,', 'pressed, it swells by 5.2dp,'],
      [
        `    isClickable = interactive
    if (!interactive) resetPress()`,
        `    isClickable = interactive || handlesOwnPress
    if (!isClickable) resetPress()`,
      ],
      [
        '      MotionEvent.ACTION_DOWN -> press.down(event.x, event.y)',
        `      MotionEvent.ACTION_DOWN -> {
        press.down(event.x, event.y)
        vibrateTactile(15L, 200)
      }`,
      ],
      [
        `    super.performClick()
    onPress(emptyMap())
    return true
  }`,
        `    super.performClick()
    if (interactive && isEnabled) vibrateTactile(22L, 250)
    onPress(emptyMap())
    return true
  }

  protected open val handlesOwnPress: Boolean get() = false

  protected fun vibrateTactile(durationMs: Long, amplitude: Int) {
    if (!isHapticFeedbackEnabled) return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        context.checkSelfPermission(Manifest.permission.VIBRATE) == PackageManager.PERMISSION_GRANTED
      ) {
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
          context.getSystemService(Vibrator::class.java)
        }
        if (vibrator?.hasVibrator() == true) {
          vibrator.vibrate(VibrationEffect.createOneShot(durationMs, amplitude))
          return
        }
      }
    } catch (_: Exception) {
    }
    performHapticFeedback(
      if (amplitude >= 250) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.CLOCK_TICK
    )
  }`,
      ],
      ['(4f * density / h) * progress', '(5.2f * density / h) * progress'],
      ['tanh(0.05f * ox / maxOffset)', 'tanh(0.075f * ox / maxOffset)'],
      ['tanh(0.05f * oy / maxOffset)', 'tanh(0.075f * oy / maxOffset)'],
      ['val maxDragScale = 4f * density / h', 'val maxDragScale = 5.8f * density / h'],
      [
        `    // iOS draws a soft shadow under regular glass.
    elevation = if (labEffect == null && glassEffectStyle == GlassEffectStyle.REGULAR) 6f * density else 0f
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      outlineAmbientShadowColor = 0x33000000
      outlineSpotShadowColor = 0x33000000
    }`,
        `    // iOS draws a soft shadow under floating glass capsules (screen/camera); inline recessed controls stay shadow-free.
    val isFloatingGlass = backdropSource == null || backdropSource == "screen" || backdropSource == "camera"
    elevation = if (labEffect == null && isFloatingGlass) (if (glassEffectStyle == GlassEffectStyle.REGULAR) 6f else 3f) * density else 0f
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val shadow = if (glassEffectStyle == GlassEffectStyle.REGULAR) 0x33000000 else 0x18000000
      outlineAmbientShadowColor = shadow
      outlineSpotShadowColor = shadow
    }`,
      ],
      [
        `  override fun draw(canvas: Canvas) {
    capturedThisFrame = false
    if (mode == BackdropMode.CAPTURE) drawCapturedBackdrop(canvas)
    super.draw(canvas)
  }`,
        `  private val nestedFallbackPaint = Paint(Paint.ANTI_ALIAS_FLAG)

  override fun draw(canvas: Canvas) {
    capturedThisFrame = false
    if (BackdropRecording.active) {
      // Avoid nesting GPU RenderNode+RuntimeShader inside another GlassBackdropSource's
      // captureNode (e.g. Wallet segmented controls scrolling under the bottom Dock),
      // which corrupts HWUI/Skia with black arc artifacts. Draw a clean rounded capsule instead.
      val r = (cornerRadius * density).coerceAtMost(minOf(width, height) / 2f)
      nestedFallbackPaint.color = tintColor ?: fallbackColor ?: theme.fallback
      canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), r, r, nestedFallbackPaint)
      super.draw(canvas)
      return
    }
    if (mode == BackdropMode.CAPTURE) drawCapturedBackdrop(canvas)
    super.draw(canvas)
  }`,
      ],
      [
        `  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    sourceBackdrop.attach()
  }`,
        `  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    sourceBackdrop.attach()
    GlassProximity.register(this)
  }`,
      ],
      [
        `    try {
      applyBackdrop()
    } catch (t: Throwable) {
      Log.w(TAG, "press frame failed", t)
    }
  }`,
        `    try {
      applyBackdrop()
    } catch (t: Throwable) {
      Log.w(TAG, "press frame failed", t)
    }
    GlassProximity.emit(this, press.touchX, press.touchY, press.progress)
  }

  private var spillSource: AndroidGlassView? = null
  private var spillProgress = 0f
  private var spillX = 0f
  private var spillY = 0f

  internal fun setProximityLight(source: AndroidGlassView, progress: Float, localX: Float, localY: Float) {
    if (spillSource === source &&
      abs(spillProgress - progress) < 0.005f &&
      abs(spillX - localX) < 1f &&
      abs(spillY - localY) < 1f
    ) {
      return
    }
    spillSource = source
    spillProgress = progress
    spillX = localX
    spillY = localY
    if (width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (_: Throwable) {
      }
    }
  }

  internal fun clearProximityLight(source: AndroidGlassView) {
    if (spillSource !== source) return
    spillSource = null
    if (spillProgress <= 0f) return
    spillProgress = 0f
    if (width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (_: Throwable) {
      }
    }
  }`,
      ],
      [
        `  private fun resetPress() {
    press.stop()
    translationX = 0f`,
        `  private fun resetPress() {
    press.stop()
    GlassProximity.clear(this)
    translationX = 0f`,
      ],
      [
        `  override fun onDetachedFromWindow() {
    press.stop()
    sourceBackdrop.detach()
    super.onDetachedFromWindow()
  }`,
        `  override fun onDetachedFromWindow() {
    press.stop()
    GlassProximity.unregister(this)
    spillSource = null
    spillProgress = 0f
    sourceBackdrop.detach()
    super.onDetachedFromWindow()
  }`,
      ],
      [
        `    press = highlightProgress,
    touchX = highlightX,
    touchY = highlightY,
  )`,
        `    press = highlightProgress,
    touchX = highlightX,
    touchY = highlightY,
    spill = spillProgress,
    spillX = spillX,
    spillY = spillY,
  )`,
      ],
      [
        `"dispersion" to 0.0003f, "bendSplit" to 0.15f, "edgeHighlight" to 1.5f,
      "rimStrength" to 0.05f, "fresnelAmount" to 0.2f, "gain" to 1.03f, "lift" to 0.076f,
      "maskSharpness" to 100f, "ringWidth" to 0.016f, "ringStrength" to 0.14f,`,
        `"dispersion" to 0.0003f, "bendSplit" to 0.15f, "edgeHighlight" to 1.75f,
      "rimStrength" to 0.06f, "fresnelAmount" to 0.24f, "gain" to 1.03f, "lift" to 0.05f,
      "maskSharpness" to 100f, "ringWidth" to 0.018f, "ringStrength" to 0.22f,`,
      ],
    ],
  ],
  [
    `${glass}/BackdropEffects.kt`,
    [
      [
        `  val touchX: Float = 0f,
  val touchY: Float = 0f,
  /** Where the glass's top-left is inside the effect's node (the capture path's sampling margin). */`,
        `  val touchX: Float = 0f,
  val touchY: Float = 0f,
  /** Proximity illumination spilled from an adjacent pressed glass view. */
  val spill: Float = 0f,
  val spillX: Float = 0f,
  val spillY: Float = 0f,
  /** Where the glass's top-left is inside the effect's node (the capture path's sampling margin). */`,
      ],
      [
        `    if (source.contains("uniform float2 origin")) shader.setFloatUniform("origin", p.origin, p.origin)`,
        `    if (source.contains("uniform float2 origin")) shader.setFloatUniform("origin", p.origin, p.origin)
    if (source.contains("uniform float2 spillPos")) shader.setFloatUniform("spillPos", p.spillX, p.spillY)`,
      ],
      [
        `        "press" -> p.press
        else ->`,
        `        "press" -> p.press
        "spill" -> p.spill
        else ->`,
      ],
    ],
  ],
  [
    `${glass}/LiquidGlassShader.kt`,
    [
      [
        `    // Pressable glass: 0..1 press progress and the finger position in view pixels.
    uniform float press;
    uniform float2 touch;`,
        `    // Pressable glass: 0..1 press progress and the finger position in view pixels.
    uniform float press;
    uniform float2 touch;
    // Proximity illumination from an adjacent pressed glass capsule.
    uniform float spill;
    uniform float2 spillPos;`,
      ],
      [
        `        if (press > 0.0) {
          float glowRadius = min(size.x, size.y) * 1.5;
          float glow = smoothstep(glowRadius, glowRadius * 0.5, distance(coord - origin, clamp(touch, float2(0.0), size)));
          innerLit += press * (0.08 + 0.15 * glow);
        }`,
        `        if (press > 0.0) {
          float glowRadius = min(size.x, size.y) * 1.5;
          float glow = smoothstep(glowRadius, glowRadius * 0.5, distance(coord - origin, clamp(touch, float2(0.0), size)));
          innerLit += press * (0.08 + 0.15 * glow);
        }
        if (spill > 0.0) {
          float spillRadius = max(size.y * 2.5, 160.0);
          float spillGlow = 1.0 - smoothstep(size.y * 0.25, spillRadius, distance(coord - origin, spillPos));
          innerLit += spill * (0.18 * spillGlow * spillGlow);
        }`,
      ],
      [
        `      if (press > 0.0) {
        float glowRadius = min(size.x, size.y) * 1.5;
        float glow = smoothstep(glowRadius, glowRadius * 0.5, distance(coord - origin, clamp(touch, float2(0.0), size)));
        lit += press * (0.08 + 0.15 * glow) * glassCoverage;
      }`,
        `      if (press > 0.0) {
        float glowRadius = min(size.x, size.y) * 1.5;
        float glow = smoothstep(glowRadius, glowRadius * 0.5, distance(coord - origin, clamp(touch, float2(0.0), size)));
        lit += press * (0.08 + 0.15 * glow) * glassCoverage;
      }
      if (spill > 0.0) {
        float spillRadius = max(size.y * 2.5, 160.0);
        float spillFalloff = 1.0 - smoothstep(size.y * 0.25, spillRadius, distance(coord - origin, spillPos));
        float spillRim = spillFalloff * spillFalloff * (0.40 + 1.45 * ring + 0.95 * fresnel);
        lit += spill * (0.14 * spillFalloff + 0.24 * spillRim) * glassCoverage;
      }`,
      ],
    ],
  ],
  [
    glassThumb,
    [
      [
        '        uniforms = mapOf("opacity" to progress.coerceIn(0f, 1f)),',
        `        uniforms = mapOf(
          "opacity" to progress.coerceIn(0f, 1f),
          "lensRefraction" to 0.20f,
          "lensMirror" to 0.65f,
          "lensCurve" to 0.5f,
          "lensXRatio" to 0.35f,
          "dispersion" to 0.0003f,
          "bendSplit" to 0.15f,
          "edgeHighlight" to 1.5f,
          "rimStrength" to 0.05f,
          "fresnelAmount" to 0.20f,
          "gain" to 1.03f,
          "lift" to 0.06f,
          "maskSharpness" to 100f,
          "ringWidth" to 0.018f,
          "ringStrength" to 0.18f,
        ),`,
      ],
    ],
  ],
  [
    glassModule,
    [
      [
        'import expo.modules.kotlin.modules.Module\n',
        'import expo.modules.kotlin.Promise\nimport expo.modules.kotlin.modules.Module\n',
      ],
      [
        '    /** Lab: force the capture path even where the platform backdrop exists. */\n    Function("setForceCapture") { force: Boolean -> BackdropApi.forceCapture = force }',
        `    /** Lab: force the capture path even where the platform backdrop exists. */
    Function("setForceCapture") { force: Boolean -> BackdropApi.forceCapture = force }

${themeSnapshotBridge}

    AsyncFunction("playCircularReveal") { xDp: Double, yDp: Double, durationMs: Double, contract: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      activity.runOnUiThread {
        promise.resolve(ThemeRevealOverlay.play(activity, xDp.toFloat(), yDp.toFloat(), durationMs.toLong(), contract))
      }
    }`,
      ],
    ],
  ],
  [
    `${glass}/GlassBackdropSource.kt`,
    [
      [
        'import android.graphics.Canvas\nimport android.graphics.Matrix\nimport android.graphics.RenderNode\nimport android.os.Build\nimport android.view.View\nimport android.view.ViewTreeObserver\n',
        `import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.RenderNode
import android.os.Build
import android.view.Choreographer
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
`,
      ],
      [
        `      if (field == value) return
      field?.let { GlassSources.unregister(it, this) }
      field = value
      if (isAttachedToWindow) value?.let { GlassSources.register(it, this) }
    }`,
        `      if (field == value) return
      stopLiveRefresh()
      if (isAttachedToWindow) field?.let { GlassSources.unregister(it, this) }
      field = value
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        // The screen is sampled by several surfaces during a press. Rasterize its
        // display list once into a shared layer for those sampling passes.
        captureNode?.setUseCompositingLayer(value == "screen" && !BackdropApi.isSupported, null)
      }
      if (isAttachedToWindow) {
        value?.let { GlassSources.register(it, this) }
        startLiveRefresh()
      }
    }

  private var liveRefreshRunning = false
  private var cameraFrameRecorded = false
  private var lastRecordedCameraFrame: Bitmap? = null
  private val cameraPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val cameraDst = RectF()

  private fun findCameraFrame(root: View): Bitmap? {
    val own = root.getTag(${cameraFrameTag}) as? Bitmap
    if (own != null && root.visibility == VISIBLE && !own.isRecycled) return own
    if (root is ViewGroup) {
      for (index in 0 until root.childCount) {
        findCameraFrame(root.getChildAt(index))?.let { return it }
      }
    }
    return null
  }

  private fun cameraFrame(): Bitmap? = findCameraFrame(this)

  private fun recordCameraBitmap(frame: Bitmap): Boolean {
    val node = captureNode ?: return false
    if (width == 0 || height == 0 || frame.isRecycled) return false
    node.setPosition(0, 0, width, height)
    val recording = node.beginRecording()
    try {
      cameraDst.set(0f, 0f, width.toFloat(), height.toFloat())
      recording.drawBitmap(frame, null, cameraDst, cameraPaint)
    } finally {
      node.endRecording()
    }
    lastRecordedCameraFrame = frame
    cameraFrameRecorded = true
    return true
  }

  internal val hasCameraFrame: Boolean
    get() = cameraFrameRecorded && captureNode?.hasDisplayList() == true && cameraFrame() != null

  private val liveFrame = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!liveRefreshRunning) return
      val name = sourceName ?: return
      if (name == "camera") {
        val frame = cameraFrame()
        if (frame != null && (frame !== lastRecordedCameraFrame || !cameraFrameRecorded)) {
          val firstFrame = !cameraFrameRecorded
          if (recordCameraBitmap(frame)) {
            if (firstFrame) invalidate()
            GlassSources.sourceRedrawn(name)
          }
        }
      } else {
        invalidate()
      }
      if (liveRefreshRunning && sourceName == name) Choreographer.getInstance().postFrameCallback(this)
    }
  }

  private val scrollListener = ViewTreeObserver.OnScrollChangedListener {
    sourceName?.let { GlassSources.deferSourceRedrawn(it) }
  }

  private val layoutListener = ViewTreeObserver.OnGlobalLayoutListener {
    if (sourceName != "camera") sourceName?.let { GlassSources.deferSourceRedrawn(it) }
  }

  init {
    setWillNotDraw(false)
  }

  private fun startLiveRefresh() {
    val name = sourceName ?: return
    if (liveRefreshRunning || (name != "camera" && !name.startsWith("live"))) return
    liveRefreshRunning = true
    Choreographer.getInstance().postFrameCallback(liveFrame)
  }

  private fun stopLiveRefresh() {
    if (!liveRefreshRunning) return
    liveRefreshRunning = false
    Choreographer.getInstance().removeFrameCallback(liveFrame)
  }`,
      ],
      [
        `    sourceName?.let { GlassSources.register(it, this) }
  }

  override fun onDetachedFromWindow() {
    sourceName?.let { GlassSources.unregister(it, this) }`,
        `    sourceName?.let { GlassSources.register(it, this) }
    viewTreeObserver.addOnScrollChangedListener(scrollListener)
    viewTreeObserver.addOnGlobalLayoutListener(layoutListener)
    startLiveRefresh()
    postDelayed({ if (isAttachedToWindow) invalidate() }, 220L)
  }

  override fun onDetachedFromWindow() {
    stopLiveRefresh()
    viewTreeObserver.removeOnScrollChangedListener(scrollListener)
    viewTreeObserver.removeOnGlobalLayoutListener(layoutListener)
    if (sourceName == "camera") {
      cameraFrameRecorded = false
      lastRecordedCameraFrame = null
      captureNode?.discardDisplayList()
    }
    sourceName?.let { GlassSources.unregister(it, this) }`,
      ],
      [
        `  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)`,
        `  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    if (BackdropRecording.active) return`,
      ],
      [
        `    try {
      background?.draw(recording)
      val time = drawingTime
      for (i in 0 until childCount) {
        val child = getChildAt(i)
        if (child.visibility == VISIBLE) drawChild(recording, child, time)
      }
    } finally {`,
        `    cameraFrameRecorded = false
    val prevRecording = BackdropRecording.active
    BackdropRecording.active = true
    try {
      if (sourceName == "camera") {
        cameraFrame()?.let { frame ->
          cameraDst.set(0f, 0f, width.toFloat(), height.toFloat())
          recording.drawBitmap(frame, null, cameraDst, cameraPaint)
          lastRecordedCameraFrame = frame
          cameraFrameRecorded = true
        }
      } else {
        background?.draw(recording)
        val time = drawingTime
        for (i in 0 until childCount) {
          val child = getChildAt(i)
          if (child.visibility == VISIBLE) drawChild(recording, child, time)
        }
      }
    } finally {
      BackdropRecording.active = prevRecording`,
      ],
      [
        `/** Named sources and who draws them (main thread only). */
internal object GlassSources {`,
        `/** Tracks when a GlassBackdropSource is recording its captureNode (main thread only). */
internal object BackdropRecording {
  var active = false
}

/** Named sources and who draws them (main thread only). */
internal object GlassSources {`,
      ],
      [
        `    canvas.restoreToCount(save)
    sourceName?.let { GlassSources.sourceRedrawn(it) }`,
        `    canvas.restoreToCount(save)
    sourceName?.let { GlassSources.deferSourceRedrawn(it) }`,
      ],
      [
        `    sources[name] = WeakReference(source)
    sourceRedrawn(name)`,
        `    sources[name] = WeakReference(source)
    deferSourceRedrawn(name)`,
      ],
      [
        `    if (sources[name]?.get() === source) sources.remove(name)
    sourceRedrawn(name)`,
        `    if (sources[name]?.get() !== source) return
    sources.remove(name)
    deferSourceRedrawn(name)`,
      ],
      [
        `  fun sourceRedrawn(name: String) {
    for ((watched, callback) in watchers.values.toList()) {
      if (watched == name) callback()
    }
  }`,
        `  private val pendingRedraws = LinkedHashSet<String>()

  // Layout, scroll and recording can all describe the same update. Notify consumers once,
  // at the next animation phase, outside Android's layout and display-list traversal.
  fun deferSourceRedrawn(name: String) {
    if (!pendingRedraws.add(name) || pendingRedraws.size != 1) return
    Choreographer.getInstance().postFrameCallback {
      val names = pendingRedraws.toList()
      pendingRedraws.clear()
      names.forEach(::sourceRedrawn)
    }
  }

  // The camera has its own animation callback and publishes each new frame directly.
  fun sourceRedrawn(name: String) {
    for ((watched, callback) in watchers.values.toList()) {
      if (watched == name) callback()
    }
  }

  fun watcherViews(name: String): List<View> =
    watchers.entries.mapNotNull { (key, entry) ->
      if (entry.first == name) (key as? SourceBackdrop)?.view else null
    }`,
      ],
      [
        'internal class SourceBackdrop(\n  private val view: View,',
        'internal class SourceBackdrop(\n  internal val view: View,',
      ],
      [
        `  var name: String? = null
    set(value) {
      field = value`,
        `  var name: String? = null
    set(value) {
      if (field == value) return
      field = value`,
      ],
      [
        '    if (inUse() && source != null && moved()) view.invalidate()',
        `    if (inUse() && !BackdropApi.isSupported &&
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && moved()
    ) view.invalidate()`,
      ],
      [
        '      val found = GlassSources.find(name) ?: return null\n',
        `      val found = GlassSources.find(name) ?: return null
      if (name == "camera") {
        if (!found.hasCameraFrame || view.windowToken != found.windowToken) return null
      } else if (found.captureNode?.hasDisplayList() != true) {
        return null
      }
`,
      ],
    ],
  ],
  [
    `${camera}/ExpoCameraView.kt`,
    [
      [
        'import android.graphics.ImageFormat\n',
        'import android.graphics.Bitmap\nimport android.graphics.Color\nimport android.graphics.ImageFormat\n',
      ],
      [
        'import android.os.SystemClock\n',
        'import android.os.Build\nimport android.os.Handler\nimport android.os.Looper\nimport android.os.SystemClock\n',
      ],
      ['import android.util.Size\n', 'import android.util.Rational\nimport android.util.Size\n'],
      [
        'import androidx.camera.core.UseCaseGroup\n',
        'import androidx.camera.core.UseCaseGroup\nimport androidx.camera.core.ViewPort\n',
      ],
      [
        'import expo.modules.camera.analyzers.BarcodeAnalyzer\n',
        'import expo.modules.camera.analyzers.BarcodeAnalyzer\nimport expo.modules.camera.analyzers.GlassCameraFrames\n',
      ],
      [
        'import kotlinx.coroutines.cancel\n',
        'import kotlinx.coroutines.asExecutor\nimport kotlinx.coroutines.cancel\nimport java.util.concurrent.atomic.AtomicLong\n',
      ],
      [
        '        imageAnalysisUseCase?.targetRotation = rotation',
        '        if (!useGlassCamera) imageAnalysisUseCase?.targetRotation = rotation',
      ],
      [
        '  private var previewView = PreviewView(context).apply {\n    elevation = 0f\n  }',
        `  private val wantsGlassCamera: Boolean
    get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
  private var useGlassCamera = false
  private val glassHandler = Handler(Looper.getMainLooper())
  @Volatile private var glassFrameSize: Size? = null
  private var glassFrameGeneration = 0
  private var lastAnalysisFrameMs: Long? = null
  private var lastPublishedFrameMs = 0L
  private val lastBarcodeScanMs = AtomicLong(0L)
  private val previewFallback = Runnable { refreshGlassPreviewFallback() }

  private var previewView = PreviewView(context).apply {
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    elevation = 0f
  }

  private fun publishGlassFrame(frame: Bitmap?) {
    val hadFrame = getTag(${cameraFrameTag}) != null
    lastPublishedFrameMs = if (frame != null) SystemClock.uptimeMillis() else 0L
    setTag(${cameraFrameTag}, frame)
    if (hadFrame != (frame != null)) {
      var ancestor = parent
      while (ancestor is View) {
        if (ancestor.javaClass.simpleName == "GlassBackdropSource") {
          ancestor.invalidate()
          return
        }
        ancestor = ancestor.parent
      }
      (parent as? View)?.invalidate()
    }
  }

  private fun startGlassCameraFrames() {
    glassHandler.removeCallbacks(previewFallback)
    if (!useGlassCamera || !isAttachedToWindow) return
    lastAnalysisFrameMs = null
    glassHandler.postDelayed(previewFallback, 450L)
  }

  private fun refreshGlassPreviewFallback() {
    if (!useGlassCamera || !isAttachedToWindow) return
    val now = SystemClock.uptimeMillis()
    val lastAnalysis = lastAnalysisFrameMs
    if (lastAnalysis == null || now - lastAnalysis >= 500L) {
      val frame = try { snapshotGlassPreview() } catch (_: Throwable) { null }
      if (frame != null) {
        publishGlassFrame(frame)
      } else if (getTag(${cameraFrameTag}) != null && now - lastPublishedFrameMs >= 950L) {
        publishGlassFrame(null)
      }
    }
    glassHandler.postDelayed(previewFallback, 100L)
  }

  private fun snapshotGlassPreview(): Bitmap? {
    val size = glassFrameSize ?: GlassCameraFrames.sizeForViewport(width, height) ?: return null
    val raw = previewView.bitmap ?: return null
    val frame = Bitmap.createScaledBitmap(raw, size.width, size.height, true)
    for (row in 0..4) {
      for (column in 0..4) {
        val pixel = frame.getPixel(column * (frame.width - 1) / 4, row * (frame.height - 1) / 4)
        if (Color.alpha(pixel) != 0 && (pixel and 0x00ffffff) != 0) return frame
      }
    }
    return null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    startGlassCameraFrames()
  }

  override fun onDetachedFromWindow() {
    glassHandler.removeCallbacks(previewFallback)
    if (useGlassCamera) publishGlassFrame(null)
    super.onDetachedFromWindow()
  }`,
      ],
      [
        '      previewView.layout(0, 0, width, height)\n',
        `      previewView.layout(0, 0, width, height)
      glassFrameSize = GlassCameraFrames.sizeForViewport(width, height)
`,
      ],
      [
        '    val resolutionSelector = buildResolutionSelector()\n',
        `    val resolutionSelector = buildResolutionSelector()
    useGlassCamera = wantsGlassCamera
    if (useGlassCamera) {
      previewView.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
      previewView.setBackgroundColor(Color.TRANSPARENT)
    }
    val glassViewPort = if (useGlassCamera) previewView.viewPort ?: ViewPort.Builder(
      Rational(
        previewView.width.takeIf { it > 0 } ?: 9,
        previewView.height.takeIf { it > 0 } ?: 16
      ),
      display?.rotation ?: Surface.ROTATION_0
    ).build() else null
`,
      ],
      [
        '    imageAnalysisUseCase = if (shouldScanBarcodes) {\n      createImageAnalyzer()\n    } else {\n      null\n    }',
        `    imageAnalysisUseCase = if (shouldScanBarcodes || useGlassCamera) {
      createImageAnalyzer()
    } else {
      null
    }`,
      ],
      [
        '    val useCases = UseCaseGroup.Builder().apply {\n      addUseCase(preview)',
        `    val useCases = UseCaseGroup.Builder().apply {
      glassViewPort?.let { setViewPort(it) }
      addUseCase(preview)`,
      ],
      [
        '    this.cameraProvider = cameraProvider\n  }',
        '    this.cameraProvider = cameraProvider\n    startGlassCameraFrames()\n  }',
      ],
      [
        `      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY)
          .build()
      )
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .build()`,
        `      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setResolutionStrategy(
            if (useGlassCamera) {
              ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
            } else {
              ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY
            }
          )
          .build()
      )
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .apply {
        if (useGlassCamera) {
          setTargetRotation(this@ExpoCameraView.display?.rotation ?: Surface.ROTATION_0)
          setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
        }
      }
      .build()`,
      ],
      [
        `        if (shouldScanBarcodes && CameraUtils.isMLKitBarcodeScannerAvailable()) {
          try {
            barcodeAnalyzer = BarcodeAnalyzer(barcodeFormats) {
              onBarcodeScanned(it)
            }.also {
              analyzer.setAnalyzer(ContextCompat.getMainExecutor(context), it)
            }
          } catch (e: Exception) {
            Log.e(CameraViewModule.TAG, "Failed to initialize BarcodeAnalyzer: \${e.message}")
          }
        }`,
        `        val generation = glassFrameGeneration
        val createdBarcode = if (shouldScanBarcodes && CameraUtils.isMLKitBarcodeScannerAvailable()) {
          try {
            BarcodeAnalyzer(barcodeFormats) {
              if (!useGlassCamera || (glassFrameGeneration == generation && isAttachedToWindow)) onBarcodeScanned(it)
            }
          } catch (e: Exception) {
            Log.e(CameraViewModule.TAG, "Failed to initialize BarcodeAnalyzer: \${e.message}")
            null
          }
        } else {
          null
        }
        barcodeAnalyzer = createdBarcode
        if (useGlassCamera) {
          val glassFrames = GlassCameraFrames(
            viewport = { glassFrameSize ?: GlassCameraFrames.sizeForViewport(width, height) },
            publish = { frame ->
              glassHandler.post {
                if (glassFrameGeneration == generation && isAttachedToWindow) {
                  lastAnalysisFrameMs = SystemClock.uptimeMillis()
                  publishGlassFrame(frame)
                }
              }
            }
          )
          lastBarcodeScanMs.set(0L)
          analyzer.setAnalyzer(Dispatchers.Default.asExecutor()) { imageProxy ->
            glassFrames.offer(imageProxy)
            val now = SystemClock.uptimeMillis()
            val prev = lastBarcodeScanMs.get()
            if (createdBarcode != null && now - prev >= 180L && lastBarcodeScanMs.compareAndSet(prev, now)) {
              createdBarcode.analyze(imageProxy)
            } else {
              imageProxy.close()
            }
          }
        } else if (createdBarcode != null) {
          analyzer.setAnalyzer(ContextCompat.getMainExecutor(context), createdBarcode)
        }`,
      ],
      [
        '  private fun releaseBarcodeAnalyzer() {\n    imageAnalysisUseCase?.clearAnalyzer()',
        `  private fun releaseBarcodeAnalyzer() {
    glassFrameGeneration++
    glassHandler.removeCallbacks(previewFallback)
    if (getTag(${cameraFrameTag}) != null) publishGlassFrame(null)
    imageAnalysisUseCase?.clearAnalyzer()`,
      ],
    ],
  ],
  [
    `${camera}/analyzers/BarcodeAnalyzer.kt`,
    [
      [
        '      val image = InputImage.fromMediaImage(mediaImage, rotationDegrees)\n',
        `      val task = try {
        barcodeScanner.process(InputImage.fromMediaImage(mediaImage, rotationDegrees))
      } catch (error: RuntimeException) {
        Log.d("SCANNER", "Barcode scanning failed", error)
        imageProxy.close()
        return
      }
`,
      ],
      ['      barcodeScanner.process(image)\n', '      task\n'],
    ],
  ],
]

function planPatch([path, edits]) {
  const file = new URL(`../node_modules/${path}`, import.meta.url)
  const original = readFileSync(file, 'utf8')
  const normalized = original.replaceAll('\r\n', '\n')
  // Upgrade the bridge in installations already patched by v1.9.1.
  let content = path === glassModule ? normalized.replace(previousThemeSnapshotBridge, themeSnapshotBridge) : normalized
  const releaseEdits = polishEdits.get(path)
  if (releaseEdits) {
    // Unwrap the v1.9.5 changes while checking the older upstream anchors.
    for (const [before, after] of [...releaseEdits].reverse()) content = content.replace(after, before)
  }
  const frostEdits = path === glassTabs ? dockFrostEdits : path === glassThumb ? frostedThumbEdits : null
  // Check earlier patch anchors against their original output on successive installs.
  if (content.includes('frost = ::backdropParams') || content.includes('private val frost: (() -> EffectParams)?')) {
    for (const [before, after] of frostEdits) content = content.replace(after, before)
  }
  const dockEdits = path === glassTabs ? edits.map(([before, after]) => [before, restoreDockTapMotion(after)]) : edits
  if (path === glassTabs && content.includes('  private fun finishGesture() {')) content = restoreDockTapMotion(content)
  content = applyEdits(path, content, dockEdits)
  if (frostEdits) content = applyEdits(path, content, frostEdits)
  if (path === glassView) {
    content = applyEdits(path, content, [glassTouchTargetEdit])
    content = applyEdits(path, content, [
      [
        '  private fun params(origin: Float = 0f) = EffectParams(',
        '  internal fun backdropParams() = params()\n\n  private fun params(origin: Float = 0f) = EffectParams(',
      ],
    ])
  }
  if (releaseEdits) content = applyEdits(path, content, releaseEdits)
  return {
    path,
    file,
    changed: content !== normalized,
    content: original.includes('\r\n') ? content.replaceAll('\n', '\r\n') : content,
  }
}

function applyEdits(path, content, edits) {
  let changed = 0

  for (const [before, after] of edits) {
    const applied = content.indexOf(after)
    if (applied !== -1) {
      const duplicate = content.indexOf(after, applied + 1) !== -1
      const stale = content.slice(0, applied).includes(before) || content.slice(applied + after.length).includes(before)
      if (duplicate || stale) throw new Error(`${path}: ambiguous patched anchor: ${before.trim().split('\n')[0]}`)
      continue
    }

    const anchor = content.indexOf(before)
    if (anchor === -1 || content.indexOf(before, anchor + 1) !== -1) {
      throw new Error(`${path}: expected exactly one anchor: ${before.trim().split('\n')[0]}`)
    }
    content = content.slice(0, anchor) + after + content.slice(anchor + before.length)
    changed++
  }

  if (changed !== 0 && changed !== edits.length) throw new Error(`${path}: partially patched; reinstall dependencies`)
  return content
}

const allPatches = new Map(patches)
for (const path of polishEdits.keys()) {
  if (!allPatches.has(path)) allPatches.set(path, [])
}
const plan = [...allPatches].map(planPatch)
const extraFiles = [
  ['GlassCameraFrames.kt', new URL(`../node_modules/${camera}/analyzers/GlassCameraFrames.kt`, import.meta.url)],
  ['ThemeRevealOverlay.kt', new URL(`../node_modules/${glass}/ThemeRevealOverlay.kt`, import.meta.url)],
  ['GlassProximity.kt', new URL(`../node_modules/${glass}/GlassProximity.kt`, import.meta.url)],
  ['GlassHighlights.kt', new URL(`../node_modules/${glass}/GlassHighlights.kt`, import.meta.url)],
]
for (const { path, file, changed, content } of plan) {
  if (changed) writeFileSync(file, content)
  console.log(`[native-glass] ${changed ? 'patched' : 'already patched'} ${path.split('/').at(-1)}`)
}
for (const [sourceName, targetUrl] of extraFiles) {
  const expected = readFileSync(new URL(`./${sourceName}`, import.meta.url), 'utf8')
  let existing
  try {
    existing = readFileSync(targetUrl, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (existing !== expected) writeFileSync(targetUrl, expected)
  console.log(`[native-glass] ${existing === expected ? 'already patched' : 'installed'} ${sourceName}`)
}
