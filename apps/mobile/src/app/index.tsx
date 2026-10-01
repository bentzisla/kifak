import { Redirect } from 'expo-router';

import { useAppStore } from '@/data';

export default function Index() {
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  return <Redirect href={onboarded ? '/learn' : '/onboarding'} />;
}
