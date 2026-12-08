import { todayISO } from '../src/lib/dates';

import { backLink, button, choice, expect, heading, live, login, nav, radio, tab, test, text } from './support/fixtures';
import { seedExchangeRate, seedWedding } from './support/seed';

test('7. Ajustes: datos con el tipo de cambio, equipo y link del calendario', async ({ page, backend }) => {
  await seedWedding(backend);
  await seedExchangeRate(backend, todayISO());
  await login(page);
  await button(page, 'Ajustes').click();
  await expect(heading(page, 'Ajustes')).toBeVisible();

  await button(page, /^Datos de la boda/).click();
  await expect(heading(page, 'Datos de la boda')).toBeVisible();
  await expect(text(page, 'Tipo de cambio')).toBeVisible();
  await expect(choice(page, '¿Cuál usan?', 'Venta')).toBeChecked();
  await expect(text(page, /^Hoy: \$\s41,95 por dólar/)).toBeVisible();
  await expect(text(page, 'Datos de datosUruguay.com')).toBeVisible();
  await backLink(page).click();

  await button(page, /^Equipo/).click();
  await expect(heading(page, 'Equipo')).toBeVisible();
  for (const name of ['Nicolás', 'Sofía', 'Ceci']) await expect(text(page, name)).toBeVisible();
  await backLink(page).click();

  await button(page, /^Calendario/).click();
  await expect(heading(page, 'Agregar a mi calendario')).toBeVisible();
  await expect(text(page, /^webcal:\/\/localhost:4173\/supabase\/functions\/v1\/calendar\?token=[0-9a-f]{64}$/)).toBeVisible();
});

test('9. Navegación: recorrer las 4 pestañas dos veces sin pantallas en blanco ni errores', async ({ page, backend }) => {
  await seedWedding(backend);
  await login(page);
  const tabs = [
    ['Inicio', /Primeros pasos|Qué falta/],
    ['Proveedores', /Rubros/],
    ['Invitados', /Personas/],
    ['Tareas', /Sugerencias/],
  ] as const;
  for (let round = 0; round < 2; round++) {
    for (const [name, content] of tabs) {
      await tab(page, name).click();
      await expect(heading(page, name)).toBeVisible();
      await expect(text(page, content).first()).toBeVisible();
    }
  }
  // El chequeo de errores de consola lo hace el fixture al terminar.
});

test('17. Teléfono (390 px): 4 pestañas y Ajustes desde el engranaje, con flecha de volver', async ({ page, backend }) => {
  await seedWedding(backend);
  await login(page);
  await expect(page.getByRole('tab')).toHaveText([/Inicio$/, /Proveedores$/, /Invitados$/, /Tareas$/]);
  await expect(page.getByRole('navigation', { name: 'Secciones' })).toHaveCount(0);
  // Mesas, cronograma y música todavía no aparecen.
  await expect(page.getByText(/Mesas|Cronograma|Música/)).toHaveCount(0);

  await button(page, 'Ajustes').click();
  await expect(heading(page, 'Ajustes')).toBeVisible();
  await expect(page).toHaveURL(/\/ajustes$/);
  for (const item of [/^Datos de la boda/, /^Equipo/, /^Calendario/]) await expect(button(page, item)).toBeVisible();
  await expect(text(page, 'Apariencia')).toBeVisible();
  await expect(button(page, 'Cerrar sesión')).toBeVisible();
  await backLink(page).click();
  await expect(heading(page, 'Inicio')).toBeVisible();
  await expect(tab(page, 'Inicio')).toBeVisible();
});

test('18. Escritorio (1280 px): barra lateral, sin barra de abajo y el título alineado con el contenido', async ({ page, backend }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seedWedding(backend);
  await login(page);
  const sidebar = page.getByRole('navigation', { name: 'Secciones' });
  await expect(sidebar).toBeVisible();
  await expect(sidebar).toContainText('Nicolás & Sofía');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(nav(page, 'Inicio')).toHaveAttribute('aria-current', 'page');

  // El título y "Agregar proveedor" quedan dentro del mismo ancho que el contenido.
  await nav(page, 'Proveedores').click();
  await expect(heading(page, 'Proveedores')).toBeVisible();
  const title = (await heading(page, 'Proveedores').boundingBox())!;
  const first = (await radio(page, 'Rubros').boundingBox())!;
  const add = (await button(page, 'Agregar proveedor').boundingBox())!;
  const content = (await live(page.getByRole('radiogroup')).first().boundingBox())!;
  expect(Math.abs(title.x - first.x)).toBeLessThanOrEqual(2);
  expect(add.x + add.width).toBeLessThanOrEqual(content.x + 860 - 32 + 2);
  expect(title.x).toBeGreaterThan((await sidebar.boundingBox())!.width);

  // Ajustes desde la barra lateral: la barra sigue ahí y se vuelve a cualquier sección.
  await nav(page, 'Ajustes').click();
  await expect(heading(page, 'Ajustes')).toBeVisible();
  await expect(sidebar).toBeVisible();
  await nav(page, 'Tareas').click();
  await expect(heading(page, 'Tareas')).toBeVisible();
  await expect(nav(page, 'Tareas')).toHaveAttribute('aria-current', 'page');
  await nav(page, 'Inicio').click();
  await expect(heading(page, 'Inicio')).toBeVisible();
});

test('19. Las rutas viejas de /mas/... llevan a Ajustes', async ({ page, backend }) => {
  await seedWedding(backend);
  await login(page);
  for (const [old, now, title] of [
    ['/mas/boda', '/ajustes/boda', 'Datos de la boda'],
    ['/mas/equipo', '/ajustes/equipo', 'Equipo'],
    ['/mas/calendario', '/ajustes/calendario', 'Agregar a mi calendario'],
    ['/mas', '/ajustes', 'Ajustes'],
    ['/mas/mesas', '/ajustes', 'Ajustes'],
  ] as const) {
    await page.goto(old);
    await expect(heading(page, title)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${now}$`));
  }
});
