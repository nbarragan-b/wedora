import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { useAddHousehold } from '@/features/guests';
import type { Side } from '@/lib/database.types';
import { sideOptions } from '@/lib/labels';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ErrorText, Field, Screen, Text } from '@/ui/components';

const GROUPS = ['Familia', 'Amigos', 'Trabajo', 'Otros'];

export default function NuevaFamilia() {
  const w = useWedding();
  const add = useAddHousehold(w.id);
  const [name, setName] = useState('');
  const [people, setPeople] = useState('');
  const [side, setSide] = useState<Side>('both');
  const [group, setGroup] = useState('Familia');

  const list = people
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  const submit = async () => {
    await add.mutateAsync({ name: name.trim(), side, group, people: list });
    router.back();
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Nueva invitación' }} />
      <Field label="Nombre de la invitación" value={name} onChangeText={setName} placeholder="Familia Pérez" />
      <Field
        label="Personas (una por línea)"
        value={people}
        onChangeText={setPeople}
        multiline
        placeholder={'Jorge Pérez\nMarta Gómez'}
      />
      <Text variant="small" tone="muted">
        {list.length ? `${list.length} ${list.length === 1 ? 'persona' : 'personas'}` : 'Si lo dejás vacío, se carga una persona con el nombre de la invitación.'}
      </Text>
      <Choice label="De parte de" value={side} onChange={setSide} options={sideOptions(w)} />
      <Choice label="Grupo" value={group} onChange={setGroup} options={GROUPS.map((g) => ({ value: g, label: g }))} />
      <ErrorText error={add.error} />
      <Button title="Guardar" onPress={submit} loading={add.isPending} disabled={!name.trim()} />
    </Screen>
  );
}
