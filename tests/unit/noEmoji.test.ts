import { describe, expect, it } from 'vitest';

/**
 * A interface usa apenas ícones (Lucide), nunca emojis. Este teste impede que
 * emojis voltem ao código das telas, ao HTML ou aos arquivos públicos do app.
 */
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx,css}', '/index.html', '/public/**/*.{json,webmanifest,svg}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}]/u;
// Símbolos tipográficos permitidos (setas e marcas de texto).
const ALLOWED = new Set(['©', '®', '™', '↔', '→', '←', '↑', '↓']);

describe('interface sem emojis', () => {
  it('lê os arquivos da interface', () => {
    expect(Object.keys(sources).some((p) => p.endsWith('TodayPage.tsx'))).toBe(true);
  });

  it('nenhum emoji em src/, index.html ou public/', () => {
    const found: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, i) => {
        for (const ch of line) {
          if (EMOJI.test(ch) && !ALLOWED.has(ch)) found.push(`${file}:${i + 1} ${ch}`);
        }
      });
    }
    expect(found).toEqual([]);
  });
});
