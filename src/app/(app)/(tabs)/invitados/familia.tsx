import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useAddHouseholds,
  useDeleteHousehold,
  useHouseholds,
  useSaveHousehold,
  type HouseholdWithGuests,
} from '@/features/guests';
import { useMembers } from '@/features/weddings';
import type { Guest, Side, Wedding } from '@/lib/database.types';
import { sideOptions } from '@/lib/labels';
import { ConflictError } from '@/lib/supabase';
import { normalizeName } from '@/lib/text';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Card, Choice, ConflictNotice, Empty, ErrorText, Field, Row, Screen, SectionTitle, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { useConflictReload } from '@/ui/useConflictReload';

// El último "De parte de" elegido en esta sesión, para cargar rápido varias del mismo lado.
let lastSide: Side | '' = '';

/** Nueva invitación (una o pegando una lista) o, con ?id=, editar una existente. */
export default function InvitationScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const w = useWedding();
  const q = useHouseholds(w.id);
  const households = q.data ?? [];
  const existing = households.find((h) => h.id === id);
  const { key, conflict, onConflict } = useConflictReload(() => q.refetch());

  if (id && !existing) {
    return (
      <Screen>
        {q.isPending ? <SkeletonList count={4} height={64} /> : <Empty text="Invitación no encontrada." />}
      </Screen>
    );
  }
  return existing ? (
    <EditInvitation key={key} w={w} h={existing} households={households} conflict={conflict} onConflict={onConflict} />
  ) : (
    <NewInvitations w={w} households={households} />
  );
}

const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** "Familia Pérez: Jorge Pérez, Marta Gómez" → invitación con dos personas. "Ana Rodríguez" → una persona. */
function parseLine(line: string) {
  const [name, rest] = line.split(/:(.*)/s);
  const people = (rest ?? '')
    .split(/,| y /)
    .map((p) => p.trim())
    .filter(Boolean);
  return { name: name.trim(), people };
}

/** Avisos de nombres repetidos (no bloquean), sin distinguir mayúsculas ni tildes. */
function duplicateWarnings(names: string[], households: HouseholdWithGuests[], skipHousehold?: string) {
  const known = new Map<string, string>();
  for (const h of households) {
    if (h.id === skipHousehold) continue;
    for (const g of h.guests) known.set(normalizeName(g.name), h.name);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const k = normalizeName(n);
    if (!k) continue;
    if (known.has(k)) out.push(`“${n}” ya está en ${known.get(k)}`);
    else if (seen.has(k)) out.push(`“${n}” está dos veces`);
    seen.add(k);
  }
  return out;
}

function DuplicateNotice({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <Text variant="small" tone="warn">
      {warnings.join('. ')}. Fijate que no sea la misma persona.
    </Text>
  );
}

/** Grupo con texto libre y sugerencias de los grupos que ya se usaron. */
function GroupField({ value, onChange, households }: { value: string; onChange: (v: string) => void; households: HouseholdWithGuests[] }) {
  const counts = new Map<string, number>();
  for (const h of households) if (h.group_name) counts.set(h.group_name, (counts.get(h.group_name) ?? 0) + 1);
  const term = normalizeName(value);
  const suggestions = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([g]) => g)
    .filter((g) => normalizeName(g) !== term && normalizeName(g).includes(term))
    .slice(0, 8);
  const defaults = ['Familia', 'Amigos', 'Trabajo'].filter((g) => !counts.has(g) && normalizeName(g).includes(term));
  const options = [...suggestions, ...defaults].slice(0, 8);
  return (
    <>
      <Field label="Grupo (opcional)" value={value} onChangeText={onChange} placeholder="Familia, Amigos facultad, Trabajo de Sofía…" />
      {options.length ? (
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {options.map((g) => (
            <Button key={g} title={g} variant="secondary" onPress={() => onChange(g)} style={{ minHeight: 36 }} />
          ))}
        </Row>
      ) : null}
    </>
  );
}

function SideChoice({ w, value, onChange }: { w: Wedding; value: Side | ''; onChange: (s: Side) => void }) {
  return (
    <>
      <Choice<Side | ''> label="De parte de" value={value} onChange={(v) => v && onChange(v)} options={sideOptions(w)} />
      {!value ? (
        <Text variant="small" tone="muted">
          Elegí de parte de quién es, aunque la cargue otra persona.
        </Text>
      ) : null}
    </>
  );
}

function NewInvitations({ w, households }: { w: Wedding; households: HouseholdWithGuests[] }) {
  const add = useAddHouseholds(w.id);
  const [mode, setMode] = useState<'one' | 'list'>('one');
  const [name, setName] = useState('');
  const [people, setPeople] = useState('');
  const [pasted, setPasted] = useState('');
  const [side, setSide] = useState<Side | ''>(lastSide);
  const [group, setGroup] = useState('');

  const items = mode === 'one' ? (name.trim() ? [{ name: name.trim(), people: lines(people) }] : []) : lines(pasted).map(parseLine);
  const names = items.flatMap((i) => (i.people.length ? i.people : [i.name]));
  const warnings = duplicateWarnings(names, households);

  const pickSide = (s: Side) => {
    setSide(s);
    lastSide = s;
  };

  const submit = async () => {
    if (!side) return;
    await add.mutateAsync({ side, group: group.trim() || null, items });
    router.back();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Nueva invitación' }} />
      <Choice
        value={mode}
        onChange={setMode}
        options={[
          { value: 'one', label: 'Una invitación' },
          { value: 'list', label: 'Pegar una lista' },
        ]}
      />
      {mode === 'one' ? (
        <>
          <Field label="Nombre de la invitación" value={name} onChangeText={setName} placeholder="Familia Pérez" />
          <Field
            label="Personas (una por línea)"
            value={people}
            onChangeText={setPeople}
            multiline
            placeholder={'Jorge Pérez\nMarta Gómez'}
          />
          <Text variant="small" tone="muted">
            {lines(people).length
              ? `${lines(people).length} ${lines(people).length === 1 ? 'persona' : 'personas'}`
              : 'Si lo dejás vacío, se carga una persona con el nombre de la invitación.'}
          </Text>
        </>
      ) : (
        <>
          <Field
            label="Una invitación por línea"
            value={pasted}
            onChangeText={setPasted}
            multiline
            style={{ minHeight: 160 }}
            placeholder={'Familia Pérez: Jorge Pérez, Marta Gómez\nAna Rodríguez\nLos Silva: Pablo y Lucía'}
          />
          <Text variant="small" tone="muted">
            {items.length
              ? `Se van a crear ${items.length} ${items.length === 1 ? 'invitación' : 'invitaciones'} con ${names.length} ${names.length === 1 ? 'persona' : 'personas'}.`
              : 'Escribí el nombre de la invitación, dos puntos y las personas separadas por coma. Si es una sola persona, alcanza con su nombre.'}
          </Text>
        </>
      )}
      <DuplicateNotice warnings={warnings} />
      <SideChoice w={w} value={side} onChange={pickSide} />
      <GroupField value={group} onChange={setGroup} households={households} />
      <ErrorText error={add.error} />
      <Button title="Guardar" onPress={submit} loading={add.isPending} disabled={!items.length || !side} />
    </Screen>
  );
}

type PersonDraft = { key: string; id?: string; name: string; is_child: boolean; updated_at?: string; guest?: Guest };

function EditInvitation({
  w,
  h,
  households,
  conflict,
  onConflict,
}: {
  w: Wedding;
  h: HouseholdWithGuests;
  households: HouseholdWithGuests[];
  conflict: boolean;
  onConflict: () => void;
}) {
  const save = useSaveHousehold(w.id);
  const remove = useDeleteHousehold(w.id);
  const members = useMembers(w.id).data ?? [];
  const createdBy = members.find((m) => m.user_id === h.created_by)?.display_name;
  // La versión que se está editando: si al guardar ya no es la última, otro la cambió.
  const [version] = useState(h.updated_at);
  const [name, setName] = useState(h.name);
  const [side, setSide] = useState<Side>(h.side);
  const [group, setGroup] = useState(h.group_name ?? '');
  const [people, setPeople] = useState<PersonDraft[]>(() =>
    h.guests.map((g) => ({ key: g.id, id: g.id, name: g.name, is_child: g.is_child, updated_at: g.updated_at, guest: g })),
  );
  const [removed, setRemoved] = useState<Guest[]>([]);
  const [nextKey, setNextKey] = useState(0);

  const named = people.filter((p) => p.name.trim());
  // Nuevas o renombradas contra el resto de la lista, y repetidas dentro de esta invitación.
  const warnings = [
    ...new Set([
      ...duplicateWarnings(
        people.filter((p) => !p.guest || normalizeName(p.guest.name) !== normalizeName(p.name)).map((p) => p.name),
        households,
        h.id,
      ),
      ...duplicateWarnings(named.map((p) => p.name), []),
    ]),
  ];

  const update = (key: string, patch: Partial<PersonDraft>) =>
    setPeople((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const removePerson = async (p: PersonDraft) => {
    const g = p.guest;
    if (g && (g.attending != null || g.table_id)) {
      const why = [
        g.attending != null ? `ya respondió (${g.attending ? 'viene' : 'no viene'})` : null,
        g.table_id ? 'tiene mesa asignada' : null,
      ]
        .filter(Boolean)
        .join(' y ');
      if (!(await confirm('Quitar persona', `${g.name} ${why}. ¿La quitás igual?`, 'Quitar'))) return;
    }
    setPeople((ps) => ps.filter((x) => x.key !== p.key));
    if (g) setRemoved((r) => [...r, g]);
  };

  const addPerson = () => {
    setPeople((ps) => [...ps, { key: `nueva-${nextKey}`, name: '', is_child: false }]);
    setNextKey((k) => k + 1);
  };

  const submit = async () => {
    try {
      await save.mutateAsync({
        p_id: h.id,
        p_version: version,
        p_name: name.trim(),
        p_side: side,
        p_group: group.trim() || null,
        p_people: named.map((p) => ({ id: p.id, name: p.name.trim(), is_child: p.is_child, updated_at: p.updated_at })),
        p_removed: removed.map((g) => g.id),
      });
      router.back();
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  const onDelete = async () => {
    const n = h.guests.length;
    const message = `Se borran la invitación “${h.name}” y ${n === 1 ? 'su persona' : `sus ${n} personas`}${h.responded_at ? ', con lo que respondieron por el link' : ''}.`;
    if (await confirm('Eliminar invitación', message)) {
      await remove.mutateAsync(h.id);
      router.dismissTo('/invitados');
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Editar invitación' }} />
      <ConflictNotice show={conflict} />
      <Field label="Nombre de la invitación" value={name} onChangeText={setName} />
      <SideChoice w={w} value={side} onChange={setSide} />
      <GroupField value={group} onChange={setGroup} households={households} />
      {createdBy ? (
        <Text variant="small" tone="muted">
          Cargada por {createdBy}
        </Text>
      ) : null}

      <SectionTitle title="Personas" />
      {people.map((p, i) => (
        <Card key={p.key}>
          <Field label={`Persona ${i + 1}`} value={p.name} onChangeText={(t) => update(p.key, { name: t })} />
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Choice
              value={p.is_child ? 'child' : 'adult'}
              onChange={(v) => update(p.key, { is_child: v === 'child' })}
              options={[
                { value: 'adult', label: 'Adulto' },
                { value: 'child', label: 'Niño/a' },
              ]}
            />
            <Button title="Quitar" variant="link" onPress={() => removePerson(p)} />
          </Row>
        </Card>
      ))}
      <View>
        <Button title="Agregar persona" variant="secondary" onPress={addPerson} />
      </View>
      <DuplicateNotice warnings={warnings} />
      {!named.length ? (
        <Text variant="small" tone="warn">
          Tiene que quedar al menos una persona.
        </Text>
      ) : null}

      <ErrorText error={save.error ?? remove.error} />
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!name.trim() || !named.length} />
      <Button title="Eliminar invitación" variant="link" onPress={onDelete} />
    </Screen>
  );
}
