import { render, screen } from '@testing-library/react-native';
import * as RN from 'react-native';

import { ListingCover } from '@/components/listing-cover';
import { Tag } from '@/components/tag';

it('shows how many photos wait behind the cover', async () => {
  await render(<ListingCover photoCount={3} />);
  expect(screen.getByLabelText('Photos: 3')).toBeOnTheScreen();
});

it('shows only the swallows when there are no photos, also in dark mode', async () => {
  jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
  await render(<ListingCover photoCount={0} />);
  expect(screen.getByTestId('listing-cover')).toBeOnTheScreen();
  expect(screen.queryByLabelText(/Photos:/)).toBeNull();
});

it('reads a tag by its label, not its icon', async () => {
  await render(<Tag icon="🐾" label="Cat" />);
  expect(screen.getByLabelText('Cat')).toBeOnTheScreen();
});
