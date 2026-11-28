// Browser entry point of the confirm / remove page: the only place that touches globals.
import { config } from './config.js';
import { mountManage } from './manage.js';
import { confirmWaitlist, leaveWaitlist } from './waitlist.js';

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const deps = { ...config, fetch: window.fetch.bind(window) };

mountManage({
  document,
  storage: storage(),
  languages: navigator.languages ?? [navigator.language],
  query: location.search,
  hash: location.hash,
  forgetHash: () => history.replaceState(null, '', location.pathname + location.search),
  confirm: (token) => confirmWaitlist(deps, token),
  leave: (token) => leaveWaitlist(deps, token),
});
