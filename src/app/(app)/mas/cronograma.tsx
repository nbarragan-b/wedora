import { Stack } from 'expo-router';

import { Empty, Screen } from '@/ui/components';

/** Próximo módulo: tabla timeline_items (ver docs/ROADMAP.md). */
export default function Cronograma() {
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Cronograma del día' }} />
      <Empty text="Próximamente: los horarios de la noche, con qué pasa ahora y qué sigue." />
    </Screen>
  );
}
