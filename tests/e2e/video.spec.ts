import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { makeTestVideo } from './fixtures';
import { setupFresh } from './helpers';

test('importa vídeo local, reproduz offline e exclui', async ({ page, context, browser }, info) => {
  const video = await makeTestVideo(browser, resolve(info.project.outputDir, 'fixtures-video'));
  await setupFresh(page);

  await page.goto('/exercicios/leg-press-horizontal');
  await expect(page.getByRole('button', { name: 'Adicionar vídeo' })).toBeVisible();
  const yt = page.getByRole('link', { name: 'Ver demonstração no YouTube' });
  await expect(yt).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/results\?search_query=.+execu%C3%A7%C3%A3o%20correta$/);
  await expect(yt).toHaveAttribute('rel', /noopener/);
  await page.getByTestId('video-input').setInputFiles(video);
  await expect(page.getByTestId('exercise-video')).toBeVisible({ timeout: 20_000 });

  // O arquivo fica no IndexedDB como Blob (não Base64).
  const stored = await page.evaluate(
    () =>
      new Promise<{ isBlob: boolean; size: number }>((resolve, reject) => {
        const req = indexedDB.open('mytraining');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('mediaBlobs', 'readonly');
          const all = tx.objectStore('mediaBlobs').getAll();
          all.onsuccess = () => {
            const rec = all.result[0];
            resolve({ isBlob: rec?.blob instanceof Blob, size: rec?.blob?.size ?? 0 });
            req.result.close();
          };
        };
      }),
  );
  expect(stored.isBlob).toBe(true);
  expect(stored.size).toBeGreaterThan(0);

  // Offline: o vídeo continua disponível.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  // Carregamento sob demanda: o arquivo só é lido ao tocar em reproduzir.
  await page.getByRole('button', { name: 'Reproduzir vídeo' }).click();
  const el = page.getByTestId('exercise-video');
  await expect(el).toBeVisible();
  await expect(el).toHaveAttribute('playsinline', '');
  await expect
    .poll(() => el.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(1);
  expect(await el.evaluate((v: HTMLVideoElement) => v.src.startsWith('blob:'))).toBe(true);
  await context.setOffline(false);

  // Gerenciamento: aparece em Ajustes → Vídeos e pode ser excluído.
  await page.goto('/ajustes/videos');
  await expect(page.getByText('Leg press horizontal')).toBeVisible();
  await page.getByRole('button', { name: /Excluir vídeo de Leg press horizontal/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByText('Nenhum vídeo importado')).toBeVisible();
});

test('rejeita arquivo que não é vídeo', async ({ page }, info) => {
  await setupFresh(page);
  await page.goto('/exercicios/leg-press-horizontal');
  await page.getByTestId('video-input').setInputFiles({ name: 'script.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(page.getByRole('alert').or(page.getByText(/formato|não é compatível|não é um vídeo/i)).first()).toBeVisible();
  await expect(page.getByTestId('exercise-video')).toHaveCount(0);
  void info;
});
