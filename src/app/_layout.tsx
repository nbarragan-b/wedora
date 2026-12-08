import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CACHE_BUSTER, queryClient, queryPersister } from '@/lib/queryClient';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { ThemePreferenceProvider, useScheme, useThemePreference } from '@/providers/ThemePreferenceProvider';
import { WeddingProvider, useWeddingState } from '@/providers/WeddingProvider';
import { SetupNeeded } from '@/ui/SetupNeeded';
import { palette } from '@/ui/theme';
import { TooltipProvider } from '@/ui/Tooltip';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    if (!isSupabaseConfigured) SplashScreen.hideAsync();
  }, []);
  if (!isSupabaseConfigured) return <SetupNeeded />;

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: queryPersister, buster: CACHE_BUSTER, maxAge: 1000 * 60 * 60 * 24 * 7 }}>
        <ThemePreferenceProvider>
          <ThemedApp />
        </ThemePreferenceProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Navegación y barra de estado con el esquema efectivo (Ajustes › Apariencia), no el del sistema directo. */
function ThemedApp() {
  const scheme = useScheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = palette[scheme];
  const theme = {
    ...base,
    colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.bg, text: c.text, border: c.border },
  };

  return (
    <ThemeProvider value={theme}>
      <AuthProvider>
        <WeddingProvider>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <TooltipProvider>
            <RootStack />
          </TooltipProvider>
        </WeddingProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

function RootStack() {
  const { session, loading } = useAuth();
  const { wedding, loading: loadingWedding } = useWeddingState();
  // También se espera la apariencia guardada, para no mostrar un instante el esquema equivocado.
  const { loaded: themeLoaded } = useThemePreference();
  const signedIn = !!session;
  const ready = !loading && themeLoaded && !(signedIn && loadingWedding);

  // La carga inicial (sesión, boda, apariencia) la tapa el splash. Después de eso la navegación no se
  // desmonta nunca: así no aparece una pantalla en blanco al entrar, al crear la boda o al cambiar de boda.
  const [booted, setBooted] = useState(false);
  if (ready && !booted) setBooted(true);
  useEffect(() => {
    if (booted) SplashScreen.hideAsync();
  }, [booted]);
  if (!booted) return null;

  // Recién entró y todavía no se sabe si tiene boda: sigue en el login (que muestra "Entrando…"),
  // en vez de mostrar un instante la bienvenida.
  const resolving = signedIn && loadingWedding;
  const hasWedding = !!wedding;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn || resolving}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !resolving && !hasWedding}>
        <Stack.Screen name="bienvenida" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !resolving && hasWedding}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Pública: la abren los invitados desde WhatsApp, sin cuenta. */}
      <Stack.Screen name="rsvp/[token]" />
    </Stack>
  );
}
