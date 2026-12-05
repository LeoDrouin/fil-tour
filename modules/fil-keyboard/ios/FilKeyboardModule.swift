import ExpoModulesCore
import UIKit

/// The app's side of the Fil keyboard: hands it its settings (server, key, the
/// user's style) through the app group both share, and says whether it is on.
public class FilKeyboardModule: Module {
  static let appGroup = "group.com.fil.app"
  static let configKey = "filKeyboardConfig"
  static let extensionId = "com.fil.app.keyboard"

  public func definition() -> ModuleDefinition {
    Name("FilKeyboard")

    Function("setConfig") { (json: String) in
      UserDefaults(suiteName: FilKeyboardModule.appGroup)?.set(json, forKey: FilKeyboardModule.configKey)
    }

    /// Disconnected: the key, the server and the user's style go; only the texts
    /// stay (the app's language, not the phone's).
    Function("clearConfig") {
      let defaults = UserDefaults(suiteName: FilKeyboardModule.appGroup)
      if let raw = defaults?.string(forKey: FilKeyboardModule.configKey),
         let data = raw.data(using: .utf8),
         let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
         let strings = json["strings"],
         let kept = try? JSONSerialization.data(withJSONObject: ["strings": strings]),
         let keptText = String(data: kept, encoding: .utf8) {
        defaults?.set(keptText, forKey: FilKeyboardModule.configKey)
      } else {
        defaults?.removeObject(forKey: FilKeyboardModule.configKey)
      }
    }

    /// Added in Settings > General > Keyboard > Keyboards.
    Function("isEnabled") { () -> Bool in
      let modes = UserDefaults.standard.object(forKey: "AppleKeyboards") as? [String] ?? []
      return modes.contains(FilKeyboardModule.extensionId)
    }

    Function("isSelected") { () -> Bool in
      return false
    }

    /// Fil's page in Settings, where its keyboard and Full Access are turned on.
    AsyncFunction("openSettings") { () in
      DispatchQueue.main.async {
        if let url = URL(string: UIApplication.openSettingsURLString) {
          UIApplication.shared.open(url)
        }
      }
    }

    Function("showPicker") {}
  }
}
