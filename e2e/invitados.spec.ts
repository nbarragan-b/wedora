import { backLink, button, choice, expect, field, heading, login, radio, tab, test, text } from './support/fixtures';
import { USERS } from './support/backend';
import { seedWedding } from './support/seed';

test('5. Invitados: de parte de la persona 2 aunque la cargue la persona 1; editar y filtrar por lado', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  // Entra Nicolás (persona 1) y carga una invitación de parte de Sofía (persona 2).
  await login(page, 'nico');
  await tab(page, 'Invitados').click();
  await button(page, 'Agregar invitación').click();
  await expect(heading(page, 'Nueva invitación')).toBeVisible();
  await field(page, 'Nombre de la invitación').fill('Familia Gómez');
  await field(page, 'Personas (una por línea)').fill('Ana Gómez\nLuis Gómez');
  // "De parte de" empieza vacío: sin elegirlo no se puede guardar.
  await expect(button(page, 'Guardar')).toBeDisabled();
  await choice(page, 'De parte de', 'Sofía').click();
  await button(page, 'Guardar').click();

  // Los totales le cuentan a Sofía, no a quien la cargó.
  await expect(heading(page, 'Invitados')).toBeVisible();
  await expect(text(page, /^Sofía:\s*2\s*·\s*0 confirmadas/)).toBeVisible();
  await expect(text(page, /^Nicolás:\s*0\s*·\s*0 confirmadas/)).toBeVisible();
  await expect(text(page, 'Cargado por Nicolás')).toBeVisible();
  const [h] = await backend.as<{ side: string; created_by: string }>('nico', `select side, created_by from households where wedding_id = $1`, [w]);
  expect(h).toEqual({ side: 'b', created_by: USERS.nico.id });

  // Editar: renombrar a una persona y agregar otra.
  await button(page, /^Familia Gómez/).click();
  await expect(heading(page, 'Familia Gómez')).toBeVisible();
  await button(page, 'Editar invitación').click();
  await field(page, 'Persona 2').fill('Luis A. Gómez');
  await button(page, 'Agregar persona').click();
  await field(page, 'Persona 3').fill('Tomás Gómez');
  await button(page, 'Guardar').click();
  await expect(heading(page, 'Familia Gómez')).toBeVisible();
  await expect(text(page, 'Luis A. Gómez')).toBeVisible();
  await expect(text(page, 'Tomás Gómez')).toBeVisible();

  // Filtrar por lado.
  await backLink(page).click();
  await expect(text(page, /^Sofía:\s*3\s*·/)).toBeVisible();
  await radio(page, 'Nicolás').click();
  await expect(button(page, /^Familia Gómez/)).toHaveCount(0);
  await radio(page, 'Sofía').click();
  await expect(button(page, /^Familia Gómez/)).toBeVisible();
});
