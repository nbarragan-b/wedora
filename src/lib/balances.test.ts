/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { computeBalance, stageWithPayments } from './balances.ts';

const vendor = { id: 'v', wedding_id: 'w', currency: 'USD' as const, total_amount: 3660, stage: 'hired' as const };

describe('computeBalance (igual que la vista vendor_balances)', () => {
  test('pagado, resta, pendiente y próximo vencimiento', () => {
    const b = computeBalance(
      vendor,
      [
        { amount: 1000, paid_at: '2026-12-01', due_date: null },
        { amount: 500.5, paid_at: null, due_date: '2027-03-01' },
        { amount: 200, paid_at: null, due_date: '2027-01-15' },
      ],
      'USD',
      null,
    );
    assert.equal(b.paid, 1000);
    assert.equal(b.remaining, 2660);
    assert.equal(b.scheduled_unpaid, 700.5);
    assert.equal(b.next_due_date, '2027-01-15');
    assert.equal(b.status, 'hired');
    assert.equal(b.paid_converted, 1000);
    assert.equal(b.remaining_converted, 2660);
  });
  test('todo pagado → paid, y la resta no baja de 0', () => {
    const b = computeBalance(vendor, [{ amount: 4000, paid_at: '2026-12-01', due_date: null }], 'USD', null);
    assert.equal(b.status, 'paid');
    assert.equal(b.remaining, 0);
  });
  test('sin precio: resta desconocida y nunca "pagado"', () => {
    const b = computeBalance({ ...vendor, total_amount: null }, [{ amount: 100, paid_at: '2026-12-01', due_date: null }], 'USD', null);
    assert.equal(b.remaining, null);
    assert.equal(b.status, 'hired');
  });
  test('en otra moneda, los convertidos quedan como los mandó la base', () => {
    const prev = computeBalance(vendor, [], 'USD', null);
    const b = computeBalance({ ...vendor, currency: 'UYU' }, [{ amount: 100, paid_at: '2026-12-01', due_date: null }], 'USD', {
      ...prev,
      paid_converted: 2.5,
      remaining_converted: 90,
    });
    assert.equal(b.paid_converted, 2.5);
    assert.equal(b.remaining_converted, 90);
  });
  test('cotizando o descartado mandan sobre los pagos', () => {
    assert.equal(computeBalance({ ...vendor, stage: 'quoting' }, [], 'USD', null).status, 'quoting');
    assert.equal(computeBalance({ ...vendor, stage: 'discarded' }, [], 'USD', null).status, 'discarded');
  });
});

describe('stageWithPayments (trigger hire_on_payment)', () => {
  test('un pago pagado pasa a contratado', () => assert.equal(stageWithPayments('quoting', [{ paid_at: '2026-12-01' }]), 'hired'));
  test('un pago pendiente no', () => assert.equal(stageWithPayments('quoting', [{ paid_at: null }]), 'quoting'));
  test('descartado sigue descartado', () => assert.equal(stageWithPayments('discarded', [{ paid_at: '2026-12-01' }]), 'discarded'));
});
