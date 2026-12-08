import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';

import { guestStats, useHouseholds, useSetAttending, type HouseholdWithGuests } from '@/features/guests';
import type { Guest, Wedding } from '@/lib/database.types';
import { sideOptions } from '@/lib/labels';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Card, Choice, Empty, ErrorText, Field, Row, Screen, Stat, Text } from '@/ui/components';
import { useColors } from '@/ui/theme';

type Filter = 'all' | 'yes' | 'pending' | 'no';

export default function Invitados() {
  const w = useWedding();
  const q = useHouseholds(w.id);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const households = q.data ?? [];
  const s = guestStats(households);

  const term = search.trim().toLowerCase();
  const visible = households.filter((h) => {
    const text = [h.name, h.group_name, ...h.guests.map((g) => g.name)].join(' ').toLowerCase();
    if (term && !text.includes(term)) return false;
    if (filter === 'yes') return h.guests.some((g) => g.attending === true);
    if (filter === 'no') return h.guests.some((g) => g.attending === false);
    if (filter === 'pending') return h.guests.some((g) => g.attending == null);
    return true;
  });

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="title">Invitados</Text>
        <Button title="Agregar" onPress={() => router.push('/invitados/familia')} />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <Stat label="Personas" value={`${s.total}${w.expected_guests ? ` de ${w.expected_guests}` : ''}`} />
        <Stat label="Confirmadas" value={String(s.yes)} tone="good" />
        <Stat label="Sin responder" value={String(s.pending)} />
        <Stat label="No vienen" value={String(s.no)} />
      </Row>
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
      <ErrorText error={q.error} />
      {visible.length ? (
        visible.map((h) => <HouseholdCard key={h.id} h={h} w={w} />)
      ) : (
        <Empty
          text={
            households.length
              ? 'Nadie coincide con la búsqueda.'
              : 'Cargá cada invitación (familia o pareja) con sus personas. Después mandás el link de confirmación por WhatsApp.'
          }
        />
      )}
    </Screen>
  );
}

function HouseholdCard({ h, w }: { h: HouseholdWithGuests; w: Wedding }) {
  const setAttending = useSetAttending(w.id);
  const side = sideOptions(w).find((o) => o.value === h.side)?.label;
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
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600' }}>{h.name}</Text>
          <Text variant="small" tone="muted">
            {[side, h.group_name, h.responded_at ? 'respondió' : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Button title={copied ? 'Copiado' : 'Mandar link'} variant="link" onPress={shareLink} />
      </Row>
      {h.guests.map((g) => (
        <GuestRow key={g.id} g={g} onCycle={() => setAttending.mutate({ guestId: g.id, attending: next(g.attending) })} />
      ))}
    </Card>
  );
}

const next = (a: boolean | null) => (a == null ? true : a ? false : null);

function GuestRow({ g, onCycle }: { g: Guest; onCycle: () => void }) {
  const c = useColors();
  const label = g.attending == null ? 'Sin responder' : g.attending ? 'Viene' : 'No viene';
  const color = g.attending == null ? c.muted : g.attending ? c.good : c.accent;
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
      <Text>
        {g.name}
        {g.is_child ? ' (niño/a)' : ''}
      </Text>
      <Pressable accessibilityRole="button" accessibilityHint="Cambia la asistencia" onPress={onCycle} hitSlop={8}>
        <Text style={{ color, fontWeight: '600' }}>{label}</Text>
      </Pressable>
    </Row>
  );
}
