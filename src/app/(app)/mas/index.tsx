import { router, type Href } from 'expo-router';

import { useAuth } from '@/providers/AuthProvider';
import { useWeddingState } from '@/providers/WeddingProvider';
import { Button, Card, Screen, Text } from '@/ui/components';

const ITEMS: { title: string; hint: string; href: Href }[] = [
  { title: 'Datos de la boda', hint: 'Fecha, lugar, presupuesto y tipo de cambio', href: '/mas/boda' },
  { title: 'Equipo', hint: 'Tu pareja y la planner', href: '/mas/equipo' },
  { title: 'Mesas', hint: 'Plano del salón y quién se sienta dónde', href: '/mas/mesas' },
  { title: 'Cronograma del día', hint: 'Horarios de la noche', href: '/mas/cronograma' },
  { title: 'Música', hint: 'Canciones de cada momento', href: '/mas/musica' },
];

export default function Mas() {
  const { signOut, session } = useAuth();
  const { weddings, wedding, selectWedding } = useWeddingState();

  return (
    <Screen>
      <Text variant="title">Más</Text>
      {ITEMS.map((i) => (
        <Card key={i.title} onPress={() => router.push(i.href)}>
          <Text style={{ fontWeight: '600' }}>{i.title}</Text>
          <Text variant="small" tone="muted">
            {i.hint}
          </Text>
        </Card>
      ))}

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
