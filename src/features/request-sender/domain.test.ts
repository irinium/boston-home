import type { RequestSender } from './api';
import { byRequest, charactersMissing, MIN_MESSAGE_LENGTH, place } from './domain';

const sender = (over: Partial<RequestSender> = {}): RequestSender => ({
  request_id: 'r1',
  requester_id: 'u2',
  display_name: 'Marta',
  age_band: '35_44',
  languages: ['uk'],
  photo_path: null,
  country_code: 'PL',
  city: 'Kraków',
  ...over,
});

it('counts the characters still missing, ignoring spaces at the ends', () => {
  expect(MIN_MESSAGE_LENGTH).toBe(10);
  expect(charactersMissing('')).toBe(10);
  expect(charactersMissing('   Hi   ')).toBe(8);
  expect(charactersMissing('Hello there')).toBe(0);
});

it('keys senders by request', () => {
  expect(byRequest([sender(), sender({ request_id: 'r2', display_name: 'Ola' })])).toEqual({
    r1: sender(),
    r2: sender({ request_id: 'r2', display_name: 'Ola' }),
  });
});

it('says where she lives from what is known', () => {
  const name = (code: string) => (code === 'PL' ? 'Poland' : code);
  expect(place(sender(), name)).toBe('Kraków, Poland');
  expect(place(sender({ city: null }), name)).toBe('Poland');
  expect(place(sender({ country_code: null }), name)).toBe('Kraków');
  expect(place(sender({ city: null, country_code: null }), name)).toBeNull();
});
