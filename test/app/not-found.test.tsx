import { fireEvent, render, screen } from '@testing-library/react-native';

import NotFoundScreen from '@/app/+not-found';
import i18n from '@/i18n';

import { mockRouter } from '../expo-router-mock';

beforeEach(() => jest.clearAllMocks());
afterEach(() => i18n.changeLanguage('en'));

it('explains the page does not exist and goes back to the listings', async () => {
  await render(<NotFoundScreen />);
  expect(screen.getByText(/This page does not exist/)).toBeOnTheScreen();
  expect(screen.queryByText(/Sitemap/)).toBeNull();
  await fireEvent.press(screen.getByText('Back to listings'));
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
});

it('speaks Ukrainian', async () => {
  await i18n.changeLanguage('uk');
  await render(<NotFoundScreen />);
  expect(screen.getByText('До оголошень')).toBeOnTheScreen();
});
