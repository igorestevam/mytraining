import { test, expect } from '@playwright/test';
import { completeOnboarding, MONDAY_8AM, tab } from './helpers';

test('funciona offline após a preparação (modo avião)', async ({ page, context }) => {
  await page.goto('/');
  // Aguarda o Service Worker ativo e o pré-cache concluído.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  await expect
    .poll(async () => page.evaluate(async () => (await caches.keys()).some((k) => k.includes('precache'))), { timeout: 20_000 })
    .toBe(true);
  await completeOnboarding(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('navigation').last()).toBeVisible();
  // Navegação entre abas e rotas profundas offline.
  for (const tab_ of ['Semana', 'Exercícios', 'Histórico', 'Ajustes', 'Hoje']) {
    await tab(page, tab_).click();
    await expect(page.locator('main, #root').first()).not.toBeEmpty();
  }
  await page.goto('/exercicios');
  await expect(page.getByText('Leg press horizontal').first()).toBeVisible();
  await page.goto('/guia');
  await expect(page.getByRole('heading', { name: 'Guia de Treinamento' })).toBeVisible();

  // Nenhuma requisição externa durante o uso.
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('blob') && !u.protocol.startsWith('data')) external.push(r.url());
  });
  await page.goto('/');
  await tab(page, 'Ajustes').click();
  expect(external).toEqual([]);
  await context.setOffline(false);
});

test('inicia e conclui treino sem internet', async ({ page, context }) => {
  await page.clock.install({ time: MONDAY_8AM }); // dia de treino fixo (independe da data real)
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(async () => page.evaluate(async () => (await caches.keys()).some((k) => k.includes('precache'))), { timeout: 20_000 })
    .toBe(true);
  await completeOnboarding(page);
  await context.setOffline(true);
  await page.reload();
  const start = page.getByRole('button', { name: /Iniciar treino|Treinar mesmo assim/ }).first();
  await start.click();
  await expect(page).toHaveURL(/\/treino$/);
  await expect(page.getByTestId('main-action')).toBeEnabled();
  await page.getByTestId('main-action').click();
  await expect(page.getByTestId('sets-progress')).toHaveText(/^1\//);
  await page.reload();
  await expect(page.getByTestId('sets-progress')).toHaveText(/^1\//);
  await context.setOffline(false);
});
