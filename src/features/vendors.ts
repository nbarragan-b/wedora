import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { computeBalance, stageWithPayments } from '@/lib/balances';
import type { Database, Payment, Vendor, VendorBalance, VendorFile, VendorItem, VendorStage, Wedding } from '@/lib/database.types';
import { must, mustUpdateOne, supabase } from '@/lib/supabase';

import { readPickedFile, type PickedFile } from './pickedFile';

export type VendorWithBalance = Vendor & { balance: VendorBalance | null };
type VendorInsert = Database['public']['Tables']['vendors']['Insert'];
type PaymentInsert = Database['public']['Tables']['payments']['Insert'];
type PaymentInput = Omit<PaymentInsert, 'wedding_id' | 'vendor_id'> & { id?: string };

const vendorsKey = (weddingId: string) => ['vendors', weddingId];
const paymentsKey = (weddingId: string) => ['payments', weddingId];
const itemsKey = (weddingId: string) => ['vendor-items', weddingId];
const filesKey = (weddingId: string) => ['vendor-files', weddingId];
const BUCKET = 'wedding-files';

/** Proveedores con su saldo y estado (cotizando, reservado, pagado…). */
export function useVendors(weddingId: string) {
  return useQuery({
    queryKey: vendorsKey(weddingId),
    queryFn: async (): Promise<VendorWithBalance[]> => {
      const [vendors, balances] = await Promise.all([
        supabase.from('vendors').select('*').eq('wedding_id', weddingId).order('name'),
        supabase.from('vendor_balances').select('*').eq('wedding_id', weddingId),
      ]);
      const byId = new Map(must(balances).map((b) => [b.vendor_id, b]));
      return must(vendors).map((v) => ({ ...v, balance: byId.get(v.id) ?? null }));
    },
  });
}

/** Todos los pagos de la boda. El detalle de cada proveedor y los próximos pagos y los totales del Inicio salen de acá. */
export function usePayments(weddingId: string) {
  return useQuery({
    queryKey: paymentsKey(weddingId),
    queryFn: async () =>
      must(
        await supabase
          .from('payments')
          .select('*')
          .eq('wedding_id', weddingId)
          .order('due_date', { ascending: true, nullsFirst: false })
          .order('created_at'),
      ),
  });
}

/** Los pagos de un proveedor, de la misma caché que los de toda la boda. */
export function useVendorPayments(weddingId: string, vendorId: string) {
  const q = usePayments(weddingId);
  return { ...q, data: q.data?.filter((p) => p.vendor_id === vendorId) };
}

/** Qué incluye cada presupuesto, de todos los proveedores de la boda (para el formulario y la comparación). */
export function useVendorItems(weddingId: string) {
  return useQuery({
    queryKey: itemsKey(weddingId),
    queryFn: async (): Promise<VendorItem[]> =>
      must(await supabase.from('vendor_items').select('*').eq('wedding_id', weddingId).order('position')),
  });
}

/** Los presupuestos adjuntos (PDF o foto) de todos los proveedores de la boda. */
export function useVendorFiles(weddingId: string) {
  return useQuery({
    queryKey: filesKey(weddingId),
    queryFn: async (): Promise<VendorFile[]> =>
      must(await supabase.from('vendor_files').select('*').eq('wedding_id', weddingId).order('created_at')),
  });
}

/** Abre un adjunto: un link firmado que vale una hora (el bucket es privado). */
export async function vendorFileUrl(f: Pick<VendorFile, 'path'>): Promise<string> {
  const res = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 60 * 60);
  if (res.error) throw new Error(res.error.message);
  return res.data.signedUrl;
}

/** Sube un adjunto a <boda>/presupuestos/<proveedor>/ y lo anota en vendor_files. */
async function uploadVendorFile(weddingId: string, vendorId: string, f: PickedFile): Promise<VendorFile> {
  const safe = f.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '-')
    .slice(-80);
  const path = `${weddingId}/presupuestos/${vendorId}/${Date.now()}-${safe}`;
  const up = await supabase.storage.from(BUCKET).upload(path, await readPickedFile(f), {
    contentType: f.mimeType ?? undefined,
  });
  if (up.error) throw new Error(`No se pudo subir “${f.name}”: ${up.error.message}`);
  return must(
    await supabase.from('vendor_files').insert({ wedding_id: weddingId, vendor_id: vendorId, path, name: f.name }).select().single(),
  );
}

export function useDeleteVendorFile(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: VendorFile) => {
      must(await supabase.from('vendor_files').delete().eq('id', f.id));
      // El archivo en sí: si no se puede borrar, queda huérfano pero ya no aparece.
      await supabase.storage.from(BUCKET).remove([f.path]);
    },
    onSuccess: (_r, f) => qc.setQueryData<VendorFile[]>(filesKey(weddingId), (list) => list?.filter((x) => x.id !== f.id)),
    onSettled: () => qc.invalidateQueries({ queryKey: filesKey(weddingId) }),
  });
}

/**
 * Cambia la etapa de uno o varios proveedores ("Elegir este" en la comparación: el elegido pasa a contratado
 * y, si confirman, los demás a descartado). Cambia al toque; si falla, vuelve.
 */
export function useSetVendorStage(w: Wedding) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { ids: string[]; stage: VendorStage }) =>
      must(await supabase.from('vendors').update({ stage: v.stage }).in('id', v.ids).select()),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: vendorsKey(w.id) });
      const prev = qc.getQueryData<VendorWithBalance[]>(vendorsKey(w.id));
      const payments = qc.getQueryData<Payment[]>(paymentsKey(w.id)) ?? [];
      qc.setQueryData<VendorWithBalance[]>(vendorsKey(w.id), (list) =>
        list?.map((x) => (v.ids.includes(x.id) ? withPayments({ ...x, stage: v.stage }, payments, w) : x)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(vendorsKey(w.id), ctx.prev),
    onSettled: () => refreshMoney(qc, w.id),
  });
}

// ---------------------------------------------------------------------------
// Caché: al registrar, agendar o marcar un pago, los números cambian al toque en el detalle,
// la lista y el Inicio. Después se recarga en segundo plano para quedar igual que la base.
// ---------------------------------------------------------------------------

type Snapshot = { payments?: Payment[]; vendors?: VendorWithBalance[] };

function withPayments(v: VendorWithBalance, payments: Payment[], w: Wedding): VendorWithBalance {
  const mine = payments.filter((p) => p.vendor_id === v.id);
  const stage = stageWithPayments(v.stage, mine);
  return { ...v, stage, balance: computeBalance({ ...v, stage }, mine, w.currency, v.balance) };
}

/** Cambia la lista de pagos en la caché y recalcula el saldo de cada proveedor. Devuelve lo anterior. */
function applyPayments(qc: QueryClient, w: Wedding, change: (list: Payment[]) => Payment[]): Snapshot {
  const snapshot: Snapshot = {
    payments: qc.getQueryData<Payment[]>(paymentsKey(w.id)),
    vendors: qc.getQueryData<VendorWithBalance[]>(vendorsKey(w.id)),
  };
  // Sin la lista completa no se puede recalcular bien: queda para la recarga.
  if (!snapshot.payments) return snapshot;
  const payments = change(snapshot.payments);
  qc.setQueryData(paymentsKey(w.id), payments);
  if (snapshot.vendors) qc.setQueryData(vendorsKey(w.id), snapshot.vendors.map((v) => withPayments(v, payments, w)));
  return snapshot;
}

function restore(qc: QueryClient, w: Wedding, s: Snapshot) {
  qc.setQueryData(paymentsKey(w.id), s.payments);
  qc.setQueryData(vendorsKey(w.id), s.vendors);
}

function refreshMoney(qc: QueryClient, weddingId: string) {
  qc.invalidateQueries({ queryKey: paymentsKey(weddingId) });
  qc.invalidateQueries({ queryKey: vendorsKey(weddingId) });
  qc.invalidateQueries({ queryKey: ['categories', weddingId] });
}

const upsertById = <T extends { id: string }>(list: T[], row: T, replaceId = row.id) =>
  list.some((x) => x.id === replaceId) ? list.map((x) => (x.id === replaceId ? row : x)) : [...list, row];

let draftCount = 0;
function draftPayment(p: PaymentInput, weddingId: string, vendorId: string): Payment {
  const now = new Date().toISOString();
  return {
    id: `nuevo-${++draftCount}`,
    wedding_id: weddingId,
    vendor_id: vendorId,
    kind: p.kind ?? 'installment',
    amount: Number(p.amount),
    due_date: p.due_date ?? null,
    paid_at: p.paid_at ?? null,
    fx_rate: p.fx_rate ?? null,
    method: p.method ?? null,
    receipt_path: null,
    notes: p.notes ?? null,
    created_by: null,
    created_at: now,
    updated_at: now,
  };
}

// ---------------------------------------------------------------------------
// Proveedores
// ---------------------------------------------------------------------------

type DepositInput = { id?: string; amount: number; paid_at: string | null };

/**
 * Guarda el proveedor y, si viene, su seña: un único pago de tipo seña (se crea o se actualiza).
 * Al terminar, la caché ya tiene el proveedor con su saldo: se puede navegar sin esperar la recarga.
 * Al editar, `updated_at` es el que se leyó: si otro lo cambió en el medio, no se pisa.
 */
export function useSaveVendor(w: Wedding) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      vendor,
      deposit,
      items,
      files,
    }: {
      vendor: Omit<VendorInsert, 'wedding_id'> & { id?: string };
      deposit?: DepositInput | null;
      /** Qué incluye el presupuesto: reemplaza la lista entera. undefined = no se toca. */
      items?: { label: string; included: boolean }[];
      /** Adjuntos nuevos (se suben después de guardar el proveedor). */
      files?: PickedFile[];
    }) => {
      const { id, updated_at, ...data } = vendor;
      const row = id
        ? mustUpdateOne(await supabase.from('vendors').update(data).eq('id', id).eq('updated_at', updated_at!).select())
        : must(await supabase.from('vendors').insert({ ...data, wedding_id: w.id }).select().single());
      let payment: Payment | null = null;
      if (deposit) {
        const fields = { kind: 'deposit' as const, amount: deposit.amount, paid_at: deposit.paid_at };
        payment = deposit.id
          ? must(await supabase.from('payments').update(fields).eq('id', deposit.id).select().single())
          : must(
              await supabase
                .from('payments')
                .insert({ ...fields, wedding_id: w.id, vendor_id: row.id })
                .select()
                .single(),
            );
      }
      if (items) must(await supabase.rpc('set_vendor_items', { p_vendor: row.id, p_items: items }));
      for (const f of files ?? []) await uploadVendorFile(w.id, row.id, f);
      return { vendor: row, payment };
    },
    onSuccess: ({ vendor, payment }) => {
      if (payment) qc.setQueryData<Payment[]>(paymentsKey(w.id), (list) => (list ? upsertById(list, payment) : list));
      const payments = qc.getQueryData<Payment[]>(paymentsKey(w.id)) ?? (payment ? [payment] : []);
      qc.setQueryData<VendorWithBalance[]>(vendorsKey(w.id), (list) => {
        if (!list) return list;
        const previous = list.find((v) => v.id === vendor.id);
        const next = withPayments({ ...vendor, balance: previous?.balance ?? null }, payments, w);
        return upsertById(list, next).sort((a, b) => a.name.localeCompare(b.name));
      });
    },
    onSettled: () => {
      refreshMoney(qc, w.id);
      qc.invalidateQueries({ queryKey: itemsKey(w.id) });
      qc.invalidateQueries({ queryKey: filesKey(w.id) });
    },
  });
}

export function useDeleteVendor(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const files = must(await supabase.from('vendor_files').select('path').eq('vendor_id', id));
      must(await supabase.from('vendors').delete().eq('id', id));
      // Los adjuntos se borran con el proveedor (las filas en cascada; los archivos, acá).
      if (files.length) await supabase.storage.from(BUCKET).remove(files.map((f) => f.path));
    },
    onSuccess: (_r, id) => {
      qc.setQueryData<VendorWithBalance[]>(vendorsKey(weddingId), (list) => list?.filter((v) => v.id !== id));
      qc.setQueryData<Payment[]>(paymentsKey(weddingId), (list) => list?.filter((p) => p.vendor_id !== id));
    },
    onSettled: () => refreshMoney(qc, weddingId),
  });
}

// ---------------------------------------------------------------------------
// Pagos
// ---------------------------------------------------------------------------

/** Registra o agenda un pago (o lo edita). La pantalla se actualiza antes de que conteste la base. */
export function useSavePayment(w: Wedding, vendorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: PaymentInput) => {
      const { id, updated_at, ...data } = p;
      if (!id) {
        return must(
          await supabase
            .from('payments')
            .insert({ ...data, wedding_id: w.id, vendor_id: vendorId })
            .select()
            .single(),
        );
      }
      return mustUpdateOne(await supabase.from('payments').update(data).eq('id', id).eq('updated_at', updated_at!).select());
    },
    onMutate: async (p) => {
      await qc.cancelQueries({ queryKey: paymentsKey(w.id) });
      const { updated_at: _version, ...fields } = p;
      const draft = p.id ? null : draftPayment(p, w.id, vendorId);
      const snapshot = applyPayments(qc, w, (list) =>
        draft ? [...list, draft] : list.map((x) => (x.id === p.id ? { ...x, ...fields, amount: Number(fields.amount) } : x)),
      );
      return { snapshot, draftId: draft?.id };
    },
    onSuccess: (row, _p, ctx) => applyPayments(qc, w, (list) => upsertById(list, row, ctx?.draftId ?? row.id)),
    onError: (_e, _p, ctx) => ctx && restore(qc, w, ctx.snapshot),
    onSettled: () => refreshMoney(qc, w.id),
  });
}

export function useMarkPaid(w: Wedding) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payment: Payment; paidAt: string | null }) =>
      must(await supabase.from('payments').update({ paid_at: v.paidAt }).eq('id', v.payment.id).select().single()),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: paymentsKey(w.id) });
      return applyPayments(qc, w, (list) => list.map((p) => (p.id === v.payment.id ? { ...p, paid_at: v.paidAt } : p)));
    },
    onSuccess: (row) => applyPayments(qc, w, (list) => upsertById(list, row)),
    onError: (_e, _v, snapshot) => snapshot && restore(qc, w, snapshot),
    onSettled: () => refreshMoney(qc, w.id),
  });
}

export function useDeletePayment(w: Wedding) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('payments').delete().eq('id', id)),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: paymentsKey(w.id) });
      return applyPayments(qc, w, (list) => list.filter((p) => p.id !== id));
    },
    onError: (_e, _id, snapshot) => snapshot && restore(qc, w, snapshot),
    onSettled: () => refreshMoney(qc, w.id),
  });
}
