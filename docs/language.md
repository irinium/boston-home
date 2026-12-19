# Language

The app is written in Ukrainian and English (`src/features/language`).

- **Start-up.** Her own choice in the app wins. Otherwise the app takes the first language in the phone's preferred list that it supports, which includes the per-app language set in the phone's settings; otherwise English. It never uses her location.
- **Changing it.** The account screen has a "Мова · Language" card, and a guest picks it from the same chips on the welcome screen, under the logo (B53). The texts switch at once and the choice is kept on the device (the keychain on phones, `localStorage` on the web). Emails and pushes follow, because `useEmailLocale` and `usePushRegistration` save the app's language to the server whenever it changes.
- **Phone settings.** `supportedLocales` of the `expo-localization` plugin in app.json declares the languages, so iOS (Settings → Boston Home → Language) and Android 13+ offer a per-app language. A choice made in the app still wins over it.
- **Adding a language.** Add it to `LANGUAGES` and `LANGUAGE_NAMES` in `src/features/language/domain.ts`, to `supportedLocales` in app.json, and give every `src/i18n/*.ts` file its texts.
