// Shared DOM helpers for the landing pages: language choice and text rendering.
import { LOCALES, pickLocale } from './waitlist.js';
import { texts } from './texts.js';

const LOCALE_KEY = 'bh.landing.locale';

/** Replaces {name} placeholders with values from `vars`. */
export function fill(template, vars = {}) {
  return template.replace(/\{(\w+)\}/g, (match, name) => vars[name] ?? match);
}

/**
 * Keeps the page in the visitor's language: renders every [data-text] element and the language
 * button, and re-renders on a switch. `onRender` adds page-specific updates.
 * @param {{
 *   document: Document,
 *   storage: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   languages: readonly string[],
 *   query: string,
 *   titleKey: keyof typeof texts.uk,
 *   vars?: Record<string, string>,
 *   onRender?: (t: typeof texts.uk) => void,
 * }} options
 */
export function mountLocale({ document, storage, languages, query, titleKey, vars = {}, onRender = () => {} }) {
  let locale = pickLocale({ query, saved: read(storage), languages });
  const toggle = /** @type {HTMLButtonElement} */ (document.getElementById('lang'));

  function render() {
    const t = texts[locale];
    document.documentElement.lang = locale;
    document.title = t[titleKey];
    document.querySelector('meta[name=description]')?.setAttribute('content', t.description);
    for (const el of document.querySelectorAll('[data-text]')) {
      el.textContent = fill(t[/** @type {keyof typeof t} */ (el.getAttribute('data-text'))], vars);
    }
    toggle.textContent = t.switchTo;
    toggle.lang = other(locale);
    onRender(t);
  }

  toggle.addEventListener('click', () => {
    locale = other(locale);
    write(storage, locale);
    render();
  });

  render();
  return { locale: () => locale, text: (key) => fill(texts[locale][key], vars) };
}

/** @param {import('./waitlist.js').Locale} l */
function other(l) {
  return LOCALES[(LOCALES.indexOf(l) + 1) % LOCALES.length];
}

function read(storage) {
  try {
    return storage?.getItem(LOCALE_KEY) ?? null;
  } catch {
    return null;
  }
}

function write(storage, value) {
  try {
    storage?.setItem(LOCALE_KEY, value);
  } catch {
    // Private mode or blocked storage: the choice just isn't remembered.
  }
}
