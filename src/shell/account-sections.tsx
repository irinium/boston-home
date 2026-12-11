// Sections that features add to the account screen, between the profile photo and sign-out.
// A feature adds one entry, in key order; `order` decides where it shows on the screen.
import { useRouter, type Href } from 'expo-router';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
import { EmailSettings } from '@/features/emails';
import { PrivacyCard } from '@/features/legal/components/privacy-card';
import { LanguagePicker } from '@/features/language';
import { ModerationNotices } from '@/features/moderation-notices';
import { PushToggle } from '@/features/notifications';
import { useAuth } from '@/providers/auth';

export type AccountSection = { key: string; order: number; Section: ComponentType };

function OpenButton({ label, href, primary }: { label: string; href: Href; primary?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  return <Button label={t(label)} variant={primary ? 'primary' : 'secondary'} onPress={() => router.push(href)} />;
}

function MyListing() {
  return <OpenButton label="account.myListing" href="/editor" primary />;
}

function RequestSettings() {
  const { account } = useAuth();
  return account?.has_listing ? <OpenButton label="requestControls.open" href="/request-settings" /> : null;
}

function HideCountries() {
  const { account } = useAuth();
  return account?.has_listing ? <OpenButton label="hideCountries.open" href="/hide-countries" /> : null;
}

function Availability() {
  return <OpenButton label="availability.open" href="/availability" />;
}

function Safety() {
  return <OpenButton label="safety.open" href="/safety" />;
}

function Support() {
  return <OpenButton label="support.open" href="/support" />;
}

export const accountSections: AccountSection[] = [
  { key: 'availability', order: 40, Section: Availability },
  { key: 'emails', order: 10, Section: EmailSettings },
  { key: 'hide-countries', order: 35, Section: HideCountries },
  { key: 'language', order: 65, Section: LanguagePicker },
  { key: 'legal', order: 70, Section: PrivacyCard },
  { key: 'listing', order: 20, Section: MyListing },
  { key: 'moderation-notices', order: 5, Section: ModerationNotices },
  { key: 'notifications', order: 60, Section: PushToggle },
  { key: 'request-controls', order: 30, Section: RequestSettings },
  { key: 'safety', order: 50, Section: Safety },
  { key: 'support', order: 55, Section: Support },
];

/** The sections in screen order. */
export function AccountSections() {
  return [...accountSections].sort((a, b) => a.order - b.order).map(({ key, Section }) => <Section key={key} />);
}
