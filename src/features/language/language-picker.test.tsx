import { act, fireEvent, render, screen } from '@testing-library/react-native';

import i18n from '@/i18n';

import { LanguagePicker } from './language-picker';

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage('en');
  });
});

it('switches the app language at once and remembers it', async () => {
  const save = jest.fn().mockResolvedValue(undefined);
  await render(<LanguagePicker save={save} />);
  expect(screen.getByText('Language · Мова')).toBeOnTheScreen();
  expect(screen.getByRole('checkbox', { name: 'English' })).toBeChecked();
  await act(async () => {
    fireEvent.press(screen.getByText('Українська'));
  });
  expect(i18n.language).toBe('uk');
  expect(save).toHaveBeenCalledWith('uk');
  expect(screen.getByText('Мова · Language')).toBeOnTheScreen();
  expect(screen.getByRole('checkbox', { name: 'Українська' })).toBeChecked();
});

it('says so when the choice cannot be remembered', async () => {
  const save = jest.fn().mockRejectedValue(new Error('locked'));
  await render(<LanguagePicker save={save} />);
  await act(async () => {
    fireEvent.press(screen.getByText('English'));
  });
  expect(screen.getByText(/could not be remembered/)).toBeOnTheScreen();
});

it('shows only the chips inline, still labelled for screen readers', async () => {
  const save = jest.fn().mockResolvedValue(undefined);
  await render(<LanguagePicker save={save} variant="inline" />);
  expect(screen.getByTestId('language-inline')).toBeOnTheScreen();
  expect(screen.queryByText('Language · Мова')).toBeNull();
  expect(screen.getByLabelText('Language · Мова')).toBeOnTheScreen();
  await act(async () => {
    fireEvent.press(screen.getByText('Українська'));
  });
  expect(save).toHaveBeenCalledWith('uk');
});
