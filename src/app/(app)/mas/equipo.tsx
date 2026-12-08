import { Stack } from 'expo-router';
import { useState } from 'react';

import { useInvitations, useInvite, useMembers } from '@/features/weddings';
import type { MemberRole } from '@/lib/database.types';
import { useWedding, useWeddingState } from '@/providers/WeddingProvider';
import { Badge, Button, Card, Choice, ErrorText, Field, Row, SectionTitle, Screen, Text } from '@/ui/components';

const ROLE_LABEL: Record<MemberRole, string> = { couple: 'Pareja', planner: 'Planner' };

export default function Equipo() {
  const w = useWedding();
  const { me } = useWeddingState();
  const members = useMembers(w.id).data ?? [];
  const pending = useInvitations(w.id).data ?? [];
  const invite = useInvite(w.id);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<MemberRole>('planner');

  const submit = async () => {
    await invite.mutateAsync({ email, role, name: name.trim() || undefined });
    setEmail('');
    setName('');
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Equipo' }} />
      {members.map((m) => (
        <Card key={m.user_id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '600' }}>{m.display_name}</Text>
            <Badge text={ROLE_LABEL[m.role]} />
          </Row>
        </Card>
      ))}

      {pending.length ? (
        <>
          <SectionTitle title="Invitaciones pendientes" />
          {pending.map((i) => (
            <Text key={i.id} tone="muted">
              {i.email} · {ROLE_LABEL[i.role]}
            </Text>
          ))}
        </>
      ) : null}

      {me?.role === 'couple' ? (
        <>
          <SectionTitle title="Invitar" />
          <Text variant="small" tone="muted">
            La persona entra a la app con este mail y queda adentro sola.
          </Text>
          <Field label="Mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Nombre" value={name} onChangeText={setName} />
          <Choice
            label="Rol"
            value={role}
            onChange={setRole}
            options={[
              { value: 'planner', label: 'Planner' },
              { value: 'couple', label: 'Pareja' },
            ]}
          />
          <ErrorText error={invite.error} />
          {invite.isSuccess ? <Text tone="good">Invitación creada.</Text> : null}
          <Button title="Invitar" onPress={submit} loading={invite.isPending} disabled={!email.includes('@')} />
        </>
      ) : null}
    </Screen>
  );
}
