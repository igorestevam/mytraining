import type { LocalDate, MuscleGroup, WorkoutSession } from '@/types';
import { addDays, endOfMonth, mondayOf, startOfMonth, weekDates } from '@/utils/date';

/**
 * Estatísticas de consistência e execução. Considera apenas sessões concluídas (RN06).
 * Não há cargas, tonelagem, calorias ou estimativas de composição corporal.
 */

export function completedOnly(sessions: WorkoutSession[]): WorkoutSession[] {
  return sessions.filter((s) => s.status === 'completed');
}

export function inRange(s: WorkoutSession, from: LocalDate, to: LocalDate): boolean {
  return s.workoutDate >= from && s.workoutDate <= to;
}

export interface OverviewStats {
  weekCount: number;
  monthCount: number;
  total: number;
  totalDurationMs: number;
  averageDurationMs: number;
  /** Treinos sem duração informada (excluídos da média). */
  sessionsWithoutDuration: number;
  totalSets: number;
  averageCompletion: number;
  averagePerWeek: number;
}

export function computeOverview(all: WorkoutSession[], today: LocalDate): OverviewStats {
  const sessions = completedOnly(all);
  const weekStart = mondayOf(today);
  const weekEnd = addDays(weekStart, 6);
  const monthStart = startOfMonth(today);
  const monthEnd = endOfMonth(today);
  const total = sessions.length;
  // Duração desconhecida (registro retroativo sem duração) não conta como zero.
  const timed = sessions.filter((s) => typeof s.durationMs === 'number');
  const totalDurationMs = timed.reduce((acc, s) => acc + Math.max(0, s.durationMs ?? 0), 0);
  const totalSets = sessions.reduce((acc, s) => acc + (s.summary?.completedSets ?? 0), 0);
  const averageCompletion = total
    ? Math.round(sessions.reduce((acc, s) => acc + (s.summary?.completionPercent ?? 0), 0) / total)
    : 0;

  let averagePerWeek = 0;
  if (total) {
    const first = sessions.reduce((min, s) => (s.workoutDate < min ? s.workoutDate : min), sessions[0]!.workoutDate);
    const weeks = Math.max(1, Math.round((Date.parse(weekEnd) - Date.parse(mondayOf(first))) / (7 * 86400000)));
    averagePerWeek = Math.round((total / weeks) * 10) / 10;
  }

  return {
    weekCount: sessions.filter((s) => inRange(s, weekStart, weekEnd)).length,
    monthCount: sessions.filter((s) => inRange(s, monthStart, monthEnd)).length,
    total,
    totalDurationMs,
    averageDurationMs: timed.length ? Math.round(totalDurationMs / timed.length) : 0,
    sessionsWithoutDuration: total - timed.length,
    totalSets,
    averageCompletion,
    averagePerWeek,
  };
}

export interface WeekFrequency {
  weekStart: LocalDate;
  completed: number;
  planned: number;
  /** Semana completa: treinos realizados ≥ treinos programados (dias de descanso não contam). */
  complete: boolean;
}

/**
 * Frequência das últimas `weeks` semanas. `plannedForWeek` informa quantos treinos estavam
 * programados em cada semana (de acordo com o cronograma).
 */
export function computeWeeklyFrequency(
  all: WorkoutSession[],
  today: LocalDate,
  weeks: number,
  plannedForWeek: (weekStart: LocalDate) => number,
): WeekFrequency[] {
  const sessions = completedOnly(all);
  const currentMonday = mondayOf(today);
  const result: WeekFrequency[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(currentMonday, -7 * i);
    const weekEnd = addDays(weekStart, 6);
    const completed = sessions.filter((s) => inRange(s, weekStart, weekEnd)).length;
    const planned = plannedForWeek(weekStart);
    result.push({ weekStart, completed, planned, complete: planned > 0 && completed >= planned });
  }
  return result;
}

export function isWeekComplete(completed: number, planned: number): boolean {
  return planned > 0 && completed >= planned;
}

/**
 * Séries diretas realizadas por grupo muscular (apenas o músculo principal do exercício).
 * Séries indiretas (músculos secundários) não são somadas como equivalentes.
 */
export function computeMuscleDistribution(
  all: WorkoutSession[],
  from: LocalDate,
  to: LocalDate,
): Array<{ muscle: MuscleGroup; sets: number }> {
  const counts = new Map<MuscleGroup, number>();
  for (const s of completedOnly(all)) {
    if (!inRange(s, from, to)) continue;
    for (const ex of s.exerciseSnapshots) {
      const done = ex.sets.filter((x) => x.status === 'done').length;
      if (done) counts.set(ex.muscleSnapshot, (counts.get(ex.muscleSnapshot) ?? 0) + done);
    }
  }
  return [...counts.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
}

/** Dias com treino concluído (para o calendário de consistência). */
export function trainedDays(all: WorkoutSession[]): Set<LocalDate> {
  return new Set(completedOnly(all).map((s) => s.workoutDate));
}

/** Grade de semanas (segunda a domingo) para o calendário de consistência. */
export function consistencyGrid(today: LocalDate, weeks: number): LocalDate[][] {
  const currentMonday = mondayOf(today);
  return Array.from({ length: weeks }, (_, i) => weekDates(addDays(currentMonday, -7 * (weeks - 1 - i))));
}
