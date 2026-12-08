import { useState } from 'react';

import { useClaimInvitations, useCreateWedding } from '@/features/weddings';
import { useAuth } from '@/providers/AuthProvider';
import { Button, Card, ErrorText, Field, Screen, Text } from '@/ui/components';
import { DateField, dateOrNull } from '@/ui/DateField';

/** Primera vez: crear la boda, o sumarse si ya te invitaron. */
export default function Bienvenida() {
  const { session, signOut } = useAuth();
  const create = useCreateWedding();
  const claim = useClaimInvitations();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [date, setDate] = useState('');
  const [venue, setVenue] = useState('');
  const [guests, setGuests] = useState('');

  const submit = () =>
    create.mutate({
      p_partner_a_name: a.trim(),
      p_partner_b_name: b.trim() || null,
      p_wedding_date: dateOrNull(date),
      p_venue: venue.trim() || null,
      p_expected_guests: guests ? Number(guests) : null,
    });

  return (
    <Screen edges={['top', 'bottom']}>
      <Text variant="title">Empecemos</Text>

      <Card>
        <Text variant="heading">¿Te invitaron?</Text>
        <Text tone="muted">
          Si sos la pareja o la planner, pedile a quien creó la boda que te invite con {session?.user.email}.
          Después tocá el botón.
        </Text>
        <ErrorText error={claim.error} />
        {claim.data === 0 ? <Text tone="muted">Todavía no hay invitaciones para este mail.</Text> : null}
        <Button title="Revisar invitaciones" variant="secondary" onPress={() => claim.mutate()} loading={claim.isPending} />
      </Card>

      <Text variant="heading">Crear nuestra boda</Text>
      <Field label="Tu nombre" value={a} onChangeText={setA} autoCapitalize="words" />
      <Field label="Nombre de tu pareja" value={b} onChangeText={setB} autoCapitalize="words" />
      <DateField label="Fecha (si ya la tienen)" value={date} onChange={setDate} />
      <Field label="Lugar" value={venue} onChangeText={setVenue} />
      <Field
        label="Invitados previstos"
        value={guests}
        onChangeText={(t) => setGuests(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <ErrorText error={create.error} />
      <Button title="Crear boda" onPress={submit} loading={create.isPending} disabled={!a.trim()} />
      <Button title="Cerrar sesión" variant="link" onPress={signOut} />
    </Screen>
  );
}
