import { Stack } from 'expo-router';

import { Card, Screen, Text } from '@/ui/components';

/**
 * Próximo módulo (ver docs/ROADMAP.md):
 * 1. Subir la imagen del plano que da el salón (bucket wedding-files, tabla floor_plans).
 * 2. Poner mesas encima arrastrándolas; se guardan x/y entre 0 y 1 (seating_tables).
 * 3. Asignar invitados a cada mesa respetando reglas juntos/separados (seating_rules).
 */
export default function Mesas() {
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Mesas' }} />
      <Card>
        <Text variant="heading">Cuando tengan el plano del salón</Text>
        <Text tone="muted">
          Lo suben acá, ubican las mesas arriba del plano y sientan a los invitados. Las posiciones se guardan en
          proporción a la imagen, así sirve para cualquier salón.
        </Text>
      </Card>
    </Screen>
  );
}
