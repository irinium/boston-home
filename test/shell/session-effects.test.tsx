import { render } from '@testing-library/react-native';

import { useEmailLocale } from '@/features/emails';
import { useExportCleanup } from '@/features/legal/deliver';
import { usePushRegistration } from '@/features/notifications';
import { useActivityHeartbeat } from '@/features/retention/use-activity-heartbeat';
import { useRulesPrompt } from '@/features/rules/use-rules-prompt';
import { sessionEffects } from '@/shell/session-effects';

jest.mock('@/features/emails', () => ({ useEmailLocale: jest.fn() }));
jest.mock('@/features/legal/deliver', () => ({ useExportCleanup: jest.fn() }));
jest.mock('@/features/notifications', () => ({ usePushRegistration: jest.fn() }));
jest.mock('@/features/retention/use-activity-heartbeat', () => ({ useActivityHeartbeat: jest.fn() }));
jest.mock('@/features/rules/use-rules-prompt', () => ({ useRulesPrompt: jest.fn() }));

const effect = (key: string) => sessionEffects.find((e) => e.key === key)!.Effect;

it('lists each effect once, in key order', () => {
  const keys = sessionEffects.map((e) => e.key);
  expect(keys).toEqual([...new Set(keys)].sort());
});

it.each([
  ['emails', useEmailLocale, 'me', undefined],
  ['legal', useExportCleanup, true, false],
  ['notifications', usePushRegistration, 'me', undefined],
  ['retention', useActivityHeartbeat, 'me', null],
  ['rules', useRulesPrompt, true, false],
] as const)('%s gets the session in the shape its hook expects', async (key, hook, signedIn, signedOut) => {
  const Effect = effect(key);
  await render(<Effect userId="me" />);
  expect(hook).toHaveBeenLastCalledWith(signedIn);
  await render(<Effect userId={null} />);
  expect(hook).toHaveBeenLastCalledWith(signedOut);
});
