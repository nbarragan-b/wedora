import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';

import {
  guestStats,
  useHouseholds,
  useMarkRsvpSeen,
  useSetAttending,
  useSideTotals,
  type HouseholdWithGuests,
} from '@/features/guests';
import { useMembers } from '@/features/weddings';
import type { GuestSideTotals, Side, Wedding } from '@/lib/database.types';
import { attendanceSource, sideOptions } from '@/lib/labels';
import { normalizeName } from '@/lib/text';
import { useWedding } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Choice, Empty, ErrorText, Field, HeaderButton, Row, Screen, SkeletonList, Stat, Text } from '@/ui/components';
import { GuestRow } from '@/ui/GuestRow';

type Filter = 'all' | 'yes' | 'pending' | 'no';
const NO_GROUP = '__none__';

export default function Invitados() {
  const w = useWedding();
  const q = useHouseholds(w.id);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [side, setSide] = useState<Side | 'all'>('all');
  const [group, setGroup] = useState('all');
  const households = q.data ?? [];
  const totals = useSideTotals(w.id).data ?? [];
  const groups = [...new Set(households.map((h) => h.group_name).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b));
  const hasNoGroup = households.some((h) => !h.group_name);
  const s = guestStats(households);
  const members = useMembers(w.id).data;
  const memberNames = new Map((members ?? []).map((m) => [m.user_id, m.display_name]));

  // Los filtros se combinan: lado, grupo, búsqueda (sin tildes) y asistencia.
  const term = normalizeName(search);
  const visible = households.filter((h) => {
    if (side !== 'all' && h.side !== side) return false;
    if (group !== 'all' && (h.group_name ?? NO_GROUP) !== group) return false;
    const text = normalizeName([h.name, h.group_name, ...h.guests.map((g) => g.name)].join(' '));
    if (term && !text.includes(term)) return false;
    if (filter === 'yes') return h.guests.some((g) => g.attending === true);
    if (filter === 'no') return h.guests.some((g) => g.attending === false);
    if (filter === 'pending') return h.guests.some((g) => g.attending == null);
    return true;
  });

  return (
    <Screen>
      <Stack.Screen
        options={{ headerRight: () => <HeaderButton title="Agregar invitación" onPress={() => router.push('/invitados/familia')} /> }}
      />
      <Row style={{ flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        {/* Como en el Inicio y en "Por lado": sin contar a los que avisaron que no vienen. */}
        <Stat label="Personas" value={`${s.coming}${w.expected_guests ? ` de ${w.expected_guests}` : ''}`} />
        <Stat label="Confirmadas" value={String(s.yes)} tone="good" />
        <Stat label="Sin responder" value={String(s.pending)} />
        <Stat label="No vienen" value={String(s.no)} />
      </Row>
      {households.length ? <SideTotals w={w} totals={totals} /> : null}
      <Field label="Buscar" value={search} onChangeText={setSearch} placeholder="Nombre, familia o grupo" />
      <Choice
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'yes', label: 'Confirmados' },
          { value: 'pending', label: 'Sin responder' },
          { value: 'no', label: 'No vienen' },
        ]}
      />
      <Choice
        value={side}
        onChange={setSide}
        options={[{ value: 'all' as const, label: 'Todos los lados' }, ...sideOptions(w)]}
      />
      {groups.length ? (
        <Choice
          value={group}
          onChange={setGroup}
          options={[
            { value: 'all', label: 'Todos los grupos' },
            ...groups.map((g) => ({ value: g, label: g })),
            ...(hasNoGroup ? [{ value: NO_GROUP, label: 'Sin grupo' }] : []),
          ]}
        />
      ) : null}
      <ErrorText error={q.error} />
      {q.isPending ? (
        <SkeletonList count={3} height={180} />
      ) : visible.length ? (
        visible.map((h) => <HouseholdCard key={h.id} h={h} w={w} memberNames={memberNames} />)
      ) : (
        <Empty
          text={
            households.length
              ? 'Nadie coincide con la búsqueda o los filtros.'
              : 'Cargá cada invitación (familia o pareja) con sus personas. Después mandás el link de confirmación por WhatsApp.'
          }
        />
      )}
    </Screen>
  );
}

/** "Nicolás: 96 de 110 · 71 confirmadas". Los que avisaron que no vienen no cuentan en la lista. */
function SideTotals({ w, totals }: { w: Wedding; totals: GuestSideTotals[] }) {
  const bySide = new Map(totals.map((t) => [t.side, t]));
  return (
    <Card>
      <Text variant="heading">Por lado</Text>
      {sideOptions(w).map((o) => {
        const t = bySide.get(o.value);
        const listed = Number(t?.listed ?? 0);
        const confirmed = Number(t?.confirmed ?? 0);
        const quota = o.value === 'a' ? w.guest_quota_a : o.value === 'b' ? w.guest_quota_b : null;
        if (o.value === 'both' && !t) return null;
        return (
          <View key={o.value}>
            <Text>
              <Text style={{ fontWeight: '600' }}>{o.label}:</Text> {quota != null ? `${listed} de ${quota}` : listed} ·{' '}
              {confirmed} {confirmed === 1 ? 'confirmada' : 'confirmadas'}
            </Text>
            {quota != null && listed > quota ? (
              <Text variant="small" tone="warn">
                Se pasa del cupo por {listed - quota}.
              </Text>
            ) : null}
          </View>
        );
      })}
      <Text variant="small" tone="muted">
        Sin contar a los que avisaron que no vienen.
      </Text>
    </Card>
  );
}

function HouseholdCard({ h, w, memberNames }: { h: HouseholdWithGuests; w: Wedding; memberNames: Map<string, string> }) {
  const setAttending = useSetAttending(w.id);
  const markSeen = useMarkRsvpSeen(w.id);
  const side = sideOptions(w).find((o) => o.value === h.side)?.label;
  const createdBy = h.created_by ? memberNames.get(h.created_by) : undefined;
  const [copied, setCopied] = useState(false);

  const shareLink = async () => {
    const base = process.env.EXPO_PUBLIC_WEB_URL ?? '';
    const link = `${base}/rsvp/${h.rsvp_token}`;
    const names = [w.partner_a_name, w.partner_b_name].filter(Boolean).join(' y ');
    const message = `¡Hola! Confirmá si venís a la boda de ${names} acá: ${link}`;
    if (Platform.OS === 'web') {
      await navigator.clipboard?.writeText(message);
      setCopied(true);
    } else {
      await Share.share({ message });
    }
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityHint="Abre la invitación"
          onPress={() => router.push({ pathname: '/invitados/[id]', params: { id: h.id } })}>
          <Text style={{ fontWeight: '600' }}>{h.name} ›</Text>
          <Text variant="small" tone="muted">
            {[side, h.group_name, h.responded_at ? 'respondió' : null].filter(Boolean).join(' · ')}
          </Text>
          {createdBy ? (
            <Text variant="small" tone="muted" style={{ fontSize: 12 }}>
              Cargado por {createdBy}
            </Text>
          ) : null}
        </Pressable>
        <Button title={copied ? 'Copiado' : 'Mandar link'} variant="link" onPress={shareLink} />
      </Row>
      {h.rsvp_changed_at ? (
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Badge text="Cambió su respuesta" tone="warn" />
          <Button title="Marcar como visto" variant="link" onPress={() => markSeen.mutate(h.id)} loading={markSeen.isPending} />
        </Row>
      ) : null}
      {h.guests.map((g) => (
        <GuestRow
          key={g.id}
          g={g}
          source={attendanceSource(g, memberNames)}
          onSet={(attending) => setAttending.mutate({ guestId: g.id, attending })}
        />
      ))}
    </Card>
  );
}
