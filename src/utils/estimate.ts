import type { WorkoutTemplate } from '@/types';
import { ESTIMATED_SET_WORK_SECONDS, ESTIMATED_WARMUP_MINUTES } from '@/constants';

/** Estimativa aproximada da duração de uma ficha (minutos), incluindo aquecimento. */
export function estimateTemplateMinutes(t: Pick<WorkoutTemplate, 'exercises'>): number {
  let seconds = ESTIMATED_WARMUP_MINUTES * 60;
  const items = t.exercises;
  items.forEach((e, idx) => {
    const work = e.measurementType === 'duration' ? (e.targetDurationSeconds ?? 30) : ESTIMATED_SET_WORK_SECONDS;
    const sets = Math.max(0, e.plannedSets);
    const isLast = idx === items.length - 1;
    seconds += sets * work + Math.max(0, isLast ? sets - 1 : sets) * e.restSeconds + 60; // +1 min de transição
  });
  return Math.max(5, Math.round(seconds / 60 / 5) * 5);
}

export function totalPlannedSets(t: Pick<WorkoutTemplate, 'exercises'>): number {
  return t.exercises.reduce((a, e) => a + Math.max(0, e.plannedSets), 0);
}
