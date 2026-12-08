import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useDismissedSuggestions, useToggleSuggestion } from '@/features/suggestions';
import { useAddSuggestedTasks, useTasks, useToggleTask } from '@/features/tasks';
import type { Assignee, Task, TaskStage, Wedding } from '@/lib/database.types';
import { formatShortDate, isOverdue, todayISO } from '@/lib/dates';
import { assigneeOptions, TASK_STAGES } from '@/lib/labels';
import { formatRange, stageRanges, suggestionDueDate, type StageRange } from '@/lib/stages';
import { openSuggestions, type TaskSuggestion } from '@/lib/taskSuggestions';
import { useWedding } from '@/providers/WeddingProvider';
import {
  Badge,
  Button,
  Card,
  Choice,
  Empty,
  ErrorText,
  HeaderButton,
  IconButton,
  Meter,
  Row,
  SectionTitle,
  Screen,
  SkeletonList,
  Text,
} from '@/ui/components';
import { useColors } from '@/ui/theme';

type Filter = 'pending' | 'all' | 'done';

/**
 * Arriba, "Mis tareas": las que agregaron, por etapa. Abajo, "Sugerencias" por etapa, con el rango de
 * fechas de cada una (sale de la fecha de la boda): se agregan con +, se descartan con × y se recuperan.
 */
export default function Tareas() {
  const w = useWedding();
  const c = useColors();
  const q = useTasks(w.id);
  const dismissedQ = useDismissedSuggestions(w.id);
  const toggle = useToggleTask(w.id);
  const add = useAddSuggestedTasks(w.id);
  const toggleSuggestion = useToggleSuggestion(w.id);
  const [filter, setFilter] = useState<Filter>('pending');
  const [who, setWho] = useState<Assignee | '' | 'any'>('any');
  const [showDismissed, setShowDismissed] = useState(false);

  const today = todayISO();
  const ranges = stageRanges(w.wedding_date, today);
  const tasks = q.data ?? [];
  const { open: suggestions, dismissed } = openSuggestions(tasks, dismissedQ.data ?? []);
  const done = tasks.filter((t) => t.done_at).length;
  const visible = tasks.filter(
    (t) =>
      (filter === 'all' || (filter === 'done' ? !!t.done_at : !t.done_at)) && (who === 'any' || (t.assignee ?? '') === who),
  );
  const people = assigneeOptions(w);
  // Atrasada: la etapa ya terminó y le quedan tareas sin hacer o sugerencias sin resolver.
  const late = (stage: TaskStage) =>
    !!ranges?.[stage].past && (tasks.some((t) => t.stage === stage && !t.done_at) || suggestions.some((s) => s.stage === stage));
  const addSuggestions = (list: TaskSuggestion[]) =>
    add.mutate(list.map((s) => ({ suggestion: s, due_date: suggestionDueDate(s.stage, ranges, today) })));

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HeaderButton title="Agregar tarea" onPress={() => router.push('/tareas/form')} /> }} />
      {w.wedding_date ? null : (
        <Card>
          <Text style={{ fontWeight: '600' }}>Cargá la fecha para ver los rangos</Text>
          <Text variant="small" tone="muted">
            Con la fecha de la boda, cada etapa muestra entre qué días conviene hacer cada cosa.
          </Text>
          <Button title="Cargar la fecha" variant="secondary" onPress={() => router.push('/ajustes/boda')} />
        </Card>
      )}
      <ErrorText error={q.error ?? dismissedQ.error ?? toggle.error ?? add.error ?? toggleSuggestion.error} />

      <SectionTitle title="Mis tareas" />
      {q.isPending ? (
        <SkeletonList count={3} height={56} />
      ) : tasks.length ? (
        <>
          <Text tone="muted">
            {done} de {tasks.length} hechas
          </Text>
          <Meter parts={[{ value: (done / tasks.length) * 100, color: c.good }]} />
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
          {TASK_STAGES.map((stage) => {
            const list = visible
              .filter((t) => t.stage === stage.value)
              .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.title.localeCompare(b.title));
            if (!list.length) return null;
            return (
              <View key={stage.value} style={{ gap: 4 }}>
                <StageHeader label={stage.label} range={ranges?.[stage.value]} late={late(stage.value)} />
                {list.map((t) => (
                  <TaskRow
                    key={t.id}
                    t={t}
                    who={people.find((p) => p.value === (t.assignee ?? ''))?.label ?? ''}
                    onToggle={() => toggle.mutate(t)}
                  />
                ))}
              </View>
            );
          })}
          {visible.length ? null : <Empty text="No hay tareas con este filtro." />}
        </>
      ) : (
        <Empty text="Todavía no agregaron tareas. Mirá las sugerencias de abajo." />
      )}

      <SectionTitle title="Sugerencias" />
      {dismissedQ.isPending || q.isPending ? (
        <SkeletonList count={2} height={56} />
      ) : suggestions.length ? (
        TASK_STAGES.map((stage) => {
          const list = suggestions.filter((s) => s.stage === stage.value);
          if (!list.length) return null;
          return (
            <SuggestionGroup
              key={stage.value}
              w={w}
              label={stage.label}
              range={ranges?.[stage.value]}
              late={late(stage.value)}
              list={list}
              onAdd={addSuggestions}
              onDismiss={(s) => toggleSuggestion.mutate({ key: s.key, restore: false })}
            />
          );
        })
      ) : (
        <Empty text="No quedan sugerencias: ya agregaron o descartaron todas." />
      )}

      {dismissed.length ? (
        <>
          <Button
            title={showDismissed ? 'Ocultar descartadas' : `Ver descartadas (${dismissed.length})`}
            variant="link"
            onPress={() => setShowDismissed(!showDismissed)}
            style={{ alignSelf: 'flex-start' }}
          />
          {showDismissed
            ? dismissed.map((s) => (
                <Row key={s.key} style={{ paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.border }}>
                  <Text tone="muted" style={{ flex: 1 }}>
                    {s.title}
                  </Text>
                  <Button
                    title="Recuperar"
                    variant="link"
                    onPress={() => toggleSuggestion.mutate({ key: s.key, restore: true })}
                  />
                </Row>
              ))
            : null}
        </>
      ) : null}
    </Screen>
  );
}

/** Título de una etapa, con su rango de fechas y "Ahora" o "Atrasada". */
function StageHeader({ label, range, late }: { label: string; range?: StageRange; late: boolean }) {
  return (
    <View style={{ gap: 2, marginTop: 8 }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <Text variant="heading" style={{ fontSize: 17 }}>
          {label}
        </Text>
        {range?.current ? <Badge text="Ahora" tone="good" /> : null}
        {late ? <Badge text="Atrasada" tone="accent" /> : null}
      </Row>
      {range ? (
        <Text variant="small" tone={late ? 'accent' : 'muted'}>
          {formatRange(range)}
        </Text>
      ) : null}
    </View>
  );
}

/** Las sugerencias de una etapa. Abiertas de entrada solo la etapa actual y las atrasadas. */
function SuggestionGroup({
  w,
  label,
  range,
  late,
  list,
  onAdd,
  onDismiss,
}: {
  w: Wedding;
  label: string;
  range?: StageRange;
  late: boolean;
  list: TaskSuggestion[];
  onAdd: (list: TaskSuggestion[]) => void;
  onDismiss: (s: TaskSuggestion) => void;
}) {
  const c = useColors();
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? (!!range?.current || late);
  const people = assigneeOptions(w);
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`${label}, ${list.length} ${list.length === 1 ? 'sugerencia' : 'sugerencias'}`}
        onPress={() => setToggled(!open)}>
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <StageHeader label={label} range={range} late={late} />
          </View>
          <Row style={{ marginTop: 10, gap: 4 }}>
            <Text variant="small" tone="muted">
              {list.length}
            </Text>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
          </Row>
        </Row>
      </Pressable>
      {open ? (
        <>
          {list.map((s) => (
            <Row key={s.key} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Text>{s.title}</Text>
                {s.assignee ? (
                  <Text variant="small" tone="muted">
                    Sugerida para {people.find((p) => p.value === s.assignee)?.label}
                  </Text>
                ) : null}
              </View>
              <IconButton icon="add-circle-outline" label={`Agregar: ${s.title}`} onPress={() => onAdd([s])} />
              <IconButton icon="close-circle-outline" label={`Descartar: ${s.title}`} color={c.muted} onPress={() => onDismiss(s)} />
            </Row>
          ))}
          {list.length > 1 ? (
            <Button title="Agregar todas las de esta etapa" variant="secondary" onPress={() => onAdd(list)} />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function TaskRow({ t, who, onToggle }: { t: Task; who: string; onToggle: () => void }) {
  const c = useColors();
  const late = !t.done_at && isOverdue(t.due_date);
  return (
    <Row style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable
        role="checkbox"
        aria-checked={!!t.done_at}
        aria-label={t.title}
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
      <Pressable
        accessibilityRole="button"
        style={{ flex: 1 }}
        onPress={() => router.push({ pathname: '/tareas/form', params: { id: t.id } })}>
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
