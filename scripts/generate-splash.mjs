// Gera as telas de abertura do iOS (apple-touch-startup-image) a partir da logo do app,
// usando o Chromium do Playwright, e atualiza as tags <link> no index.html.
// Uso: npm run splash   (os arquivos gerados ficam versionados em public/splash)
import { chromium } from 'playwright';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'public/splash');
const BG = '#0D0F11';
const ACCENT = '#C5F65B';
const LOGO_PT = 120; // lado da logo, em pontos da tela

// Tamanhos de tela dos iPhones, em pontos (retrato), e a densidade de pixels.
const devices = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [420, 912, 3], // Air
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 6s/7/8 Plus
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [390, 844, 3], // 12, 13, 14, 12/13 Pro, 16e
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [375, 667, 2], // 6s/7/8, SE 2ª/3ª geração
  [320, 568, 2], // SE 1ª geração
];

/** Mesma logo de scripts/generate-icons.mjs: halter estilizado sobre fundo escuro. */
function logo(size) {
  const plate = (x, h) => `<rect x="${x}" y="${256 - h / 2}" width="44" height="${h}" rx="14" fill="${ACCENT}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
<rect x="150" y="236" width="212" height="40" rx="12" fill="${ACCENT}"/>
${plate(64, 150)}${plate(116, 220)}${plate(352, 220)}${plate(404, 150)}
</svg>`;
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const links = [];
for (const [w, h, dpr] of devices) {
  const file = `splash-${w * dpr}x${h * dpr}.png`;
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await page.setContent(
    `<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:${BG}">${logo(LOGO_PT)}</body></html>`,
  );
  await page.screenshot({ path: resolve(out, file) });
  await page.close();
  links.push(
    `    <link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="/splash/${file}" />`,
  );
  console.log('ok', file);
}
await browser.close();

// Atualiza o bloco entre os marcadores no index.html.
const indexPath = resolve(root, 'index.html');
const html = await readFile(indexPath, 'utf8');
const START = '    <!-- splash:start (gerado por npm run splash) -->';
const END = '    <!-- splash:end -->';
const block = [START, ...links, END].join('\n');
const next = html.includes(START)
  ? html.replace(new RegExp(`${START.trim()}[\\s\\S]*?${END.trim()}`), block.trim())
  : html.replace(/(\s*<link rel="apple-touch-icon"[^>]*>)/, `$1\n${block}`);
await writeFile(indexPath, next);
console.log('index.html atualizado');
