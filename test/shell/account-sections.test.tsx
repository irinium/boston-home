import { fireEvent, render, screen } from '@testing-library/react-native';

import { accountSections, AccountSections } from '@/shell/account-sections';

import { signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/features/emails', () => {
  const { Text } = require('react-native');
  return { EmailSettings: () => <Text>email settings</Text> };
});
jest.mock('@/features/notifications', () => {
  const { Text } = require('react-native');
  return { PushToggle: () => <Text>push toggle</Text> };
});
jest.mock('@/features/legal/components/privacy-card', () => {
  const { Text } = require('react-native');
  return { PrivacyCard: () => <Text>privacy card</Text> };
});

beforeEach(() => jest.clearAllMocks());

it('lists every section once, in key order, with its own place on the screen', () => {
  const keys = accountSections.map((s) => s.key);
  expect(keys).toEqual([...keys].sort());
  expect(new Set(accountSections.map((s) => s.order)).size).toBe(keys.length);
});

it('shows the sections in screen order', async () => {
  signIn({ has_listing: true });
  await render(<AccountSections />);
  const texts = screen.getAllByText(/./).map((node) => node.props.children);
  expect(texts).toEqual([
    'email settings',
    'My listing',
    'Who may send me requests',
    'Hide my listing in countries',
    'My free time',
    'Safety tips',
    'Help and support',
    'push toggle',
    'Language · Мова',
    'Українська',
    'English',
    'privacy card',
  ]);
});

it.each([
  ['My listing', '/editor'],
  ['My free time', '/availability'],
  ['Safety tips', '/safety'],
  ['Help and support', '/support'],
])('%s opens %s', async (label, href) => {
  signIn();
  await render(<AccountSections />);
  await fireEvent.press(screen.getByText(label));
  expect(mockRouter.push).toHaveBeenCalledWith(href);
});

it('opens the country hiding settings only for members who have a listing', async () => {
  signIn({ has_listing: false });
  await render(<AccountSections />);
  expect(screen.queryByText('Hide my listing in countries')).toBeNull();
  signIn({ has_listing: true });
  await render(<AccountSections />);
  await fireEvent.press(screen.getByText('Hide my listing in countries'));
  expect(mockRouter.push).toHaveBeenCalledWith('/hide-countries');
});

it('opens the request settings only for members who have a listing', async () => {
  signIn({ has_listing: false });
  await render(<AccountSections />);
  expect(screen.queryByText('Who may send me requests')).toBeNull();
  signIn({ has_listing: true });
  await render(<AccountSections />);
  await fireEvent.press(screen.getByText('Who may send me requests'));
  expect(mockRouter.push).toHaveBeenCalledWith('/request-settings');
});
