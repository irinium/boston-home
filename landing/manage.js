// The page behind the link in the confirmation mail: confirms the address and lets her remove it.
import { mountLocale } from './dom.js';
import { tokenFromHash } from './waitlist.js';

/**
 * @param {{
 *   document: Document,
 *   storage: Pick<Storage, 'getItem' | 'setItem'> | null,
 *   languages: readonly string[],
 *   query: string,
 *   hash: string,
 *   forgetHash: () => void,
 *   confirm: (token: string) => Promise<'confirmed' | 'expired' | 'error'>,
 *   leave: (token: string) => Promise<'removed' | 'error'>,
 * }} deps
 */
export function mountManage({ document, storage, languages, query, hash, forgetHash, confirm, leave }) {
  const status = /** @type {HTMLElement} */ (document.getElementById('status'));
  const remove = /** @type {HTMLButtonElement} */ (document.getElementById('remove'));
  /** @type {string} */
  let shown = 'checking';

  const page = mountLocale({
    document,
    storage,
    languages,
    query,
    titleKey: 'manageTitle',
    onRender: (t) => {
      status.textContent = t[shown];
    },
  });

  function show(key) {
    shown = key;
    status.textContent = page.text(key);
  }

  // The secret stays out of the address bar, history and any later navigation.
  const token = tokenFromHash(hash);
  forgetHash();
  remove.hidden = true;

  const done = (async () => {
    if (!token) return show('expired');
    const result = await confirm(token);
    show(result === 'error' ? 'manageError' : result);
    // Removing works for a confirmed address and for one still waiting for confirmation.
    remove.hidden = result === 'error';
  })();

  remove.addEventListener('click', async () => {
    if (!token || remove.disabled) return;
    remove.disabled = true;
    const result = await leave(token);
    remove.disabled = false;
    show(result === 'removed' ? 'removed' : 'manageError');
    remove.hidden = result === 'removed';
  });

  return { locale: page.locale, ready: done };
}
