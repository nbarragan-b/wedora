import { router, type Href } from 'expo-router';

import { useAuth } from '@/providers/AuthProvider';
import { useThemePreference } from '@/providers/ThemePreferenceProvider';
import { useWeddingState } from '@/providers/WeddingProvider';
import { Button, Card, Choice, Screen, Text } from '@/ui/components';

// Mesas, cronograma y música vuelven acá cuando estén hechas (docs/ROADMAP.md).
const ITEMS: { title: string; hint: string; href: Href }[] = [
  { title: 'Datos de la boda', hint: 'Fecha, presupuesto, tipo de cambio, cupos y fecha límite para confirmar', href: '/ajustes/boda' },
  { title: 'Equipo', hint: 'Tu pareja y la planner', href: '/ajustes/equipo' },
  { title: 'Calendario', hint: 'Pagos, tareas y la boda en el calendario de tu teléfono', href: '/ajustes/calendario' },
];

/** Ajustes: se abre desde el engranaje del Inicio (teléfono) o desde la barra lateral (escritorio). */
export default function Ajustes() {
  const { signOut, session } = useAuth();
  const { weddings, wedding, selectWedding } = useWeddingState();
  const { preference, setPreference } = useThemePreference();

  return (
    <Screen>
      {ITEMS.map((i) => (
        <Card key={i.title} onPress={() => router.push(i.href)}>
          <Text style={{ fontWeight: '600' }}>{i.title}</Text>
          <Text variant="small" tone="muted">
            {i.hint}
          </Text>
        </Card>
      ))}

      <Card>
        <Text style={{ fontWeight: '600' }}>Apariencia</Text>
        <Text variant="small" tone="muted">
          Se guarda en este dispositivo.
        </Text>
        <Choice
          value={preference}
          onChange={setPreference}
          options={[
            { value: 'system', label: 'Como el sistema' },
            { value: 'light', label: 'Claro' },
            { value: 'dark', label: 'Oscuro' },
          ]}
        />
      </Card>

      {weddings.length > 1 ? (
        <Card>
          <Text style={{ fontWeight: '600' }}>Cambiar de boda</Text>
          {weddings.map((w) => (
            <Button
              key={w.id}
              variant={w.id === wedding?.id ? 'secondary' : 'link'}
              title={[w.partner_a_name, w.partner_b_name].filter(Boolean).join(' & ')}
              onPress={() => selectWedding(w.id)}
            />
          ))}
        </Card>
      ) : null}

      <Text variant="small" tone="muted">
        Sesión: {session?.user.email}
      </Text>
      <Button title="Cerrar sesión" variant="secondary" onPress={signOut} />
    </Screen>
  );
}
