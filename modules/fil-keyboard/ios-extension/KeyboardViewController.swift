import UIKit

/// The Fil keyboard on iPhone. Copy the message you received, switch to Fil (globe
/// key), tap "Reply to the copied message": three replies come back, a tap types one.
/// It needs Full Access to read the copied text and reach Fil's server. Nothing is
/// read but the copied text, and only when the button is pressed.
class KeyboardViewController: UIInputViewController {
  private let appGroup = "group.com.fil.app"
  private let configKey = "filKeyboardConfig"

  private let bg = UIColor(red: 0.043, green: 0.039, blue: 0.059, alpha: 1)
  private let surface = UIColor(red: 0.102, green: 0.090, blue: 0.133, alpha: 1)
  private let primary = UIColor(red: 0.718, green: 0.580, blue: 1.0, alpha: 1)
  private let textColor = UIColor(red: 0.957, green: 0.945, blue: 0.973, alpha: 1)
  private let muted = UIColor(red: 0.647, green: 0.624, blue: 0.690, alpha: 1)

  private let status = UILabel()
  private let paste = UIButton(type: .system)
  private let list = UIStackView()
  private var generation = 0
  private var scrollHeight: NSLayoutConstraint?

  private var config: [String: Any]? {
    guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: configKey), let data = raw.data(using: .utf8) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  /// A text from the app (in its language), or the built-in one.
  private func s(_ key: String) -> String {
    if let strings = config?["strings"] as? [String: String], let v = strings[key], !v.isEmpty { return v }
    let fr = (Locale.preferredLanguages.first ?? "en").hasPrefix("fr")
    switch key {
    case "paste": return fr ? "Répondre au message copié" : "Reply to the copied message"
    case "hint": return fr ? "Copie le message reçu, puis touche le bouton." : "Copy the message you got, then tap the button."
    case "empty": return fr ? "Rien de copié : copie d’abord le message reçu." : "Nothing copied: copy the message you got first."
    case "loading": return fr ? "Fil réfléchit…" : "Fil is thinking…"
    case "pick": return fr ? "Touche une réponse pour l’écrire" : "Tap a reply to type it"
    case "notConnected": return fr ? "Ouvre Fil > Clavier Fil pour le connecter." : "Open Fil > Fil keyboard to connect it."
    case "fullAccess": return fr ? "Active « Autoriser l’accès complet » : Réglages > Fil > Claviers." : "Turn on “Allow Full Access”: Settings > Fil > Keyboards."
    case "offline": return fr ? "Pas de connexion. Réessaie." : "No connection. Try again."
    case "auth_required": return fr ? "Ouvre Fil > Clavier Fil pour le reconnecter." : "Open Fil > Fil keyboard to reconnect it."
    case "trial_over": return fr ? "Essai gratuit terminé : ouvre Fil pour continuer." : "Free trial over: open Fil to go on."
    case "quota_exceeded": return fr ? "Demandes du jour épuisées : elles reviennent demain." : "Today’s requests are used up: back tomorrow."
    case "keySwitch": return fr ? "Changer de clavier" : "Switch keyboard"
    case "keySpace": return fr ? "Espace" : "Space"
    case "keyDelete": return fr ? "Effacer" : "Delete"
    case "keyEnter": return fr ? "Retour à la ligne" : "Return"
    default: return fr ? "Fil n’a pas pu répondre. Réessaie." : "Fil couldn’t answer. Try again."
    }
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = bg

    let fil = UILabel()
    fil.text = "Fil"
    fil.font = .boldSystemFont(ofSize: 16)
    fil.textColor = primary
    status.font = .systemFont(ofSize: 13)
    status.textColor = muted
    status.numberOfLines = 2
    let header = UIStackView(arrangedSubviews: [fil, status])
    header.spacing = 10
    header.alignment = .center
    fil.setContentHuggingPriority(.required, for: .horizontal)

    paste.backgroundColor = primary
    paste.setTitleColor(bg, for: .normal)
    paste.titleLabel?.font = .boldSystemFont(ofSize: 15)
    paste.layer.cornerRadius = 22
    paste.accessibilityIdentifier = "fil-kb-paste"
    paste.heightAnchor.constraint(equalToConstant: 44).isActive = true
    paste.addTarget(self, action: #selector(askFil), for: .touchUpInside)

    list.axis = .vertical
    list.spacing = 6
    let scroll = UIScrollView()
    scroll.translatesAutoresizingMaskIntoConstraints = false
    list.translatesAutoresizingMaskIntoConstraints = false
    scroll.addSubview(list)
    NSLayoutConstraint.activate([
      list.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor),
      list.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor),
      list.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor),
      list.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor),
    ])
    let height = scroll.heightAnchor.constraint(equalToConstant: listHeight())
    height.isActive = true
    scrollHeight = height

    var keys: [UIView] = []
    if needsInputModeSwitchKey {
      let globe = makeKey("🌐", id: "fil-kb-switch")
      globe.accessibilityLabel = s("keySwitch")
      globe.addTarget(self, action: #selector(handleInputModeList(from:with:)), for: .allTouchEvents)
      keys.append(globe)
    }
    let space = makeKey("espace", id: "fil-kb-space")
    space.setTitle(" ", for: .normal)
    space.accessibilityLabel = s("keySpace")
    space.addTarget(self, action: #selector(typeSpace), for: .touchUpInside)
    let delete = makeKey("⌫", id: "fil-kb-delete")
    delete.accessibilityLabel = s("keyDelete")
    delete.addTarget(self, action: #selector(deleteBack), for: .touchUpInside)
    let enter = makeKey("⏎", id: "fil-kb-enter")
    enter.accessibilityLabel = s("keyEnter")
    enter.addTarget(self, action: #selector(typeEnter), for: .touchUpInside)
    keys.append(contentsOf: [space, delete, enter])
    let row = UIStackView(arrangedSubviews: keys)
    row.spacing = 6
    row.distribution = .fill
    space.widthAnchor.constraint(greaterThanOrEqualToConstant: 140).isActive = true
    row.heightAnchor.constraint(equalToConstant: 44).isActive = true

    let stack = UIStackView(arrangedSubviews: [header, paste, scroll, row])
    stack.axis = .vertical
    stack.spacing = 8
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 8),
      stack.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -8),
      stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
      stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
    ])
  }

  /// Shorter when the phone is turned (an iPhone in landscape is "compact" in
  /// height): the keys stay on screen.
  private func listHeight() -> CGFloat {
    traitCollection.verticalSizeClass == .compact ? 64 : 160
  }

  override func traitCollectionDidChange(_ previous: UITraitCollection?) {
    super.traitCollectionDidChange(previous)
    scrollHeight?.constant = listHeight()
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    paste.setTitle(s("paste"), for: .normal)
    clearList()
    if !hasFullAccess { status.text = s("fullAccess") }
    else if config?["apiUrl"] as? String == nil { status.text = s("notConnected") }
    else { status.text = s("hint") }
  }

  private func makeKey(_ title: String, id: String) -> UIButton {
    let b = UIButton(type: .system)
    b.setTitle(title, for: .normal)
    b.setTitleColor(textColor, for: .normal)
    b.titleLabel?.font = .systemFont(ofSize: 18)
    b.backgroundColor = surface
    b.layer.cornerRadius = 8
    b.accessibilityIdentifier = id
    b.widthAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
    return b
  }

  @objc private func typeSpace() { textDocumentProxy.insertText(" ") }
  @objc private func deleteBack() { textDocumentProxy.deleteBackward() }
  @objc private func typeEnter() { textDocumentProxy.insertText("\n") }

  private func clearList() {
    list.arrangedSubviews.forEach { $0.removeFromSuperview() }
  }

  @objc private func askFil() {
    guard hasFullAccess else { status.text = s("fullAccess"); return }
    guard let cfg = config, let apiUrl = cfg["apiUrl"] as? String, !apiUrl.isEmpty, var body = cfg["template"] as? [String: Any] else {
      status.text = s("notConnected")
      return
    }
    let message = (UIPasteboard.general.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !message.isEmpty else { status.text = s("empty"); return }
    // The server takes 4000 UTF-16 units at most (an emoji counts for two or more).
    var text = String(message.prefix(4000))
    while text.utf16.count > 4000 { text.removeLast() }
    body["transcript"] = [["from": "them", "text": text]]
    generation += 1
    let gen = generation
    clearList()
    status.text = s("loading")

    let base = apiUrl.hasSuffix("/") ? String(apiUrl.dropLast()) : apiUrl
    guard let url = URL(string: base + "/api/ai"), let data = try? JSONSerialization.data(withJSONObject: body) else {
      status.text = s("error")
      return
    }
    var req = URLRequest(url: url, timeoutInterval: 50)
    req.httpMethod = "POST"
    req.httpBody = data
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    req.setValue(cfg["key"] as? String ?? "", forHTTPHeaderField: "X-Fil-Keyboard")
    URLSession.shared.dataTask(with: req) { [weak self] data, _, error in
      DispatchQueue.main.async {
        guard let self = self, gen == self.generation else { return }
        guard error == nil, let data = data, let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
          self.status.text = self.s("offline")
          return
        }
        if (json["ok"] as? Bool) != true {
          let code = (json["error"] as? [String: Any])?["code"] as? String ?? "error"
          self.status.text = self.s(code)
          return
        }
        let replies = ((json["data"] as? [String: Any])?["replies"] as? [[String: Any]] ?? [])
          .compactMap { ($0["text"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) }
          .filter { !$0.isEmpty }
          .prefix(3)
        if replies.isEmpty { self.status.text = self.s("error"); return }
        self.status.text = self.s("pick")
        for (i, text) in replies.enumerated() { self.list.addArrangedSubview(self.suggestion(text, index: i)) }
      }
    }.resume()
  }

  private func suggestion(_ text: String, index: Int) -> UIButton {
    let b = UIButton(type: .system)
    b.setTitle(text, for: .normal)
    b.setTitleColor(textColor, for: .normal)
    b.titleLabel?.font = .systemFont(ofSize: 15)
    b.titleLabel?.numberOfLines = 0
    b.contentHorizontalAlignment = .leading
    b.contentEdgeInsets = UIEdgeInsets(top: 10, left: 12, bottom: 10, right: 12)
    b.backgroundColor = surface
    b.layer.cornerRadius = 12
    b.accessibilityIdentifier = "fil-kb-suggestion-\(index)"
    b.addAction(UIAction { [weak self] _ in self?.textDocumentProxy.insertText(text) }, for: .touchUpInside)
    return b
  }
}
