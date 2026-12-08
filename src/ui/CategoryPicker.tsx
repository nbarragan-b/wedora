import { useState } from 'react';

import { useCategories, useSaveCategory } from '@/features/categories';
import { normalizeName } from '@/lib/text';

import { Button, Choice, ErrorText, Field } from './components';

const NEW = '__new__';

/** Selector de rubro con la opción de crear uno nuevo ahí mismo ("Fotomatón", "Cotillón"…). */
export function CategoryPicker({
  weddingId,
  value,
  onChange,
}: {
  weddingId: string;
  value: string;
  onChange: (categoryId: string) => void;
}) {
  const categories = useCategories(weddingId).data ?? [];
  const save = useSaveCategory(weddingId);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const duplicate = categories.some((c) => normalizeName(c.name) === normalizeName(name));

  const create = async () => {
    const created = await save.mutateAsync({
      name: name.trim(),
      need: 'needed',
      position: Math.max(0, ...categories.map((c) => c.position)) + 1,
    });
    onChange(created.id);
    setAdding(false);
    setName('');
  };

  return (
    <>
      <Choice
        label="Rubro"
        value={adding ? NEW : value}
        onChange={(v) => {
          setAdding(v === NEW);
          if (v !== NEW) onChange(v);
        }}
        options={[
          { value: '', label: 'Sin rubro' },
          ...categories.map((c) => ({ value: c.category_id, label: c.name })),
          { value: NEW, label: '+ Nuevo rubro' },
        ]}
      />
      {adding ? (
        <>
          <Field
            label="Nombre del rubro nuevo"
            value={name}
            onChangeText={setName}
            placeholder="Fotomatón, Cotillón, Transporte…"
            error={duplicate ? 'Ya hay un rubro con ese nombre.' : null}
            onSubmitEditing={() => name.trim() && !duplicate && create()}
          />
          <Button title="Crear rubro" variant="secondary" onPress={create} loading={save.isPending} disabled={!name.trim() || duplicate} />
        </>
      ) : null}
      <ErrorText error={save.error} />
    </>
  );
}
