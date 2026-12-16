import ExpoModulesCore
import NaturalLanguage
import SwiftUI
import Translation
import UIKit

// Language detection (NaturalLanguage) and translation (Apple's Translation framework), both on the
// device: the text never leaves the phone. Translation needs iOS 18; below that `isSupported` is false.
public class BostonTranslationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BostonTranslation")

    Constant("isSupported") { () -> Bool in
      if #available(iOS 18.0, *) { return true }
      return false
    }

    // The most likely language of the text (BCP 47, for example "uk" or "zh-Hans") and its
    // probability, or nil when the recognizer has no guess.
    Function("detectLanguage") { (text: String) -> [String: Any]? in
      let recognizer = NLLanguageRecognizer()
      recognizer.processString(text)
      guard let best = recognizer.languageHypotheses(withMaximum: 1).max(by: { $0.value < $1.value }) else {
        return nil
      }
      return ["language": best.key.rawValue, "confidence": best.value]
    }

    // "installed": both language models are on the device; "downloadable": supported, but the
    // models must be downloaded first (the system asks her); "unsupported": no such pair.
    AsyncFunction("availability") { (source: String, target: String) async -> String in
      guard #available(iOS 18.0, *) else { return "unsupported" }
      let status = await LanguageAvailability().status(
        from: Locale.Language(identifier: source),
        to: Locale.Language(identifier: target)
      )
      switch status {
      case .installed: return "installed"
      case .supported: return "downloadable"
      case .unsupported: return "unsupported"
      @unknown default: return "unsupported"
      }
    }

    // Translates the texts in order. With `allowDownload` false the models must already be
    // installed; with true the system shows its own download consent first (only after she asks).
    AsyncFunction("translate") { (texts: [String], source: String, target: String, allowDownload: Bool) async throws -> [String] in
      guard #available(iOS 18.0, *) else { throw TranslationUnavailableException() }
      let from = Locale.Language(identifier: source)
      let to = Locale.Language(identifier: target)
      if !allowDownload, #available(iOS 26.0, *) {
        // iOS 26: a session for installed languages needs no SwiftUI view.
        return try await BostonTranslationModule.translate(texts, with: TranslationSession(installedSource: from, target: to))
      }
      return try await TranslationHost.run(source: from, target: to) { session in
        try await BostonTranslationModule.translate(texts, with: session)
      }
    }
  }

  @available(iOS 18.0, *)
  fileprivate static func translate(_ texts: [String], with session: TranslationSession) async throws -> [String] {
    let requests = texts.enumerated().map { index, text in
      TranslationSession.Request(sourceText: text, clientIdentifier: String(index))
    }
    let responses = try await session.translations(from: requests)
    var result = texts
    for response in responses {
      if let id = response.clientIdentifier, let index = Int(id), result.indices.contains(index) {
        result[index] = response.targetText
      }
    }
    return result
  }
}

internal final class TranslationUnavailableException: Exception {
  override var reason: String { "On-device translation is not available" }
}

/// Before iOS 26, and whenever a language download may be needed, a `TranslationSession` exists
/// only inside SwiftUI's `.translationTask`. This attaches an invisible 1x1 SwiftUI view to the
/// top view controller, runs the work with the session it gets, and removes the view again.
@available(iOS 18.0, *)
@MainActor
private enum TranslationHost {
  static func run<T>(
    source: Locale.Language,
    target: Locale.Language,
    _ work: @escaping (TranslationSession) async throws -> T
  ) async throws -> T {
    guard let parent = topViewController() else { throw TranslationUnavailableException() }
    return try await withCheckedThrowingContinuation { continuation in
      let box = HostBox()
      let view = TranslationTaskView(configuration: .init(source: source, target: target)) { session in
        guard !box.finished else { return }
        box.finished = true
        do {
          continuation.resume(returning: try await work(session))
        } catch {
          continuation.resume(throwing: error)
        }
        await MainActor.run { box.detach() }
      }
      let controller = UIHostingController(rootView: view)
      controller.view.backgroundColor = .clear
      controller.view.isUserInteractionEnabled = false
      controller.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
      parent.addChild(controller)
      parent.view.addSubview(controller.view)
      controller.didMove(toParent: parent)
      box.controller = controller
    }
  }

  private static func topViewController() -> UIViewController? {
    let window = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
    var controller = window?.rootViewController
    while let presented = controller?.presentedViewController {
      controller = presented
    }
    return controller
  }
}

@available(iOS 18.0, *)
private final class HostBox {
  var finished = false
  var controller: UIViewController?

  @MainActor
  func detach() {
    controller?.willMove(toParent: nil)
    controller?.view.removeFromSuperview()
    controller?.removeFromParent()
    controller = nil
  }
}

@available(iOS 18.0, *)
private struct TranslationTaskView: View {
  let configuration: TranslationSession.Configuration
  let action: (TranslationSession) async -> Void

  var body: some View {
    Color.clear
      .frame(width: 1, height: 1)
      .translationTask(configuration) { session in
        await action(session)
      }
  }
}
