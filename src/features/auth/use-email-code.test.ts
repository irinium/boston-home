import { act, renderHook } from '@testing-library/react-native';

import { useEmailCode } from './use-email-code';

it('refuses to verify without a sent code or a well-formed code, and after five wrong codes', async () => {
  const send = jest.fn(async (_email: string) => {});
  const verify = jest.fn(async (_email: string, _code: string) => {
    throw { code: 'otp_expired' };
  });
  const { result } = await renderHook(() => useEmailCode({ send, verify, now: () => 0 }));

  await act(async () => expect(await result.current.verifyCode()).toBe(false));
  expect(result.current.error).toBe('code_invalid');

  await act(async () => result.current.setEmail('anna@example.com'));
  await act(async () => result.current.sendCode());
  await act(async () => result.current.setCode('00000000'));
  for (let i = 0; i < 5; i++) await act(async () => void (await result.current.verifyCode()));
  expect(verify).toHaveBeenCalledTimes(5);

  await act(async () => expect(await result.current.verifyCode()).toBe(false));
  expect(result.current.error).toBe('too_many_attempts');
  expect(verify).toHaveBeenCalledTimes(5);
});

it('keeps the resend cooldown per address, so a corrected address is sent at once', async () => {
  let clock = 0;
  const send = jest.fn(async (_email: string) => {});
  const verify = jest.fn(async (_email: string, _code: string) => {});
  const { result } = await renderHook(() => useEmailCode({ send, verify, now: () => clock }));

  await act(async () => result.current.setEmail('typo@example.com'));
  await act(async () => result.current.sendCode());
  expect(result.current.resendIn).toBe(60);

  clock = 5_000;
  await act(async () => result.current.changeEmail());
  await act(async () => result.current.setEmail('anna@example.com'));
  expect(result.current.resendIn).toBe(0);
  await act(async () => result.current.sendCode());
  expect(send).toHaveBeenLastCalledWith('anna@example.com');
  expect(result.current.sentTo).toBe('anna@example.com');

  // Back to the first address within its cooldown: the countdown shows and nothing is sent.
  await act(async () => result.current.changeEmail());
  await act(async () => result.current.setEmail(' Typo@Example.com '));
  expect(result.current.resendIn).toBe(55);
  await act(async () => result.current.sendCode());
  expect(send).toHaveBeenCalledTimes(2);

  // Resending to the current address uses that address, whatever is typed in the field.
  clock = 70_000;
  await act(async () => result.current.setEmail('typo@example.com'));
  await act(async () => result.current.sendCode());
  expect(send).toHaveBeenLastCalledWith('typo@example.com');
});
