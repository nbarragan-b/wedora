import { formatShortDate, todayISO } from '../src/lib/dates';
import { formatRange, STAGE_ORDER, stageRanges } from '../src/lib/stages';
import { TASK_SUGGESTIONS } from '../src/lib/taskSuggestions';

import { backLink, button, expect, heading, login, tab, test, text } from './support/fixtures';
import { seedWedding } from './support/seed';

test('6. Tareas: desde el Inicio, abrir una tarea, volver y marcarla como hecha', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  await backend.as('nico', `insert into tasks (wedding_id, title, due_date, stage) values ($1, 'Pagar la seña del salón', '2027-01-05', '12m')`, [w]);
  await login(page);

  await button(page, /^Pagar la seña del salón/).click();
  await expect(heading(page, 'Editar tarea')).toBeVisible();
  await expect(backLink(page)).toBeVisible();
  await button(page, 'Marcar como hecha').click();
  await expect(text(page, /^Hecha el /)).toBeVisible();
  const [t] = await backend.as<{ done: boolean }>('nico', `select done_at is not null as done from tasks where title = 'Pagar la seña del salón'`);
  expect(t.done).toBe(true);

  // La flecha lleva a la lista de Tareas, donde ya figura como hecha.
  await backLink(page).click();
  await expect(heading(page, 'Tareas')).toBeVisible();
  await expect(button(page, /^Pagar la seña del salón/)).toHaveCount(0);
});

test('13. Tareas: arranca vacía, se agrega una sugerencia de la etapa actual, se descarta otra y se recupera', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  const ranges = stageRanges('2027-11-13', todayISO())!;
  const current = STAGE_ORDER.find((s) => ranges[s].current)!;
  const [first, second] = TASK_SUGGESTIONS.filter((s) => s.stage === current);
  await login(page);

  // Boda nueva: sin tareas. En el Inicio, el link a las sugerencias.
  await button(page, 'Mirá las sugerencias para esta etapa').click();
  await expect(heading(page, 'Tareas')).toBeVisible();
  await expect(text(page, 'Todavía no agregaron tareas. Mirá las sugerencias de abajo.')).toBeVisible();
  // La etapa actual está abierta, marcada "Ahora" y con su rango de fechas.
  await expect(text(page, formatRange(ranges[current])).first()).toBeVisible();
  await expect(text(page, 'Ahora').first()).toBeVisible();

  // Agregar: aparece en "Mis tareas" con la fecha del fin del rango, y deja de sugerirse.
  await button(page, `Agregar: ${first.title}`).click();
  const row = button(page, new RegExp(`^${first.title}`));
  await expect(row).toBeVisible();
  await expect(row).toContainText(formatShortDate(ranges[current].end));
  await expect(button(page, `Agregar: ${first.title}`)).toHaveCount(0);
  await expect
    .poll(async () => (await backend.as('nico', `select suggestion_key, due_date::text as due, stage from tasks where wedding_id = $1`, [w])))
    .toEqual([{ suggestion_key: first.key, due: ranges[current].end, stage: current }]);

  // Descartar otra: deja de aparecer. "Ver descartadas" la recupera.
  await button(page, `Descartar: ${second.title}`).click();
  await expect(button(page, `Agregar: ${second.title}`)).toHaveCount(0);
  await button(page, 'Ver descartadas (1)').click();
  await expect(text(page, second.title)).toBeVisible();
  await button(page, 'Recuperar').click();
  await expect(button(page, `Agregar: ${second.title}`)).toBeVisible();
  await expect.poll(async () => (await backend.as('nico', `select count(*)::int as n from dismissed_suggestions where wedding_id = $1`, [w]))[0].n).toBe(0);

  // En el Inicio, "Lo que viene" muestra la tarea agregada.
  await tab(page, 'Inicio').click();
  await expect(button(page, new RegExp(`^${first.title}`))).toBeVisible();
});
