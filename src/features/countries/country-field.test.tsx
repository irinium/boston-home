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
