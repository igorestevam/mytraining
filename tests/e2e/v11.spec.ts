import { expect, test } from '@playwright/test';
import { MONDAY_8AM, setupFresh, startWorkout, setsProgress, tab } from './helpers';

test('registra o primeiro treino (14/12) depois de feito e mostra quarta como próximo treino', async ({ page }) => {
  // Fim do dia de 14/12/2026: o treino foi feito sem o cronômetro.
  await setupFresh(page, new Date('2026-12-14T20:00:00-03:00'));
  await expect(page.getByText('Semana 1:')).toBeVisible(); // 2ª série opcional
  await page.getByRole('link', { name: /Já treinei hoje sem o cronômetro/ }).click();
  await expect(page).toHaveURL(/\/historico\/registrar\?data=2026-12-14&ficha=p1-a/);
  await expect(page.getByText('Treino programado para esta data')).toBeVisible();
  await expect(page.getByText('Fase 1 — Readaptação', { exact: true })).toBeVisible();

  // Nada vem marcado por padrão; o botão fica desabilitado até confirmar séries.
  const save = page.getByRole('button', { name: 'Registrar treino' });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Marcar séries planejadas' }).click();
  await expect(page.getByLabel('Duração em minutos')).toHaveValue('');
  await save.click();

  await expect(page).toHaveURL(/\/historico\/session_/);
  await expect(page.getByText('Não informada', { exact: true })).toBeVisible();
  await expect(page.getByText(/Registrado depois de realizado/)).toBeVisible();
  await expect(page.getByText('7 de 7', { exact: true })).toHaveCount(2); // exercícios e séries
  await expect(page.getByText('100%', { exact: true })).toBeVisible();

  await tab(page, 'Hoje').click();
  await expect(page.getByRole('heading', { name: 'Treino concluído!' })).toBeVisible();
  await expect(page.getByTestId('next-workout')).toContainText('Full Body B');
  await expect(page.getByTestId('next-workout')).toContainText('quarta-feira, 16 de dezembro');

  // Não duplica: a tela de registro bloqueia o mesmo treino na mesma data.
  await page.goto('/historico/registrar?data=2026-12-14&ficha=p1-a');
  await expect(page.getByText(/já está registrado nesta data/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar treino' })).toHaveCount(0);

  // Semana: segunda concluída, terça recuperação, quarta Full Body B.
  await tab(page, 'Semana').click();
  const days = page.getByRole('list', { name: 'Dias da semana' }).getByRole('listitem');
  await expect(days.nth(0)).toContainText('Full Body A');
  await expect(days.nth(0)).toContainText('Concluído');
  await expect(days.nth(1)).toContainText('Descanso');
  await expect(days.nth(2)).toContainText('Full Body B');
  await expect(days.nth(2)).toContainText('Programado');
});

test('unilateral: marca cada lado; a série só conta após os dois lados', async ({ page }) => {
  await setupFresh(page, new Date('2026-12-16T08:00:00-03:00')); // quarta: Full Body B
  await expect(page.getByRole('heading', { name: 'Full Body B' })).toBeVisible();
  await startWorkout(page);
  await page.getByRole('button', { name: 'Pular' }).first().click().catch(() => {}); // aquecimento recolhido, se aberto
  await page.getByRole('button', { name: /3\. Remada unilateral/ }).click();
  await expect(page.getByText('Unilateral · por braço')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver demonstração no YouTube' })).toHaveAttribute('href', /search_query=Remada%20unilateral/);
  await expect(page.getByText('10 repetições por braço').first()).toBeVisible();
  const before = await setsProgress(page);
  await page.getByRole('button', { name: 'Braço esquerdo da série 1' }).click();
  await expect(page.getByRole('button', { name: /Descansar entre lados/ })).toBeVisible();
  expect(await setsProgress(page)).toEqual(before);
  await page.getByRole('button', { name: 'Braço direito da série 1' }).click();
  await expect(page.getByRole('button', { name: /Pular descanso/ })).toBeVisible(); // descanso completo
  const after = await setsProgress(page);
  expect(after[0]).toBe(before[0] + 1);
  expect(after[1]).toBe(before[1]);
});

test('prancha: cronômetro de execução independente conclui a série com o tempo', async ({ page }) => {
  await setupFresh(page, MONDAY_8AM);
  await startWorkout(page);
  await page.getByRole('button', { name: /7\. Prancha/ }).click();
  const hold = page.getByTestId('hold-timer');
  await expect(hold).toContainText('0');
  await expect(hold).toContainText('/ 20 s');
  const total = await page.getByTestId('session-timer').innerText();
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await page.clock.runFor(12_000);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(hold).toContainText('12');
  await page.clock.runFor(5_000);
  await expect(hold).toContainText('12'); // pausado não avança
  await expect(page.getByTestId('session-timer')).not.toHaveText(total); // total continua
  await page.getByRole('button', { name: 'Retomar', exact: true }).click();
  await page.clock.runFor(9_000);
  await expect(hold).toContainText('21');
  await expect(page.getByText('Alvo atingido')).toBeVisible();
  await page.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(page.getByLabel(/Segundos realizados na série 1/)).toHaveValue('21');
});

test('fases: cronograma estimado com as datas do programa', async ({ page }) => {
  await setupFresh(page);
  await page.goto('/fases');
  const tl = page.getByTestId('phase-timeline');
  await expect(tl).toContainText('14/12/2026 – 10/01/2027');
  await expect(tl).toContainText('11/01/2027 – 07/02/2027');
  await expect(tl).toContainText('08/02/2027 – 07/03/2027');
  await page.goto('/fases/phase-3');
  await expect(page.getByRole('radio', { name: 'Upper/Lower · 4 dias' })).toHaveAttribute('aria-checked', 'true');
});
