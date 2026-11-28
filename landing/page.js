// Wires the sign-up page's DOM to the waitlist calls. No third-party code and no storage
// except the visitor's own language choice.
import { mountLocale } from './dom.js';

/**
 * @param {{
 *   document: Document,
 *   storage: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   languages: readonly string[],
 *   query: string,
 *   privacy: { controller: string, contactEmail: string, privacyUrl: string },
 *   join: (email: string, locale: import('./waitlist.js').Locale) => Promise<import('./waitlist.js').JoinResult>,
 * }} deps
 */
export function mountPage({ document, storage, languages, query, privacy, join }) {
  const form = /** @type {HTMLFormElement} */ (document.getElementById('waitlist'));
  const email = /** @type {HTMLInputElement} */ (document.getElementById('email'));
  const trap = /** @type {HTMLInputElement} */ (document.getElementById('website'));
  const button = /** @type {HTMLButtonElement} */ (form.querySelector('button[type=submit]'));
  const status = /** @type {HTMLElement} */ (document.getElementById('status'));
  const policy = /** @type {HTMLAnchorElement} */ (document.getElementById('privacy-link'));
  /** @type {string | null} */
  let shown = null;

  if (privacy.privacyUrl) policy.href = privacy.privacyUrl;
  policy.hidden = !privacy.privacyUrl;

  const page = mountLocale({
    document,
    storage,
    languages,
    query,
    titleKey: 'title',
    vars: { controller: privacy.controller, contact: privacy.contactEmail },
    onRender: (t) => {
      email.placeholder = t.emailPlaceholder;
      status.textContent = shown ? t[shown] : '';
    },
  });

  /** @param {string | null} key */
  function show(key) {
    shown = key;
    status.textContent = key ? page.text(key) : '';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    // Bots fill every field; people never see this one. Pretend it worked.
    if (trap.value) return finish('joined');
    button.disabled = true;
    show('sending');
    finish(await join(email.value, page.locale()));
  });

  /** @param {import('./waitlist.js').JoinResult} result */
  function finish(result) {
    button.disabled = false;
    show(result);
    email.setAttribute('aria-invalid', String(result === 'invalid'));
    if (result === 'joined') form.reset();
  }

  return { locale: page.locale };
}
