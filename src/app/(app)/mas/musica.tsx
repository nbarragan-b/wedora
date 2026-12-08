import { Stack } from 'expo-router';

import { Empty, Screen } from '@/ui/components';

/** Próximo módulo: tabla songs (ver docs/ROADMAP.md). */
export default function Musica() {
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Música' }} />
      <Empty text="Próximamente: canciones para cada momento y la lista de las que no pasar." />
    </Screen>
  );
}
