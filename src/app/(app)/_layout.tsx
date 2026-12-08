import { Stack } from 'expo-router';
import { View } from 'react-native';

import { useIsDesktop, useStackOptions } from '@/ui/AppHeader';
import { Sidebar } from '@/ui/Sidebar';

// Las pestañas siempre quedan debajo: Ajustes se abre encima, con flecha de volver.
export const unstable_settings = { anchor: '(tabs)' };

/**
 * En el teléfono: las pestañas abajo (ver (tabs)/_layout.tsx) y Ajustes desde el engranaje del Inicio.
 * En escritorio (1024 px o más): barra lateral fija a la izquierda y el contenido a la derecha.
 */
export default function AppLayout() {
  const desktop = useIsDesktop();
  const options = useStackOptions();
  const stack = (
    <Stack screenOptions={options}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="ajustes/index" options={{ title: 'Ajustes', headerBackTitle: 'Volver' }} />
      {/* Links viejos de "Más": redirigen a Ajustes. */}
      <Stack.Screen name="mas/index" options={{ headerShown: false }} />
      <Stack.Screen name="mas/[...rest]" options={{ headerShown: false }} />
    </Stack>
  );
  if (!desktop) return stack;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <Sidebar />
      <View style={{ flex: 1 }}>{stack}</View>
    </View>
  );
}
