import { act, render } from '@testing-library/react-native';

import { useEmailLocale } from './use-email-locale';

function Probe({ userId, save }: { userId?: string; save: jest.Mock }) {
  useEmailLocale(userId, save);
  return null;
}

it('saves the app language once she is signed in', async () => {
  const save = jest.fn().mockResolvedValue(undefined);
  const view = await render(<Probe save={save} />);
  expect(save).not.toHaveBeenCalled();
  await view.rerender(<Probe userId="u1" save={save} />);
  expect(save).toHaveBeenCalledWith({ locale: 'en' });
});

it('ignores failures', async () => {
  const save = jest.fn().mockRejectedValue(new Error('offline'));
  await render(<Probe userId="u1" save={save} />);
  await act(async () => {});
  expect(save).toHaveBeenCalled();
});
