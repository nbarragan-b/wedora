import { Stack } from 'expo-router';

import { useStackOptions } from '@/ui/AppHeader';

// La lista siempre queda debajo: aunque un detalle se abra desde otra pestaña, la flecha de volver lleva a ella.
// (En SDK 58 `initialRouteName` está deprecado: se usa `anchor`. Al navegar desde otra pestaña, con `withAnchor`.)
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  return (
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen name="index" options={{ title: 'Proveedores' }} />
    </Stack>
  );
}
