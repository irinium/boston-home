// The design system's typefaces (T65): Literata for headings, Inter for text.
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Literata_500Medium, Literata_600SemiBold } from '@expo-google-fonts/literata';
import { useFonts } from 'expo-font';

/** True once the fonts are ready, or failed: then the system font stands in rather than blocking the app. */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Literata_500Medium,
    Literata_600SemiBold,
  });
  return loaded || error != null;
}
