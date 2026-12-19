import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { MultiChoice, SingleChoice, Toggle } from '@/components/choices';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, FormScroll, type FormScrollRef, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ConsentToggle } from '@/features/consent/components/consent-toggle';
import { CountryField } from '@/features/countries';
import { usePaidMode } from '@/features/credits/use-paid-mode';
import { useListingConsent } from '@/features/consent/use-listing-consent';
import {
  FIELD_OF,
  firstErrorField,
  listingErrors,
  previewDraftStore,
  saveError,
  useDraftAutosave,
  type EditorField,
  type EditorListingStatus,
  type FieldErrors,
  type FormErrorKey,
} from '@/features/listing-editor';
import { useRulesGate } from '@/features/rules/use-rules-gate';
import { autosaveMyListing, getMyListing, pauseMyListing, saveMyListing, uploadPhoto } from '@/lib/api';
import { roughLocation } from '@/lib/location';
import {
  ALCOHOL,
  CHILD_AGE_BANDS,
  CHRONOTYPE,
  DIET,
  EXPENSES,
  LIVING,
  MOVE_IN,
  PARTNER_CHILDREN,
  PARTNER_PETS,
  PETS,
  RELOCATION,
  SMOKING,
  WORK_MODE,
} from '@/lib/options';
import { EMPTY_DRAFT, toDraft } from '@/lib/draft';
import type { ListingDraft, ListingStatus } from '@/lib/types';
import { useAuth } from '@/providers/auth';

/** An inline error under one field. */
function FieldError({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <ThemedText type="small" themeColor="danger">
      {text}
    </ThemedText>
  );
}

export default function EditorScreen() {
  const { t } = useTranslation();
  const paid = usePaidMode();
  const router = useRouter();
  const { session, refreshAccount } = useAuth();
  const me = session!.user.id;
  const [draft, setDraft] = useState<ListingDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<FormErrorKey | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [status, setStatus] = useState<EditorListingStatus>('unknown');
  const active = status === 'active';
  const rulesGate = useRulesGate();
  const consent = useListingConsent();
  const scroll = useRef<FormScrollRef>(null);
  const positions = useRef<Partial<Record<EditorField, number>>>({});
  const autosave = useDraftAutosave(draft, status, async (value) => {
    // Never changes the status, so it cannot unpublish a listing a Publish still in flight made active.
    await autosaveMyListing(me, value);
    await refreshAccount();
  });
  const { markSaved } = autosave;

  useEffect(() => {
    getMyListing(me)
      .then((row) => {
        const loaded = row ? toDraft(row) : EMPTY_DRAFT;
        markSaved(loaded);
        setDraft(loaded);
        setStatus(row ? (row.status as ListingStatus) : 'none');
      })
      // Status stays unknown: nothing is saved automatically over a listing she cannot see.
      .catch(() => {});
  }, [me, markSaved]);

  const clearError = (field: EditorField | undefined) => {
    if (field) setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  };

  const set = <K extends keyof ListingDraft>(key: K, value: ListingDraft[K]) => {
    clearError(FIELD_OF[key]);
    setDraft((d) => ({ ...d, [key]: value }));
  };

  /** Where a field sits in the form, so a failed publish can scroll to it. */
  const at = (field: EditorField) => ({
    style: { gap: Spacing.one },
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      positions.current[field] = e.nativeEvent.layout.y;
    },
  });

  const showErrors = (found: FieldErrors) => {
    setErrors(found);
    const first = firstErrorField(found);
    if (first) scroll.current?.scrollTo({ y: Math.max(0, (positions.current[first] ?? 0) - Spacing.three), animated: true });
  };

  const errorText = (field: EditorField) => (errors[field] ? t(`editor.errors.${errors[field]}`) : undefined);

  const addPhoto = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (picked.canceled) return;
    setBusy(true);
    setFormError(null);
    try {
      const path = await uploadPhoto(me, 'listing-photos', picked.assets[0].uri);
      set('photo_paths', [...draft.photo_paths, path].slice(0, 3));
    } catch {
      setFormError('generic');
    } finally {
      setBusy(false);
    }
  };

  const locateMe = async () => {
    setLocationDenied(false);
    try {
      const point = await roughLocation();
      if (point) setDraft((d) => ({ ...d, approx_lat: point.lat, approx_lng: point.lng }));
      else setLocationDenied(true);
    } catch {
      setLocationDenied(true);
    }
  };

  /** Pausing ends every open request, so she is told first who loses what. */
  const pause = () =>
    Alert.alert(t('editor.pauseTitle'), t(paid ? 'editor.pauseWarning' : 'editor.pauseWarningFree'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('editor.pause'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setFormError(null);
          try {
            await pauseMyListing(me);
            autosave.stop();
            router.back();
          } catch (e) {
            const refused = saveError(e);
            setFormError(refused.field ? 'generic' : refused.key);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  /**
   * The one action: checks every field and the consent here first and names what is missing,
   * then the community rules, then publishes (or saves an active listing). The database checks
   * the same again; what it refuses is shown at the field or under the button.
   */
  const publish = async () => {
    setFormError(null);
    const found = listingErrors(draft);
    if (!consent.canPublish) found.consent = consent.need === 'update_app' ? 'updateApp' : 'consent';
    showErrors(found);
    if (firstErrorField(found)) return;
    if (!(await rulesGate.ensure())) return;
    setBusy(true);
    try {
      await consent.record();
      await saveMyListing(me, draft, 'active');
      autosave.stop();
      setStatus('active');
      await refreshAccount();
      router.back();
    } catch (e) {
      const refused = saveError(e);
      if (refused.field === 'consent') consent.reload();
      if (refused.field) showErrors({ [refused.field]: refused.key });
      else setFormError(refused.key);
    } finally {
      setBusy(false);
    }
  };

  /** Shows the form as it is now, saved or not, the way other members would see it. */
  const openPreview = () => {
    previewDraftStore.set(me, draft);
    router.push('/listing-preview');
  };

  const section = (field: EditorField, children: ReactNode) => (
    <View {...at(field)}>
      {children}
      <FieldError text={errorText(field)} />
    </View>
  );

  return (
    <Screen style={{ padding: 0 }}>
      <FormScroll ref={scroll} contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
        {section(
          'title',
          <Field label={t('editor.titleField')} value={draft.title} onChangeText={(v) => set('title', v)} maxLength={80} />,
        )}
        {section(
          'about',
          <Field label={t('editor.about')} value={draft.about} onChangeText={(v) => set('about', v)} maxLength={2000} multiline />,
        )}
        {section(
          'lookingFor',
          <Field
            label={t('editor.lookingFor')}
            value={draft.looking_for}
            onChangeText={(v) => set('looking_for', v)}
            maxLength={2000}
            multiline
          />,
        )}
        {section(
          'country',
          <CountryField
            label={t('editor.country')}
            value={draft.country_code || null}
            onChange={(code) => set('country_code', code ?? '')}
          />,
        )}
        {section(
          'city',
          <Field label={t('editor.city')} value={draft.city} onChangeText={(v) => set('city', v)} maxLength={80} />,
        )}

        {draft.approx_lat !== null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <ThemedText type="small">{t('conditions.locationSet')}</ThemedText>
            <Button
              label={t('conditions.clearLocation')}
              variant="danger"
              onPress={() => setDraft((d) => ({ ...d, approx_lat: null, approx_lng: null }))}
            />
          </View>
        ) : (
          <Button label={t('conditions.useLocation')} variant="secondary" onPress={locateMe} />
        )}
        {locationDenied && (
          <ThemedText type="small" themeColor="danger">
            {t('filters.locationDenied')}
          </ThemedText>
        )}

        <ThemedText type="smallBold" themeColor="textSecondary">
          {t('conditions.target')}
        </ThemedText>
        {section(
          'targetCountry',
          <CountryField
            label={t('conditions.targetCountry')}
            value={draft.target_country_code}
            onChange={(code) => set('target_country_code', code)}
          />,
        )}
        {section(
          'targetCity',
          <Field
            label={t('conditions.targetCity')}
            value={draft.target_city ?? ''}
            onChangeText={(v) => set('target_city', v || null)}
            maxLength={80}
          />,
        )}

        <Toggle
          label={t('editor.hasChildren')}
          value={draft.has_children}
          onChange={(v) =>
            setDraft((d) => ({
              ...d,
              has_children: v,
              children_count: v ? Math.max(d.children_count, 1) : 0,
              children_age_bands: v ? d.children_age_bands : [],
            }))
          }
        />
        {draft.has_children && (
          <>
            <Field
              label={t('editor.childrenCount')}
              value={String(draft.children_count)}
              keyboardType="number-pad"
              maxLength={2}
              onChangeText={(v) => set('children_count', Math.min(Number(v.replace(/\D/g, '')) || 0, 10))}
            />
            <MultiChoice
              label={t('conditions.childAges')}
              options={CHILD_AGE_BANDS}
              values={draft.children_age_bands}
              onChange={(v) => set('children_age_bands', v)}
              labelFor={(v) => t(`options.childAge.${v}`)}
            />
          </>
        )}

        <ThemedText type="subtitle" style={{ fontSize: 20, lineHeight: 28 }}>
          {t('conditions.title')}
        </ThemedText>
        <SingleChoice
          label={t('conditions.partnerChildren')}
          options={PARTNER_CHILDREN}
          value={draft.partner_children}
          onChange={(v) => set('partner_children', v ?? 'any')}
          labelFor={(v) => t(`options.partnerChildren.${v}`)}
        />
        <MultiChoice
          label={t('conditions.pets')}
          options={PETS}
          values={draft.pets}
          onChange={(v) => set('pets', v)}
          labelFor={(v) => t(`options.pet.${v}`)}
        />
        <SingleChoice
          label={t('conditions.partnerPets')}
          options={PARTNER_PETS}
          value={draft.partner_pets}
          onChange={(v) => set('partner_pets', v ?? 'any')}
          labelFor={(v) => t(`options.partnerPets.${v}`)}
        />
        <Toggle label={t('conditions.petAllergy')} value={draft.pet_allergy} onChange={(v) => set('pet_allergy', v)} />
        <SingleChoice
          label={t('conditions.smoking')}
          options={SMOKING}
          value={draft.smoking}
          onChange={(v) => set('smoking', v)}
          labelFor={(v) => t(`options.smoking.${v}`)}
        />
        <SingleChoice
          label={t('conditions.alcohol')}
          options={ALCOHOL}
          value={draft.alcohol}
          onChange={(v) => set('alcohol', v)}
          labelFor={(v) => t(`options.alcohol.${v}`)}
        />
        <SingleChoice
          label={t('conditions.diet')}
          options={DIET}
          value={draft.diet}
          onChange={(v) => set('diet', v)}
          labelFor={(v) => t(`options.diet.${v}`)}
        />
        <SingleChoice
          label={t('conditions.chronotype')}
          options={CHRONOTYPE}
          value={draft.chronotype}
          onChange={(v) => set('chronotype', v)}
          labelFor={(v) => t(`options.chronotype.${v}`)}
        />
        <SingleChoice
          label={t('conditions.workMode')}
          options={WORK_MODE}
          value={draft.work_mode}
          onChange={(v) => set('work_mode', v)}
          labelFor={(v) => t(`options.workMode.${v}`)}
        />
        <SingleChoice
          label={t('conditions.living')}
          options={LIVING}
          value={draft.living_arrangement}
          onChange={(v) => set('living_arrangement', v)}
          labelFor={(v) => t(`options.living.${v}`)}
        />
        <SingleChoice
          label={t('conditions.relocation')}
          options={RELOCATION}
          value={draft.relocation}
          onChange={(v) => set('relocation', v)}
          labelFor={(v) => t(`options.relocation.${v}`)}
        />
        <SingleChoice
          label={t('conditions.moveIn')}
          options={MOVE_IN}
          value={draft.move_in}
          onChange={(v) => set('move_in', v)}
          labelFor={(v) => t(`options.moveIn.${v}`)}
        />
        <Toggle
          label={t('conditions.separateRooms')}
          value={draft.separate_rooms === true}
          onChange={(v) => set('separate_rooms', v)}
        />
        <SingleChoice
          label={t('conditions.expenses')}
          options={EXPENSES}
          value={draft.expenses}
          onChange={(v) => set('expenses', v)}
          labelFor={(v) => t(`options.expenses.${v}`)}
        />

        {section(
          'photos',
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {t('editor.photosNote')} ({draft.photo_paths.length}/3)
            </ThemedText>
            {draft.photo_paths.length < 3 && (
              <Button label={t('editor.addPhoto')} variant="secondary" onPress={addPhoto} disabled={busy} />
            )}
          </>,
        )}
        {(consent.need !== 'none' || errors.consent) &&
          section(
            'consent',
            <ConsentToggle
              need={consent.need}
              value={consent.ticked}
              onChange={(v) => {
                clearError('consent');
                consent.setTicked(v);
              }}
              active={active}
            />,
          )}
        {firstErrorField(errors) && <ThemedText themeColor="danger">{t('editor.errors.fixFields')}</ThemedText>}
        <Button label={active ? t('common.save') : t('editor.publish')} onPress={publish} disabled={busy} />
        <Button label={t('listingPreview.open')} variant="secondary" onPress={openPreview} />
        {active && <Button label={t('editor.pause')} variant="danger" onPress={pause} disabled={busy} />}
        {formError && (
          <ThemedText themeColor="danger">{t(formError === 'generic' ? 'common.error' : `editor.errors.${formError}`)}</ThemedText>
        )}
      </FormScroll>
    </Screen>
  );
}
