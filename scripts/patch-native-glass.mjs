import { readFileSync, writeFileSync } from 'node:fs'

const glass = 'expo-android-glass-view/android/src/main/java/expo/modules/androidglassview'
const camera = 'expo-camera/android/src/main/java/expo/modules/camera'
const cameraFrameTag = '0x76CA0001'
const cameraViewId = 'scanner-glass-camera'

const patches = [
  [
    `${glass}/AndroidGlassTabs.kt`,
    [
      ['import kotlin.math.roundToInt\n', 'import kotlin.math.roundToInt\nimport kotlin.math.tanh\n'],
      [
        '  private val onTabSelected by EventDispatcher<Map<String, Any?>>()',
        `  private val onTabSelected by EventDispatcher<Map<String, Any?>>()
  protected override val handlesOwnPress: Boolean get() = true`,
      ],
      [
        `  /** Release the droplet once it is close to its target (DampedDragAnimation.release). */`,
        `  private val barOffsetX = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.05f)
  private val barOffsetY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.05f)
  private val barStretchX = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)
  private val barStretchY = Spring(dampingRatio = 0.48f, stiffness = 320f, threshold = 0.0005f)

  /** Release the droplet once it is close to its target (DampedDragAnimation.release). */`,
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
      val opacity = if (theme == GlassTheme.LIGHT) 0.06f * (1f - p) + 0.02f * p else 0.10f * (1f - p) + 0.03f * p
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
        `  private fun release() {
    releasePending = true
    loop.start()
  }`,
        `  private fun release() {
    releasePending = true
    barOffsetX.target = 0f
    barOffsetY.target = 0f
    barStretchX.target = 0f
    barStretchY.target = 0f
    loop.start()
  }`,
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
        `    return releasePending ||
      !(value.isAtRest && velocity.isAtRest && pressProgress.isAtRest &&
        scaleXSpring.isAtRest && scaleYSpring.isAtRest && barOffsetX.isAtRest &&
        barOffsetY.isAtRest && barStretchX.isAtRest && barStretchY.isAtRest)`,
      ],
      [
        `  private var startValue = 0f

  private val claim`,
        `  private var startValue = 0f
  private var startLocalX = 0f
  private var lastHoveredIndex = -1

  private val claim`,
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
        `        startX = event.rawX
        startY = event.rawY
        startLocalX = event.x
        startValue = value.value
        val half = tabWidth / 2f
        val onDroplet = abs(event.x - dropletCenterX()) <= half && event.y in padding..(height - padding)
        gesture = if (onDroplet) Gesture.Droplet else Gesture.Undecided
        lastHoveredIndex = (if (onDroplet) startValue else valueAt(startLocalX)).roundToInt()
        press()
        dragBar(0f, 0f, valueAt(startLocalX))
        vibrateTactile(16L, 210)
      }
      MotionEvent.ACTION_MOVE -> {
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
        } else if (gesture == Gesture.Undecided) {
          dragBar(dx, dy, rawValueAt(startLocalX + dx))
          loop.start()
        }
      }
      MotionEvent.ACTION_UP -> {
        when (gesture) {
          Gesture.Droplet, Gesture.Scrub -> select(value.target.roundToInt())
          Gesture.Undecided -> select(valueAt(startLocalX + event.rawX - startX).roundToInt())
          else -> Unit
        }
        gesture = Gesture.None
        lastHoveredIndex = -1
        release()
      }
      MotionEvent.ACTION_CANCEL -> {
        val wasMoving = gesture == Gesture.Droplet || gesture == Gesture.Scrub
        gesture = Gesture.None
        lastHoveredIndex = -1
        if (wasMoving) moveToValue(currentIndex.toFloat())
        release()
      }`,
      ],
      [
        '  private fun select(index: Int) {\n    val target',
        '  private fun select(index: Int) {\n    vibrateTactile(26L, 255)\n    val target',
      ],
      ['  private val clipPath = Path()', '  private val clipPath = Path()\n  private val barClipPath = Path()'],
      ['(stretch * 0.75f).coerceIn(-0.2f, 0.2f)', '(stretch * 0.6f).coerceIn(-0.16f, 0.16f)'],
      [
        `        { c ->
          drawProcessedBackdrop(c)
          drawAccentCopy(c, cx, cy, progress)
        }`,
        `        { c ->
          sourceBackdrop.draw(c)
          val barSave = c.save()
          barClipPath.reset()
          val barRadius = height / 2f
          barClipPath.addRoundRect(0f, 0f, width.toFloat(), height.toFloat(), barRadius, barRadius, Path.Direction.CW)
          c.clipPath(barClipPath)
          drawProcessedBackdrop(c)
          c.restoreToCount(barSave)
          drawAccentCopy(c, cx, cy, progress)
        }`,
      ],
      [
        `  override fun onDetachedFromWindow() {
    loop.stop()
    super.onDetachedFromWindow()
  }`,
        `  override fun onDetachedFromWindow() {
    loop.stop()
    gesture = Gesture.None
    lastHoveredIndex = -1
    trackVelocity = false
    releasePending = false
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
    super.onDetachedFromWindow()
  }`,
      ],
    ],
  ],
  [
    `${glass}/AndroidGlassView.kt`,
    [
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
        `    // iOS draws a soft shadow under floating glass capsules (regular and clear).
    elevation = if (labEffect == null) (if (glassEffectStyle == GlassEffectStyle.REGULAR) 6f else 4f) * density else 0f
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val shadow = if (glassEffectStyle == GlassEffectStyle.REGULAR) 0x33000000 else 0x22000000
      outlineAmbientShadowColor = shadow
      outlineSpotShadowColor = shadow
    }`,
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
      if (isAttachedToWindow) {
        value?.let { GlassSources.register(it, this) }
        startLiveRefresh()
      }
    }

  private var liveRefreshRunning = false
  private var cameraFrameRecorded = false
  private val cameraPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val cameraDst = RectF()

  private fun cameraFrame(): Bitmap? {
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val frame = child.getTag(${cameraFrameTag}) as? Bitmap ?: continue
      if (child.visibility == VISIBLE && !frame.isRecycled) return frame
    }
    return null
  }

  internal val hasCameraFrame: Boolean
    get() = cameraFrameRecorded && captureNode?.hasDisplayList() == true && cameraFrame() != null

  private val liveFrame = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!liveRefreshRunning) return
      val name = sourceName ?: return
      invalidate()
      if (liveRefreshRunning && sourceName == name) Choreographer.getInstance().postFrameCallback(this)
    }
  }

  private val scrollListener = ViewTreeObserver.OnScrollChangedListener {
    sourceName?.let { GlassSources.sourceRedrawn(it) }
  }

  init {
    setWillNotDraw(false)
  }

  private fun startLiveRefresh() {
    val name = sourceName ?: return
    if (liveRefreshRunning || !name.startsWith("live")) return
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
    startLiveRefresh()
    postDelayed({ if (isAttachedToWindow) invalidate() }, 220L)
  }

  override fun onDetachedFromWindow() {
    stopLiveRefresh()
    viewTreeObserver.removeOnScrollChangedListener(scrollListener)
    if (sourceName == "camera") {
      cameraFrameRecorded = false
      captureNode?.discardDisplayList()
    }
    sourceName?.let { GlassSources.unregister(it, this) }`,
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
    try {
      if (sourceName == "camera") {
        cameraFrame()?.let { frame ->
          cameraDst.set(0f, 0f, width.toFloat(), height.toFloat())
          recording.drawBitmap(frame, null, cameraDst, cameraPaint)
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
    } finally {`,
      ],
      [
        '      val found = GlassSources.find(name) ?: return null\n',
        `      val found = GlassSources.find(name) ?: return null
      if (name == "camera" && (!found.hasCameraFrame || view.windowToken != found.windowToken)) return null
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
        'import kotlinx.coroutines.asExecutor\nimport kotlinx.coroutines.cancel\n',
      ],
      [
        '        imageAnalysisUseCase?.targetRotation = rotation',
        '        if (!useGlassCamera) imageAnalysisUseCase?.targetRotation = rotation',
      ],
      [
        '  private var previewView = PreviewView(context).apply {\n    elevation = 0f\n  }',
        `  private val wantsGlassCamera: Boolean
    get() = tag == "${cameraViewId}" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
  private var useGlassCamera = false
  private val glassHandler = Handler(Looper.getMainLooper())
  @Volatile private var glassFrameSize: Size? = null
  private var glassFrameGeneration = 0
  private var lastAnalysisFrameMs: Long? = null
  private var lastPublishedFrameMs = 0L
  private val previewFallback = Runnable { refreshGlassPreviewFallback() }

  private var previewView = PreviewView(context).apply {
    elevation = 0f
  }

  private fun publishGlassFrame(frame: Bitmap?) {
    lastPublishedFrameMs = if (frame != null) SystemClock.uptimeMillis() else 0L
    setTag(${cameraFrameTag}, frame)
    (parent as? View)?.invalidate()
  }

  private fun startGlassCameraFrames() {
    glassHandler.removeCallbacks(previewFallback)
    if (!useGlassCamera || !isAttachedToWindow) return
    lastAnalysisFrameMs = null
    glassHandler.postDelayed(previewFallback, 600L)
  }

  private fun refreshGlassPreviewFallback() {
    if (!useGlassCamera || !isAttachedToWindow) return
    val now = SystemClock.uptimeMillis()
    val lastAnalysis = lastAnalysisFrameMs
    if (lastAnalysis == null || now - lastAnalysis >= 600L) {
      val frame = if (previewView.previewStreamState.value == PreviewView.StreamState.STREAMING) {
        try { snapshotGlassPreview() } catch (_: RuntimeException) { null }
      } else null
      if (frame != null) {
        publishGlassFrame(frame)
      } else if (getTag(${cameraFrameTag}) != null && now - lastPublishedFrameMs >= 850L) {
        publishGlassFrame(null)
      }
    }
    glassHandler.postDelayed(previewFallback, 125L)
  }

  private fun snapshotGlassPreview(): Bitmap? {
    val size = glassFrameSize ?: return null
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
        '  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {\n',
        `  override fun setTag(tag: Any?) {
    val previous = this.tag
    super.setTag(tag)
    if (previous != tag && (tag == "${cameraViewId}" || previous == "${cameraViewId}")) {
      shouldCreateCamera = true
    }
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
`,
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
        '      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)\n      .build()',
        `      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .apply {
        if (useGlassCamera) {
          setTargetRotation(this@ExpoCameraView.display?.rotation ?: Surface.ROTATION_0)
          setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
        }
      }
      .build()`,
      ],
      [
        `            barcodeAnalyzer = BarcodeAnalyzer(barcodeFormats) {
              onBarcodeScanned(it)
            }.also {
              analyzer.setAnalyzer(ContextCompat.getMainExecutor(context), it)
            }`,
        `            val generation = glassFrameGeneration
            barcodeAnalyzer = BarcodeAnalyzer(barcodeFormats) {
              if (!useGlassCamera || (glassFrameGeneration == generation && isAttachedToWindow)) onBarcodeScanned(it)
            }.also { barcode ->
              if (useGlassCamera) {
                barcode.glassFrames = GlassCameraFrames(
                  viewport = { glassFrameSize },
                  publish = { frame ->
                    glassHandler.post {
                      if (glassFrameGeneration == generation && isAttachedToWindow) {
                        lastAnalysisFrameMs = SystemClock.uptimeMillis()
                        publishGlassFrame(frame)
                      }
                    }
                  }
                )
              }
              val executor = if (useGlassCamera) Dispatchers.Default.asExecutor() else ContextCompat.getMainExecutor(context)
              analyzer.setAnalyzer(executor, barcode)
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
        '  override fun analyze(imageProxy: ImageProxy) {\n',
        `  internal var glassFrames: GlassCameraFrames? = null

  override fun analyze(imageProxy: ImageProxy) {
    glassFrames?.offer(imageProxy)
`,
      ],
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
  let content = original.replaceAll('\r\n', '\n')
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
  return { path, file, changed, content: original.includes('\r\n') ? content.replaceAll('\n', '\r\n') : content }
}

const plan = patches.map(planPatch)
const frameHelper = new URL(`../node_modules/${camera}/analyzers/GlassCameraFrames.kt`, import.meta.url)
const frameContent = readFileSync(new URL('./GlassCameraFrames.kt', import.meta.url), 'utf8')
let installedHelper
try {
  installedHelper = readFileSync(frameHelper, 'utf8')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
for (const { path, file, changed, content } of plan) {
  if (changed) writeFileSync(file, content)
  console.log(`[native-glass] ${changed ? 'patched' : 'already patched'} ${path.split('/').at(-1)}`)
}
if (installedHelper !== frameContent) writeFileSync(frameHelper, frameContent)
console.log(`[native-glass] ${installedHelper === frameContent ? 'already patched' : 'installed'} GlassCameraFrames.kt`)
