import { test, expect } from '@playwright/test';
import { setupFresh, startWorkout } from './helpers';

test('cronômetro total formata HH:MM:SS em sessões longas', async ({ page }) => {
  await setupFresh(page);
  await startWorkout(page);
  await page.clock.fastForward('01:02:03');
  await expect(page.getByTestId('session-timer')).toHaveText(/01:02:0\d/);
});

test('descanso conta regressivamente a partir de endsAt e nunca fica negativo', async ({ page }) => {
  await setupFresh(page);
  await startWorkout(page);
  await page.getByTestId('main-action').click(); // conclui série → descanso automático
  const remaining = page.getByTestId('rest-remaining');
  await expect(remaining).toBeVisible();
  const first = await remaining.innerText();
  await page.clock.fastForward('00:30');
  await expect(remaining).not.toHaveText(first);

  // Bloqueio de tela/aba em segundo plano: recarregar não perde o descanso.
  await page.reload();
  await expect(page.getByTestId('rest-remaining')).toBeVisible();

  await page.clock.fastForward('10:00');
  // Ao terminar, mostra 0:00 (ou some), nunca valores negativos.
  const text = (await page.getByTestId('rest-remaining').innerText().catch(() => '0:00')).trim();
  expect(text).not.toContain('-');
});

test('ajustes de descanso: +30 s e pular', async ({ page }) => {
  await setupFresh(page);
  await startWorkout(page);
  await page.getByTestId('main-action').click();
  await expect(page.getByTestId('rest-remaining')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar 30 segundos' }).click();
  await page.getByRole('button', { name: /Pular descanso/ }).click();
  await expect(page.getByTestId('rest-remaining')).toHaveCount(0);
});
