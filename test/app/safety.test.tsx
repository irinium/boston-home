import { render, screen } from '@testing-library/react-native';

import SafetyScreen from '@/app/safety';

it('shows the safety tips', async () => {
  await render(<SafetyScreen />);
  expect(screen.getByText('Meet in a public place first')).toBeOnTheScreen();
  expect(screen.getByText('Never send money')).toBeOnTheScreen();
  expect(screen.getByText('Keep your address private')).toBeOnTheScreen();
});
