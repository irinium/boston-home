import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { fetchMapCards, fetchMapPoints } from '@/features/map/api';
import { mapAvailable } from '@/features/map/availability';
import { ApiError } from '@/lib/api';
import { filterStore } from '@/lib/filter-store';
import { listingCache } from '@/lib/listing-cache';
import type { ListingSummary } from '@/lib/types';

import { mockAuth, signIn, signOutState } from '../auth-mock';
import { mockRouter } from '../expo-router-mock';
import { listing } from '../fixtures';
import { animateToRegion } from '../react-native-maps-mock';
import MapScreen from '@/app/map';

jest.mock('@/providers/auth', () => require('../auth-mock'));
jest.mock('@/features/map/api');
jest.mock('@/features/map/availability', () => ({ mapAvailable: jest.fn(() => true) }));
jest.mock('react-native-maps', () => require('../react-native-maps-mock'));

const fetchPoints = fetchMapPoints as jest.Mock;
const fetchCards = fetchMapCards as jest.Mock;

// Each test uses its own ids, because the listing cache lives for the whole file.
let run = 0;
let byId: Record<string, ListingSummary> = {};
let ids: { rome: string; romeToo: string; lisbon: string };

const markers = () => screen.queryAllByTestId(/^marker-/);
const moveMap = (region: object) =>
  act(async () => screen.getByTestId('map').props.onRegionChangeComplete(region));

beforeEach(() => {
  jest.clearAllMocks();
  signOutState();
  filterStore.set({});
  run += 1;
  ids = { rome: `rome-${run}`, romeToo: `rome2-${run}`, lisbon: `lisbon-${run}` };
  byId = {
    [ids.rome]: listing({ id: ids.rome, title: 'Rome home' }),
    [ids.romeToo]: listing({ id: ids.romeToo, title: 'Second Rome home' }),
    [ids.lisbon]: listing({ id: ids.lisbon, title: 'Lisbon home' }),
  };
  fetchPoints.mockResolvedValue([
    { id: ids.rome, latitude: 41.91, longitude: 12.51 },
    { id: ids.romeToo, latitude: 41.913, longitude: 12.515 },
    { id: ids.lisbon, latitude: 38.72, longitude: -9.14 },
  ]);
  fetchCards.mockImplementation(async (wanted: string[]) => wanted.map((id) => byId[id]).filter(Boolean));
});

it('explains when this build has no map', async () => {
  (mapAvailable as jest.Mock).mockReturnValueOnce(false);
  signIn();
  await render(<MapScreen />);
  expect(screen.getByText(/not available in this version/)).toBeOnTheScreen();
  expect(fetchPoints).not.toHaveBeenCalled();
});

it('asks guests to sign in and loads nothing', async () => {
  await render(<MapScreen />);
  expect(screen.getByText(/Sign in to see listings on the map/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Sign in'));
  expect(mockRouter.push).toHaveBeenCalledWith('/sign-in');
  expect(fetchPoints).not.toHaveBeenCalled();
});

it('asks members who are not trusted yet to finish their profile', async () => {
  signIn({ trusted: false });
  await render(<MapScreen />);
  expect(screen.getByText(/visible to verified members/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('My profile'));
  expect(mockRouter.push).toHaveBeenCalledWith('/account');
  expect(fetchPoints).not.toHaveBeenCalled();
});

it('waits for the account instead of showing the verification prompt, and can retry (B8)', async () => {
  signIn();
  mockAuth.account = null;
  mockAuth.refreshAccount.mockRejectedValueOnce(new Error('500'));
  await render(<MapScreen />);
  expect(screen.getByTestId('account-loading')).toBeOnTheScreen();
  expect(screen.queryByText(/visible to verified members/)).toBeNull();

  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Try again'));
  expect(mockAuth.refreshAccount).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('account-loading')).toBeOnTheScreen();
});

it('shows clustered points and opens a single listing after loading its card', async () => {
  signIn();
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  expect(fetchPoints).toHaveBeenCalledWith({ south: 33, west: -1, north: 63, east: 29 }, {});
  expect(screen.getByTestId('map').props.provider).toBe('google');
  expect(screen.getByLabelText('Listings: 2')).toBeOnTheScreen();
  expect(screen.getByText(/approximate/)).toBeOnTheScreen();
  expect(fetchCards).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByLabelText('Listings: 1'));
  await waitFor(() =>
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/listing/[id]', params: { id: ids.lisbon } }),
  );
  expect(fetchCards).toHaveBeenCalledWith([ids.lisbon], { lat: undefined, lng: undefined });
  expect(listingCache.get(ids.lisbon)?.title).toBe('Lisbon home');

  // A second tap uses the cached card and spends no budget.
  await fireEvent.press(screen.getByLabelText('Listings: 1'));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(2));
  expect(fetchCards).toHaveBeenCalledTimes(1);
});

it('does not open a listing that is no longer visible', async () => {
  signIn();
  fetchCards.mockResolvedValueOnce([]);
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Listings: 1'));
  await waitFor(() => expect(screen.queryByTestId('map-loading')).toBeNull());
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('zooms into a group, then lists it when zooming cannot split it', async () => {
  signIn();
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Listings: 2'));
  expect(animateToRegion).toHaveBeenCalledWith(
    expect.objectContaining({ latitude: expect.closeTo(41.9115), longitude: expect.closeTo(12.5125) }),
    350,
  );

  // Fully zoomed in: the two approximate points still share a marker.
  await moveMap({ latitude: 41.9115, longitude: 12.5125, latitudeDelta: 0.15, longitudeDelta: 0.15 });
  await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId('map-loading')).toBeNull());
  await fireEvent.press(screen.getByLabelText('Listings: 2'));
  expect(await screen.findByText('Listings here: 2')).toBeOnTheScreen();
  expect(screen.getByText('Second Rome home')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Close'));
  expect(screen.queryByText('Listings here: 2')).toBeNull();
});

it('says when the daily map budget is used up', async () => {
  signIn();
  fetchCards.mockRejectedValueOnce(new ApiError('rate_limited'));
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Listings: 1'));
  expect(await screen.findByText(/viewed many listings on the map today/)).toBeOnTheScreen();
  expect(mockRouter.push).not.toHaveBeenCalled();

  fetchPoints.mockRejectedValueOnce(new ApiError('rate_limited'));
  await moveMap({ latitude: 10, longitude: 10, latitudeDelta: 10, longitudeDelta: 10 });
  await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(2));
  expect(screen.getByText(/viewed many listings on the map today/)).toBeOnTheScreen();
  expect(screen.queryByText('Try again')).toBeNull();
});

it('shows a card error without a retry button for the points', async () => {
  signIn();
  fetchCards.mockRejectedValueOnce(new Error('offline'));
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  await fireEvent.press(screen.getByLabelText('Listings: 1'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  expect(screen.queryByText('Try again')).toBeNull();
});

it('does not reload for a tiny map jitter', async () => {
  signIn();
  await render(<MapScreen />);
  await waitFor(() => expect(markers()).toHaveLength(2));
  await moveMap({ latitude: 48.001, longitude: 14.001, latitudeDelta: 30, longitudeDelta: 30 });
  expect(fetchPoints).toHaveBeenCalledTimes(1);
});

it('reloads when the filters change and opens the filters screen', async () => {
  signIn();
  await render(<MapScreen />);
  await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(1));
  await act(async () => filterStore.set({ noPets: true, offset: 20 }));
  await waitFor(() => expect(fetchPoints).toHaveBeenLastCalledWith(expect.any(Object), { noPets: true }));
  await fireEvent.press(screen.getByText('Filters (1)'));
  expect(mockRouter.push).toHaveBeenCalledWith('/filters');
});

it('opens around the radius filter and asks cards for distance bands from it', async () => {
  signIn();
  filterStore.set({ lat: 41.9, lng: 12.5, radiusKm: 10 });
  await render(<MapScreen />);
  await waitFor(() => expect(fetchPoints).toHaveBeenCalled());
  const [bounds] = fetchPoints.mock.calls[0];
  expect(bounds.south).toBeCloseTo(41.9 - 0.1078, 3);
  expect(bounds.east).toBeCloseTo(12.5 + 0.1078, 3);
});

it('says when an area is empty or has more listings than one load', async () => {
  signIn();
  fetchPoints.mockResolvedValueOnce([]);
  await render(<MapScreen />);
  expect(await screen.findByText('No listings in this area.')).toBeOnTheScreen();

  fetchPoints.mockResolvedValueOnce(Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, latitude: 45, longitude: 10 })));
  await moveMap({ latitude: 45, longitude: 10, latitudeDelta: 10, longitudeDelta: 10 });
  expect(await screen.findByText(/Zoom in to see them all/)).toBeOnTheScreen();
});

it('shows an error and retries', async () => {
  signIn();
  fetchPoints.mockRejectedValueOnce(new Error('offline'));
  await render(<MapScreen />);
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  expect(screen.queryByText('No listings in this area.')).toBeNull();
  await fireEvent.press(screen.getByText('Try again'));
  await waitFor(() => expect(markers()).toHaveLength(2));
  expect(screen.queryByText(/Something went wrong/)).toBeNull();
});

it('ignores an answer for an area the user has already left', async () => {
  signIn();
  let answerFirst: (items: unknown[]) => void = () => {};
  fetchPoints.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
  fetchPoints.mockResolvedValueOnce([{ id: ids.lisbon, latitude: 38.72, longitude: -9.14 }]);
  await render(<MapScreen />);
  await moveMap({ latitude: 38.7, longitude: -9.1, latitudeDelta: 5, longitudeDelta: 5 });
  await waitFor(() => expect(markers()).toHaveLength(1));
  await act(async () =>
    answerFirst([
      { id: ids.rome, latitude: 41.91, longitude: 12.51 },
      { id: ids.lisbon, latitude: 38.72, longitude: -9.14 },
    ]),
  );
  expect(markers()).toHaveLength(1);
});
