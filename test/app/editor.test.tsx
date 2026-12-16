import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { mockPaidMode } from '../paid-mode-mock';

import EditorScreen from '@/app/editor';
import { giveListingConsent, myListingConsent } from '@/features/consent/api';
import { myRulesStatus } from '@/features/rules/api';
import { autosaveMyListing, getMyListing, pauseMyListing, saveMyListing, uploadPhoto } from '@/lib/api';
import { roughLocation } from '@/lib/location';

import { ME, mockAuth, signIn } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/lib/api');
jest.mock('@/features/rules/api', () => ({ myRulesStatus: jest.fn() }));
jest.mock('@/features/consent/api', () => ({ myListingConsent: jest.fn(), giveListingConsent: jest.fn(), withdrawListingConsent: jest.fn() }));
jest.mock('@/lib/location', () => ({ roughLocation: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));

const pick = ImagePicker.launchImageLibraryAsync as jest.Mock;
const locate = roughLocation as jest.Mock;

const rulesStatus = myRulesStatus as jest.Mock;
const save = saveMyListing as jest.Mock;

/** The three fields the database requires: a title, a country and a city. */
async function fillRequired() {
  await fireEvent.changeText(screen.getByLabelText('Title'), 'A calm home');
  await fireEvent.changeText(screen.getByLabelText('Country'), 'ital');
  await fireEvent.press(screen.getByText('Italy'));
  await fireEvent.changeText(screen.getByLabelText('City'), 'Roma');
}

beforeEach(() => {
  jest.clearAllMocks();
  rulesStatus.mockResolvedValue({ current_version: 1, accepted: true, accepted_at: '2026-11-28T00:00:00Z' });
  (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 1, given: true, given_at: '2026-11-28T00:00:00Z', policy_version: 1 });
  (giveListingConsent as jest.Mock).mockResolvedValue(undefined);
  signIn();
  (getMyListing as jest.Mock).mockResolvedValue(null);
  save.mockResolvedValue(undefined);
});

it('fills a new listing with conditions and publishes it', async () => {
  await render(<EditorScreen />);
  await fireEvent.changeText(screen.getByLabelText('Title'), 'A calm home');
  await fireEvent.changeText(screen.getByLabelText('About me'), 'About me text');
  await fireEvent.changeText(screen.getByLabelText(/Who I’m looking for/), 'Looking for');
  await fireEvent.changeText(screen.getByLabelText('Country'), 'ital');
  await fireEvent.press(screen.getByText('Italy'));
  await fireEvent.changeText(screen.getByLabelText('City'), 'Roma');
  await fireEvent.changeText(screen.getByLabelText('Country to live together'), 'pol');
  await fireEvent.press(screen.getByText('Poland'));
  await fireEvent.changeText(screen.getByLabelText('City to live together'), 'Kraków');
  await fireEvent.press(screen.getByText('Cat'));
  await fireEvent.press(screen.getByText('Non-smoker'));
  await fireEvent.press(screen.getByText('Vegan'));
  await fireEvent.press(screen.getByText('Early bird'));
  await fireEvent.press(screen.getByText('Work from home'));
  await fireEvent.press(screen.getByText('A new place'));
  await fireEvent.press(screen.getByText('Ready to move'));
  await fireEvent.press(screen.getByText('As soon as possible'));
  await fireEvent.press(screen.getByText('Split equally'));
  await fireEvent.press(screen.getByText('Sometimes'));
  await fireEvent.press(screen.getByText('Partner’s children welcome'));
  await fireEvent.press(screen.getByText('No partner’s pets'));
  await fireEvent(screen.getByLabelText('Pet allergy'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('Separate rooms'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenCalledWith(
    ME,
    expect.objectContaining({
      title: 'A calm home',
      country_code: 'IT',
      city: 'Roma',
      target_country_code: 'PL',
      target_city: 'Kraków',
      pets: ['cat'],
      smoking: 'no',
      diet: 'vegan',
      chronotype: 'early',
      work_mode: 'remote',
      living_arrangement: 'new_place',
      relocation: 'yes',
      move_in: 'asap',
      expenses: 'equal',
      alcohol: 'sometimes',
      partner_children: 'welcome',
      partner_pets: 'no_pets',
      pet_allergy: true,
      separate_rooms: true,
    }),
    'active',
  );
  expect(mockAuth.refreshAccount).toHaveBeenCalled();
  expect(mockRouter.back).toHaveBeenCalled();
});

it('shows one Publish button and no draft button', async () => {
  await render(<EditorScreen />);
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityState?.disabled ?? false)).not.toContain(true);
  expect(screen.getByText('Publish')).toBeOnTheScreen();
  expect(screen.queryByText('Save draft')).toBeNull();
  expect(screen.queryByText('Pause listing')).toBeNull();
  expect(screen.queryByText(/selfie check/)).toBeNull();
});

it('names every missing field under it instead of publishing, and scrolls to the first', async () => {
  const { ScrollView } = jest.requireActual<typeof import('react-native')>('react-native');
  const scrollTo = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: () => void }, 'scrollTo').mockImplementation(() => {});
  await render(<EditorScreen />);
  await fireEvent(screen.getByLabelText('Title'), 'layout', { nativeEvent: { layout: { y: 200 } } });
  await fireEvent.press(screen.getByText('Publish'));
  expect(screen.getByText('Add a title of 3 to 80 characters.')).toBeOnTheScreen();
  expect(screen.getByText('Choose a country from the list.')).toBeOnTheScreen();
  expect(screen.getByText('Enter your city.')).toBeOnTheScreen();
  expect(screen.getByText(/fix the fields marked above/)).toBeOnTheScreen();
  expect(saveMyListing).not.toHaveBeenCalled();
  expect(rulesStatus).not.toHaveBeenCalled();
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 200 - 16 }));
  scrollTo.mockRestore();

  await fireEvent.changeText(screen.getByLabelText('Title'), 'ab');
  expect(screen.queryByText('Add a title of 3 to 80 characters.')).toBeNull();
  await fireEvent.press(screen.getByText('Publish'));
  expect(screen.getByText('Add a title of 3 to 80 characters.')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Title'), 'A calm home');
  await fireEvent.changeText(screen.getByLabelText('Country'), 'ital');
  await fireEvent.press(screen.getByText('Italy'));
  await fireEvent.changeText(screen.getByLabelText('City'), 'Roma');
  expect(screen.queryByText(/fix the fields marked above/)).toBeNull();
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenCalledWith(ME, expect.objectContaining({ title: 'A calm home', country_code: 'IT' }), 'active');
});

describe('what the server refuses', () => {
  it.each([
    ['verification_required', 'You can publish your listing after the selfie check.'],
    ['listing_hidden_by_moderation', /Moderators have hidden this listing/],
    ['rules_not_accepted', 'Please accept the community rules first.'],
    ['staff_account_cannot_be_member', 'A staff account cannot have a listing.'],
    ['TypeError: Network request failed', /No internet connection/],
    ['JWT expired', 'Something went wrong. Please try again.'],
  ])('explains %s', async (code, text) => {
    save.mockRejectedValueOnce(new Error(code));
    await render(<EditorScreen />);
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(await screen.findByText(text)).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows a refused field under that field', async () => {
    save.mockRejectedValueOnce(new Error('new row for relation "listings" violates check constraint "listings_city_check"'));
    await render(<EditorScreen />);
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(await screen.findByText('Enter your city.')).toBeOnTheScreen();
  });
});

it('clears optional choices and target fields again', async () => {
  await render(<EditorScreen />);
  await fireEvent.press(screen.getByText('Partner’s children welcome'));
  await fireEvent.press(screen.getByText('Partner’s children welcome'));
  await fireEvent.press(screen.getByText('Partner’s pets welcome'));
  await fireEvent.press(screen.getByText('Partner’s pets welcome'));
  await fireEvent.changeText(screen.getByLabelText('Country to live together'), 'Pol');
  await fireEvent.press(screen.getByText('Poland'));
  expect(screen.getByLabelText('Country to live together').props.value).toBe('Poland');
  await fireEvent.changeText(screen.getByLabelText('Country to live together'), '');
  await fireEvent.changeText(screen.getByLabelText('City to live together'), 'K');
  await fireEvent.changeText(screen.getByLabelText('City to live together'), '');
  await fillRequired();
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenCalledWith(
    ME,
    expect.objectContaining({ partner_children: 'any', partner_pets: 'any', target_country_code: null, target_city: null }),
    'active',
  );
});

it('loads an existing listing and handles children', async () => {
  (getMyListing as jest.Mock).mockResolvedValue({
    id: 'l1',
    status: 'draft',
    title: 'Mine',
    about: 'a',
    looking_for: 'b',
    country_code: 'PL',
    city: 'Kraków',
    has_children: false,
    children_count: 0,
    photo_paths: null,
    smoking: 'yes',
  });
  await render(<EditorScreen />);
  expect(await screen.findByDisplayValue('Mine')).toBeOnTheScreen();
  const kids = screen.getByLabelText('I have children');
  await fireEvent(kids, 'valueChange', true);
  expect(screen.getByDisplayValue('1')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('4–11 years'));
  await fireEvent.changeText(screen.getByDisplayValue('1'), '25x');
  expect(screen.getByDisplayValue('10')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByDisplayValue('10'), '');
  expect(screen.getByDisplayValue('0')).toBeOnTheScreen();
  await fireEvent(kids, 'valueChange', false);
  expect(screen.queryByText('4–11 years')).toBeNull();
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenCalledWith(
    ME,
    expect.objectContaining({ title: 'Mine', photo_paths: [], smoking: 'yes', children_age_bands: [] }),
    'active',
  );
});

it('sets and clears an approximate map location', async () => {
  locate.mockResolvedValueOnce({ lat: 41.9, lng: 12.5 });
  await render(<EditorScreen />);
  await fireEvent.press(screen.getByText('Place on the map using my location'));
  expect(await screen.findByText('Map location set (approximate)')).toBeOnTheScreen();
  await fillRequired();
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenLastCalledWith(ME, expect.objectContaining({ approx_lat: 41.9, approx_lng: 12.5 }), 'active');
  await fireEvent.press(screen.getByText('Remove'));
  expect(screen.getByText('Place on the map using my location')).toBeOnTheScreen();
});

it('explains when location permission is refused or fails', async () => {
  locate.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('gps'));
  await render(<EditorScreen />);
  await fireEvent.press(screen.getByText('Place on the map using my location'));
  expect(await screen.findByText(/needs location permission/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Place on the map using my location'));
  expect(screen.getByText(/needs location permission/)).toBeOnTheScreen();
});

it('adds photos up to three and hides the button after that', async () => {
  (getMyListing as jest.Mock).mockResolvedValue({
    title: 'Mine', about: '', looking_for: '', country_code: 'PL', city: 'K', has_children: true, children_count: 2,
    photo_paths: ['a', 'b'],
  });
  pick.mockResolvedValueOnce({ canceled: true }).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///x.jpg' }] });
  (uploadPhoto as jest.Mock).mockResolvedValue(`${ME}/c.jpg`);
  await render(<EditorScreen />);
  await screen.findByDisplayValue('Mine');
  await fireEvent.press(screen.getByText('Add photo'));
  expect(uploadPhoto).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Add photo'));
  expect(uploadPhoto).toHaveBeenCalledWith(ME, 'listing-photos', 'file:///x.jpg');
  await waitFor(() => expect(screen.queryByText('Add photo')).toBeNull());
  expect(screen.getByText(/\(3\/3\)/)).toBeOnTheScreen();
});

it('shows errors for failed uploads and saves', async () => {
  pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///x.jpg' }] });
  (uploadPhoto as jest.Mock).mockRejectedValue(new Error('upload'));
  await render(<EditorScreen />);
  await fireEvent.press(screen.getByText('Add photo'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fillRequired();
  expect(screen.queryByText(/Something went wrong/)).toBeOnTheScreen();
  save.mockRejectedValueOnce(new Error('save'));
  await fireEvent.press(screen.getByText('Publish'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it('lets an untrusted member press Publish and leaves the decision to the server', async () => {
  signIn({ trusted: false, photo_path: null });
  await render(<EditorScreen />);
  expect(screen.queryByText(/selfie check/)).toBeNull();
  await fillRequired();
  await fireEvent.press(screen.getByText('Publish'));
  expect(saveMyListing).toHaveBeenCalledWith(ME, expect.anything(), 'active');
});

it('warns about pausing without credits while the app is free', async () => {
  mockPaidMode.paid = false;
  (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', title: 'Mine', status: 'active', photo_paths: [] });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<EditorScreen />);
  await fireEvent.press(await screen.findByText('Pause listing'));
  expect(alert.mock.calls[0][1]).toMatch(/^All requests to your listing will be closed/);
  expect(alert.mock.calls[0][1]).not.toMatch(/credit/);
});

it('pauses an active listing only after a warning about the requests', async () => {
  (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', title: 'Mine', status: 'active', photo_paths: [] });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await render(<EditorScreen />);
  expect(await screen.findByDisplayValue('Mine')).toBeOnTheScreen();
  expect(screen.queryByText('Save draft')).toBeNull();
  expect(screen.queryByText('Publish')).toBeNull();
  expect(screen.getByText('Save')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Pause listing'));
  expect(pauseMyListing).not.toHaveBeenCalled();
  expect(alert.mock.calls[0][1]).toMatch(/credits back/);
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect(pauseMyListing).toHaveBeenCalledWith(ME);
  expect(mockRouter.back).toHaveBeenCalled();

  (pauseMyListing as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect(screen.getByText(/Something went wrong/)).toBeOnTheScreen();
  (pauseMyListing as jest.Mock).mockRejectedValueOnce(new Error('listing_hidden_by_moderation'));
  await act(async () => alert.mock.calls[0][2]![1].onPress!());
  expect(screen.getByText(/Moderators have hidden this listing/)).toBeOnTheScreen();
});

it('opens the community rules instead of publishing when she has not accepted them', async () => {
  rulesStatus.mockResolvedValueOnce({ current_version: 1, accepted: false, accepted_at: null });
  await render(<EditorScreen />);
  await fillRequired();
  await fireEvent.press(screen.getByText('Publish'));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/rules', params: { need: 'accept' } });
  expect(saveMyListing).not.toHaveBeenCalled();
});

describe('explicit consent (GDPR art. 9)', () => {
  const CONSENT_LABEL = /I explicitly consent/;

  it('asks for an unticked consent before the first publish and records it', async () => {
    (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 1, given: false, given_at: null, policy_version: null });
    await render(<EditorScreen />);
    const toggle = await screen.findByLabelText(CONSENT_LABEL);
    expect(toggle.props.value).toBe(false);
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(saveMyListing).not.toHaveBeenCalled();
    expect(rulesStatus).not.toHaveBeenCalled();
    expect(screen.getByText('To publish your listing, please give this consent.')).toBeOnTheScreen();
    await fireEvent(toggle, 'valueChange', true);
    expect(screen.queryByText('To publish your listing, please give this consent.')).toBeNull();
    await fireEvent.press(screen.getByText('Publish'));
    expect(giveListingConsent).toHaveBeenCalledWith(1);
    expect(saveMyListing).toHaveBeenCalledWith(ME, expect.anything(), 'active');
    expect((giveListingConsent as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      (saveMyListing as jest.Mock).mock.invocationCallOrder[0],
    );
  });

  it('does not ask again once a consent is in force', async () => {
    await render(<EditorScreen />);
    await waitFor(() => expect(myListingConsent).toHaveBeenCalled());
    expect(screen.queryByLabelText(CONSENT_LABEL)).toBeNull();
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(giveListingConsent).not.toHaveBeenCalled();
    expect(saveMyListing).toHaveBeenCalledTimes(1);
  });

  it('shows the error at the consent when the server finds none in force', async () => {
    save.mockRejectedValueOnce(new Error('consent_required'));
    await render(<EditorScreen />);
    await waitFor(() => expect(myListingConsent).toHaveBeenCalledTimes(1));
    (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 1, given: false, given_at: null, policy_version: null });
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(await screen.findByText('To publish your listing, please give this consent.')).toBeOnTheScreen();
    expect(await screen.findByLabelText(CONSENT_LABEL)).toBeOnTheScreen();
    expect(myListingConsent).toHaveBeenCalledTimes(2);
  });

  it('tells the owner of an older active listing that it is hidden until she consents', async () => {
    (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 1, given: false, given_at: null, policy_version: null });
    (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', title: 'Mine', country_code: 'PL', city: 'Kraków', status: 'active', photo_paths: [] });
    await render(<EditorScreen />);
    expect(await screen.findByText(/hidden from search and the map/)).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText(CONSENT_LABEL), 'valueChange', true);
    await fireEvent.press(screen.getByText('Save'));
    expect(giveListingConsent).toHaveBeenCalledWith(1);
  });

  it('asks to update the app when the policy changed', async () => {
    (myListingConsent as jest.Mock).mockResolvedValue({ current_version: 2, given: false, given_at: null, policy_version: null });
    await render(<EditorScreen />);
    expect(await screen.findByText(/Privacy Policy has changed/)).toBeOnTheScreen();
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(saveMyListing).not.toHaveBeenCalled();
    expect(screen.getByText('To publish your listing, please update the app.')).toBeOnTheScreen();
  });

  it('asks when the status cannot be read and shows an error when recording fails', async () => {
    (myListingConsent as jest.Mock).mockRejectedValue(new Error('offline'));
    (giveListingConsent as jest.Mock).mockRejectedValue(new Error('policy_outdated'));
    await render(<EditorScreen />);
    await fireEvent(await screen.findByLabelText(CONSENT_LABEL), 'valueChange', true);
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    expect(saveMyListing).not.toHaveBeenCalled();
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeOnTheScreen();
  });
});

describe('automatic draft on leaving', () => {
  it('saves her new listing as a draft when she leaves, never publishing it', async () => {
    const { unmount } = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalled());
    await fillRequired();
    await unmount();
    await waitFor(() => expect(autosaveMyListing).toHaveBeenCalledWith(ME, expect.objectContaining({ title: 'A calm home' })));
    await waitFor(() => expect(mockAuth.refreshAccount).toHaveBeenCalled());
    expect(autosaveMyListing).toHaveBeenCalledTimes(1);
    expect(saveMyListing).not.toHaveBeenCalled();
  });

  it('saves when the app goes to the background, once per change', async () => {
    const listeners: ((state: string) => void)[] = [];
    const original = AppState.addEventListener;
    AppState.addEventListener = ((_type: string, listener: (state: string) => void) => {
      listeners.push(listener);
      return { remove: () => {} };
    }) as unknown as typeof AppState.addEventListener;
    const { unmount } = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalled());
    await fillRequired();
    await act(async () => listeners.forEach((l) => l('background')));
    await waitFor(() => expect(autosaveMyListing).toHaveBeenCalledWith(ME, expect.objectContaining({ title: 'A calm home' })));
    await unmount();
    await act(async () => {});
    expect(autosaveMyListing).toHaveBeenCalledTimes(1);
    AppState.addEventListener = original;
  });

  it('keeps a paused listing paused', async () => {
    (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', status: 'paused', title: 'Mine', country_code: 'PL', city: 'Kraków' });
    const { unmount } = await render(<EditorScreen />);
    await fireEvent.changeText(await screen.findByDisplayValue('Mine'), 'Mine, edited');
    await unmount();
    await waitFor(() => expect(autosaveMyListing).toHaveBeenCalledWith(ME, expect.objectContaining({ title: 'Mine, edited' })));
    expect(saveMyListing).not.toHaveBeenCalled();
  });

  it('saves nothing for an untouched form, an unchanged draft or an incomplete one', async () => {
    let view = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalled());
    await view.unmount();

    (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', status: 'draft', title: 'Mine', country_code: 'PL', city: 'Kraków' });
    view = await render(<EditorScreen />);
    await screen.findByDisplayValue('Mine');
    await view.unmount();

    (getMyListing as jest.Mock).mockResolvedValue(null);
    view = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalledTimes(3));
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Only a title');
    await view.unmount();
    await act(async () => {});
    expect(autosaveMyListing).not.toHaveBeenCalled();
  });

  it('never saves an active listing as a draft, nor after publishing or pausing', async () => {
    (getMyListing as jest.Mock).mockResolvedValue({ id: 'l1', status: 'active', title: 'Mine', country_code: 'PL', city: 'Kraków' });
    let view = await render(<EditorScreen />);
    await fireEvent.changeText(await screen.findByDisplayValue('Mine'), 'Mine, edited');
    await view.unmount();
    await act(async () => {});
    expect(autosaveMyListing).not.toHaveBeenCalled();

    (getMyListing as jest.Mock).mockResolvedValue(null);
    view = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalledTimes(2));
    await fillRequired();
    await fireEvent.press(screen.getByText('Publish'));
    await view.unmount();
    await act(async () => {});
    expect(saveMyListing).toHaveBeenCalledTimes(1);
    expect(saveMyListing).toHaveBeenCalledWith(ME, expect.anything(), 'active');
    expect(autosaveMyListing).not.toHaveBeenCalled();
  });

  it('saves nothing when her listing could not be loaded, and a failed save does not stop her leaving', async () => {
    (getMyListing as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    let view = await render(<EditorScreen />);
    await fillRequired();
    await view.unmount();
    await act(async () => {});
    expect(autosaveMyListing).not.toHaveBeenCalled();

    (autosaveMyListing as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    view = await render(<EditorScreen />);
    await waitFor(() => expect(getMyListing).toHaveBeenCalledTimes(2));
    await fillRequired();
    await view.unmount();
    await waitFor(() => expect(autosaveMyListing).toHaveBeenCalledTimes(1));
    expect(mockAuth.refreshAccount).not.toHaveBeenCalled();
  });
});
