import { render, screen } from '@testing-library/react-native';

import type { RequestSender } from './api';
import { SenderCard } from './sender-card';

const sender = (over: Partial<RequestSender> = {}): RequestSender => ({
  request_id: 'r1',
  requester_id: 'u2',
  display_name: 'Marta',
  age_band: '35_44',
  languages: ['uk'],
  photo_path: 'u2/face.jpg',
  country_code: 'PL',
  city: 'Kraków',
  ...over,
});

it('shows her photo, name, age band and city', async () => {
  await render(<SenderCard sender={sender()} photoUrl="https://signed/face" />);
  expect(screen.getByLabelText('Photo of Marta')).toBeOnTheScreen();
  expect(screen.getByText('Marta')).toBeOnTheScreen();
  expect(screen.getByText('35–44 · Kraków, Poland')).toBeOnTheScreen();
});

it('falls back to an initial, a placeholder name and no details', async () => {
  await render(<SenderCard sender={sender({ display_name: ' ', age_band: null, city: null, country_code: null })} />);
  expect(screen.getByLabelText('No photo')).toBeOnTheScreen();
  expect(screen.getAllByText('No name')).toHaveLength(1);
  expect(screen.getByText('N')).toBeOnTheScreen();
  expect(screen.queryByText(/·/)).toBeNull();
});
