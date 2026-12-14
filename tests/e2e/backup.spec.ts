import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { setupFresh, startWorkout } from './helpers';

async function finishQuickWorkout(page: import('@playwright/test').Page) {
  await startWorkout(page);
  await page.getByTestId('main-action').click();
  await page.getByRole('button', { name: 'Mais ações do treino' }).click();
  await page.getByRole('button', { name: 'Finalizar treino' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Revisar e finalizar' }).click();
  await page.getByRole('dialog', { name: 'Finalizar treino' }).getByRole('button', { name: 'Finalizar mesmo assim' }).click();
  await expect(page).toHaveURL(/\/historico\//);
}

test('exporta JSON e restaura com validação, resumo e confirmação', async ({ page }) => {
  await setupFresh(page);
  await finishQuickWorkout(page);

  await page.goto('/ajustes/backup');
  const downloadP = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar JSON' }).click();
  const download = await downloadP;
  expect(download.suggestedFilename()).toMatch(/^mytraining-.*\.json$/);
  const path = await download.path();
  const doc = JSON.parse(await readFile(path, 'utf8'));
  expect(doc.format).toBe('mytraining-backup');
  expect(doc.data.sessions).toHaveLength(1);

  // Apaga o histórico e restaura o backup.
  await page.goto('/historico');
  await page.getByRole('link', { name: /Full Body A/ }).click();
  await page.getByRole('button', { name: /Excluir/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Excluir/ }).click();
  await page.goto('/historico');
  await expect(page.getByRole('link', { name: /Full Body A/ })).toHaveCount(0);

  await page.goto('/ajustes/backup');
  await page.getByTestId('backup-input').setInputFiles(path);
  const summary = page.getByRole('dialog', { name: 'Resumo do backup' });
  await expect(summary).toContainText('Simples (JSON)');
  await summary.getByRole('button', { name: 'Restaurar este backup' }).click();
  const confirm = page.getByRole('dialog', { name: 'Substituir os dados atuais?' });
  const btn = confirm.getByRole('button', { name: 'Restaurar backup' });
  await expect(btn).toBeDisabled();
  await confirm.getByLabel('Digite RESTAURAR para confirmar').fill('RESTAURAR');
  await btn.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/historico');
  await expect(page.getByRole('link', { name: /Full Body A/ })).toHaveCount(1);
});

test('exporta ZIP completo', async ({ page }) => {
  await setupFresh(page);
  await page.goto('/ajustes/backup');
  const downloadP = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar ZIP completo' }).click();
  const download = await downloadP;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const buf = await readFile(await download.path());
  expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304');
  expect(buf.includes(Buffer.from('backup.json'))).toBe(true);
  expect(buf.includes(Buffer.from('manifest.json'))).toBe(true);
});

test('recusa arquivos inválidos e executáveis sem alterar dados', async ({ page }) => {
  await setupFresh(page);
  await page.goto('/ajustes/backup');
  await page.getByTestId('backup-input').setInputFiles({ name: 'malware.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByTestId('backup-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"outro"}') });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Resumo do backup' })).toHaveCount(0);
});
