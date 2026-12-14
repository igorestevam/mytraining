import { test, expect } from '@playwright/test';
import { setupFresh, setsProgress, startWorkout, tab, completeAllSets } from './helpers';

test.describe('Treino ativo', () => {
  test('inicia, conclui séries e mantém o progresso após recarregar', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    const [, total] = await setsProgress(page);
    expect(total).toBeGreaterThan(0);

    await page.getByTestId('main-action').click();
    await expect.poll(() => setsProgress(page)).toEqual([1, total]);

    await page.clock.fastForward('02:00');
    await page.reload();
    await expect(page).toHaveURL(/\/treino$/);
    await expect.poll(() => setsProgress(page)).toEqual([1, total]);
    // O cronômetro continua a partir dos timestamps persistidos (>= 2 min).
    await expect(page.getByTestId('session-timer')).toHaveText(/00:0[2-9]:\d\d/);
  });

  test('indicador de treino ativo aparece nas abas e só existe uma sessão', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    await page.getByRole('button', { name: 'Minimizar treino (voltar às abas)' }).click();
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeDisabled();
    await tab(page, 'Semana').click();
    await expect(page.getByRole('link', { name: /treino em andamento|Voltar ao treino/i }).or(page.getByRole('button', { name: /treino em andamento|Voltar ao treino/i })).first()).toBeVisible();
  });

  test('pausar congela o cronômetro e retomar continua', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    await page.clock.fastForward('00:30');
    await page.getByRole('button', { name: 'Pausar treino' }).click();
    await expect(page.getByText('Treino pausado')).toBeVisible();
    const frozen = await page.getByTestId('session-timer').innerText();
    await page.clock.fastForward('10:00');
    await expect(page.getByTestId('session-timer')).toHaveText(frozen);
    await expect(page.getByTestId('main-action')).toBeDisabled();

    await page.getByRole('button', { name: 'Retomar treino' }).first().click();
    await page.clock.fastForward('01:00');
    await expect(page.getByTestId('session-timer')).not.toHaveText(frozen);
    // 30 s + 1 min ativos — os 10 min pausados não contam.
    await expect(page.getByTestId('session-timer')).toHaveText(/00:01:3\d/);
  });

  test('reiniciar pede confirmação com a mensagem exata e zera o progresso', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    await page.getByTestId('main-action').click();
    await page.clock.fastForward('05:00');
    await page.getByRole('button', { name: 'Mais ações do treino' }).click();
    await page.getByRole('button', { name: 'Reiniciar treino' }).click();
    const dialog = page.getByRole('dialog', { name: 'Reiniciar treino?' });
    await expect(dialog).toContainText(
      'Tem certeza de que deseja reiniciar este treino? O tempo e o progresso da sessão atual serão apagados.',
    );
    await expect(dialog.getByRole('button', { name: 'Continuar treino' })).toBeVisible();

    // "Continuar treino" não altera nada.
    await dialog.getByRole('button', { name: 'Continuar treino' }).click();
    expect((await setsProgress(page))[0]).toBe(1);

    await page.getByRole('button', { name: 'Mais ações do treino' }).click();
    await page.getByRole('button', { name: 'Reiniciar treino' }).click();
    await page.getByRole('dialog', { name: 'Reiniciar treino?' }).getByRole('button', { name: 'Reiniciar treino' }).click();
    await expect.poll(async () => (await setsProgress(page))[0]).toBe(0);
    await expect(page.getByTestId('session-timer')).toHaveText(/00:00:0\d/);
  });

  test('cancelar pede confirmação e não salva no histórico', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    await page.getByTestId('main-action').click();
    await page.getByRole('button', { name: 'Mais ações do treino' }).click();
    await page.getByRole('button', { name: 'Cancelar treino' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cancelar treino?' });
    await expect(dialog).toContainText('Tem certeza de que deseja cancelar o treino atual? Seu progresso não será salvo no histórico.');
    await expect(dialog.getByRole('button', { name: 'Voltar ao treino' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar treino' }).click();
    await expect(page).toHaveURL(/\/$/);
    await tab(page, 'Histórico').click();
    await expect(page.getByText('Seu histórico começa aqui').first()).toBeVisible();
  });

  test('finalizar salva no histórico com dificuldade percebida', async ({ page }) => {
    await setupFresh(page);
    await startWorkout(page);
    await completeAllSets(page);
    const [done, total] = await setsProgress(page);
    expect(done).toBe(total);
    await page.clock.fastForward('25:00');
    const sheet = page.getByRole('dialog', { name: 'Finalizar treino' });
    if (!(await sheet.isVisible())) await page.getByTestId('main-action').click();
    await sheet.getByRole('button', { name: 'Adequado', exact: true }).click();
    await sheet.getByRole('button', { name: 'Salvar no histórico' }).click();
    await expect(page).toHaveURL(/\/historico\//);
    await expect(page.getByText('Full Body A').first()).toBeVisible();

    // Hoje mostra o treino concluído e permite repetir somente com confirmação.
    await tab(page, 'Hoje').click();
    await expect(page.getByText('Treino concluído!')).toBeVisible();
    await tab(page, 'Histórico').click();
    await expect(page.getByRole('link', { name: /Full Body A/ })).toHaveCount(1);
  });
});
