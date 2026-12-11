package expo.modules.layoutmetrics

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.View
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class FoldPostureView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private data class HingeSnapshot(val x: Double, val width: Double)

  private val onHingeChange by EventDispatcher<Map<String, Any>>()

  private var scope: CoroutineScope? = null
  private var latestLayoutInfo: WindowLayoutInfo? = null
  private var hasEmitted = false
  private var lastHinge: HingeSnapshot? = null

  init {
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    isClickable = false
    isFocusable = false
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val activity = resolveActivity() ?: return

    scope?.cancel()
    val collectScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    scope = collectScope

    collectScope.launch {
      WindowInfoTracker.getOrCreate(activity)
        .windowLayoutInfo(activity)
        .collect { layoutInfo ->
          latestLayoutInfo = layoutInfo
          publishHinge(layoutInfo)
        }
    }
  }

  override fun onDetachedFromWindow() {
    scope?.cancel()
    scope = null
    latestLayoutInfo = null
    hasEmitted = false
    lastHinge = null
    super.onDetachedFromWindow()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    latestLayoutInfo?.let { publishHinge(it) }
  }

  private fun publishHinge(layoutInfo: WindowLayoutInfo) {
    val verticalFeature = layoutInfo.displayFeatures
      .filterIsInstance<FoldingFeature>()
      .firstOrNull { feature ->
        feature.orientation == FoldingFeature.Orientation.VERTICAL &&
          (
            feature.isSeparating ||
              feature.state == FoldingFeature.State.HALF_OPENED ||
              feature.bounds.width() >= 0
            )
      }

    if (verticalFeature == null) {
      emitIfChanged(null)
      return
    }

    if (width <= 0) {
      return
    }

    val density = resources.displayMetrics.density
    if (density <= 0f) {
      return
    }

    val viewLocationOnScreen = IntArray(2)
    getLocationOnScreen(viewLocationOnScreen)

    val bounds = verticalFeature.bounds
    val xDp = (bounds.left - viewLocationOnScreen[0]).toDouble() / density.toDouble()
    val widthDp = bounds.width().toDouble() / density.toDouble()
    val viewWidthDp = width.toDouble() / density.toDouble()

    val nextHinge = if (xDp > 0.0 && xDp + widthDp < viewWidthDp) {
      HingeSnapshot(x = xDp, width = widthDp)
    } else {
      null
    }

    emitIfChanged(nextHinge)
  }

  private fun emitIfChanged(nextHinge: HingeSnapshot?) {
    if (hasEmitted && nextHinge == lastHinge) {
      return
    }
    hasEmitted = true
    lastHinge = nextHinge
    if (nextHinge != null) {
      onHingeChange(mapOf("x" to nextHinge.x, "width" to nextHinge.width))
    } else {
      onHingeChange(emptyMap())
    }
  }

  private fun resolveActivity(): Activity? {
    appContext.currentActivity?.let { return it }
    var current: Context? = context
    while (current is ContextWrapper) {
      if (current is Activity) {
        return current
      }
      current = current.baseContext
    }
    return null
  }
}
