import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { routes } from '@/routes';
import { handleProfileLink } from '@/services/profiler';
import { router } from '@/services/router';

/**
 * TEMPORARY (B-20) dev tool, works in release: `tallyshop://dev/profile?start=<label>[&seconds=N]` /
 * `?stop=<label>` starts or dumps the Hermes sampling profiler (docs/PROFILING.md), then goes straight back.
 */
export default function ProfileLink() {
  const { start, stop, seconds } = useLocalSearchParams<{ start?: string; stop?: string; seconds?: string }>();
  useEffect(() => {
    handleProfileLink({ start, stop, seconds });
    if (router.canGoBack()) router.back();
    else router.replace(routes.overview());
  }, [start, stop, seconds]);
  return <View />;
}
