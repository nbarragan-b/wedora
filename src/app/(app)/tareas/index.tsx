import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useTasks, useToggleTask } from '@/features/tasks';
import type { Assignee, Task } from '@/lib/database.types';
import { formatShortDate, isOverdue } from '@/lib/dates';
import { assigneeOptions, TASK_STAGES } from '@/lib/labels';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, Empty, ErrorText, Meter, Row, SectionTitle, Screen, Text } from '@/ui/components';
import { useColors } from '@/ui/theme';

type Filter = 'pending' | 'all' | 'done';

export default function Tareas() {
  const w = useWedding();
  const c = useColors();
  const q = useTasks(w.id);
  const toggle = useToggleTask(w.id);
  const [filter, setFilter] = useState<Filter>('pending');
  const [who, setWho] = useState<Assignee | 'any'>('any');

  const tasks = q.data ?? [];
  const done = tasks.filter((t) => t.done_at).length;
  const visible = tasks.filter(
    (t) =>
      (filter === 'all' || (filter === 'done' ? !!t.done_at : !t.done_at)) && (who === 'any' || t.assignee === who),
  );
  const people = assigneeOptions(w);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="title">Tareas</Text>
        <Button title="Agregar" onPress={() => router.push('/tareas/form')} />
      </Row>
      <Text tone="muted">
        {done} de {tasks.length} hechas
      </Text>
      <Meter parts={[{ value: tasks.length ? (done / tasks.length) * 100 : 0, color: c.good }]} />
      <Choice
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'pending', label: 'Pendientes' },
          { value: 'all', label: 'Todas' },
          { value: 'done', label: 'Hechas' },
        ]}
      />
      <Choice value={who} onChange={setWho} options={[{ value: 'any' as const, label: 'Todos' }, ...people]} />
      <ErrorText error={q.error ?? toggle.error} />

      {TASK_STAGES.map((stage) => {
        const list = visible.filter((t) => t.stage === stage.value);
        if (!list.length) return null;
        return (
          <View key={stage.value} style={{ gap: 4 }}>
            <SectionTitle title={stage.label} />
            {list.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                who={people.find((p) => p.value === t.assignee)?.label ?? ''}
                onToggle={() => toggle.mutate(t)}
              />
            ))}
          </View>
        );
      })}
      {!visible.length ? <Empty text="No hay tareas con este filtro." /> : null}
    </Screen>
  );
}

function TaskRow({ t, who, onToggle }: { t: Task; who: string; onToggle: () => void }) {
  const c = useColors();
  const late = !t.done_at && isOverdue(t.due_date);
  return (
    <Row style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!t.done_at }}
        onPress={onToggle}
        hitSlop={10}
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          borderWidth: 1.5,
          borderColor: t.done_at ? c.primary : c.muted,
          backgroundColor: t.done_at ? c.primary : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {t.done_at ? <Text style={{ color: c.onPrimary, fontSize: 14, fontWeight: '700' }}>✓</Text> : null}
      </Pressable>
      <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/tareas/form', params: { id: t.id } })}>
        <Text style={{ fontWeight: '600', textDecorationLine: t.done_at ? 'line-through' : 'none' }} tone={t.done_at ? 'muted' : undefined}>
          {t.title}
        </Text>
        <Text variant="small" tone={late ? 'accent' : 'muted'}>
          {who}
          {t.due_date ? ` · ${late ? 'vencida ' : ''}${formatShortDate(t.due_date)}` : ''}
        </Text>
      </Pressable>
    </Row>
  );
}
