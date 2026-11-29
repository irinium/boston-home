import { devPasswordSignInEnabled, isLocalSupabaseUrl } from './dev-sign-in';

describe('isLocalSupabaseUrl', () => {
  it.each([
    'http://127.0.0.1:54321',
    'http://localhost:54321',
    'http://[::1]:54321',
    'http://10.0.2.2:54321',
    'http://192.168.1.20:54321',
    'http://10.1.2.3:54321',
    'http://172.20.0.5:54321',
    'http://my-laptop.local:54321',
  ])('accepts %s', (url) => expect(isLocalSupabaseUrl(url)).toBe(true));

  it.each([
    'https://abcd.supabase.co',
    'https://api.bostonhome.app',
    'http://172.32.0.1:54321',
    'http://11.0.0.1',
    'http://192.169.0.1',
    'http://1.2.3',
    'not a url',
    '',
    undefined,
  ])('refuses %s', (url) => expect(isLocalSupabaseUrl(url)).toBe(false));
});

describe('devPasswordSignInEnabled', () => {
  const local = 'http://127.0.0.1:54321';

  it('needs a development build, the flag and a local stack together', () => {
    expect(devPasswordSignInEnabled({ isDev: true, flag: 'true', supabaseUrl: local })).toBe(true);
    expect(devPasswordSignInEnabled({ isDev: false, flag: 'true', supabaseUrl: local })).toBe(false);
    expect(devPasswordSignInEnabled({ isDev: true, flag: undefined, supabaseUrl: local })).toBe(false);
    expect(devPasswordSignInEnabled({ isDev: true, flag: '1', supabaseUrl: local })).toBe(false);
    expect(devPasswordSignInEnabled({ isDev: true, flag: 'true', supabaseUrl: 'https://abcd.supabase.co' })).toBe(false);
  });
});
