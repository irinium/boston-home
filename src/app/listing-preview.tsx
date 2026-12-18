import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

import { ListingCardContent } from '@/components/listing-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ListingDetailView } from '@/features/listing-detail/components/listing-detail-view';
import { previewDraftStore, previewListing } from '@/features/listing-editor';
import { signedPhotoUrls } from '@/lib/api';
import { useAuth } from '@/providers/auth';

const noop = () => {};

/**
 * Her listing as other members see it, from the editor's current (possibly unsaved) form: the
 * search card and the listing page, with photos as a trusted viewer sees them. Read-only.
 */
export default function ListingPreviewScreen() {
  const { t } = useTranslation();
  const { session, account } = useAuth();
  // Read once: the preview shows the form as it was when she opened it, and only to its owner.
  const [draft] = useState(() => previewDraftStore.get(session?.user.id));
  const item = useMemo(
    () => (draft ? previewListing(draft, { age_band: account?.age_band ?? null, languages: account?.languages ?? [] }) : null),
    [draft, account?.age_band, account?.languages],
  );
  const [photos, setPhotos] = useState<string[]>([]);

  useEffect(() => {
    if (!draft || draft.photo_paths.length === 0) return;
    let current = true;
    signedPhotoUrls('listing-photos', draft.photo_paths)
      .then((urls) => current && setPhotos(urls))
      // Without photos the preview still shows everything else.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [draft]);

  if (!item) {
    return (
      <Screen>
        <ThemedText>{t('listingPreview.empty')}</ThemedText>
      </Screen>
    );
  }

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        <Card>
          <ThemedText type="smallBold">{t('listingPreview.title')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('listingPreview.note')}
          </ThemedText>
        </Card>

        <ThemedText type="subtitle" style={{ fontSize: 20, lineHeight: 28 }}>
          {t('listingPreview.inSearch')}
        </ThemedText>
        <ListingCardContent item={item} />

        <ThemedText type="subtitle" style={{ fontSize: 20, lineHeight: 28 }}>
          {t('listingPreview.page')}
        </ThemedText>
        <ListingDetailView item={item} photos={photos} trusted />
        {/* Shown as others see it, but it does nothing here; report and block are not shown. */}
        <Button label={t('listing.sendRequest')} onPress={noop} disabled />
      </ScrollView>
    </Screen>
  );
}
