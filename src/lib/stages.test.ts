/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { addMonths, formatRange, stageForDate, stageRanges, suggestionDueDate } from './stages.ts';
import { openSuggestions, TASK_SUGGESTIONS } from './taskSuggestions.ts';

describe('Rangos de fechas por etapa', () => {
  const r = stageRanges('2027-11-13', '2026-12-08')!;

  test('con fecha de boda: cada etapa con su rango', () => {
    assert.deepEqual(
      Object.values(r).map((x) => [x.stage, x.start, x.end]),
      [
        ['12m', '2026-12-08', '2027-02-13'],
        ['9m', '2027-02-13', '2027-05-13'],
        ['6m', '2027-05-13', '2027-08-13'],
        ['3m', '2027-08-13', '2027-10-13'],
        ['1m', '2027-10-13', '2027-11-06'],
        ['1w', '2027-11-06', '2027-11-13'],
      ],
    );
    assert.equal(formatRange(r['9m']), 'Entre el 13 feb y el 13 may 2027');
    assert.equal(formatRange(r['12m']), 'Entre el 8 dic 2026 y el 13 feb 2027');
  });

  test('la etapa actual es la que contiene a hoy; ninguna pasó', () => {
    assert.deepEqual(Object.values(r).filter((x) => x.current).map((x) => x.stage), ['12m']);
    assert.equal(Object.values(r).some((x) => x.past), false);
  });

  test('sin fecha de boda no hay rangos', () => {
    assert.equal(stageRanges(null, '2026-12-08'), null);
    assert.equal(stageRanges('', '2026-12-08'), null);
    assert.equal(suggestionDueDate('9m', null, '2026-12-08'), null);
  });

  test('con etapas que ya pasaron: la actual, las pasadas y la fecha límite de una sugerencia', () => {
    const late = stageRanges('2027-03-01', '2026-12-08')!;
    assert.deepEqual(Object.values(late).filter((x) => x.past).map((x) => x.stage), ['12m', '9m', '6m']);
    assert.equal(late['3m'].current, true);
    assert.equal(late['12m'].start, '2026-03-01'); // ya pasó: desde 12 meses antes
    // Rango pasado: en 14 días. Rango actual o futuro: el fin del rango.
    assert.equal(suggestionDueDate('9m', late, '2026-12-08'), '2026-12-22');
    assert.equal(suggestionDueDate('3m', late, '2026-12-08'), '2027-02-01');
    assert.equal(suggestionDueDate('1w', late, '2026-12-08'), '2027-03-01');
  });

  test('después de la boda ninguna es la actual', () => {
    assert.equal(Object.values(stageRanges('2026-11-01', '2026-12-08')!).some((x) => x.current), false);
  });

  test('etapa según la fecha límite', () => {
    assert.equal(stageForDate('2027-01-10', '2027-11-13'), '12m');
    assert.equal(stageForDate('2027-02-13', '2027-11-13'), '12m');
    assert.equal(stageForDate('2027-02-14', '2027-11-13'), '9m');
    assert.equal(stageForDate('2027-11-01', '2027-11-13'), '1m');
    assert.equal(stageForDate('2027-11-10', '2027-11-13'), '1w');
    assert.equal(stageForDate('2027-12-01', '2027-11-13'), '1w');
  });

  test('meses sin ese día: el último del mes', () => {
    assert.equal(addMonths('2027-05-31', -3), '2027-02-28');
    assert.equal(addMonths('2028-05-31', -3), '2028-02-29');
    assert.equal(addMonths('2027-01-31', -1), '2026-12-31');
  });
});

describe('Sugerencias', () => {
  test('una agregada (aunque esté hecha) o descartada no se vuelve a sugerir; la descartada se puede recuperar', () => {
    const { open, dismissed } = openSuggestions([{ suggestion_key: 'set-date' }, { suggestion_key: null }], ['book-venue']);
    assert.equal(open.length, TASK_SUGGESTIONS.length - 2);
    assert.equal(open.some((s) => s.key === 'set-date' || s.key === 'book-venue'), false);
    assert.deepEqual(dismissed.map((s) => s.key), ['book-venue']);
  });

  test('26 sugerencias con keys únicas y las seis etapas', () => {
    assert.equal(TASK_SUGGESTIONS.length, 26);
    assert.equal(new Set(TASK_SUGGESTIONS.map((s) => s.key)).size, 26);
    assert.equal(new Set(TASK_SUGGESTIONS.map((s) => s.stage)).size, 6);
  });
});
