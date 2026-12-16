// Gera os ícones PNG do app a partir de um SVG local, usando o Chromium do Playwright.
// Uso: npm run icons   (os arquivos gerados ficam versionados em public/icons)
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'public/icons');
const BG = '#0D0F11';
const ACCENT = '#C5F65B';

/** Halter estilizado. `scale` controla a área útil (maskable precisa de margem de segurança). */
function glyph(scale) {
  const s = scale;
  const t = (v) => 256 + (v - 256) * s;
  const w = (v) => v * s;
  const plate = (x, h) =>
    `<rect x="${t(x)}" y="${t(256 - h / 2)}" width="${w(44)}" height="${w(h)}" rx="${w(14)}" fill="${ACCENT}"/>`;
  return [
    `<rect x="${t(150)}" y="${t(236)}" width="${w(212)}" height="${w(40)}" rx="${w(12)}" fill="${ACCENT}"/>`,
    plate(64, 150),
    plate(116, 220),
    plate(352, 220),
    plate(404, 150),
  ].join('');
}

function svg({ rounded, scale }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="${BG}"/>
${glyph(scale)}
</svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, rounded: false, scale: 0.86 },
  { file: 'icon-512.png', size: 512, rounded: false, scale: 0.86 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.66 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 0.8 },
];

await mkdir(out, { recursive: true });
await writeFile(resolve(out, 'favicon.svg'), svg({ rounded: true, scale: 0.86 }));

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:${BG}">${svg(t).replace('width="512" height="512"', `width="${t.size}" height="${t.size}"`)}</body></html>`,
  );
  await page.screenshot({ path: resolve(out, t.file), omitBackground: false, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  console.log('✓', t.file);
}
await browser.close();

// O iOS também procura o ícone nestes endereços padrão, na raiz do site.
for (const name of ['apple-touch-icon.png', 'apple-touch-icon-precomposed.png']) {
  await writeFile(resolve(root, 'public', name), await readFile(resolve(out, 'apple-touch-icon.png')));
}
