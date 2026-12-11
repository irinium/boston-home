import { fireEvent, render, screen } from '@testing-library/react-native';

import { CountryField } from './country-field';

it('shows the chosen country by name, suggests by name and clears with empty text', async () => {
  const onChange = jest.fn();
  await render(<CountryField label="Country" value="PL" onChange={onChange} />);
  expect(screen.getByLabelText('Country').props.value).toBe('Poland');

  await fireEvent.changeText(screen.getByLabelText('Country'), 'Ger');
  await fireEvent.press(screen.getByText('Germany'));
  expect(onChange).toHaveBeenLastCalledWith('DE');

  await fireEvent.changeText(screen.getByLabelText('Country'), '');
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it('says when nothing matches, skips excluded countries and restores the name after an empty blur', async () => {
  const onChange = jest.fn();
  await render(<CountryField label="Country" value={null} exclude={['UA']} onChange={onChange} />);
  expect(screen.getByLabelText('Country').props.placeholder).toBe('Start typing a country name');
  await fireEvent.changeText(screen.getByLabelText('Country'), 'Ukr');
  expect(screen.getByText('No country matches.')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Country'), '');
  await fireEvent(screen.getByLabelText('Country'), 'blur');
  expect(screen.queryByText('No country matches.')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it('takes a code or full name typed without picking, and otherwise shows the chosen country again', async () => {
  const onChange = jest.fn();
  const { rerender } = await render(<CountryField label="Country" value="DE" onChange={onChange} />);
  await fireEvent.changeText(screen.getByLabelText('Country'), 'pl');
  await fireEvent(screen.getByLabelText('Country'), 'blur');
  expect(onChange).toHaveBeenLastCalledWith('PL');

  await rerender(<CountryField label="Country" value="PL" onChange={onChange} />);
  await fireEvent.changeText(screen.getByLabelText('Country'), 'Pola');
  await fireEvent(screen.getByLabelText('Country'), 'blur');
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Country').props.value).toBe('Poland');
});
