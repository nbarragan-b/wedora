import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useDeletePayment, usePayments, useSavePayment, useVendors } from '@/features/vendors';
import type { PaymentKind } from '@/lib/database.types';
import { todayISO } from '@/lib/dates';
import { PAYMENT_KINDS } from '@/lib/labels';
import { parseAmount } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ErrorText, Field, Screen } from '@/ui/components';
import { confirm } from '@/ui/confirm';
import { DateField, dateOrNull } from '@/ui/DateField';

export default function PaymentForm() {
  const { vendorId, id } = useLocalSearchParams<{ vendorId: string; id?: string }>();
  const w = useWedding();
  const vendor = useVendors(w.id).data?.find((v) => v.id === vendorId);
  const existing = usePayments(vendorId).data?.find((p) => p.id === id);
  const save = useSavePayment(w.id, vendorId);
  const remove = useDeletePayment(w.id, vendorId);

  const [kind, setKind] = useState<PaymentKind>(existing?.kind ?? 'deposit');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [due, setDue] = useState(existing?.due_date ?? '');
  const [state, setState] = useState<'pending' | 'paid'>(existing?.paid_at ? 'paid' : 'pending');
  const [paidAt, setPaidAt] = useState(existing?.paid_at ?? todayISO());
  const [method, setMethod] = useState(existing?.method ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const value = parseAmount(amount);

  const submit = async () => {
    await save.mutateAsync({
      id,
      kind,
      amount: value!,
      due_date: dateOrNull(due),
      paid_at: state === 'paid' ? dateOrNull(paidAt) ?? todayISO() : null,
      method: method.trim() || null,
      notes: notes.trim() || null,
    });
    router.back();
  };

  const onDelete = async () => {
    if (id && (await confirm('Eliminar pago', 'Este pago se borra.'))) {
      await remove.mutateAsync(id);
      router.back();
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: `${id ? 'Editar pago' : 'Nuevo pago'}${vendor ? ` · ${vendor.name}` : ''}` }} />
      <Choice label="Tipo" value={kind} onChange={setKind} options={PAYMENT_KINDS} />
      <Field
        label={`Monto (${vendor?.currency === 'UYU' ? 'pesos' : 'dólares'})`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={amount && value == null ? 'Monto inválido' : null}
      />
      <DateField label="Vence" value={due} onChange={setDue} />
      <Choice
        label="Estado"
        value={state}
        onChange={setState}
        options={[
          { value: 'pending', label: 'Pendiente' },
          { value: 'paid', label: 'Pagado' },
        ]}
      />
      {state === 'paid' ? <DateField label="Fecha de pago" value={paidAt} onChange={setPaidAt} /> : null}
      <Field label="Forma de pago" value={method} onChangeText={setMethod} placeholder="Transferencia, efectivo…" />
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      <ErrorText error={save.error ?? remove.error} />
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!value} />
      {id ? <Button title="Eliminar pago" variant="link" onPress={onDelete} /> : null}
    </Screen>
  );
}
