import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useDeleteTask, useSaveTask, useTasks, useToggleTask } from '@/features/tasks';
import type { Assignee, Task, TaskStage, Wedding } from '@/lib/database.types';
import { dateOrNull, formatShortDate, localDate, todayISO } from '@/lib/dates';
import { assigneeOptions, TASK_STAGES } from '@/lib/labels';
import { STAGE_ORDER, stageForDate, stageRanges } from '@/lib/stages';
import { ConflictError } from '@/lib/supabase';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ConflictNotice, Empty, ErrorText, Field, Screen, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { DateField } from '@/ui/DateField';
import { useConflictReload } from '@/ui/useConflictReload';

export default function TaskFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const w = useWedding();
  const tasksQ = useTasks(w.id);
  const existing = tasksQ.data?.find((t) => t.id === id);
  const { key, conflict, onConflict } = useConflictReload(() => tasksQ.refetch());

  if (id && !existing) {
    return (
      <Screen>
        {tasksQ.isPending ? <SkeletonList count={3} height={64} /> : <Empty text="Tarea no encontrada." />}
      </Screen>
    );
  }
  return <TaskForm key={key} w={w} existing={existing} conflict={conflict} onConflict={onConflict} />;
}

function TaskForm({
  w,
  existing,
  conflict,
  onConflict,
}: {
  w: Wedding;
  existing?: Task;
  conflict: boolean;
  onConflict: () => void;
}) {
  const id = existing?.id;
  const save = useSaveTask(w.id);
  const remove = useDeleteTask(w.id);
  const toggle = useToggleTask(w.id);
  // La versión que se está editando. Marcarla como hecha desde acá la actualiza: no es un cambio de otro.
  const [version, setVersion] = useState(existing?.updated_at);

  const [title, setTitle] = useState(existing?.title ?? '');
  // Una tarea nueva arranca en la etapa en la que están hoy.
  const [stage, setStage] = useState<TaskStage>(
    existing?.stage ?? STAGE_ORDER.find((s) => stageRanges(w.wedding_date, todayISO())?.[s].current) ?? '12m',
  );
  const [assignee, setAssignee] = useState<Assignee | ''>(existing?.assignee ?? '');
  const [due, setDue] = useState(existing?.due_date ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');

  // La etapa se completa sola con la fecha límite (se puede cambiar después).
  const onDue = (value: string) => {
    setDue(value);
    const date = dateOrNull(value);
    if (date && w.wedding_date) setStage(stageForDate(date, w.wedding_date));
  };

  const submit = async () => {
    try {
      await save.mutateAsync({
        id,
        updated_at: version,
        title: title.trim(),
        stage,
        assignee: assignee || null,
        due_date: dateOrNull(due),
        notes: notes.trim() || null,
      });
      router.back();
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  const onDelete = async () => {
    if (existing && (await confirm('Eliminar tarea', `Se borra la tarea “${existing.title}”.`))) {
      await remove.mutateAsync(existing.id);
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Editar tarea' : 'Nueva tarea' }} />
      <ConflictNotice show={conflict} />
      {existing ? (
        <>
          <Text tone={existing.done_at ? 'good' : 'muted'}>
            {existing.done_at ? `Hecha el ${formatShortDate(localDate(existing.done_at))}` : 'Pendiente'}
          </Text>
          <Button
            title={existing.done_at ? 'Marcar como pendiente' : 'Marcar como hecha'}
            variant={existing.done_at ? 'secondary' : 'primary'}
            onPress={() => toggle.mutate(existing, { onSuccess: (row) => setVersion(row.updated_at) })}
          />
        </>
      ) : null}
      <Field label="Tarea" value={title} onChangeText={setTitle} />
      <Choice label="Responsable" value={assignee} onChange={setAssignee} options={assigneeOptions(w)} />
      <DateField label="Fecha límite" value={due} onChange={onDue} />
      <Choice label="Etapa" value={stage} onChange={setStage} options={TASK_STAGES} />
      {w.wedding_date ? (
        <Text variant="small" tone="muted">
          Se completa sola según la fecha límite. Si querés, cambiala.
        </Text>
      ) : null}
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      <ErrorText error={save.error ?? remove.error ?? toggle.error} />
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!title.trim()} />
      {id ? <Button title="Eliminar tarea" variant="link" onPress={onDelete} /> : null}
    </Screen>
  );
}
