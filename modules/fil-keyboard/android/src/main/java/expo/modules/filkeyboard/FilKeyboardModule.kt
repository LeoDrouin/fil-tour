package expo.modules.filkeyboard

import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's side of the Fil keyboard: hands it its settings (server, key, the
 * user's style), and says whether it is turned on in the phone's settings.
 */
class FilKeyboardModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("FilKeyboard")

    Function("setConfig") { json: String ->
      KeyboardConfig.save(context, json)
    }

    Function("clearConfig") {
      KeyboardConfig.clear(context)
    }

    /** Turned on in Settings > System > Keyboards (it may not be the one in use). */
    Function("isEnabled") {
      val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      imm.enabledInputMethodList.any { it.packageName == context.packageName }
    }

    /** The keyboard in use right now. */
    Function("isSelected") {
      val current = Settings.Secure.getString(context.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD) ?: ""
      current.startsWith(context.packageName + "/")
    }

    AsyncFunction("openSettings") {
      val intent = Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    /** The phone's keyboard picker, to switch to Fil right away. */
    Function("showPicker") {
      val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      imm.showInputMethodPicker()
    }
  }
}
