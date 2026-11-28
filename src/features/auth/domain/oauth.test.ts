import { AuthFlowError, type OAuthPorts, parseCallback, signInWithOAuth } from './oauth';

const REDIRECT = 'bostonhome://auth-callback';

const ports = (browserResult: string | null): jest.Mocked<OAuthPorts> => ({
  authorizeUrl: jest.fn(async (_redirect: string) => 'https://x.supabase.co/auth/v1/authorize?provider=google'),
  openBrowser: jest.fn(async (_url: string, _redirect: string) => browserResult),
  exchangeCode: jest.fn(async (_code: string) => {}),
});

it('reads the code or the error from the query or the fragment', () => {
  expect(parseCallback(`${REDIRECT}?code=abc`)).toEqual({ code: 'abc' });
  expect(parseCallback(`${REDIRECT}#code=abc`)).toEqual({ code: 'abc' });
  expect(parseCallback(`${REDIRECT}?error=access_denied&error_description=no`)).toEqual({ error: 'access_denied' });
  expect(parseCallback(REDIRECT)).toEqual({ error: 'missing_code' });
});

it('opens the provider page and exchanges the returned code', async () => {
  const p = ports(`${REDIRECT}?code=abc`);
  await signInWithOAuth(p, REDIRECT);
  expect(p.authorizeUrl).toHaveBeenCalledWith(REDIRECT);
  expect(p.openBrowser).toHaveBeenCalledWith('https://x.supabase.co/auth/v1/authorize?provider=google', REDIRECT);
  expect(p.exchangeCode).toHaveBeenCalledWith('abc');
});

it('reports a closed browser or a refusal as cancelled', async () => {
  await expect(signInWithOAuth(ports(null), REDIRECT)).rejects.toEqual(new AuthFlowError('cancelled'));
  await expect(signInWithOAuth(ports(`${REDIRECT}?error=access_denied`), REDIRECT)).rejects.toMatchObject({ code: 'cancelled' });
});

it('fails on a callback without a code', async () => {
  const p = ports(`${REDIRECT}?error=server_error`);
  await expect(signInWithOAuth(p, REDIRECT)).rejects.toMatchObject({ code: 'failed' });
  expect(p.exchangeCode).not.toHaveBeenCalled();
});
