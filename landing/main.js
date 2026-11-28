// Browser entry point of the sign-up page: the only place that touches globals.
import { config } from './config.js';
import { mountPage } from './page.js';
import { joinWaitlist } from './waitlist.js';

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

mountPage({
  document,
  storage: storage(),
  languages: navigator.languages ?? [navigator.language],
  query: location.search,
  privacy: config,
  join: (email, locale) => joinWaitlist({ ...config, fetch: window.fetch.bind(window) }, email, locale),
});
