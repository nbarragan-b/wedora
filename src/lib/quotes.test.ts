/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compareRows, highlights, itemSuggestions } from './quotes.ts';

describe('Comparar presupuestos', () => {
  test('la tabla alinea los ítems: cada uno una vez, con ✓, ✗ o "no lo mencionó"', () => {
    const rows = compareRows(
      [
        { vendor_id: 'a', label: 'Horas de cobertura', included: true },
        { vendor_id: 'a', label: 'Drone', included: false },
        { vendor_id: 'b', label: 'drone ', included: true },
        { vendor_id: 'b', label: 'Álbum impreso', included: true },
        { vendor_id: 'c', label: 'Album impreso', included: false },
      ],
      ['a', 'b', 'c'],
    );
    assert.deepEqual(rows, [
      { label: 'Horas de cobertura', cells: [true, null, null] },
      { label: 'Drone', cells: [false, true, null] },
      { label: 'Álbum impreso', cells: [null, true, false] },
    ]);
  });

  test('más barato y mejor valorado', () => {
    const h = highlights(
      [
        { id: 'a', total_amount: 3660, currency: 'USD', rating: 4 },
        { id: 'b', total_amount: 3000, currency: 'USD', rating: 5 },
        { id: 'c', total_amount: null, currency: 'USD', rating: null },
      ],
      'USD',
      null,
    );
    assert.deepEqual(h, { cheapest: ['b'], best: ['b'], mixed: false, missingRate: false });
  });

  test('con monedas distintas compara al cambio de hoy; sin tipo de cambio no marca', () => {
    const vendors = [
      { id: 'pesos', total_amount: 120000, currency: 'UYU' as const, rating: null },
      { id: 'dolares', total_amount: 3000, currency: 'USD' as const, rating: null },
    ];
    // $ 120.000 a 41,95 = US$ 2.860,55: más barato que US$ 3.000.
    assert.deepEqual(highlights(vendors, 'USD', 41.95).cheapest, ['pesos']);
    assert.deepEqual(highlights(vendors, 'USD', 38).cheapest, ['dolares']);
    assert.deepEqual(highlights(vendors, 'USD', null), { cheapest: [], best: [], mixed: true, missingRate: true });
  });

  test('si todos empatan, ninguno se destaca', () => {
    const h = highlights(
      [
        { id: 'a', total_amount: 100, currency: 'USD', rating: 3 },
        { id: 'b', total_amount: 100, currency: 'USD', rating: 3 },
      ],
      'USD',
      null,
    );
    assert.deepEqual([h.cheapest, h.best], [[], []]);
  });

  test('sugerencias de ítems por rubro, sin las que ya están', () => {
    assert.deepEqual(itemSuggestions('Foto y video', ['drone', 'Álbum impreso']), ['Horas de cobertura', 'Cantidad de fotos editadas', 'Video resumen']);
    assert.deepEqual(itemSuggestions('Cotillón', []), []);
  });
});
