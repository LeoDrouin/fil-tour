package expo.modules.filkeyboard

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/** What the app hands the keyboard, kept in the app's private preferences. */
object KeyboardConfig {
  private const val PREFS = "fil_keyboard"
  private const val KEY = "config"

  fun save(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
  }

  /** Disconnected: the key, the server and the user's style go; only the texts stay (the app's language, not the phone's). */
  fun clear(context: Context) {
    val strings = read(context)?.optJSONObject("strings")
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    if (strings != null) prefs.putString(KEY, JSONObject().put("strings", strings).toString()) else prefs.remove(KEY)
    prefs.apply()
  }

  fun read(context: Context): JSONObject? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
    return try { JSONObject(raw) } catch (e: Exception) { null }
  }
}

data class Suggestion(val style: String, val text: String)

sealed class ReplyResult {
  data class Ok(val replies: List<Suggestion>) : ReplyResult()
  data class Failed(val code: String) : ReplyResult()
}

/** Asks Fil's server for replies to one message, with the keyboard's key. Blocking: call off the main thread. */
object FilApi {
  fun replies(config: JSONObject, message: String): ReplyResult {
    val apiUrl = config.optString("apiUrl").trimEnd('/')
    val template = config.optJSONObject("template") ?: return ReplyResult.Failed("not_configured")
    val body = JSONObject(template.toString())
    val turn = JSONObject().put("from", "them").put("text", message.take(4000))
    body.put("transcript", JSONArray().put(turn))
    return try {
      val conn = URL("$apiUrl/api/ai").openConnection() as HttpURLConnection
      conn.requestMethod = "POST"
      conn.connectTimeout = 15000
      conn.readTimeout = 50000
      conn.doOutput = true
      conn.setRequestProperty("Content-Type", "application/json")
      conn.setRequestProperty("Accept", "application/json")
      conn.setRequestProperty("X-Fil-Keyboard", config.optString("key", ""))
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body.toString()) }
      val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
      val text = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() } } ?: ""
      conn.disconnect()
      val json = try { JSONObject(text) } catch (e: Exception) { return ReplyResult.Failed("upstream") }
      if (!json.optBoolean("ok")) {
        return ReplyResult.Failed(json.optJSONObject("error")?.optString("code", "upstream") ?: "upstream")
      }
      val list = json.optJSONObject("data")?.optJSONArray("replies") ?: return ReplyResult.Failed("invalid_response")
      val out = mutableListOf<Suggestion>()
      for (i in 0 until list.length()) {
        val r = list.optJSONObject(i) ?: continue
        val t = r.optString("text").trim()
        if (t.isNotEmpty()) out.add(Suggestion(r.optString("style"), t))
      }
      if (out.isEmpty()) ReplyResult.Failed("invalid_response") else ReplyResult.Ok(out.take(3))
    } catch (e: Exception) {
      ReplyResult.Failed("offline")
    }
  }
}
