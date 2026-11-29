import { createContext, useContext } from 'react';

import type { AccountLinkService } from '../application/accountLinkService';
import type { AnalyticsService } from '../application/analyticsService';
import type { AuthService } from '../application/authService';
import type { ModerationService } from '../application/moderationService';
import type { PhotoModerationService } from '../application/photoModerationService';
import type { SignalService } from '../application/signalService';
import type { Language, Translate } from '../i18n/i18n';

export interface Services {
  readonly moderation: ModerationService;
  readonly photos: PhotoModerationService;
  readonly signals: SignalService;
  readonly links: AccountLinkService;
  readonly analytics: AnalyticsService;
  readonly auth: AuthService;
}

export interface AppContextValue extends Services {
  readonly t: Translate;
  readonly language: Language;
  readonly toggleLanguage: () => void;
  readonly formatDate: (date: Date) => string;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside <App>');
  return value;
}
