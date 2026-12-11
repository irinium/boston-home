import { renderHook } from '@testing-library/react-native';
import { useFonts } from 'expo-font';

import { useAppFonts } from './use-app-fonts';

jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
const fonts = useFonts as jest.Mock;

it('is ready once the fonts load, or when they fail (the system font stands in)', async () => {
  fonts.mockReturnValueOnce([false, null]);
  expect((await renderHook(() => useAppFonts())).result.current).toBe(false);
  fonts.mockReturnValueOnce([true, null]);
  expect((await renderHook(() => useAppFonts())).result.current).toBe(true);
  fonts.mockReturnValueOnce([false, new Error('offline')]);
  expect((await renderHook(() => useAppFonts())).result.current).toBe(true);
  expect(Object.keys(fonts.mock.calls[0]![0]).sort()).toEqual([
    'Inter_400Regular', 'Inter_500Medium', 'Inter_600SemiBold', 'Literata_500Medium', 'Literata_600SemiBold',
  ]);
});
