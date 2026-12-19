import { fireEvent, render, screen } from '@testing-library/react-native';

import FiltersScreen from '@/app/filters';
import { filterStore } from '@/lib/filter-store';
import { roughLocation } from '@/lib/location';

import { signIn, signOutState } from '../auth-mock';
import { mockRouter, mockStackOptions } from '../expo-router-mock';

jest.mock('@/lib/location', () => ({ roughLocation: jest.fn() }));
jest.mock('@/providers/auth', () => require('../auth-mock'));

const locate = roughLocation as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  filterStore.set({});
  signOutState();
});

it('applies every kind of filter and closes', async () => {
  locate.mockResolvedValue({ lat: 50.45, lng: 30.52 });
  await render(<FiltersScreen />);
  await fireEvent.changeText(screen.getByLabelText('Country'), 'ua');
  await fireEvent.press(screen.getByText('Ukraine'));
  await fireEvent(screen.getByLabelText('Near me'), 'valueChange', true);
  await fireEvent.press(await screen.findByText('50 km'));
  await fireEvent.press(screen.getByText('Nearest'));
  await fireEvent.press(screen.getByText('35–44'));
  await fireEvent.press(screen.getByText('Українська'));
  await fireEvent(screen.getByLabelText('With children'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('Welcomes my children'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('No pets'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('Non-smoker'), 'valueChange', true);
  await fireEvent.press(screen.getByText('A new place'));
  await fireEvent.press(screen.getByText('As soon as possible'));
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get()).toEqual({
    country: 'UA',
    lat: 50.45,
    lng: 30.52,
    radiusKm: 50,
    sort: 'nearest',
    ageBands: ['35_44'],
    languages: ['uk'],
    hasChildren: true,
    iHaveChildren: true,
    noPets: true,
    noSmoking: true,
    living: ['new_place'],
    moveIn: ['asap'],
  });
  expect(mockRouter.back).toHaveBeenCalled();
});

it('ignores a half-typed country and switches off "near me" with its sort', async () => {
  filterStore.set({ lat: 1, lng: 2, radiusKm: 25, sort: 'nearest', hasChildren: true });
  await render(<FiltersScreen />);
  await fireEvent.changeText(screen.getByLabelText('Country'), 'u');
  await fireEvent.press(screen.getByText('25 km'));
  await fireEvent(screen.getByLabelText('Near me'), 'valueChange', false);
  expect(screen.queryByText('Nearest')).toBeNull();
  await fireEvent(screen.getByLabelText('With children'), 'valueChange', false);
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get()).toEqual({
    country: undefined,
    lat: undefined,
    lng: undefined,
    radiusKm: undefined,
    sort: 'newest',
    hasChildren: undefined,
  });
});

it('keeps a non-distance sort when switching off "near me"', async () => {
  filterStore.set({ lat: 1, lng: 2, sort: 'age' });
  await render(<FiltersScreen />);
  await fireEvent(screen.getByLabelText('Near me'), 'valueChange', false);
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get().sort).toBe('age');
});

it('explains when location is refused or fails', async () => {
  locate.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('gps'));
  await render(<FiltersScreen />);
  await fireEvent(screen.getByLabelText('Near me'), 'valueChange', true);
  expect(await screen.findByText(/needs location permission/)).toBeOnTheScreen();
  await fireEvent(screen.getByLabelText('Near me'), 'valueChange', true);
  expect(screen.getByText(/needs location permission/)).toBeOnTheScreen();
  expect(screen.queryByText('Radius')).toBeNull();
});

it('filters by children\'s ages and the most children, with "Doesn\'t matter"', async () => {
  await render(<FiltersScreen />);
  expect(screen.getAllByRole('checkbox', { name: 'Doesn’t matter' }).every((c) => c.props.accessibilityState?.checked)).toBe(true);
  await fireEvent.press(screen.getByText('4–6 years'));
  await fireEvent.press(screen.getByText('13–17 years'));
  await fireEvent.press(screen.getByText('Up to 2'));
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get()).toMatchObject({ childAges: ['4_6', '13_17'], maxChildren: 2 });
});

it('clears the children filters with "Doesn\'t matter"', async () => {
  filterStore.set({ childAges: ['0_3'], maxChildren: 1 });
  await render(<FiltersScreen />);
  const [ages, most] = screen.getAllByText('Doesn’t matter');
  await fireEvent.press(ages!);
  await fireEvent.press(most!);
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get().childAges).toBeUndefined();
  expect(filterStore.get().maxChildren).toBeUndefined();
});

it('drops the last age band back to "Doesn\'t matter"', async () => {
  filterStore.set({ childAges: ['0_3'] });
  await render(<FiltersScreen />);
  await fireEvent.press(screen.getByText('0–3 years'));
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get().childAges).toBeUndefined();
});

it('resets the draft from the header', async () => {
  filterStore.set({ noPets: true, ageBands: ['18_24'] });
  await render(<FiltersScreen />);
  expect(mockStackOptions().headerRight).toBeDefined();
  expect(screen.getAllByText('Reset')).toHaveLength(1);
  await fireEvent.press(screen.getByText('Reset'));
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get()).toEqual({ country: undefined });
});

it('clears the applied filters on Reset even if she closes without Show', async () => {
  filterStore.set({ noPets: true, ageBands: ['18_24'] });
  await render(<FiltersScreen />);
  await fireEvent.press(screen.getByText('Reset'));
  expect(filterStore.get()).toEqual({});
  expect(mockRouter.back).not.toHaveBeenCalled();
});

it('sorts by best match and explains it', async () => {
  await render(<FiltersScreen />);
  expect(screen.queryByText(/fit your own listing best/)).toBeNull();
  await fireEvent.press(screen.getByText('Best match'));
  expect(screen.getByText(/fit your own listing best/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get().sort).toBe('best_match');
});

it('opens saved filters for members, applying the draft first', async () => {
  await render(<FiltersScreen />);
  expect(screen.queryByText('Saved filters')).toBeNull();

  signIn();
  await render(<FiltersScreen />);
  await fireEvent(screen.getByLabelText('No pets'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Saved filters'));
  expect(filterStore.get()).toEqual({ noPets: true, country: undefined });
  expect(mockRouter.push).toHaveBeenCalledWith('/saved-filters');
});

it('offers the "met in video" filter to trusted members only', async () => {
  const view = await render(<FiltersScreen />);
  expect(screen.queryByLabelText('Only women who have met someone in video')).toBeNull();
  signIn({ trusted: true });
  await view.rerender(<FiltersScreen />);
  await fireEvent(screen.getByLabelText('Only women who have met someone in video'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Show'));
  expect(filterStore.get().metInVideo).toBe(true);
});
