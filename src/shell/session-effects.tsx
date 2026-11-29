// Work that runs for the whole app session, such as registering for pushes. A feature adds one
// small component here and one entry in the list, in key order. Each renders nothing.
import type { ComponentType } from 'react';

import { useEmailLocale } from '@/features/emails';
import { useExportCleanup } from '@/features/legal/deliver';
import { usePushRegistration } from '@/features/notifications';
import { useActivityHeartbeat } from '@/features/retention/use-activity-heartbeat';
import { useRulesPrompt } from '@/features/rules/use-rules-prompt';

/** `userId` is null while signed out. */
export type SessionEffect = ComponentType<{ userId: string | null }>;

function EmailLocale({ userId }: { userId: string | null }) {
  useEmailLocale(userId ?? undefined);
  return null;
}

function ExportCleanup({ userId }: { userId: string | null }) {
  useExportCleanup(userId !== null);
  return null;
}

function PushRegistration({ userId }: { userId: string | null }) {
  usePushRegistration(userId ?? undefined);
  return null;
}

function ActivityHeartbeat({ userId }: { userId: string | null }) {
  useActivityHeartbeat(userId);
  return null;
}

function RulesPrompt({ userId }: { userId: string | null }) {
  useRulesPrompt(userId !== null);
  return null;
}

export const sessionEffects: { key: string; Effect: SessionEffect }[] = [
  { key: 'emails', Effect: EmailLocale },
  { key: 'legal', Effect: ExportCleanup },
  { key: 'notifications', Effect: PushRegistration },
  { key: 'retention', Effect: ActivityHeartbeat },
  { key: 'rules', Effect: RulesPrompt },
];
