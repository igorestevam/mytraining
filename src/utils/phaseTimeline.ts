import type { LocalDate, TrainingPhase } from '@/types';
import { addDays, mondayOf } from './date';

export interface PhaseTimelineEntry {
  phaseId: string;
  name: string;
  status: 'done' | 'active' | 'upcoming';
  /** Datas estimadas (referência de planejamento; sem avanço automático). */
  start: LocalDate | null;
  end: LocalDate | null;
  /** A fase ativa passou do período sugerido. */
  extended: boolean;
}

/**
 * Cronograma estimado das fases a partir do início da fase ativa.
 * Se a fase ativa for prolongada além do período sugerido, as datas das fases seguintes
 * são recalculadas a partir da próxima segunda-feira (a mudança efetiva ainda não ocorreu).
 */
export function estimatePhaseTimeline(
  phases: Pick<TrainingPhase, 'id' | 'name' | 'order' | 'suggestedDurationWeeks'>[],
  activePhaseId: string | null,
  phaseStartedAt: LocalDate | null,
  today: LocalDate,
): PhaseTimelineEntry[] {
  const ordered = [...phases].sort((a, b) => a.order - b.order);
  const activeIdx = ordered.findIndex((p) => p.id === activePhaseId);
  if (activeIdx === -1 || !phaseStartedAt) {
    return ordered.map((p) => ({ phaseId: p.id, name: p.name, status: 'upcoming', start: null, end: null, extended: false }));
  }
  const out: PhaseTimelineEntry[] = [];
  let cursor: LocalDate | null = null;
  ordered.forEach((p, i) => {
    if (i < activeIdx) {
      out.push({ phaseId: p.id, name: p.name, status: 'done', start: null, end: null, extended: false });
      return;
    }
    if (i === activeIdx) {
      const start = phaseStartedAt;
      const plannedEnd = addDays(mondayOf(start), Math.max(1, p.suggestedDurationWeeks) * 7 - 1);
      const extended = today > plannedEnd;
      out.push({ phaseId: p.id, name: p.name, status: 'active', start, end: plannedEnd, extended });
      let next = addDays(plannedEnd, 1);
      if (next <= today) next = addDays(mondayOf(today), 7);
      cursor = next;
      return;
    }
    const start: LocalDate = cursor!;
    const end = addDays(start, Math.max(1, p.suggestedDurationWeeks) * 7 - 1);
    out.push({ phaseId: p.id, name: p.name, status: 'upcoming', start, end, extended: false });
    cursor = addDays(end, 1);
  });
  return out;
}
