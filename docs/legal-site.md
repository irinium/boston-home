# Public legal pages (boston-home.com)

The App Store and Google Play need a public Privacy Policy URL (board B36). `npm run build:legal-site` builds static pages from the same data as the in-app screens (`src/features/legal/content`), so the web and the app never drift apart:

| URL | Page |
|---|---|
| https://boston-home.com/privacy | Privacy Policy, English (use this one in App Store Connect and Play Console) |
| https://boston-home.com/uk/privacy | Privacy Policy, Ukrainian |
| https://boston-home.com/terms | Terms of Use, English |
| https://boston-home.com/uk/terms | Terms of Use, Ukrainian |

The renderer is `src/features/legal/site/render.ts` (plain HTML, every text escaped, no scripts, cookies or trackers). The build writes `dist/legal-site` with a `_headers` file (a strict Content Security Policy, no framing). While a document is `draft: true`, its page shows a draft notice and asks search engines not to index it.

**Hosting (Cloudflare Pages, once):** Workers & Pages → Create → Pages → Connect to Git → `irinium/boston-home`; production branch `main`; build command `npm run build:legal-site`; output directory `dist/legal-site`; environment variable `NODE_VERSION` = `24`. Then Custom domains → `boston-home.com`. Every merge to `main` that changes the texts redeploys the pages.
