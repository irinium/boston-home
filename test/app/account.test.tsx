import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { pushService } from '@/features/notifications';
import { deleteAccount, setProfilePhoto, signedPhotoUrls, updateProfile, uploadPhoto } from '@/lib/api';

import { ME, mockAuth, signIn, signOutState } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import AccountScreen from '@/app/account';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/features/emails', () => ({ EmailSettings: () => null, useEmailLocale: jest.fn() }));
jest.mock('@/lib/api');
jest.mock('@/features/notifications', () => {
  const { Text } = require('react-native');
  return { pushService: { forget: jest.fn(async () => {}) }, PushToggle: () => <Text>push toggle</Text> };
});
jest.mock('@/features/consent/api', () => ({ myListingConsent: jest.fn(async () => ({ current_version: 1, given: false, given_at: null, policy_version: null })) }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const pick = ImagePicker.launchImageLibraryAsync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (signedPhotoUrls as jest.Mock).mockResolvedValue(['https://signed/face.jpg']);
  (uploadPhoto as jest.Mock).mockResolvedValue(`${ME}/new.jpg`);
});

it('asks for a profile photo when there is none', async () => {
  signIn({ photo_path: null, trusted: false });
  await render(<AccountScreen />);
  expect(screen.getByText('Add a profile photo')).toBeOnTheScreen();
  expect(signedPhotoUrls).not.toHaveBeenCalled();
});

it('uploads a new profile photo and refreshes the account', async () => {
  signIn({ photo_path: null, trusted: false });
  pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Add a profile photo'));
  expect(uploadPhoto).toHaveBeenCalledWith(ME, 'profile-photos', 'file:///p.jpg');
  expect(setProfilePhoto).toHaveBeenCalledWith(ME, `${ME}/new.jpg`);
  expect(mockAuth.refreshAccount).toHaveBeenCalled();
});

it('shows the current photo and does nothing when picking is cancelled', async () => {
  signIn();
  pick.mockResolvedValue({ canceled: true });
  await render(<AccountScreen />);
  await act(async () => {});
  expect(signedPhotoUrls).toHaveBeenCalledWith('profile-photos', [`${ME}/face.jpg`]);
  await fireEvent.press(screen.getByText('Change photo'));
  expect(uploadPhoto).not.toHaveBeenCalled();
});

it('tells the user when the upload fails', async () => {
  signIn();
  pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
  (uploadPhoto as jest.Mock).mockRejectedValue(new Error('too big'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Change photo'));
  expect(alert).toHaveBeenCalledWith('Could not upload the photo. Please try again.');
});

it('does not open the picker without a session', async () => {
  signOutState();
  await render(<AccountScreen />);
  expect(screen.getByText('—')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Add a profile photo'));
  expect(pick).not.toHaveBeenCalled();
});

it('navigates, signs out and deletes the account after confirmation', async () => {
  signIn();
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('My listing'));
  expect(mockRouter.push).toHaveBeenCalledWith('/editor');
  await fireEvent.press(screen.getByText('Sign out'));
  expect(mockAuth.signOut).toHaveBeenCalled();

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByText('Delete account'));
  const buttons = alert.mock.calls[0][2]!;
  await act(async () => buttons[1].onPress!());
  expect(deleteAccount).toHaveBeenCalled();
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/');
});

it('edits and saves the name, age and languages', async () => {
  signIn({ display_name: 'Anna', age_band: '35_44', languages: ['uk'] });
  await render(<AccountScreen />);
  await fireEvent.changeText(screen.getByLabelText(/^Name/), 'Anna K');
  await fireEvent.press(screen.getByText('45–54'));
  await fireEvent.press(screen.getByText('English'));
  await fireEvent.press(screen.getByText('Українська'));
  await fireEvent.press(screen.getByText('Save'));
  expect(updateProfile).toHaveBeenCalledWith(ME, { display_name: 'Anna K', age_band: '45_54', languages: ['en'] });
  expect(mockAuth.refreshAccount).toHaveBeenCalled();
  expect(await screen.findByText('Saved')).toBeOnTheScreen();
});

it('shows an error when saving the profile fails, and opens free time', async () => {
  signIn({ display_name: 'Anna' });
  (updateProfile as jest.Mock).mockRejectedValueOnce(new Error('too short'));
  await render(<AccountScreen />);
  await fireEvent.changeText(screen.getByLabelText(/^Name/), 'Ann');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('My free time'));
  expect(mockRouter.push).toHaveBeenCalledWith('/availability');
});

it('shows no profile form until the account is loaded', async () => {
  signOutState();
  await render(<AccountScreen />);
  expect(screen.queryByText('Save')).toBeNull();
});

it('sends only changed fields and keeps Save off until something changes', async () => {
  signIn({ display_name: 'Anna', age_band: '35_44', languages: ['uk'] });
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Save'));
  expect(updateProfile).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('English'));
  await fireEvent.press(screen.getByText('Save'));
  expect(updateProfile).toHaveBeenCalledWith(ME, { languages: ['uk', 'en'] });
});

it('compares with the saved values, so a field can be changed back after a save', async () => {
  signIn({ display_name: 'Anna', age_band: '35_44', languages: ['uk'] });
  const view = await render(<AccountScreen />);
  await fireEvent.changeText(screen.getByLabelText(/^Name/), 'Ola');
  await fireEvent.press(screen.getByText('Save'));
  expect(updateProfile).toHaveBeenLastCalledWith(ME, { display_name: 'Ola' });
  signIn({ display_name: 'Ola', age_band: '35_44', languages: ['uk'] });
  await view.rerender(<AccountScreen />);
  await fireEvent.changeText(screen.getByLabelText(/^Name/), 'Anna');
  await fireEvent.press(screen.getByText('Save'));
  expect(updateProfile).toHaveBeenLastCalledWith(ME, { display_name: 'Anna' });
});

it('opens the safety tips', async () => {
  signIn();
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Safety tips'));
  expect(mockRouter.push).toHaveBeenCalledWith('/safety');
});

it('shows the push switch and forgets this device before signing out', async () => {
  signIn();
  const order: string[] = [];
  (pushService.forget as jest.Mock).mockImplementationOnce(async () => {
    order.push('forget');
    throw new Error('offline');
  });
  mockAuth.signOut.mockImplementationOnce(async () => {
    order.push('signOut');
  });
  await render(<AccountScreen />);
  expect(screen.getByText('push toggle')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Sign out'));
  expect(order).toEqual(['forget', 'signOut']);
});

it('offers the data export and the legal pages', async () => {
  signIn();
  await render(<AccountScreen />);
  expect(screen.getByText('Export my data')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Privacy Policy'));
  expect(mockRouter.push).toHaveBeenCalledWith('/legal/privacy');
});

it('links to the credits screen', async () => {
  signIn();
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Buy credits'));
  expect(mockRouter.push).toHaveBeenCalledWith('/credits');
});

it('opens the request settings only for members who have a listing', async () => {
  signIn({ has_listing: false });
  await render(<AccountScreen />);
  expect(screen.queryByText('Who may send me requests')).toBeNull();
  signIn({ has_listing: true });
  await render(<AccountScreen />);
  await fireEvent.press(screen.getByText('Who may send me requests'));
  expect(mockRouter.push).toHaveBeenCalledWith('/request-settings');
});
