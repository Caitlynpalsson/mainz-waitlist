import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { InstallPrompt } from '../src/components/InstallPrompt';
import { SiteExtras } from '../src/components/SiteExtras';
import { LocationSheet } from '../src/components/LocationSheet';
import { bootNative } from '../src/lib/nativeShell';
import { PlaceProvider } from '../src/lib/place';
import { StoreProvider } from '../src/lib/store';
import { usePageTitle } from '../src/lib/pageTitle';

const TITLES: Record<string, string> = {
  '/': 'the main course',
  '/farms': 'farms',
  '/bag': 'your bag',
  '/you': 'you',
  '/help': 'help',
  '/for-farmers': 'for farmers',
  '/apply': 'apply',
  '/standard': 'the standard',
  '/reps': 'sell with us',
  '/checkout': 'checkout',
};

function RouteTitle() {
  const path = usePathname();
  usePageTitle(TITLES[path] || 'the main course');
  return null;
}

export default function RootLayout() {
  const [ready] = useFonts({
    Inter: require('../assets/fonts/Inter.ttf'),
    Scr: require('../assets/fonts/MonsieurLaDoulaise-Regular.ttf'),
  });
  useEffect(() => {
    void bootNative((path) => router.push(path as never));
  }, []);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <PlaceProvider>
          <StatusBar style="dark" />
          <RouteTitle />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#ffffff' } }} />
          <LocationSheet />
          <InstallPrompt />
          <SiteExtras />
        </PlaceProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
