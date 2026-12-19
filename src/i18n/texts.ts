// Every feature keeps its texts in its own file, src/i18n/<feature>.ts, under one namespace.
// A new feature adds its file, one import and one entry below, each in alphabetical order.
import { account } from './account';
import { afterMeeting } from './after-meeting';
import { app } from './app';
import { auth } from './auth';
import { availability } from './availability';
import { bestMatch } from './best-match';
import { common } from './common';
import { conditions } from './conditions';
import { consent } from './consent';
import { countries } from './countries';
import { cover } from './cover';
import { credits } from './credits';
import { devSignIn } from './dev-sign-in';
import { earlyDays } from './early-days';
import { editor } from './editor';
import { emails } from './emails';
import { filters } from './filters';
import { hideCountries } from './hide-countries';
import { inbox } from './inbox';
import { language as languageTexts } from './language';
import { legal } from './legal';
import { listing } from './listing';
import { listingDetail } from './listing-detail';
import { listingPreview } from './listing-preview';
import { listingTranslation } from './listing-translation';
import { map } from './map';
import { meetings } from './meetings';
import { moderationNotices } from './moderation-notices';
import { notFound } from './not-found';
import { notifications } from './notifications';
import { options } from './options';
import { profile } from './profile';
import { report } from './report';
import { request } from './request';
import { requestControls } from './request-controls';
import { requestSender } from './request-sender';
import { retention } from './retention';
import { rules } from './rules';
import { safety } from './safety';
import { showcase } from './showcase';
import { signIn } from './sign-in';
import { support } from './support';
import { welcome } from './welcome';

export const namespaces = {
  account,
  afterMeeting,
  app,
  auth,
  availability,
  bestMatch,
  common,
  conditions,
  consent,
  countries,
  cover,
  credits,
  devSignIn,
  earlyDays,
  editor,
  emails,
  filters,
  hideCountries,
  inbox,
  language: languageTexts,
  legal,
  listing,
  listingDetail,
  listingPreview,
  listingTranslation,
  map,
  meetings,
  moderationNotices,
  notFound,
  notifications,
  options,
  profile,
  report,
  request,
  requestControls,
  requestSender,
  retention,
  rules,
  safety,
  showcase,
  signIn,
  support,
  welcome,
};

type Namespaces = typeof namespaces;
type Language = 'uk' | 'en';

function language<L extends Language>(lang: L) {
  return Object.fromEntries(Object.entries(namespaces).map(([name, texts]) => [name, texts[lang]])) as {
    [N in keyof Namespaces]: Namespaces[N][L];
  };
}

export const uk = language('uk');
export const en = language('en');
