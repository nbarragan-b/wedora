/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { foldIcs } from './ics.ts';

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('foldIcs', () => {
  test('las líneas cortas quedan igual', () => {
    const ics = 'BEGIN:VCALENDAR\r\nSUMMARY:Pago: seña DJ · US$ 300\r\nEND:VCALENDAR\r\n';
    assert.equal(foldIcs(ics), ics);
  });

  test('corta a 75 bytes y la continuación empieza con espacio', () => {
    const long = `SUMMARY:Tarea: ${'Preguntar al salón qué incluye y si permite bebida propia '.repeat(3)}`;
    const lines = foldIcs(long).split('\r\n');
    assert.ok(lines.length > 1);
    assert.ok(lines.every((l) => bytes(l) <= 75));
    assert.ok(lines.slice(1).every((l) => l.startsWith(' ')));
    // Al desplegar (sacar "\r\n ") vuelve a ser la línea original.
    assert.equal(lines.join('\r\n').replace(/\r\n /g, ''), long);
  });

  test('no parte las tildes por la mitad', () => {
    const long = `SUMMARY:${'ñáéíóú·'.repeat(20)}`;
    const folded = foldIcs(long);
    assert.ok(!folded.includes('�'));
    assert.equal(folded.replace(/\r\n /g, ''), long);
  });
});
