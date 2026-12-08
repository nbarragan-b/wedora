import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useDeleteTask, useSaveTask, useTasks } from '@/features/tasks';
import type { Assignee, TaskStage } from '@/lib/database.types';
import { assigneeOptions, TASK_STAGES } from '@/lib/labels';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ErrorText, Field, Screen } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { DateField, dateOrNull } from '@/ui/DateField';

export default function TaskForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const w = useWedding();
  const existing = useTasks(w.id).data?.find((t) => t.id === id);
  const save = useSaveTask(w.id);
  const remove = useDeleteTask(w.id);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [stage, setStage] = useState<TaskStage>(existing?.stage ?? '12m');
  const [assignee, setAssignee] = useState<Assignee>(existing?.assignee ?? 'couple');
  const [due, setDue] = useState(existing?.due_date ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const submit = async () => {
    await save.mutateAsync({ id, title: title.trim(), stage, assignee, due_date: dateOrNull(due), notes: notes.trim() || null });
    router.back();
  };

  const onDelete = async () => {
    if (id && (await confirm('Eliminar tarea', title))) {
      await remove.mutateAsync(id);
      router.back();
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? 'Editar tarea' : 'Nueva tarea' }} />
      <Field label="Tarea" value={title} onChangeText={setTitle} />
      <Choice label="Cuándo" value={stage} onChange={setStage} options={TASK_STAGES} />
      <Choice label="Responsable" value={assignee} onChange={setAssignee} options={assigneeOptions(w)} />
      <DateField label="Fecha límite" value={due} onChange={setDue} />
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      <ErrorText error={save.error ?? remove.error} />
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!title.trim()} />
      {id ? <Button title="Eliminar tarea" variant="link" onPress={onDelete} /> : null}
    </Screen>
  );
}
