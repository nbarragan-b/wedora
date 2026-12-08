import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { useHouseholds, useMarkRsvpSeen, useRsvpResponses, useSetAttending } from '@/features/guests';
import { useMembers } from '@/features/weddings';
import type { RsvpResponse } from '@/lib/database.types';
import { formatShortDate, localDate } from '@/lib/dates';
import { attendanceSource, label, MENUS, sideOptions } from '@/lib/labels';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Empty, ErrorText, Screen, SectionTitle, SkeletonList, Text } from '@/ui/components';
import { GuestRow } from '@/ui/GuestRow';

/** Una invitación: sus personas, de dónde salió cada respuesta y el historial del link. */
export default function Invitacion() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const w = useWedding();
  const h = useHouseholds(w.id).data?.find((x) => x.id === id);
  const responses = useRsvpResponses(id);
  const members = useMembers(w.id).data ?? [];
  const memberNames = new Map(members.map((m) => [m.user_id, m.display_name]));
  const setAttending = useSetAttending(w.id);
  const markSeen = useMarkRsvpSeen(w.id);

  if (!h) return <Screen><Empty text="Invitación no encontrada." /></Screen>;
  const side = sideOptions(w).find((o) => o.value === h.side)?.label;

  return (
    <Screen>
      <Stack.Screen options={{ title: h.name }} />
      <Text tone="muted">{[side ? `De parte de ${side}` : null, h.group_name].filter(Boolean).join(' · ')}</Text>
      {h.rsvp_changed_at ? (
        <Card>
          <Badge text="Cambió su respuesta" tone="warn" />
          <Text variant="small" tone="muted">
            La familia cambió por el link algo que ya había respondido. Mirá el historial abajo.
          </Text>
          <Button title="Marcar como visto" variant="link" onPress={() => markSeen.mutate(h.id)} loading={markSeen.isPending} />
        </Card>
      ) : null}

      <SectionTitle title="Personas" />
      <ErrorText error={setAttending.error} />
      {h.guests.map((g) => (
        <GuestRow
          key={g.id}
          g={g}
          source={attendanceSource(g, memberNames)}
          onSet={(attending) => setAttending.mutate({ guestId: g.id, attending })}
        />
      ))}
      <Button
        title="Editar invitación"
        variant="secondary"
        onPress={() => router.push({ pathname: '/invitados/familia', params: { id: h.id } })}
      />

      <SectionTitle title="Historial de respuestas" />
      <ErrorText error={responses.error} />
      {responses.data?.length ? (
        responses.data.map((r) => <ResponseCard key={r.id} r={r} />)
      ) : (
        responses.isPending ? <SkeletonList count={1} height={110} /> : <Empty text="Todavía no respondieron por el link." />
      )}
    </Screen>
  );
}

function ResponseCard({ r }: { r: RsvpResponse }) {
  const at = new Date(r.created_at);
  return (
    <Card>
      <Text style={{ fontWeight: '600' }}>
        {formatShortDate(localDate(r.created_at))} · {at.toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit', hour12: false })}
      </Text>
      {r.answers.map((a) => (
        <View key={a.id}>
          <Text>
            {a.name}:{' '}
            <Text tone={a.attending ? 'good' : 'accent'}>
              {a.attending ? `viene · ${label(MENUS, a.menu).toLowerCase()}` : 'no viene'}
            </Text>
          </Text>
          {a.dietary_notes ? (
            <Text variant="small" tone="muted">
              {a.dietary_notes}
            </Text>
          ) : null}
        </View>
      ))}
    </Card>
  );
}
