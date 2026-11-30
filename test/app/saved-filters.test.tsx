import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import SavedFiltersScreen from '@/app/saved-filters';
import { supabaseSavedFilters } from '@/features/saved-filters/api';
import { SavedFiltersLimitError } from '@/features/saved-filters/ports';
import { filterStore } from '@/lib/filter-store';

import { mockRouter } from '../expo-router-mock';

jest.mock('@/features/saved-filters/api', () => ({
  supabaseSavedFilters: { list: jest.fn(), create: jest.fn(), remove: jest.fn() },
}));

const list = supabaseSavedFilters.list as jest.Mock;
const create = supabaseSavedFilters.create as jest.Mock;
const remove = supabaseSavedFilters.remove as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  filterStore.set({ country: 'UA', noPets: true });
  list.mockResolvedValue([{ id: 's1', name: 'Kyiv with kids', filters: { country: 'UA', hasChildren: true } }]);
  create.mockImplementation(async (name: string, filters: object) => ({ id: 'new', name, filters }));
  remove.mockResolvedValue(undefined);
});

it('saves the current filters under a name', async () => {
  await render(<SavedFiltersScreen />);
  expect(await screen.findByText('Kyiv with kids')).toBeOnTheScreen();
  expect(screen.getByText('Active filters: 2')).toBeOnTheScreen();
  expect(screen.getByText('Save')).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText(/Name/), '  Lviv, no pets ');
  await fireEvent.press(screen.getByText('Save'));
  expect(create).toHaveBeenCalledWith('Lviv, no pets', { country: 'UA', noPets: true });
  expect(await screen.findByText('Lviv, no pets')).toBeOnTheScreen();
  expect(screen.getByLabelText(/Name/).props.value).toBe('');
});

it('reopens a set and goes back to the listings', async () => {
  await render(<SavedFiltersScreen />);
  await fireEvent.press(await screen.findByText('Open'));
  expect(filterStore.get()).toEqual({ country: 'UA', hasChildren: true });
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/');
});

it('deletes a set', async () => {
  await render(<SavedFiltersScreen />);
  await fireEvent.press(await screen.findByText('Delete'));
  expect(remove).toHaveBeenCalledWith('s1');
  expect(await screen.findByText('No saved filters yet.')).toBeOnTheScreen();
});

it('shows sets that can no longer be opened', async () => {
  list.mockResolvedValue([{ id: 's2', name: 'Old', filters: null }]);
  await render(<SavedFiltersScreen />);
  expect(await screen.findByText(/can no longer be opened/)).toBeOnTheScreen();
  expect(screen.queryByText('Open')).toBeNull();
});

it('stops at 10 sets', async () => {
  list.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, name: `Set ${i}`, filters: {} })));
  await render(<SavedFiltersScreen />);
  expect(await screen.findByText(/up to 10 saved filter sets/)).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText(/Name/), 'One more');
  expect(screen.getByText('Save')).toBeDisabled();
});

it('explains when the server refuses or fails', async () => {
  create.mockRejectedValueOnce(new SavedFiltersLimitError()).mockRejectedValueOnce(new Error('offline'));
  remove.mockRejectedValueOnce(new Error('offline'));
  await render(<SavedFiltersScreen />);
  await fireEvent.changeText(await screen.findByLabelText(/Name/), 'Another');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/up to 10 saved filter sets/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Delete'));
  await waitFor(() => expect(remove).toHaveBeenCalled());
  expect(screen.getByText('Kyiv with kids')).toBeOnTheScreen();
});

it('retries a failed load', async () => {
  list.mockRejectedValueOnce(new Error('offline'));
  await render(<SavedFiltersScreen />);
  await fireEvent.press(await screen.findByText('Try again'));
  expect(await screen.findByText('Kyiv with kids')).toBeOnTheScreen();
});
