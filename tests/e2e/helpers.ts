import { expect, type Page } from '@playwright/test';

/** Segunda-feira, 14/12/2026, 08:00 (horário de Brasília) — dia de treino na Fase 1. */
export const MONDAY_8AM = new Date('2026-12-14T08:00:00-03:00');

/** Instala o relógio controlável e abre o app. */
export async function openApp(page: Page, at: Date = MONDAY_8AM) {
  await page.clock.install({ time: at });
  await page.goto('/');
}

/** Conclui a primeira utilização com os valores padrão. */
export async function completeOnboarding(page: Page, name = 'Atleta') {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Passos até a tela do nome.
  for (let i = 0; i < 10; i++) {
    const nameInput = page.getByLabel('Nome de exibição');
    if (await nameInput.isVisible().catch(() => false)) {
      await nameInput.fill(name);
    }
    const create = page.getByRole('button', { name: 'Criar minhas fichas' });
    if (await create.isVisible().catch(() => false)) {
      await create.click();
      break;
    }
    await page.getByRole('button', { name: /Continuar/ }).click();
  }
  await page.getByRole('button', { name: 'Ir para o treino de hoje' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Abre o app, conclui a primeira utilização e aguarda a tela Hoje. */
export async function setupFresh(page: Page, at: Date = MONDAY_8AM) {
  await openApp(page, at);
  await completeOnboarding(page);
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible();
}

export async function startWorkout(page: Page) {
  await page.getByRole('button', { name: 'Iniciar treino' }).click();
  await expect(page).toHaveURL(/\/treino$/);
  await expect(page.getByTestId('session-timer')).toBeVisible();
}

/** Lê "x/y séries" do indicador de progresso. */
export async function setsProgress(page: Page): Promise<[number, number]> {
  const txt = (await page.getByTestId('sets-progress').innerText()).trim();
  const m = txt.match(/(\d+)\s*\/\s*(\d+)/);
  if (!m) throw new Error(`Formato inesperado: ${txt}`);
  return [Number(m[1]), Number(m[2])];
}

/** Link de uma aba da navegação inferior. */
export function tab(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name, exact: true });
}

/** Toca no botão principal até todas as séries estarem resolvidas (respeita a proteção contra toque duplo de 400 ms). */
export async function completeAllSets(page: Page) {
  const main = page.getByTestId('main-action');
  for (let i = 0; i < 60; i++) {
    if (await page.getByRole('dialog', { name: 'Finalizar treino' }).isVisible()) return;
    if (/Finalizar treino/.test(await main.innerText())) return;
    await main.click();
    await page.clock.fastForward(500);
    const skip = page.getByRole('button', { name: 'Pular descanso' });
    if (await skip.isVisible().catch(() => false)) await skip.click();
  }
  throw new Error('Não foi possível concluir todas as séries');
}
