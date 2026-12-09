// Static web pages of the legal texts (board B36): the App Store and Google Play need a public
// Privacy Policy URL. The pages are built from the same data as the in-app screens, so the two
// never drift apart. Plain HTML, no scripts, no cookies, no trackers.
import type { LegalDocument, LegalKind, LegalLanguage } from '../domain/documents';

export type SitePage = { path: string; html: string };

const OTHER: Record<LegalLanguage, LegalLanguage> = { uk: 'en', en: 'uk' };
const LANGUAGE_NAME: Record<LegalLanguage, string> = { uk: 'Українською', en: 'In English' };
const DRAFT: Record<LegalLanguage, string> = {
  uk: 'Чернетка: текст ще погоджується і може змінитися.',
  en: 'Draft: this text is still being approved and may change.',
};
const UPDATED: Record<LegalLanguage, string> = { uk: 'Оновлено', en: 'Updated' };

/** English lives at the root (/privacy), Ukrainian under /uk (/uk/privacy). */
export function pagePath(kind: LegalKind, language: LegalLanguage): string {
  return language === 'en' ? `/${kind}` : `/uk/${kind}`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderPage(kind: LegalKind, language: LegalLanguage, doc: LegalDocument): string {
  const other = OTHER[language];
  const sections = doc.sections
    .map((s) => `<h2>${escapeHtml(s.heading)}</h2>\n${s.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')}`)
    .join('\n');
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${doc.draft ? '<meta name="robots" content="noindex">\n' : ''}<title>${escapeHtml(doc.title)} · Boston Home</title>
<link rel="alternate" hreflang="${other}" href="${pagePath(kind, other)}">
<style>
body{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:44rem;margin:0 auto;padding:1.5rem;color:#2b2520;background:#fbf8f4}
h1{font-size:1.6rem;margin-bottom:.25rem}h2{font-size:1.15rem;margin-top:2rem}
.meta{color:#6e655d}.draft{background:#fdecea;color:#8c1d18;padding:.75rem 1rem;border-radius:.5rem}
a{color:#7a4b2a}
</style>
</head>
<body>
<p><a href="${pagePath(kind, other)}" hreflang="${other}" lang="${other}">${LANGUAGE_NAME[other]}</a></p>
<h1>${escapeHtml(doc.title)}</h1>
<p class="meta">${UPDATED[language]}: ${escapeHtml(doc.updated)}</p>
${doc.draft ? `<p class="draft">${DRAFT[language]}</p>\n` : ''}${sections}
</body>
</html>
`;
}

/** Every page of the site: both documents in both languages, plus a small index. */
export function buildPages(library: Record<LegalKind, Record<LegalLanguage, LegalDocument>>): SitePage[] {
  const pages: SitePage[] = [];
  for (const kind of ['privacy', 'terms'] as const) {
    for (const language of ['en', 'uk'] as const) {
      pages.push({ path: `${pagePath(kind, language)}/index.html`, html: renderPage(kind, language, library[kind][language]) });
    }
  }
  const links = (['privacy', 'terms'] as const)
    .flatMap((kind) => (['en', 'uk'] as const).map((l) => `<li><a href="${pagePath(kind, l)}">${escapeHtml(library[kind][l].title)}</a></li>`))
    .join('\n');
  pages.push({
    path: '/index.html',
    html: `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Boston Home</title>\n</head>\n<body>\n<h1>Boston Home</h1>\n<ul>\n${links}\n</ul>\n</body>\n</html>\n`,
  });
  return pages;
}
