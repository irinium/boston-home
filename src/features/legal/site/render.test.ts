import { privacy } from '../content/privacy';
import { terms } from '../content/terms';
import type { LegalDocument } from '../domain/documents';
import { buildPages, escapeHtml, pagePath, renderPage } from './render';

const doc = (over: Partial<LegalDocument> = {}): LegalDocument => ({
  title: 'Privacy <Policy>', updated: '2026-11-29', draft: false,
  sections: [{ heading: '1. Who', paragraphs: ['Write to "privacy@x.com" & we answer.'] }], ...over,
});

it('puts English at the root and Ukrainian under /uk', () => {
  expect(pagePath('privacy', 'en')).toBe('/privacy');
  expect(pagePath('terms', 'uk')).toBe('/uk/terms');
});

it('escapes every text', () => {
  expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  const html = renderPage('privacy', 'en', doc());
  expect(html).toContain('<h1>Privacy &lt;Policy&gt;</h1>');
  expect(html).toContain('<p>Write to &quot;privacy@x.com&quot; &amp; we answer.</p>');
  expect(html).not.toContain('<Policy>');
});

it('links the other language and marks a draft (not indexed)', () => {
  const draft = renderPage('terms', 'uk', doc({ draft: true }));
  expect(draft).toContain('<html lang="uk">');
  expect(draft).toContain('<a href="/terms" hreflang="en" lang="en">In English</a>');
  expect(draft).toContain('Чернетка');
  expect(draft).toContain('noindex');
  const final = renderPage('terms', 'en', doc());
  expect(final).toContain('href="/uk/terms"');
  expect(final).not.toContain('noindex');
  expect(final).not.toContain('class="draft"');
});

it('builds both documents in both languages from the app texts, plus an index', () => {
  const pages = buildPages({ privacy, terms });
  expect(pages.map((p) => p.path)).toEqual([
    '/privacy/index.html', '/uk/privacy/index.html', '/terms/index.html', '/uk/terms/index.html', '/index.html',
  ]);
  expect(pages[0]!.html).toContain(escapeHtml(privacy.en.sections[0]!.heading));
  expect(pages[1]!.html).toContain('privacy@boston-home.com');
  expect(pages[4]!.html).toContain('href="/uk/terms"');
  expect(pages.every((p) => !p.html.includes('<script'))).toBe(true);
});
