import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useCategories, useSaveVendor, useVendors } from '@/features/vendors';
import type { Currency, VendorStage } from '@/lib/database.types';
import { VENDOR_STAGES } from '@/lib/labels';
import { parseAmount } from '@/lib/money';
import { useWedding } from '@/providers/WeddingProvider';
import { Button, Choice, ErrorText, Field, Screen } from '@/ui/components';

export default function VendorForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const w = useWedding();
  const existing = useVendors(w.id).data?.find((v) => v.id === id);
  const categories = useCategories(w.id).data ?? [];
  const save = useSaveVendor(w.id);

  const [name, setName] = useState(existing?.name ?? '');
  const [categoryId, setCategoryId] = useState(existing?.category_id ?? '');
  const [stage, setStage] = useState<VendorStage>(existing?.stage ?? 'quoting');
  const [amount, setAmount] = useState(existing?.total_amount != null ? String(existing.total_amount) : '');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? w.currency);
  const [contact, setContact] = useState(existing?.contact_name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [instagram, setInstagram] = useState(existing?.instagram ?? '');
  const [website, setWebsite] = useState(existing?.website ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');

  const amountError = amount && parseAmount(amount) == null ? 'Monto inválido' : null;
  const site = website.trim() ? (website.trim().startsWith('https://') ? website.trim() : `https://${website.trim().replace(/^http:\/\//, '')}`) : null;

  const submit = async () => {
    await save.mutateAsync({
      id,
      name: name.trim(),
      category_id: categoryId || null,
      stage,
      total_amount: amount ? parseAmount(amount) : null,
      currency,
      contact_name: contact.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      instagram: instagram.trim() || null,
      website: site,
      notes: notes.trim() || null,
    });
    router.back();
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? 'Editar proveedor' : 'Nuevo proveedor' }} />
      <Field label="Nombre" value={name} onChangeText={setName} />
      <Choice
        label="Rubro"
        value={categoryId}
        onChange={setCategoryId}
        options={[{ value: '', label: 'Sin rubro' }, ...categories.map((c) => ({ value: c.category_id, label: c.name }))]}
      />
      <Choice label="Estado" value={stage} onChange={setStage} options={VENDOR_STAGES} />
      <Field
        label={stage === 'quoting' ? 'Cotización' : 'Costo total'}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={amountError}
      />
      <Choice
        label="Moneda"
        value={currency}
        onChange={setCurrency}
        options={[
          { value: 'USD', label: 'Dólares' },
          { value: 'UYU', label: 'Pesos' },
        ]}
      />
      <Field label="Persona de contacto" value={contact} onChangeText={setContact} />
      <Field label="Teléfono" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="Mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <Field label="Instagram" value={instagram} onChangeText={setInstagram} autoCapitalize="none" />
      <Field label="Web" value={website} onChangeText={setWebsite} autoCapitalize="none" keyboardType="url" />
      <Field label="Notas" value={notes} onChangeText={setNotes} multiline />
      <ErrorText error={save.error} />
      <Button title="Guardar" onPress={submit} loading={save.isPending} disabled={!name.trim() || !!amountError} />
    </Screen>
  );
}
