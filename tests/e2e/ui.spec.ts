import { test, expect } from '@playwright/test';
import { setupFresh, tab } from './helpers';

test('navegação inferior com as cinco abas', async ({ page }) => {
  await setupFresh(page);
  const tabs = [
    ['Semana', /\/semana$/],
    ['Exercícios', /\/exercicios$/],
    ['Histórico', /\/historico$/],
    ['Ajustes', /\/ajustes$/],
    ['Hoje', /\/$/],
  ] as const;
  for (const [name, url] of tabs) {
    await tab(page, name).click();
    await expect(page).toHaveURL(url);
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
  }
});

test('tema claro e escuro', async ({ page }) => {
  await setupFresh(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await tab(page, 'Ajustes').click();
  await page.getByRole('radio', { name: 'Claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: 'test-results/light-settings.png' });
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const [label, size, zoom] of [
  ['tela pequena (320px)', { width: 320, height: 568 }, '100%'],
  ['texto ampliado (150%)', { width: 390, height: 844 }, '150%'],
] as const) {
  test(`sem rolagem horizontal: ${label}`, async ({ page }) => {
    await page.setViewportSize(size);
    await setupFresh(page);
    await page.addStyleTag({ content: `html{font-size:${zoom}}` });
    for (const path of ['/', '/semana', '/exercicios', '/historico', '/historico/registrar', '/fases', '/ajustes', '/treino']) {
      if (path === '/treino') {
        await page.goto('/');
        await page.getByRole('button', { name: 'Iniciar treino' }).click();
      } else {
        await page.goto(path);
      }
      await page.addStyleTag({ content: `html{font-size:${zoom}}` });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `overflow em ${path}`).toBeLessThanOrEqual(1);
    }
  });
}

test('dia de descanso exibe a mensagem de recuperação', async ({ page }) => {
  // Terça-feira 15/12/2026 — descanso na Fase 1.
  await setupFresh(page, new Date('2026-12-14T08:00:00-03:00')).catch(() => {});
  await page.clock.setSystemTime(new Date('2026-12-15T08:00:00-03:00'));
  await page.reload();
  await expect(page.getByText('Hoje é dia de recuperação.')).toBeVisible();
});

test('interruptores: o botão fica dentro do trilho ligado e desligado', async ({ page }) => {
  await setupFresh(page);
  await tab(page, 'Ajustes').click();
  const sw = page.getByRole('switch', { name: 'Descanso automático' });
  await sw.scrollIntoViewIfNeeded();
  const inside = async () => {
    const track = (await sw.boundingBox())!;
    const knob = (await sw.locator('span').boundingBox())!;
    expect(knob.x).toBeGreaterThanOrEqual(track.x);
    expect(knob.x + knob.width).toBeLessThanOrEqual(track.x + track.width);
    expect(knob.y).toBeGreaterThanOrEqual(track.y);
    expect(knob.y + knob.height).toBeLessThanOrEqual(track.y + track.height);
    return knob.x - track.x;
  };
  const before = await sw.getAttribute('aria-checked');
  const offA = await inside();
  await sw.click();
  await expect(sw).not.toHaveAttribute('aria-checked', before!);
  await page.waitForTimeout(300); // fim da transição
  const offB = await inside();
  expect(Math.abs(offA - offB)).toBeGreaterThan(16);
});
