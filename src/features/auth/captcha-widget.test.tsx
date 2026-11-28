import { fireEvent, render, screen } from '@testing-library/react-native';

import { webViewRendered } from '../../../test/webview-mock';
import { CaptchaWidget } from './captcha-widget';

jest.mock('react-native-webview', () => require('../../../test/webview-mock'));

const lastProps = () => webViewRendered.mock.lastCall![0];

const config = { provider: 'turnstile' as const, siteKey: '0x4AAAAAAA-test_key', origin: 'https://bostonhome.app' };

it('serves the widget from the configured origin and reports tokens, expiry and errors', async () => {
  const onToken = jest.fn();
  const onError = jest.fn();
  await render(<CaptchaWidget config={config} language="uk" onToken={onToken} onError={onError} />);
  expect(lastProps().source.baseUrl).toBe('https://bostonhome.app');
  expect(lastProps().source.html).toContain("language: 'uk'");

  await fireEvent.press(screen.getByText('captcha: solve'));
  expect(onToken).toHaveBeenLastCalledWith(expect.stringMatching(/^tok-/));
  await fireEvent.press(screen.getByText('captcha: expire'));
  expect(onToken).toHaveBeenLastCalledWith(null);
  expect(onError).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('captcha: fail'));
  expect(onToken).toHaveBeenLastCalledWith(null);
  expect(onError).toHaveBeenCalledTimes(1);

  // Garbage from the page changes nothing.
  lastProps().onMessage({ nativeEvent: { data: 'nope' } });
  expect(onToken).toHaveBeenCalledTimes(3);
});

it('refuses navigation away from the page', async () => {
  await render(<CaptchaWidget config={config} language="en" onToken={jest.fn()} onError={jest.fn()} />);
  const mayLoad = lastProps().onShouldStartLoadWithRequest;
  expect(mayLoad({ url: 'https://bostonhome.app/' })).toBe(true);
  expect(mayLoad({ url: 'https://www.cloudflare.com/privacypolicy/', isTopFrame: true })).toBe(false);
  expect(mayLoad({ url: 'https://challenges.cloudflare.com/x', isTopFrame: false })).toBe(true);
});
