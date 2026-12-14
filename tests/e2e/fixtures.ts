import type { Browser } from '@playwright/test';
import { mkdir, rename } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * Gera localmente um vídeo WebM curto usando a gravação de vídeo do próprio Playwright.
 * Nada é baixado da internet.
 */
export async function makeTestVideo(browser: Browser, dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({ recordVideo: { dir, size: { width: 320, height: 240 } }, viewport: { width: 320, height: 240 } });
  const page = await ctx.newPage();
  await page.setContent('<body style="margin:0"><div id="b" style="width:320px;height:240px;background:#0D0F11"></div></body>');
  for (let i = 0; i < 12; i++) {
    await page.evaluate((n) => {
      document.getElementById('b')!.style.background = n % 2 ? '#C5F65B' : '#0D0F11';
    }, i);
    await page.waitForTimeout(120);
  }
  const video = page.video()!;
  await ctx.close();
  const target = resolve(dir, 'demo.webm');
  await rename(await video.path(), target);
  return target;
}
