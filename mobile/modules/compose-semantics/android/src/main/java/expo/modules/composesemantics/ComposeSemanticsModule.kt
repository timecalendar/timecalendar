package expo.modules.composesemantics

import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import com.facebook.react.bridge.Dynamic
import com.facebook.react.bridge.ReadableType
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ui.ModifierRegistry

private const val MODIFIER_TYPE = "timecalendarSemantics"
private const val OUTER_MARGIN_TYPE = "timecalendarOuterMargin"

// Absent, null and non-string values all read as "not set" so a malformed config can
// never throw inside composition.
private fun Dynamic?.stringOrNull(): String? =
  if (this == null || isNull || type != ReadableType.String) null else asString()

private fun Dynamic?.isTrue(): Boolean =
  this != null && !isNull && type == ReadableType.Boolean && asBoolean()

private fun Dynamic?.dpOrZero(): Dp =
  if (this == null || isNull || type != ReadableType.Number) 0.dp else asDouble().dp

// Leaves room around the content, as padding does, but keeps that room out of its
// bounds. Compose takes a tap on the padding of a dialog for a tap inside the dialog.
private fun Modifier.outerMargin(horizontal: Dp, vertical: Dp): Modifier =
  layout { measurable, constraints ->
    val placeable = measurable.measure(
      constraints.offset(-2 * horizontal.roundToPx(), -2 * vertical.roundToPx())
    )
    layout(placeable.width, placeable.height) { placeable.placeRelative(0, 0) }
  }

class ComposeSemanticsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ComposeSemantics")

    OnCreate {
      ModifierRegistry.register(MODIFIER_TYPE) { config, _, _, _ ->
        val description = config["contentDescription"].stringOrNull()
        val isButton = config["role"].stringOrNull() == "button"
        val isHeading = config["heading"].isTrue()
        Modifier.clearAndSetSemantics {
          description?.let { contentDescription = it }
          if (isButton) role = Role.Button
          if (isHeading) heading()
        }
      }
      ModifierRegistry.register(OUTER_MARGIN_TYPE) { config, _, _, _ ->
        Modifier.outerMargin(config["horizontal"].dpOrZero(), config["vertical"].dpOrZero())
      }
    }

    OnDestroy {
      ModifierRegistry.unregister(MODIFIER_TYPE)
      ModifierRegistry.unregister(OUTER_MARGIN_TYPE)
    }
  }
}
