import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Database, Payment, Vendor, VendorBalance } from '@/lib/database.types';
import { must, supabase } from '@/lib/supabase';

export type VendorWithBalance = Vendor & { balance: VendorBalance | null };
type VendorInsert = Database['public']['Tables']['vendors']['Insert'];
type PaymentInsert = Database['public']['Tables']['payments']['Insert'];

export function useCategories(weddingId: string) {
  return useQuery({
    queryKey: ['categories', weddingId],
    queryFn: async () =>
      must(await supabase.from('category_status').select('*').eq('wedding_id', weddingId).order('position')),
  });
}

/** Proveedores con su saldo y estado (cotizando, señado, pagado…). */
export function useVendors(weddingId: string) {
  return useQuery({
    queryKey: ['vendors', weddingId],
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

export function useSaveVendor(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Omit<VendorInsert, 'wedding_id'> & { id?: string }) => {
      const { id, ...data } = v;
      return id
        ? must(await supabase.from('vendors').update(data).eq('id', id).select().single())
        : must(await supabase.from('vendors').insert({ ...data, wedding_id: weddingId }).select().single());
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vendors', weddingId] });
      qc.invalidateQueries({ queryKey: ['categories', weddingId] });
    },
  });
}

export function useDeleteVendor(weddingId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('vendors').delete().eq('id', id)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vendors', weddingId] });
      qc.invalidateQueries({ queryKey: ['categories', weddingId] });
    },
  });
}

export function usePayments(vendorId: string) {
  return useQuery({
    queryKey: ['payments', vendorId],
    queryFn: async () =>
      must(
        await supabase
          .from('payments')
          .select('*')
          .eq('vendor_id', vendorId)
          .order('due_date', { ascending: true, nullsFirst: false }),
      ),
  });
}

/** Próximos pagos pendientes de toda la boda, con el proveedor al lado. */
export function useUpcomingPayments(weddingId: string) {
  return useQuery({
    queryKey: ['payments', 'upcoming', weddingId],
    queryFn: async () => {
      const [payments, vendors] = await Promise.all([
        supabase
          .from('payments')
          .select('*')
          .eq('wedding_id', weddingId)
          .is('paid_at', null)
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(20),
        supabase.from('vendors').select('id, name, currency').eq('wedding_id', weddingId),
      ]);
      const byId = new Map(must(vendors).map((v) => [v.id, v]));
      return must(payments).map((p) => ({ ...p, vendor: byId.get(p.vendor_id) ?? null }));
    },
  });
}

export function useSavePayment(weddingId: string, vendorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Omit<PaymentInsert, 'wedding_id' | 'vendor_id'> & { id?: string }) => {
      const { id, ...data } = p;
      return id
        ? must(await supabase.from('payments').update(data).eq('id', id).select().single())
        : must(
            await supabase
              .from('payments')
              .insert({ ...data, wedding_id: weddingId, vendor_id: vendorId })
              .select()
              .single(),
          );
    },
    onSuccess: () => invalidatePayments(qc, weddingId, vendorId),
  });
}

export function useMarkPaid(weddingId: string, vendorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payment: Payment; paidAt: string | null }) =>
      must(await supabase.from('payments').update({ paid_at: v.paidAt }).eq('id', v.payment.id)),
    onSuccess: () => invalidatePayments(qc, weddingId, vendorId),
  });
}

export function useDeletePayment(weddingId: string, vendorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => must(await supabase.from('payments').delete().eq('id', id)),
    onSuccess: () => invalidatePayments(qc, weddingId, vendorId),
  });
}

function invalidatePayments(qc: ReturnType<typeof useQueryClient>, weddingId: string, vendorId: string) {
  qc.invalidateQueries({ queryKey: ['payments', vendorId] });
  qc.invalidateQueries({ queryKey: ['payments', 'upcoming', weddingId] });
  qc.invalidateQueries({ queryKey: ['vendors', weddingId] });
}
