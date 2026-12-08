import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useCategories, useDeleteCategory, useSaveCategory } from '@/features/categories';
import type { CategoryNeed, CategoryStatus, Wedding } from '@/lib/database.types';
import { CATEGORY_NEEDS } from '@/lib/labels';
import { amountToInput, parseAmount } from '@/lib/money';
import { ConflictError } from '@/lib/supabase';
import { normalizeName } from '@/lib/text';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Card, Choice, ConflictNotice, Empty, ErrorText, Field, Screen, SkeletonList, Text } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { useConflictReload } from '@/ui/useConflictReload';

/** Crear o editar un rubro. Solo se borra si no tiene proveedores; si tiene, se mueven antes. */
export default function CategoryFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const w = useWedding();
  const categoriesQ = useCategories(w.id);
  const categories = categoriesQ.data ?? [];
  const existing = categories.find((c) => c.category_id === id);
  const { key, conflict, onConflict } = useConflictReload(() => categoriesQ.refetch());

  if (id && !existing) {
    return (
      <Screen>
        {categoriesQ.isPending ? <SkeletonList count={3} height={64} /> : <Empty text="Rubro no encontrado." />}
      </Screen>
    );
  }
  return (
    <CategoryForm
      key={key}
      w={w}
      categories={categories}
      existing={existing}
      conflict={conflict}
      onConflict={onConflict}
    />
  );
}

function CategoryForm({
  w,
  categories,
  existing,
  conflict,
  onConflict,
}: {
  w: Wedding;
  categories: CategoryStatus[];
  existing?: CategoryStatus;
  conflict: boolean;
  onConflict: () => void;
}) {
  const id = existing?.category_id;
  const save = useSaveCategory(w.id);
  const [version] = useState(existing?.updated_at);
  const remove = useDeleteCategory(w.id);

  const [name, setName] = useState(existing?.name ?? '');
  const [need, setNeed] = useState<CategoryNeed>(existing?.need ?? 'needed');
  const [estimate, setEstimate] = useState(amountToInput(existing?.budget_estimate));
  const [moveTo, setMoveTo] = useState('');

  const others = categories.filter((c) => c.category_id !== id);
  const duplicate = others.some((c) => normalizeName(c.name) === normalizeName(name));
  const estimateValue = parseAmount(estimate);
  const estimateError = estimate && estimateValue == null ? 'Monto inválido' : null;
  const vendorCount = existing?.vendor_count ?? 0;

  const submit = async () => {
    try {
      await save.mutateAsync({
        id,
        updated_at: version,
        name: name.trim(),
        need,
        budget_estimate: estimate ? estimateValue : null,
        position: id ? undefined : Math.max(0, ...categories.map((c) => c.position)) + 1,
      });
      router.back();
    } catch (e) {
      if (e instanceof ConflictError) onConflict();
    }
  };

  const onDelete = async () => {
    if (!id || !existing) return;
    const target = others.find((c) => c.category_id === moveTo);
    const message = vendorCount
      ? `${vendorCount === 1 ? 'Su proveedor pasa' : `Sus ${vendorCount} proveedores pasan`} a "${target?.name}" y se borra el rubro "${existing.name}".`
      : `Se borra el rubro "${existing.name}".`;
    if (await confirm('Eliminar rubro', message)) {
      await remove.mutateAsync({ id, moveTo: vendorCount ? moveTo : undefined });
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Editar rubro' : 'Nuevo rubro' }} />
      <ConflictNotice show={conflict} />
      <Field
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Fotomatón, Cotillón, Transporte…"
        error={duplicate ? 'Ya hay un rubro con ese nombre.' : null}
      />
      <Choice label="¿Les hace falta?" value={need} onChange={setNeed} options={CATEGORY_NEEDS} />
      <Text variant="small" tone="muted">
        Si hace falta y no hay nadie contratado, aparece en “Qué falta contratar” en el Inicio.
      </Text>
      <Field
        label={`Estimado, con IVA (${w.currency === 'USD' ? 'dólares' : 'pesos'})`}
        value={estimate}
        onChangeText={setEstimate}
        keyboardType="decimal-pad"
        error={estimateError}
      />
      <ErrorText error={save.error} />
      <Button
        title="Guardar"
        onPress={submit}
        loading={save.isPending}
        disabled={!name.trim() || duplicate || !!estimateError}
      />

      {existing ? (
        vendorCount ? (
          <Card>
            <Text style={{ fontWeight: '600' }}>
              {vendorCount === 1 ? 'Tiene 1 proveedor' : `Tiene ${vendorCount} proveedores`}
            </Text>
            <Text variant="small" tone="muted">
              Para borrar el rubro, elegí a cuál pasarlos.
            </Text>
            <Choice
              value={moveTo}
              onChange={setMoveTo}
              options={others.map((c) => ({ value: c.category_id, label: c.name }))}
            />
            <ErrorText error={remove.error} />
            <Button title="Pasarlos y borrar el rubro" variant="link" onPress={onDelete} disabled={!moveTo} />
          </Card>
        ) : (
          <>
            <ErrorText error={remove.error} />
            <Button title="Eliminar rubro" variant="link" onPress={onDelete} />
          </>
        )
      ) : null}
    </Screen>
  );
}
