import { readFileSync, writeFileSync } from 'node:fs'

const glass = 'expo-android-glass-view/android/src/main/java/expo/modules/androidglassview'
const camera = 'expo-camera/android/src/main/java/expo/modules/camera'
const cameraFrameTag = '0x76CA0001'
const glassModule = `${glass}/ExpoAndroidGlassViewModule.kt`
const glassTabs = `${glass}/AndroidGlassTabs.kt`
const glassView = `${glass}/AndroidGlassView.kt`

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
    `${glass}/GlassThumb.kt`,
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

const polishEdits = new Map([
  [
    `${glass}/AndroidGlassView.kt`,
    [
      [
        `  val effect: String
`,
        `  open val effect: String
`,
      ],
      [
        `  private val effectiveBlur: Float
`,
        `  protected val effectiveBlur: Float
`,
      ],
      [
        `    if (BackdropRecording.active) {
      // Avoid nesting`,
        `    if (BackdropRecording.active && effect != "none") {
      // Avoid nesting`,
      ],
      [
        `      mode == BackdropMode.FLAT && effect != "none" -> fallbackColor ?: theme.fallback
      labEffect != null || effect == "none" -> tintColor ?: 0`,
        `      effect == "none" -> tintColor ?: 0
      mode == BackdropMode.FLAT -> fallbackColor ?: theme.fallback
      labEffect != null -> tintColor ?: 0`,
      ],
      [
        '    elevation = if (labEffect == null && isFloatingGlass)',
        '    elevation = if (effect != "none" && labEffect == null && isFloatingGlass)',
      ],
      [
        '    if (mode == BackdropMode.CAPTURE) drawCapturedBackdrop(canvas)',
        '    if (effect != "none" && mode == BackdropMode.CAPTURE) drawCapturedBackdrop(canvas)',
      ],
      ['  internal fun setProximityLight(source:', '  internal open fun setProximityLight(source:'],
      ['  internal fun clearProximityLight(source:', '  internal open fun clearProximityLight(source:'],
      [
        `  internal val mode: BackdropMode
    get() = when {
      BackdropApi`,
        `  internal val mode: BackdropMode
    get() = when {
      effect == "none" -> BackdropMode.FLAT
      BackdropApi`,
      ],
    ],
  ],
  [
    `${glass}/AndroidGlassTabs.kt`,
    [
      [
        '  protected override val handlesOwnPress: Boolean get() = true',
        `  protected override val handlesOwnPress: Boolean get() = true
  var frameless = false
  override val effect: String get() = if (frameless) "none" else super.effect`,
      ],
      [
        `      val opacity = if (theme == GlassTheme.LIGHT) 0.06f * (1f - p) + 0.02f * p else 0.14f * (1f - p) + 0.04f * p
      val alpha = (255 * opacity).roundToInt().coerceIn(0, 255)
      (alpha shl 24) or (theme.droplet and 0xFFFFFF)`,
        `      val rest = if (frameless) {
        if (theme == GlassTheme.LIGHT) 0.85f else 0.16f
      } else {
        if (theme == GlassTheme.LIGHT) 0.06f else 0.14f
      }
      val alpha = (255 * rest * (1f - p)).roundToInt()
      (alpha shl 24) or 0xFFFFFF`,
      ],
      [
        '  private val dropletFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)',
        `  private val dropletFillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val frost = GlassTabBackdrop(sourceBackdrop)
  private val proximityRim = GlassTabRim(density)
  private var proximitySource: AndroidGlassView? = null
  private var proximityProgress = 0f
  private var proximityX = 0f
  private var proximityY = 0f

  internal override fun setProximityLight(source: AndroidGlassView, progress: Float, localX: Float, localY: Float) {
    if (frameless) return
    if (proximitySource === source && abs(proximityProgress - progress) < 0.005f &&
      abs(proximityX - localX) < 1f && abs(proximityY - localY) < 1f) return
    proximitySource = source
    proximityProgress = progress
    proximityX = localX
    proximityY = localY
    invalidate()
  }

  internal override fun clearProximityLight(source: AndroidGlassView) {
    if (proximitySource !== source) return
    proximitySource = null
    proximityProgress = 0f
    invalidate()
  }`,
      ],
      [
        `    resetAnimation()
    if (isAttachedToWindow && width > 0 && height > 0) {
      try {
        applyBackdrop()
      } catch (t: Throwable) {
        Log.w(TAG, "settling tab backdrop failed", t)
      }
    }
  }`,
        `    resetAnimation()
  }`,
      ],
      [
        `    scaleXSpring.target = PRESSED_SCALE
    scaleYSpring.target = PRESSED_SCALE`,
        `    val scale = if (frameless) 1.26f else PRESSED_SCALE
    scaleXSpring.target = scale
    scaleYSpring.target = scale`,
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
        `  override val highlightProgress: Float get() = pressProgress.value
  override val highlightX: Float get() = dropletCenterX()
  override val highlightY: Float get() = height / 2f

`,
        `  // The moving thumb and proximity rim own the highlights; the track optics stay stable.

`,
      ],
      [
        `    // The tabs again in the accent colour, only inside the droplet, magnified while pressed.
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
    droplet.draw(canvas, cx, cy, w, h, progress, sx, sy, under)`,
        `    if (BackdropRecording.active) {
      // A screen capture of this row contains the plain indicator and labels.
      dropletFillPaint.color = if (theme == GlassTheme.LIGHT) 0xD9FFFFFF.toInt() else 0x29FFFFFF
      canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
      drawAccentCopy(canvas, cx, cy, 0f, clipped = true)
      return
    }
    val useLens = progress > 0.01f && canvas.isHardwareAccelerated &&
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    val capturesLens = useLens && (frameless || !BackdropApi.hasRenderNodeSetter)
    val under: ((Canvas) -> Unit)? = if (capturesLens) {
      { recording ->
        if (!frameless) frost.draw(recording, dropletRect, effectiveBlur * density)
        // Inline controls sample only their own labels, while the lens is animating.
        drawAccentCopy(recording, cx, cy, progress, clipped = false)
      }
    } else null
    val lensDrawn = droplet.draw(
      canvas, cx, cy, w, h, progress, sx, sy, under,
      crystal = true, localLens = frameless, dark = theme != GlassTheme.LIGHT,
      platformBlurPx = if (frameless) 0f else effectiveBlur * density,
    )
    if (!lensDrawn) drawAccentCopy(canvas, cx, cy, progress, clipped = true)
    if (!frameless) {
      val ownLight = 0.42f * progress
      if (proximityProgress > ownLight) {
        proximityRim.draw(canvas, width, height, proximityX, proximityY, proximityProgress)
      } else {
        proximityRim.draw(canvas, width, height, cx, cy - h / 2f, ownLight)
      }
    }`,
      ],
      [
        '  private fun drawAccentCopy(canvas: Canvas, cx: Float, cy: Float, progress: Float) {',
        '  private fun drawAccentCopy(canvas: Canvas, cx: Float, cy: Float, progress: Float, clipped: Boolean) {',
      ],
      [
        `    canvas.clipPath(clipPath)
    val magnify`,
        `    if (clipped) canvas.clipPath(clipPath)
    val magnify`,
      ],
      [
        `    removeCallbacks(dispatchSelection)
    cancelGesture()
    lastSelectedIndexProp`,
        `    removeCallbacks(dispatchSelection)
    cancelGesture()
    proximitySource = null
    proximityProgress = 0f
    lastSelectedIndexProp`,
      ],
      [
        `import android.os.Build
import android.util.Log
import android.view.MotionEvent`,
        `import android.os.Build
import android.view.MotionEvent`,
      ],
      [
        `  private companion object {
    const val TAG = "GlassTabs"
    const val PADDING_DP`,
        `  private companion object {
    const val PADDING_DP`,
      ],
    ],
  ],
  [
    `${glass}/GlassThumb.kt`,
    [
      [
        `    under: ((Canvas) -> Unit)? = null,
  ) {
    val node = node ?: return
    if (!canvas.isHardwareAccelerated) return`,
        `    under: ((Canvas) -> Unit)? = null,
    crystal: Boolean = false,
    localLens: Boolean = false,
    dark: Boolean = false,
    platformBlurPx: Float = 0f,
  ): Boolean {
    val node = node ?: return false
    if (!canvas.isHardwareAccelerated) return false`,
      ],
      [
        '    if (under != null && !BackdropApi.hasRenderNodeSetter) drawLens(canvas, cx, cy, w, h, iw, ih, progress, sx, sy, under)',
        `    val lensDrawn = under != null && (localLens || !BackdropApi.hasRenderNodeSetter) &&
      drawLens(canvas, cx, cy, w, h, iw, ih, progress, sx, sy, under, crystal, localLens, dark)`,
      ],
      [
        `    if (BackdropApi.hasRenderNodeSetter) applyPlatformBackdrop(node, w, h, progress)
    canvas.drawRenderNode(node)
  }`,
        `    if (!localLens && BackdropApi.hasRenderNodeSetter) {
      applyPlatformBackdrop(node, w, h, progress, crystal, dark, platformBlurPx)
    }
    canvas.drawRenderNode(node)
    return lensDrawn
  }`,
      ],
      [
        `    progress: Float, sx: Float, sy: Float, under: (Canvas) -> Unit,
  ) {
    val lens = lensNode ?: return
    if (progress <= 0.01f || effectFailed) return
    val effect = liquid(w, h, progress) ?: return`,
        `    progress: Float, sx: Float, sy: Float, under: (Canvas) -> Unit,
    crystal: Boolean, localLens: Boolean, dark: Boolean,
  ): Boolean {
    val lens = lensNode ?: return false
    if (progress <= 0.01f || effectFailed) return false
    val effect = liquid(w, h, progress, crystal, localLens, dark) ?: return false`,
      ],
      [
        `    canvas.drawRenderNode(lens)
  }

  private fun liquid(w: Float, h: Float, progress: Float) = try {`,
        `    canvas.drawRenderNode(lens)
    return true
  }

  private fun liquid(
    w: Float, h: Float, progress: Float, crystal: Boolean, localLens: Boolean, dark: Boolean,
    blurPx: Float = 0f,
  ) = try {`,
      ],
      [
        `        name = "liquid",
        radius = 0f,`,
        `        name = if (blurPx > 0f) "liquid-blur" else "liquid",
        radius = blurPx,`,
      ],
      ['          "dispersion" to 0.0003f,', '          "dispersion" to if (crystal) 0.0028f else 0.0003f,'],
      [
        `          "ringStrength" to 0.18f,
        ),`,
        `          "ringStrength" to if (crystal) 0.32f else 0.18f,
          "tintR" to if (dark) 0.89f else 1f,
          "tintG" to if (dark) 0.95f else 0.99f,
          "tintB" to 1f,
          "tintA" to if (!crystal) 0f else if (dark) 0.07f else 0.16f,
          "localFrost" to if (!localLens) 0f else if (dark) 0.18f else 0.65f,
        ),`,
      ],
      [
        `  private fun applyPlatformBackdrop(node: RenderNode, w: Float, h: Float, progress: Float) {
    if (effectFailed) return
    try {
      BackdropApi.set(node, if (progress > 0.01f) liquid(w, h, progress) else null)`,
        `  private fun applyPlatformBackdrop(
    node: RenderNode, w: Float, h: Float, progress: Float, crystal: Boolean, dark: Boolean, blurPx: Float,
  ) {
    if (effectFailed) return
    try {
      val effect = if (progress > 0.01f) liquid(w, h, progress, crystal, false, dark, blurPx) else null
      BackdropApi.set(node, effect)`,
      ],
    ],
  ],
  [
    `${glass}/LiquidGlassShader.kt`,
    [
      [
        `    "lensXRatio" to 1f,
`,
        `    "lensXRatio" to 1f,
    "localFrost" to 0f,
`,
      ],
      [
        `    uniform float lensXRatio;
`,
        `    uniform float lensXRatio;
    uniform float localFrost;
`,
      ],
      [
        '      return half4(samplePage(redLookup).r, samplePage(bentLookup).g, samplePage(blueLookup).b, 1.0);',
        `      half4 red = samplePage(redLookup);
      half4 green = samplePage(bentLookup);
      half4 blue = samplePage(blueLookup);
      return half4(red.r, green.g, blue.b, max(red.a, max(green.a, blue.a)));`,
      ],
      [
        '      if (edgeDistance < -max(lensRefraction, ringBand) && glassCoverage >= 1.0 && opacity >= 1.0) {',
        `      if (localFrost == 0.0 && edgeDistance < -max(lensRefraction, ringBand) &&
          glassCoverage >= 1.0 && opacity >= 1.0) {`,
      ],
      [
        `      float3 backdrop = float3(refracted.rgb);
`,
        `      // A local row provides premultiplied label pixels over transparent sampling space.
      // Put the refracted labels over the crystal sheen so the card is still visible through it.
      if (localFrost > 0.0) {
        float4 labelSample = float4(refracted);
        float frostAlpha = clamp(localFrost + edgeLight + shine + rim, 0.0, 1.0);
        float frostBehindLabel = frostAlpha * (1.0 - labelSample.a);
        float3 frostColor = float3(tintR, tintG, tintB);
        half4 glass = half4(half3(labelSample.rgb + frostColor * frostBehindLabel), half(labelSample.a + frostBehindLabel));
        return mix(content.eval(coord), glass, half(smoothstep(0.0, 1.0, glassCoverage) * opacity));
      }

      float3 backdrop = float3(refracted.rgb);
`,
      ],
    ],
  ],
  [
    `${glass}/ExpoAndroidGlassViewModule.kt`,
    [
      [
        '      Prop("tabsCount")',
        `      Prop("frameless") { view: AndroidGlassTabs, value: Boolean? -> view.frameless = value ?: false }
      Prop("tabsCount")`,
      ],
      [
        '        promise.resolve(ThemeRevealOverlay.play(activity, xDp.toFloat(), yDp.toFloat(), durationMs.toLong(), contract))',
        `        ThemeRevealOverlay.play(activity, xDp.toFloat(), yDp.toFloat(), durationMs.toLong(), contract) { finished ->
          promise.resolve(finished)
        }`,
      ],
    ],
  ],
  [
    'expo-android-glass-view/src/AndroidGlassView.types.ts',
    [
      [
        `  selectedIndex?: number;
`,
        `  selectedIndex?: number;
  /** Inline indicator and pressed lens over the row’s own labels, with no outer track. */
  frameless?: boolean;
`,
      ],
    ],
  ],
  [
    'expo-android-glass-view/build/AndroidGlassView.types.d.ts',
    [
      [
        `    selectedIndex?: number;
`,
        `    selectedIndex?: number;
    /** Inline indicator and pressed lens over the row’s own labels, with no outer track. */
    frameless?: boolean;
`,
      ],
    ],
  ],
])

const lightSegmentEdits = [
  [
    `  private val droplet = GlassThumb(
    density = resources.displayMetrics.density,
    fill = { p ->
      val rest = if (frameless) {
        if (theme == GlassTheme.LIGHT) 0.85f else 0.16f
      } else {
        if (theme == GlassTheme.LIGHT) 0.06f else 0.14f
      }
      val alpha = (255 * rest * (1f - p)).roundToInt()
      (alpha shl 24) or 0xFFFFFF
    },`,
    `  private val usesLightSegmentFill: Boolean get() = frameless && theme == GlassTheme.LIGHT
  private val lightSegmentGliding: Boolean get() =
    usesLightSegmentFill && abs(value.value - value.target) > 0.025f

  private fun lightSegmentFill(progress: Float): Int =
    ((26 * (1f - progress.coerceIn(0f, 1f))).roundToInt() shl 24) or 0x0F172A

  private val droplet = GlassThumb(
    density = resources.displayMetrics.density,
    fill = { p ->
      if (usesLightSegmentFill) {
        lightSegmentFill(p)
      } else {
        val rest = if (frameless) 0.16f else if (theme == GlassTheme.LIGHT) 0.06f else 0.14f
        val alpha = (255 * rest * (1f - p)).roundToInt()
        (alpha shl 24) or 0xFFFFFF
      }
    },`,
  ],
  [
    '    if (width == 0 || !isAttachedToWindow) snapToSelection() else moveToValue(target.toFloat())',
    `    if (width == 0 || !isAttachedToWindow) {
      snapToSelection()
    } else {
      moveToValue(target.toFloat())
      if (usesLightSegmentFill) {
        press()
        tapRecoilPending = true
      }
    }`,
  ],
  [
    '    if (tapRecoilPending && scaleXSpring.value >= minimumTapScale) release()',
    '    if (tapRecoilPending && scaleXSpring.value >= minimumTapScale && !lightSegmentGliding) release()',
  ],
  [
    '    if (showPress && scaleXSpring.value < minimumTapScale) tapRecoilPending = true else release()',
    `    if (showPress && (scaleXSpring.value < minimumTapScale || lightSegmentGliding)) {
      tapRecoilPending = true
    } else {
      release()
    }`,
  ],
  [
    '      dropletFillPaint.color = if (theme == GlassTheme.LIGHT) 0xD9FFFFFF.toInt() else 0x29FFFFFF',
    `      dropletFillPaint.color = when {
        usesLightSegmentFill -> lightSegmentFill(progress)
        theme == GlassTheme.LIGHT -> 0xD9FFFFFF.toInt()
        else -> 0x29FFFFFF
      }`,
  ],
]

const finalGlassEdits = new Map([
  [
    `${glass}/LiquidGlassShader.kt`,
    [
      [
        '      return half4(red.r, green.g, blue.b, max(red.a, max(green.a, blue.a)));',
        `      // A partial redraw may supply only the strip beside the moving scanner orb.
      // If a bent lookup misses that strip, shade the backdrop at the output pixel.
      if (localFrost == 0.0 && min(red.a, min(green.a, blue.a)) < 1.0) {
        return samplePage(position);
      }
      half alpha = max(red.a, max(green.a, blue.a));
      return half4(red.r, green.g, blue.b, alpha);`,
      ],
      [
        '        float3 inner = float3(samplePage(position * innerScale).rgb);',
        `        half4 sampleColor = samplePage(position * innerScale);
        if (sampleColor.a < 1.0) sampleColor = content.eval(coord);
        if (sampleColor.a <= 0.0) return sampleColor;
        float3 inner = float3(sampleColor.rgb) / float(sampleColor.a);`,
      ],
      [
        '        return half4(half3(innerLit * (1.0 + f0 * fresnelAmount)), 1.0);',
        '        return half4(half3(innerLit * (1.0 + f0 * fresnelAmount)) * sampleColor.a, sampleColor.a);',
      ],
      [
        '      float3 backdrop = float3(refracted.rgb);',
        `      if (refracted.a <= 0.0) return refracted;
      float3 backdrop = float3(refracted.rgb) / float(refracted.a);`,
      ],
      [
        '      half4 glass = half4(half3(lit * (1.0 + fresnel * fresnelAmount)), 1.0);',
        '      half4 glass = half4(half3(lit * (1.0 + fresnel * fresnelAmount)) * refracted.a, refracted.a);',
      ],
    ],
  ],
  [
    glassTabs,
    [
      [
        `  private val lightSegmentGliding: Boolean get() =
    usesLightSegmentFill && abs(value.value - value.target) > 0.025f`,
        `  private val keepsLensDuringGlide: Boolean get() = !frameless || usesLightSegmentFill
  private val lensGliding: Boolean get() =
    keepsLensDuringGlide && abs(value.value - value.target) > 0.025f

  private fun dockRestingFill(): Int =
    if (theme == GlassTheme.LIGHT) lightSegmentFill(0f) else 0x24FFFFFF`,
      ],
      [
        `      if (usesLightSegmentFill) {
        press()
        tapRecoilPending = true`,
        `      if (keepsLensDuringGlide) {
        press()
        tapRecoilPending = true`,
      ],
      [
        '    if (tapRecoilPending && scaleXSpring.value >= minimumTapScale && !lightSegmentGliding) release()',
        '    if (tapRecoilPending && scaleXSpring.value >= minimumTapScale && !lensGliding) release()',
      ],
      [
        '    if (showPress && (scaleXSpring.value < minimumTapScale || lightSegmentGliding)) {',
        '    if (showPress && (scaleXSpring.value < minimumTapScale || lensGliding)) {',
      ],
      [
        `        usesLightSegmentFill -> lightSegmentFill(progress)
        theme == GlassTheme.LIGHT -> 0xD9FFFFFF.toInt()
        else -> 0x29FFFFFF`,
        `        !frameless -> dockRestingFill()
        usesLightSegmentFill -> lightSegmentFill(progress)
        else -> 0x29FFFFFF`,
      ],
      [
        `    val useLens = progress > 0.01f && canvas.isHardwareAccelerated &&
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    val capturesLens = useLens && (frameless || !BackdropApi.hasRenderNodeSetter)
    val under: ((Canvas) -> Unit)? = if (capturesLens) {
      { recording ->
        if (!frameless) frost.draw(recording, dropletRect, effectiveBlur * density)
        // Inline controls sample only their own labels, while the lens is animating.
        drawAccentCopy(recording, cx, cy, progress, clipped = false)
      }
    } else null
    val lensDrawn = droplet.draw(
      canvas, cx, cy, w, h, progress, sx, sy, under,
      crystal = true, localLens = frameless, dark = theme != GlassTheme.LIGHT,
      platformBlurPx = if (frameless) 0f else effectiveBlur * density,
    )
    if (!lensDrawn) drawAccentCopy(canvas, cx, cy, progress, clipped = true)
    if (!frameless) {`,
        `    val canRenderLens = canvas.isHardwareAccelerated && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    val dark = theme != GlassTheme.LIGHT
    if (frameless) {
      // Inline controls sample only their own labels, while the lens is animating.
      val under: ((Canvas) -> Unit)? = if (canRenderLens && progress > 0.01f) {
        { recording -> drawAccentCopy(recording, cx, cy, progress, clipped = false) }
      } else null
      val lensDrawn = droplet.draw(
        canvas, cx, cy, w, h, progress, sx, sy, under,
        crystal = true, localLens = true, dark = dark,
      )
      if (!lensDrawn) drawAccentCopy(canvas, cx, cy, progress, clipped = true)
    } else {
      // The fully drawn resting capsule sits over the Dock's live glass track. Blending the
      // entire lens over it makes its visible weight (1 - progress), including the gray fill.
      dropletFillPaint.color = dockRestingFill()
      canvas.drawRoundRect(dropletRect, r, r, dropletFillPaint)
      drawAccentCopy(canvas, cx, cy, progress, clipped = true)
      if (canRenderLens && progress > 0f && sourceBackdrop.source != null) {
        droplet.drawBlendedLens(canvas, cx, cy, w, h, progress, sx, sy, dark) { recording ->
          frost.draw(recording, dropletRect, effectiveBlur * density)
          drawAccentCopy(recording, cx, cy, progress, clipped = false)
        }
      }`,
      ],
    ],
  ],
  [
    `${glass}/GlassThumb.kt`,
    [
      [
        `    return lensDrawn
  }

  private fun place(node: RenderNode,`,
        `    return lensDrawn
  }

  /** Draws the complete capture as an overlay, including the input that the AGSL lens bends. */
  fun drawBlendedLens(
    canvas: Canvas, cx: Float, cy: Float, w: Float, h: Float,
    progress: Float, sx: Float, sy: Float, dark: Boolean, under: (Canvas) -> Unit,
  ) {
    val iw = w.roundToInt().coerceAtLeast(1)
    val ih = h.roundToInt().coerceAtLeast(1)
    drawLens(canvas, cx, cy, w, h, iw, ih, 1f, sx, sy, under, true, false, dark, progress.coerceIn(0f, 1f))
  }

  private fun place(node: RenderNode,`,
      ],
      [
        `    crystal: Boolean, localLens: Boolean, dark: Boolean,
  ): Boolean {
    val lens = lensNode ?: return false`,
        `    crystal: Boolean, localLens: Boolean, dark: Boolean, alpha: Float = 1f,
  ): Boolean {
    val lens = lensNode ?: return false`,
      ],
      [
        `    lens.setRenderEffect(effect)
    canvas.drawRenderNode(lens)`,
        `    lens.setRenderEffect(effect)
    lens.alpha = alpha
    canvas.drawRenderNode(lens)`,
      ],
    ],
  ],
])

function planPatch([path, edits]) {
  const file = new URL(`../node_modules/${path}`, import.meta.url)
  const original = readFileSync(file, 'utf8')
  const normalized = original.replaceAll('\r\n', '\n')
  // Upgrade the bridge in installations already patched by v1.9.1.
  let content = path === glassModule ? normalized.replace(previousThemeSnapshotBridge, themeSnapshotBridge) : normalized
  const finalEdits = finalGlassEdits.get(path)
  if (finalEdits?.every(([, after]) => content.includes(after))) {
    content = applyEdits(
      path,
      content,
      finalEdits.map(([before, after]) => [after, before]),
    )
  }
  if (path === glassTabs && content.includes('  private fun lightSegmentFill(')) {
    // Validate earlier patch anchors against their previous form before reapplying the tint.
    content = applyEdits(
      path,
      content,
      lightSegmentEdits.map(([before, after]) => [after, before]),
    )
  }
  const dockEdits = path === glassTabs ? edits.map(([before, after]) => [before, restoreDockTapMotion(after)]) : edits
  if (path === glassTabs && content.includes('  private fun finishGesture() {')) content = restoreDockTapMotion(content)
  const polish = polishEdits.get(path)
  // Recognize an already-polished module before validating the older anchors it replaces.
  if (!polish || !polish.every(([, after]) => content.includes(after))) {
    content = applyEdits(path, content, dockEdits)
    if (path === glassView) content = applyEdits(path, content, [glassTouchTargetEdit])
  }
  if (polish) content = applyEdits(path, content, polish)
  if (path === glassTabs) content = applyEdits(path, content, lightSegmentEdits)
  if (finalEdits) content = applyEdits(path, content, finalEdits)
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

const baselinePaths = new Set(patches.map(([path]) => path))
const plan = [
  ...patches,
  ...[...polishEdits.keys()].filter((path) => !baselinePaths.has(path)).map((path) => [path, []]),
].map(planPatch)
const extraFiles = [
  ['GlassCameraFrames.kt', new URL(`../node_modules/${camera}/analyzers/GlassCameraFrames.kt`, import.meta.url)],
  ['ThemeRevealOverlay.kt', new URL(`../node_modules/${glass}/ThemeRevealOverlay.kt`, import.meta.url)],
  ['GlassTabBackdrop.kt', new URL(`../node_modules/${glass}/GlassTabBackdrop.kt`, import.meta.url)],
  ['GlassProximity.kt', new URL(`../node_modules/${glass}/GlassProximity.kt`, import.meta.url)],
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
