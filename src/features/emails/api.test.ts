import { supabase } from '@/lib/supabase';

import { emailLocale, myEmailSettings, saveEmailSettings } from './api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

it('maps the app language to an email language', () => {
  expect(emailLocale('en-GB')).toBe('en');
  expect(emailLocale('uk')).toBe('uk');
  expect(emailLocale('de')).toBe('uk');
});

it('reads her settings, with defaults when there is no row', async () => {
  rpc.mockResolvedValueOnce({ data: [{ locale: 'en', request_emails: false }], error: null });
  await expect(myEmailSettings()).resolves.toEqual({ locale: 'en', requestEmails: false });
  expect(rpc).toHaveBeenCalledWith('my_email_settings');
  rpc.mockResolvedValueOnce({ data: [], error: null });
  await expect(myEmailSettings()).resolves.toEqual({ locale: 'uk', requestEmails: true });
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
  await expect(myEmailSettings()).rejects.toThrow('boom');
});

it('saves only what is given', async () => {
  rpc.mockResolvedValue({ error: null });
  await saveEmailSettings({ requestEmails: false });
  expect(rpc).toHaveBeenCalledWith('set_email_settings', { p_locale: null, p_request_emails: false });
  await saveEmailSettings({ locale: 'en' });
  expect(rpc).toHaveBeenLastCalledWith('set_email_settings', { p_locale: 'en', p_request_emails: null });
  rpc.mockResolvedValue({ error: { message: 'denied' } });
  await expect(saveEmailSettings({})).rejects.toThrow('denied');
});
