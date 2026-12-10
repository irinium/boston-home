import { fireEvent, render, screen } from '@testing-library/react-native';

import { ModalClose } from '@/components/modal-close';

import { mockRouter } from '../../../test/expo-router-mock';

it('closes the sheet', async () => {
  await render(<ModalClose />);
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  expect(mockRouter.back).toHaveBeenCalled();
});
