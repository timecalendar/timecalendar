package expo.modules.calendarfocusobserver

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CalendarFocusObserverModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CalendarFocusObserver")

    View(CalendarFocusObserverView::class) {
      Events("onAccessibilityFocused")
      Prop("identity") { view: CalendarFocusObserverView, identity: String ->
        view.identity = identity
      }
      Prop("dateKey") { view: CalendarFocusObserverView, dateKey: String ->
        view.dateKey = dateKey
      }
      Prop("pageKey") { view: CalendarFocusObserverView, pageKey: String ->
        view.pageKey = pageKey
      }
      GroupView<CalendarFocusObserverView> {
        // Fabric recycles and re-parents views, so a child may arrive while a
        // stale one is still attached, or at a non-zero index. Never throw on
        // the mounting path: insert where asked (clamped), and let Yoga own
        // the frame — the view only observes focus on its one event target.
        AddChildView<android.view.View> { parent, child, index ->
          // A view still attached elsewhere makes addView throw
          // IllegalStateException: detach it from its old parent first.
          if (child.parent != null) {
            (child.parent as? android.view.ViewGroup)?.removeView(child)
          }
          parent.addView(child, index.coerceIn(0, parent.childCount))
        }
        GetChildCount { view -> view.childCount }
        GetChildViewAt<android.view.View> { view, index -> view.getChildAt(index) }
        RemoveChildViewAt { view, index ->
          // An out-of-range index (a stale reconcile) must not crash the app.
          if (index in 0 until view.childCount) {
            view.removeViewAt(index)
          }
        }
      }
    }
  }
}
