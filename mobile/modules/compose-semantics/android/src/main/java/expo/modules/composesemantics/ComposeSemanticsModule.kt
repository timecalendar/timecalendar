package expo.modules.composesemantics

import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import com.facebook.react.bridge.Dynamic
import com.facebook.react.bridge.ReadableType
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ui.ModifierRegistry

private const val MODIFIER_TYPE = "timecalendarSemantics"

// Absent, null and non-string values all read as "not set" so a malformed config can
// never throw inside composition.
private fun Dynamic?.stringOrNull(): String? =
  if (this == null || isNull || type != ReadableType.String) null else asString()

private fun Dynamic?.isTrue(): Boolean =
  this != null && !isNull && type == ReadableType.Boolean && asBoolean()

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
    }

    OnDestroy {
      ModifierRegistry.unregister(MODIFIER_TYPE)
    }
  }
}
