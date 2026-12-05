package expo.modules.filkeyboard

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject

/**
 * The Fil keyboard on Android. Copy the message you received, switch to Fil,
 * tap "Reply to the copied message": three replies come back, a tap types one.
 * A few keys (space, delete, enter) and the switch back to the usual keyboard.
 * Nothing is read but the copied text, and only when the button is pressed.
 */
class FilKeyboardService : InputMethodService() {
  private val main = Handler(Looper.getMainLooper())
  private var generation = 0
  private lateinit var status: TextView
  private lateinit var list: LinearLayout
  private lateinit var paste: TextView

  private val bg = Color.parseColor("#0B0A0F")
  private val surface = Color.parseColor("#1A1722")
  private val primary = Color.parseColor("#B794FF")
  private val textColor = Color.parseColor("#F4F1F8")
  private val muted = Color.parseColor("#A59FB0")

  private fun dp(v: Int): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  private fun config(): JSONObject? = KeyboardConfig.read(this)

  /** A text from the app (in its language), or the built-in one. */
  private fun s(key: String): String {
    val fromApp = config()?.optJSONObject("strings")?.optString(key, "") ?: ""
    if (fromApp.isNotEmpty()) return fromApp
    val fr = java.util.Locale.getDefault().language == "fr"
    return when (key) {
      "paste" -> if (fr) "Répondre au message copié" else "Reply to the copied message"
      "hint" -> if (fr) "Copie le message reçu, puis touche le bouton." else "Copy the message you got, then tap the button."
      "empty" -> if (fr) "Rien de copié : copie d’abord le message reçu." else "Nothing copied: copy the message you got first."
      "loading" -> if (fr) "Fil réfléchit…" else "Fil is thinking…"
      "pick" -> if (fr) "Touche une réponse pour l’écrire" else "Tap a reply to type it"
      "notConnected" -> if (fr) "Ouvre Fil > Clavier Fil pour le connecter." else "Open Fil > Fil keyboard to connect it."
      "offline" -> if (fr) "Pas de connexion. Réessaie." else "No connection. Try again."
      "auth_required" -> if (fr) "Ouvre Fil > Clavier Fil pour le reconnecter." else "Open Fil > Fil keyboard to reconnect it."
      "trial_over" -> if (fr) "Essai gratuit terminé : ouvre Fil pour continuer." else "Free trial over: open Fil to go on."
      "quota_exceeded" -> if (fr) "Demandes du jour épuisées : elles reviennent demain." else "Today’s requests are used up: back tomorrow."
      "keySwitch" -> if (fr) "Changer de clavier" else "Switch keyboard"
      "keySpace" -> if (fr) "Espace" else "Space"
      "keyDelete" -> if (fr) "Effacer" else "Delete"
      "keyEnter" -> if (fr) "Retour à la ligne" else "Return"
      else -> if (fr) "Fil n’a pas pu répondre. Réessaie." else "Fil couldn’t answer. Try again."
    }
  }

  private fun rounded(color: Int, radius: Int): GradientDrawable = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radius).toFloat()
  }

  private fun key(label: String, desc: String, weight: Float, onTap: () -> Unit): TextView = TextView(this).apply {
    text = label
    contentDescription = desc
    gravity = Gravity.CENTER
    setTextColor(textColor)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
    background = rounded(surface, 8)
    isClickable = true
    setOnClickListener { onTap() }
    layoutParams = LinearLayout.LayoutParams(0, dp(46), weight).apply { setMargins(dp(3), 0, dp(3), 0) }
  }

  override fun onCreateInputView(): View {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(bg)
      setPadding(dp(8), dp(8), dp(8), dp(8))
    }

    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    header.addView(TextView(this).apply {
      text = "Fil"
      setTextColor(primary)
      setTypeface(typeface, Typeface.BOLD)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      setPadding(dp(4), 0, dp(10), 0)
    })
    status = TextView(this).apply {
      setTextColor(muted)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
    }
    header.addView(status)
    root.addView(header)

    paste = TextView(this).apply {
      gravity = Gravity.CENTER
      setTextColor(bg)
      setTypeface(typeface, Typeface.BOLD)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      background = rounded(primary, 22)
      setPadding(dp(12), dp(12), dp(12), dp(12))
      isClickable = true
      setOnClickListener { askFil() }
      layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, dp(8), 0, dp(8)) }
    }
    root.addView(paste)

    list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    val scroll = ScrollView(this).apply {
      addView(list)
      // A quarter of the screen at most: in landscape the keys stay on screen
      // (the view is made again when the phone turns).
      layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, minOf(dp(170), resources.displayMetrics.heightPixels / 4))
    }
    root.addView(scroll)

    val keys = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, dp(8), 0, 0) }
    }
    // What a screen reader says for each key (its label is only a symbol).
    keys.addView(key("🌐", s("keySwitch"), 1f) { switchBack() })
    keys.addView(key("␣", s("keySpace"), 3f) { currentInputConnection?.commitText(" ", 1) })
    keys.addView(key("⌫", s("keyDelete"), 1f) { sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL) })
    keys.addView(key("⏎", s("keyEnter"), 1f) { enter() })
    root.addView(keys)
    // Android 15+ draws keyboards behind the navigation bar (with its own back and
    // switch buttons): the keys stay above it.
    root.setOnApplyWindowInsetsListener { v, insets ->
      val nav = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) maxOf(
        insets.getInsets(WindowInsets.Type.navigationBars()).bottom,
        insets.getInsets(WindowInsets.Type.tappableElement()).bottom,
      ) else @Suppress("DEPRECATION") insets.systemWindowInsetBottom
      v.setPadding(dp(8), dp(8), dp(8), if (nav > 0) nav + dp(14) else dp(8))
      insets
    }
    return root
  }

  // Fil is a panel of replies, not letters: still wanted with a physical keyboard
  // plugged in (Android hides keyboards then, and refuses to show them when a
  // field is tapped), and never full screen in landscape (an edit box would hide
  // the conversation the replies are for).
  override fun onEvaluateInputViewShown(): Boolean {
    super.onEvaluateInputViewShown()
    return true
  }

  override fun onShowInputRequested(flags: Int, configChange: Boolean): Boolean = true

  override fun onEvaluateFullscreenMode(): Boolean = false

  override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
    super.onStartInputView(info, restarting)
    paste.text = s("paste")
    if (!restarting) {
      list.removeAllViews()
      status.text = if (config()?.optString("apiUrl").isNullOrEmpty()) s("notConnected") else s("hint")
    }
  }

  private fun switchBack() {
    val switched = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) switchToNextInputMethod(false) else false
    if (!switched) (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showInputMethodPicker()
  }

  private fun enter() {
    val ic = currentInputConnection ?: return
    val action = (currentInputEditorInfo?.imeOptions ?: 0) and EditorInfo.IME_MASK_ACTION
    val noEnterAction = ((currentInputEditorInfo?.imeOptions ?: 0) and EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0
    if (!noEnterAction && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) ic.performEditorAction(action)
    else ic.commitText("\n", 1)
  }

  private fun copiedText(): String {
    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    return try { cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()?.trim() ?: "" } catch (e: Exception) { "" }
  }

  private fun askFil() {
    val cfg = config()
    if (cfg == null || cfg.optString("apiUrl").isEmpty()) {
      status.text = s("notConnected")
      return
    }
    val message = copiedText()
    if (message.isEmpty()) {
      status.text = s("empty")
      return
    }
    val gen = ++generation
    list.removeAllViews()
    status.text = s("loading")
    Thread {
      val result = FilApi.replies(cfg, message)
      main.post {
        if (gen != generation) return@post
        when (result) {
          is ReplyResult.Ok -> {
            status.text = s("pick")
            result.replies.forEachIndexed { i, r -> list.addView(suggestionView(i, r)) }
          }
          is ReplyResult.Failed -> status.text = s(result.code)
        }
      }
    }.start()
  }

  private fun suggestionView(index: Int, r: Suggestion): TextView = TextView(this).apply {
    text = r.text
    setTextColor(textColor)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
    background = rounded(surface, 12)
    setPadding(dp(12), dp(10), dp(12), dp(10))
    isClickable = true
    setOnClickListener {
      currentInputConnection?.commitText(r.text, 1)
    }
    layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 0, 0, dp(6)) }
  }
}
