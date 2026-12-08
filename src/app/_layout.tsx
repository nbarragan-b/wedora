import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CACHE_BUSTER, queryClient, queryPersister } from '@/lib/queryClient';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { WeddingProvider, useWeddingState } from '@/providers/WeddingProvider';
import { SetupNeeded } from '@/ui/SetupNeeded';
import { palette } from '@/ui/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = scheme === 'dark' ? palette.dark : palette.light;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.bg, text: c.text, border: c.border },
  };

  useEffect(() => {
    if (!isSupabaseConfigured) SplashScreen.hideAsync();
  }, []);
  if (!isSupabaseConfigured) return <SetupNeeded />;

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: queryPersister, buster: CACHE_BUSTER, maxAge: 1000 * 60 * 60 * 24 * 7 }}>
        <ThemeProvider value={theme}>
          <AuthProvider>
            <WeddingProvider>
              <StatusBar style="auto" />
              <RootStack />
            </WeddingProvider>
          </AuthProvider>
        </ThemeProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

function RootStack() {
  const { session, loading } = useAuth();
  const { wedding, loading: loadingWedding } = useWeddingState();
  const ready = !loading && !loadingWedding;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const signedIn = !!session;
  const hasWedding = !!wedding;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !hasWedding}>
        <Stack.Screen name="bienvenida" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasWedding}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Pública: la abren los invitados desde WhatsApp, sin cuenta. */}
      <Stack.Screen name="rsvp/[token]" />
    </Stack>
  );
}
