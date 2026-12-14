import { useState } from 'react';
import type { LocalDate, MuscleGroup } from '@/types';
import { MUSCLE_LABELS, WEEKDAY_SHORT } from '@/constants';
import { formatDayMonth } from '@/utils/date';
import type { WeekFrequency } from '@/services/statisticsService';

/**
 * Gráficos simples em SVG/HTML, legíveis no iPhone. Série única (sem legenda de cor);
 * toque em uma marca para ver o valor; cada gráfico tem uma tabela equivalente.
 */

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Tooltip({ text }: { text: string | null }) {
  return (
    <div className="min-h-6 text-center text-sm text-muted" aria-live="polite">
      {text ?? 'Toque em uma barra para ver os detalhes.'}
    </div>
  );
}

/** Colunas de treinos realizados por semana, com marca tracejada do programado. */
export function WeeklyFrequencyChart({ data }: { data: WeekFrequency[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Math.max(d.completed, d.planned)));
  const H = 120;
  const W = 320;
  const band = W / data.length;
  const barW = Math.min(24, band * 0.55);
  const y = (v: number) => H - (v / max) * (H - 18);
  const describe = (d: WeekFrequency) =>
    `Semana de ${formatDayMonth(d.weekStart)}: ${d.completed} de ${d.planned} treino(s) programado(s)${d.complete ? ' — semana completa' : ''}`;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" role="img" aria-label="Treinos realizados por semana nas últimas semanas">
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--app-line)" strokeWidth="1" />
        {data.map((d, i) => {
          const cx = band * i + band / 2;
          const top = y(d.completed);
          const h = H - top;
          const r = Math.min(4, h);
          return (
            <g key={d.weekStart} onClick={() => setSel(i === sel ? null : i)} className="cursor-pointer">
              <title>{describe(d)}</title>
              <rect x={band * i} y={0} width={band} height={H + 18} fill="transparent" />
              {d.completed > 0 && (
                <path
                  d={`M${cx - barW / 2},${H} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${cx + barW / 2 - r} Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${H} Z`}
                  fill="var(--app-chart)"
                  opacity={sel === null || sel === i ? 1 : 0.45}
                />
              )}
              {d.planned > 0 && (
                <line x1={cx - barW / 2 - 4} x2={cx + barW / 2 + 4} y1={y(d.planned)} y2={y(d.planned)} stroke="var(--app-muted)" strokeWidth="1.5" strokeDasharray="4 3" />
              )}
              <text x={cx} y={top - 5} textAnchor="middle" fontSize="11" fill="var(--app-fg)" className="tabular">
                {d.completed}
              </text>
              <text x={cx} y={H + 13} textAnchor="middle" fontSize="10" fill="var(--app-muted)">
                {d.weekStart.slice(8)}/{d.weekStart.slice(5, 7)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex items-center justify-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-[var(--app-chart)]" aria-hidden /> Realizados
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-[1.5px] border-dashed border-muted" aria-hidden /> Programados
        </span>
      </figcaption>
      <Tooltip text={sel !== null && data[sel] ? describe(data[sel]!) : null} />
      <TableView headers={['Semana', 'Realizados', 'Programados']} rows={data.map((d) => [formatDayMonth(d.weekStart), String(d.completed), String(d.planned)])} />
    </figure>
  );
}

/** Barras horizontais de séries diretas por grupo muscular. */
export function MuscleBars({ data }: { data: Array<{ muscle: MuscleGroup; sets: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.sets));
  if (!data.length) return <p className="py-4 text-center text-sm text-muted">Nenhuma série concluída no período.</p>;
  return (
    <figure>
      <ul className="flex flex-col gap-2.5" aria-label="Séries diretas por grupo muscular">
        {data.map((d) => (
          <li key={d.muscle} className="flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 truncate text-muted">{MUSCLE_LABELS[d.muscle]}</span>
            <span className="flex flex-1 items-center gap-2">
              <span
                className="h-3 rounded-r-[4px] bg-[var(--app-chart)]"
                style={{ width: `${Math.max(2, (d.sets / max) * 85)}%` }}
                aria-hidden
              />
              <span className="tabular text-fg">{d.sets}</span>
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-2 text-xs text-muted">
        Conta apenas o músculo principal de cada exercício. Séries indiretas não são somadas como equivalentes.
      </figcaption>
    </figure>
  );
}

/** Calendário de consistência (semanas × dias), começando na segunda-feira. */
export function ConsistencyCalendar({ grid, trained, today }: { grid: LocalDate[][]; trained: Set<LocalDate>; today: LocalDate }) {
  const [sel, setSel] = useState<LocalDate | null>(null);
  const total = grid.flat().filter((d) => trained.has(d)).length;
  return (
    <figure>
      <div className="flex gap-2">
        <div className="flex flex-col gap-1 pt-0.5" aria-hidden>
          {WEEKDAY_SHORT.map((w, i) => (
            <span key={w} className="flex h-5 items-center text-[10px] text-muted">
              {i % 2 === 0 ? w : ''}
            </span>
          ))}
        </div>
        <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${grid.length}, minmax(0, 1fr))` }} role="grid" aria-label={`Calendário de consistência: ${total} dias com treino`}>
          {grid.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-1" role="row">
              {week.map((d) => {
                const t = trained.has(d);
                const future = d > today;
                return (
                  <button
                    key={d}
                    type="button"
                    role="gridcell"
                    aria-label={`${formatDayMonth(d)}: ${future ? 'futuro' : t ? 'treinou' : 'sem treino'}`}
                    onClick={() => setSel(d === sel ? null : d)}
                    className={`h-5 rounded-[4px] ${future ? 'opacity-30' : ''} ${d === today ? 'ring-2 ring-fg/60' : ''}`}
                    style={{ background: t ? 'var(--app-chart)' : 'var(--app-chart-empty)' }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-2 flex items-center justify-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-[var(--app-chart)]" aria-hidden /> Treinou
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-[var(--app-chart-empty)]" aria-hidden /> Sem treino
        </span>
      </figcaption>
      <div className="mt-1 min-h-6 text-center text-sm text-muted" aria-live="polite">
        {sel ? `${formatDayMonth(sel)}: ${trained.has(sel) ? 'treino concluído' : 'sem treino'}` : `${total} dias com treino no período`}
      </div>
    </figure>
  );
}

function TableView({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <details className="mt-1 text-sm">
      <summary className="cursor-pointer text-center text-xs text-muted">Ver tabela</summary>
      <table className="mt-2 w-full text-left">
        <thead>
          <tr className="text-muted">
            {headers.map((h) => (
              <th key={h} className="py-1 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {r.map((c, j) => (
                <td key={j} className="tabular py-1">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
