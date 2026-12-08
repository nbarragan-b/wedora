import { test as base, expect, type Locator, type Page } from '@playwright/test';

import { Backend, USERS, type UserKey } from './backend';

type Fixtures = {
  /** Supabase simulado con una base nueva para cada test. */
  backend: Backend;
  /** Errores de consola que este test espera (por ejemplo, un 400 a propósito). El resto hace fallar el test. */
  allowConsoleErrors: RegExp[];
  consoleGuard: void;
};

export const test = base.extend<Fixtures>({
  allowConsoleErrors: [[], { option: true }],
  backend: async ({ page }, use) => {
    const backend = await Backend.create();
    await backend.attach(page);
    await use(backend);
  },
  // Cualquier error en la consola o excepción de la página hace fallar el test.
  consoleGuard: [
    async ({ page, allowConsoleErrors }, use, testInfo) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && !allowConsoleErrors.some((re) => re.test(m.text()))) errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(`Excepción: ${e.message}`));
      await use();
      if (testInfo.status === testInfo.expectedStatus) expect(errors, 'errores en la consola').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Entra con el código, como una persona. Termina en el Inicio. */
export async function login(page: Page, who: UserKey = 'nico') {
  await page.goto('/login');
  await page.getByLabel('Mail').fill(USERS[who].email);
  await page.getByRole('button', { name: 'Mandarme el código' }).click();
  await page.getByLabel('Código').fill('123456');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(heading(page, 'Inicio')).toBeVisible();
}

type Section = 'Inicio' | 'Proveedores' | 'Invitados' | 'Tareas';

// El nombre accesible de cada pestaña empieza con el ícono: se busca por cómo termina.
export const tab = (page: Page, name: Section) => page.getByRole('tab', { name: new RegExp(`${name}$`) });

/** Un link de la barra lateral (escritorio). */
export const nav = (page: Page, name: Section | 'Ajustes') =>
  page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name, exact: true });

/**
 * Solo lo de la pantalla activa. Las pestañas inactivas quedan montadas con `inert` (fuera del árbol de
 * accesibilidad del navegador), pero Playwright las sigue encontrando: se descartan.
 */
export const live = (l: Locator) => l.and(l.page().locator(':not([inert] *)'));

export const button = (page: Page, name: string | RegExp) =>
  live(page.getByRole('button', { name, exact: typeof name === 'string' }));

/** La flecha de volver del header (en web es un link a la lista: "Proveedores, back"). */
export const backLink = (page: Page) => live(page.getByRole('link', { name: /back|volver/i }));

/** Una opción (Choice) de un grupo con etiqueta. */
export const choice = (page: Page, group: string, option: string) =>
  live(page.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name: option, exact: true }));

/** Una opción de un grupo sin etiqueta (filtros), por su texto. */
export const radio = (page: Page, option: string) => live(page.getByRole('radio', { name: option, exact: true }));

export const field = (page: Page, label: string | RegExp) => live(page.getByLabel(label, { exact: typeof label === 'string' }));

export const text = (page: Page, t: string | RegExp) => live(page.getByText(t, { exact: typeof t === 'string' }));

export const heading = (page: Page, name: string) => live(page.getByRole('heading', { name, exact: true }));

/** Un grupo con nombre (los totales del Inicio: "Comprometido", "Pagado", "Por pagar"; una columna de la comparación). */
export const group = (page: Page, name: string) => live(page.getByRole('group', { name, exact: true }));
