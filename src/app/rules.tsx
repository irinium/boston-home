import { useLocalSearchParams, useRouter } from 'expo-router';

import { RulesForm } from '@/features/rules/components/rules-form';

export default function RulesScreen() {
  const router = useRouter();
  const { need } = useLocalSearchParams<{ need?: string }>();
  return <RulesForm outdated={need === 'update_app'} onAccepted={() => router.back()} />;
}
