import { act, render, screen } from '@testing-library/react-native';

import { myModerationNotices } from './api';
import { ModerationNotices } from './moderation-notices';

jest.mock('./api', () => ({ myModerationNotices: jest.fn() }));
const load = myModerationNotices as jest.Mock;

const notice = (over = {}) => ({
  id: 'n1', restriction: 'account_suspended', ground: 'threats', statement: 'You wrote threatening messages.',
  automated: false, createdAt: '2027-01-02T10:00:00Z', liftedAt: null, reviewedAt: null, ...over,
});

const env = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;
afterEach(() => {
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL = env;
  jest.clearAllMocks();
});

it('states the restriction, scope, rule, facts, who decided and how to contest it', async () => {
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL = 'support@example.com';
  load.mockResolvedValue([notice()]);
  await render(<ModerationNotices />);
  await act(async () => {});
  expect(screen.getByText('Your account is suspended')).toBeOnTheScreen();
  expect(screen.getByText(/requests and meetings are unavailable/)).toBeOnTheScreen();
  expect(screen.getByText('Ground: threats (community rules: no insults or threats)')).toBeOnTheScreen();
  expect(screen.getByText('What we found: You wrote threatening messages.')).toBeOnTheScreen();
  expect(screen.getByText('A moderator made this decision.')).toBeOnTheScreen();
  expect(screen.getByText(/Write to support@example.com within six months/)).toBeOnTheScreen();
});

it('says an automatic decision was automatic, without facts, and falls back for an unknown rule', async () => {
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL = '';
  load.mockResolvedValue([notice({ restriction: 'listing_hidden', ground: 'new_rule', statement: null, automated: true })]);
  await render(<ModerationNotices />);
  await act(async () => {});
  expect(screen.getByText('Your listing is hidden')).toBeOnTheScreen();
  expect(screen.getByText('Ground: a breach of the Terms of Use')).toBeOnTheScreen();
  expect(screen.queryByText(/What we found/)).toBeNull();
  expect(screen.getByText(/made automatically/)).toBeOnTheScreen();
  expect(screen.getByText(/through Support within six months/)).toBeOnTheScreen();
  expect(screen.queryByText(/reviewed this decision/)).toBeNull();
});

it('says when a moderator reviewed an automatic decision', async () => {
  load.mockResolvedValue([notice({ automated: true, ground: 'harassment', reviewedAt: '2027-01-03T10:00:00Z' })]);
  await render(<ModerationNotices />);
  await act(async () => {});
  expect(screen.getByText(/made automatically/)).toBeOnTheScreen();
  expect(screen.getByText(/A moderator reviewed this decision on/)).toBeOnTheScreen();
});

it('shows a lifted decision with its date and without the appeal', async () => {
  load.mockResolvedValue([notice({ liftedAt: '2027-01-05T10:00:00Z' })]);
  await render(<ModerationNotices />);
  await act(async () => {});
  expect(screen.getByText(/Lifted on/)).toBeOnTheScreen();
  expect(screen.queryByText(/Disagree\?/)).toBeNull();
  expect(screen.queryByText(/requests and meetings are unavailable/)).toBeNull();
});

it('shows nothing when there are no notices or they cannot be loaded', async () => {
  load.mockResolvedValueOnce([]);
  const first = await render(<ModerationNotices />);
  await act(async () => {});
  expect(first.toJSON()).toBeNull();
  first.unmount();
  load.mockRejectedValueOnce(new Error('offline'));
  const second = await render(<ModerationNotices />);
  await act(async () => {});
  expect(second.toJSON()).toBeNull();
});
