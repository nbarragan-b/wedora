import { button, expect, live, test, text } from './support/fixtures';
import { seedHousehold, seedWedding } from './support/seed';

// El envío con versión vieja vuelve con 400 a propósito: el navegador lo anota en la consola.
test.use({ allowConsoleErrors: [/status of 400/] });

test('8. Confirmación pública: responder, volver a abrir y enviar con versión vieja', async ({ page, backend }) => {
  const w = await seedWedding(backend);
  const h = await seedHousehold(backend, w, { name: 'Familia Pérez', side: 'a', people: ['Jorge Pérez', 'Marta Gómez'] });

  // Sin cuenta: el link que llega por WhatsApp.
  await page.goto(`/rsvp/${h.token}`);
  await expect(text(page, 'Hola Familia Pérez, ¿vienen?')).toBeVisible();
  const voy = live(page.getByRole('radio', { name: 'Voy', exact: true }));
  const noVoy = live(page.getByRole('radio', { name: 'No voy', exact: true }));
  await expect(button(page, 'Enviar respuesta')).toBeDisabled();
  await voy.nth(0).click();
  await noVoy.nth(1).click();
  await button(page, 'Enviar respuesta').click();
  await expect(text(page, /^¡Gracias, Familia Pérez!/)).toBeVisible();

  // Al volver a abrir el link: "Ya respondieron", con las respuestas cargadas.
  await page.reload();
  await expect(text(page, /^Ya respondieron el /)).toBeVisible();
  await expect(voy.nth(0)).toBeChecked();
  await expect(noVoy.nth(1)).toBeChecked();

  // Otro de la familia responde mientras esta página está abierta: la versión que tiene queda vieja.
  const [{ version }] = await backend.as<{ version: string }>('anon', `select public.rsvp_get($1) ->> 'version' as version`, [h.token]);
  const guests = await backend.as<{ id: string }>('nico', `select id from guests where household_id = $1 order by position`, [h.id]);
  await backend.as('anon', `select public.rsvp_submit($1, $2::jsonb, $3)`, [
    h.token,
    JSON.stringify(guests.map((g) => ({ id: g.id, attending: true, menu: 'standard' }))),
    version,
  ]);
  await noVoy.nth(0).click();
  await button(page, 'Enviar respuesta').click();
  await expect(text(page, 'Alguien de tu familia respondió recién: revisá y volvé a enviar.')).toBeVisible();
  // La página recargó lo que quedó guardado (lo del otro): los dos vienen.
  await expect(voy.nth(0)).toBeChecked();
  await expect(voy.nth(1)).toBeChecked();
});
