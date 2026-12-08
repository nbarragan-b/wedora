import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { Menu, RsvpGuest } from '@/lib/database.types';
import { formatLongDate } from '@/lib/dates';
import { MENUS } from '@/lib/labels';
import { supabase } from '@/lib/supabase';
import { Button, Card, Choice, Empty, ErrorText, Field, Loading, Screen, Text } from '@/ui/components';

type Answer = { attending: boolean | null; menu: Menu; dietary_notes: string };

/** Página pública: cada familia confirma desde el link que le llega por WhatsApp. */
export default function Rsvp() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const q = useQuery({
    queryKey: ['rsvp', token],
    queryFn: async () => {
      const res = await supabase.rpc('rsvp_get', { p_token: token });
      if (res.error) throw new Error(res.error.message);
      return res.data; // null si el link no existe
    },
  });
  // Lo que la persona cambió en esta visita, encima de lo que ya estaba guardado.
  const [edits, setEdits] = useState<Record<string, Partial<Answer>>>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.isPending) return <Loading />;
  if (!q.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Confirmación' }} />
        <ErrorText error={q.error} />
        <Empty text="Este link no es válido. Pedile uno nuevo a los novios." />
      </Screen>
    );
  }

  const data = q.data;
  const names = [data.wedding.partner_a_name, data.wedding.partner_b_name].filter(Boolean).join(' y ');
  const answer = (g: RsvpGuest): Answer => ({
    attending: g.attending,
    menu: g.menu,
    dietary_notes: g.dietary_notes ?? '',
    ...edits[g.id],
  });
  const set = (id: string, patch: Partial<Answer>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const complete = data.guests.every((g) => answer(g).attending != null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('rsvp_submit', {
      p_token: token,
      p_answers: data.guests.map((g) => ({ id: g.id, ...answer(g) })),
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: `Boda de ${names}` }} />
      <Text variant="title">Boda de {names}</Text>
      <Text tone="muted">
        {[formatLongDate(data.wedding.wedding_date), data.wedding.venue].filter(Boolean).join(' · ')}
      </Text>
      {sent ? (
        <Card>
          <Text variant="heading">¡Gracias, {data.household}!</Text>
          <Text>Recibimos tu respuesta. Si cambia algo, podés volver a este link.</Text>
        </Card>
      ) : (
        <>
          <Text>Hola {data.household}, ¿vienen?</Text>
          {data.guests.map((g) => {
            const a = answer(g);
            return (
              <Card key={g.id}>
                <Text variant="heading">{g.name}</Text>
                <Choice
                  value={a.attending == null ? '' : a.attending ? 'yes' : 'no'}
                  onChange={(v) => set(g.id, { attending: v === 'yes' })}
                  options={[
                    { value: 'yes', label: 'Voy' },
                    { value: 'no', label: 'No voy' },
                  ]}
                />
                {a.attending ? (
                  <View style={{ gap: 8 }}>
                    <Choice label="Menú" value={a.menu} onChange={(v) => set(g.id, { menu: v })} options={MENUS} />
                    <Field
                      label="Alergias o algo a tener en cuenta"
                      value={a.dietary_notes}
                      onChangeText={(t) => set(g.id, { dietary_notes: t })}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
          <ErrorText error={error} />
          <Button title="Enviar respuesta" onPress={submit} loading={busy} disabled={!complete} />
        </>
      )}
    </Screen>
  );
}
