# Listing translation

A listing written in another language is shown translated into the app's language (Ukrainian or English), with a button to see the original (`src/features/listing-translation`, local module `modules/on-device-translation`).

## Where

- **Listing screen** (`src/app/listing/[id].tsx`): the title, "About" and "Looking for". Under the title: "Translated on your phone" and **Показати оригінал / Show original**, which switches to **Показати переклад / Show translation**.
- Not on the search cards and not in the editor: her own listing is never translated.

## When

1. The language is detected on all non-empty texts together (one listing, one language).
2. Nothing happens when the detected language is the app's language (base tag, so `en-GB` counts as `en`) or the confidence is below `MIN_CONFIDENCE` (0.9, `domain.ts`).
3. Language models on the phone: the texts are translated at once and the original shows until then.
4. Models not downloaded yet: a **Перекласти / Translate** button. Tapping it lets iOS show its own download prompt; after she agrees, the texts are translated. If she declines, the button stays and the original stays on screen.
5. Translations are cached in memory for the session per listing, field and target language. An entry counts only while the original text is unchanged.

The screen is never blocked: the original is shown first and is replaced when a translation arrives. Any failure shows the original without a button.

## Privacy

Detection and translation run **on the device only**: no server of ours, no third-party API. The listing text never leaves the phone. Apple downloads the language models through the system (the same models as the Translate app). Apple states that it may collect usage metrics such as the app's bundle id and the language pair, never the text.

## Platforms

| Platform | Support |
|---|---|
| iOS 26+ | Detection with `NLLanguageRecognizer`; installed pairs translate with `TranslationSession(installedSource:target:)`, no UI needed. Downloads go through SwiftUI `.translationTask` (system prompt). |
| iOS 18–25 | Same, but every translation runs through `.translationTask`: the module attaches an invisible 1x1 SwiftUI view to the top view controller and removes it when done. |
| iOS below 18 | Not available: original only, no button. |
| Android | Not available yet: original only, no button. Google ML Kit could do it on the device, but its models come from Google and its SDK sends usage data, which needs a separate privacy review. |
| Web, Expo Go, Jest | The native module is missing: original only, no button. |

The module (`modules/on-device-translation/index.ts`) exposes `isTranslationSupported`, `detectLanguage`, `pairAvailability` (`installed`, `downloadable`, `unsupported`) and `translateTexts(texts, source, target, allowDownload)`. The feature reaches it only through the `Translator` port (`ports.ts`), so tests use a fake.

The Swift code needs a development or EAS build to run; it is not compiled by the unit tests.
