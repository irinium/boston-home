import { fireEvent, render, screen } from '@testing-library/react-native';

import EditorScreen from '@/app/editor';
import { myListingConsent } from '@/features/consent/api';
import { previewDraftStore } from '@/features/listing-editor';
import { myRulesStatus } from '@/features/rules/api';
import { getMyListing, saveMyListing } from '@/lib/api';

import { ME, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');
jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));
jest.mock('@/features/consent/api', () => ({ myListingConsent: jest.fn(), giveListingConsent: jest.fn(), withdrawListingConsent: jest.fn() }));
jest.mock('@/lib/location', () => ({ roughLocation: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (myRulesStatus as jest.Mock).mockResolvedValue({ current_version: 1, accepted: true, accepted_at: '2026-11-28T00:00:00Z' });
  (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 1, given: true, given_at: '2026-11-28T00:00:00Z', policy_version: 1 });
  signIn();
  (getMyListing as jest.Mock).mockResolvedValue({ title: 'Saved title', country_code: 'IT', city: 'Roma', status: 'active' });
});

it('opens the preview with the current unsaved form, without saving it', async () => {
  await render(<EditorScreen />);
  await screen.findByDisplayValue('Saved title');
  await fireEvent.changeText(screen.getByLabelText('Title'), 'Unsaved title');
  await fireEvent.press(screen.getByText('Preview'));
  expect(previewDraftStore.get(ME)).toMatchObject({ title: 'Unsaved title', country_code: 'IT', city: 'Roma' });
  expect(mockRouter.push).toHaveBeenCalledWith('/listing-preview');
  expect(saveMyListing).not.toHaveBeenCalled();
});
