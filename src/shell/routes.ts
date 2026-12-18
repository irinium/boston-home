// Screens of the root stack. A feature adds one line for each of its screens, in name order,
// so parallel pull requests add lines in different places. `index` is declared first by the layout.
// Screens that need no title, guard or presentation (for example `map`) need no line at all.

export type Access = 'everyone' | 'guests' | 'members';

export type Route = {
  /** Route name under src/app/, as Expo Router names it. */
  name: string;
  /** Translation key of the header title; no key means an empty title. */
  title?: string;
  modal?: true;
  access: Access;
};

export const routes: Route[] = [
  { name: 'account', title: 'account.title', access: 'members' },
  { name: 'availability', title: 'availability.title', access: 'members' },
  { name: 'book/[requestId]', title: 'meetings.title', modal: true, access: 'members' },
  { name: 'credits', title: 'credits.title', access: 'members' },
  { name: 'editor', title: 'editor.title', access: 'members' },
  { name: 'filters', title: 'filters.title', modal: true, access: 'everyone' },
  { name: 'hide-countries', title: 'hideCountries.title', access: 'members' },
  { name: 'inbox', title: 'inbox.title', access: 'members' },
  { name: 'listing-preview', title: 'listingPreview.title', access: 'members' },
  { name: 'listing/[id]', access: 'everyone' },
  { name: 'report', title: 'report.title', modal: true, access: 'members' },
  { name: 'request-settings', title: 'requestControls.title', access: 'members' },
  { name: 'request/[listingId]', title: 'request.title', modal: true, access: 'members' },
  { name: 'rules', title: 'rules.title', modal: true, access: 'members' },
  { name: 'safety', title: 'safety.title', access: 'everyone' },
  { name: 'saved-filters', title: 'bestMatch.savedSets', access: 'members' },
  { name: 'sign-in', title: 'auth.title', modal: true, access: 'guests' },
  { name: 'support', title: 'support.title', access: 'everyone' },
];
