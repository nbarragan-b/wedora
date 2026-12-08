import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { Menu, RsvpData, RsvpGuest } from '@/lib/database.types';
import { formatLongDate, localDate } from '@/lib/dates';
import { label, MENUS } from '@/lib/labels';
import { supabase } from '@/lib/supabase';
import { FollowSystemScheme } from '@/providers/ThemePreferenceProvider';
import { Button, Card, Choice, Empty, ErrorText, Field, Loading, Screen, Text } from '@/ui/components';

type Answer = { attending: boolean | null; menu: Menu; dietary_notes: string };

/**
 * Página pública: cada familia confirma desde el link que le llega por WhatsApp.
 * La base valida todo; acá se muestra qué pasó (cerró, otro respondió en el medio, etc.).
 */
export default function RsvpScreen() {
  // No tiene la preferencia de Ajustes › Apariencia: sigue el sistema del invitado.
  return (
    <FollowSystemScheme>
      <Rsvp />
    </FollowSystemScheme>
  );
}

function Rsvp() {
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
  const [notice, setNotice] = useState<string | null>(null);

  if (q.isPending) return <Loading />;
  if (!q.data) {
    return (
      <Screen edges={['top', 'bottom']}>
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
    setNotice(null);
    const { error } = await supabase.rpc('rsvp_submit', {
      p_token: token,
      p_answers: data.guests.map((g) => {
        const a = answer(g);
        return { id: g.id, attending: a.attending === true, menu: a.menu, dietary_notes: a.dietary_notes };
      }),
      p_version: data.version,
    });
    setBusy(false);
    if (!error) {
      setEdits({});
      setSent(true);
      q.refetch();
    } else if (error.hint === 'rsvp_version') {
      // Otro de la familia respondió en el medio: se recarga lo que quedó guardado.
      setEdits({});
      await q.refetch();
      setNotice('Alguien de tu familia respondió recién: revisá y volvé a enviar.');
    } else if (error.hint === 'rsvp_closed') {
      await q.refetch();
    } else {
      setError(error.message);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Stack.Screen options={{ title: `Boda de ${names}` }} />
      <Text variant="title">Boda de {names}</Text>
      <Text tone="muted">
        {[formatLongDate(data.wedding.wedding_date), data.wedding.venue].filter(Boolean).join(' · ')}
      </Text>
      {data.closed ? (
        <Closed data={data} />
      ) : sent ? (
        <Card>
          <Text variant="heading">¡Gracias, {data.household}!</Text>
          <Text>Recibimos tu respuesta. Si cambia algo, podés volver a este link.</Text>
          <Button title="Modificar la respuesta" variant="link" onPress={() => setSent(false)} />
        </Card>
      ) : (
        <>
          {data.responded_at ? (
            <Card>
              <Text>
                Ya respondieron el {formatLongDate(localDate(data.responded_at)).toLowerCase()}. Si cambió algo, podés
                modificarlo.
              </Text>
            </Card>
          ) : (
            <Text>Hola {data.household}, ¿vienen?</Text>
          )}
          {data.deadline ? (
            <Text variant="small" tone="muted">
              Se puede responder hasta el {formatLongDate(data.deadline).toLowerCase()}.
            </Text>
          ) : null}
          {notice ? <Text tone="warn">{notice}</Text> : null}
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
                      maxLength={300}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
          <ErrorText error={error} />
          {!complete ? (
            <Text variant="small" tone="muted">
              Falta responder por {data.guests.filter((g) => answer(g).attending == null).map((g) => g.name).join(', ')}.
            </Text>
          ) : null}
          <Button title="Enviar respuesta" onPress={submit} loading={busy} disabled={!complete} />
        </>
      )}
    </Screen>
  );
}

/** Pasada la fecha límite: solo se ve lo que quedó. */
function Closed({ data }: { data: RsvpData }) {
  return (
    <>
      <Card>
        <Text variant="heading">La confirmación cerró, escribile a los novios</Text>
        <Text tone="muted">Esto es lo que quedó registrado:</Text>
      </Card>
      {data.guests.map((g) => (
        <Text key={g.id}>
          {g.name}:{' '}
          <Text tone="muted">
            {g.attending == null ? 'sin respuesta' : g.attending ? `viene · menú ${label(MENUS, g.menu).toLowerCase()}` : 'no viene'}
          </Text>
        </Text>
      ))}
    </>
  );
}
