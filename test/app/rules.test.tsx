import { act, fireEvent, render, screen } from '@testing-library/react-native';

import RulesScreen from '@/app/rules';
import { acceptCommunityRules } from '@/features/rules/api';

import { mockRouter, setParams } from '../expo-router-mock';

jest.mock('@/features/rules/api', () => ({ acceptCommunityRules: jest.fn() }));

const accept = acceptCommunityRules as jest.Mock;
const acceptButton = () => screen.getByRole('button', { name: 'Accept and continue' });

beforeEach(() => {
  jest.clearAllMocks();
  setParams({ need: 'accept' });
  accept.mockResolvedValue(undefined);
});

it('shows the rules with nothing pre-ticked', async () => {
  await render(<RulesScreen />);
  expect(screen.getByText('Women only')).toBeOnTheScreen();
  expect(screen.getByText('No photos of children’s faces')).toBeOnTheScreen();
  expect(screen.getByLabelText('I confirm that I am 18 or older')).toHaveProp('value', false);
  expect(acceptButton()).toBeDisabled();
  expect(screen.getByText('Terms of Use')).toBeOnTheScreen();
});

it('records the acceptance once both boxes are ticked and goes back', async () => {
  await render(<RulesScreen />);
  await fireEvent(screen.getByLabelText('I confirm that I am 18 or older'), 'valueChange', true);
  expect(acceptButton()).toBeDisabled();
  await fireEvent(screen.getByLabelText('I accept the community rules'), 'valueChange', true);
  await fireEvent.press(acceptButton());
  expect(accept).toHaveBeenCalledWith(1, true);
  expect(mockRouter.back).toHaveBeenCalled();
});

it('explains an app update when the server rules are newer', async () => {
  setParams({ need: 'update_app' });
  await render(<RulesScreen />);
  expect(screen.getByText(/Please update the app/)).toBeOnTheScreen();
  expect(acceptButton()).toBeDisabled();
});

it('shows the outdated message or a generic error when accepting fails', async () => {
  await render(<RulesScreen />);
  await fireEvent(screen.getByLabelText('I confirm that I am 18 or older'), 'valueChange', true);
  await fireEvent(screen.getByLabelText('I accept the community rules'), 'valueChange', true);
  accept.mockRejectedValueOnce(new Error('rules_outdated'));
  await fireEvent.press(acceptButton());
  expect(await screen.findByText(/Please update the app/)).toBeOnTheScreen();
  accept.mockRejectedValueOnce(new Error('network'));
  await act(async () => fireEvent.press(acceptButton()));
  expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
  expect(mockRouter.back).not.toHaveBeenCalled();
});
