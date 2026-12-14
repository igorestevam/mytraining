import { db } from '@/db';
import type { LocalDate, PerceivedDifficulty, WorkoutSession } from '@/types';
import { buildSession, computeSummary, deriveExerciseStatus } from '@/services/workoutService/sessionLogic';
import { isValidLocalDate, parseLocalDate, phaseWeekNumber, toLocalDate } from '@/utils/date';

export class DuplicateWorkoutError extends Error {
  constructor(public readonly sessionId: string) {
    super('Este treino já está registrado nesta data.');
    this.name = 'DuplicateWorkoutError';
  }
}

export interface RetroactiveInput {
  date: LocalDate;
  templateId: string;
  /** Séries confirmadas como realizadas, por item da ficha (templateExerciseId → quantidade). */
  doneSets: Record<string, number>;
  /** Duração informada em minutos; null = não informada (não entra na média). */
  durationMinutes: number | null;
  notes: string;
  perceivedDifficulty: PerceivedDifficulty | null;
}

/** Já existe treino concluído desta ficha nesta data? */
export async function findRegisteredWorkout(date: LocalDate, templateId: string): Promise<WorkoutSession | undefined> {
  return db.sessions
    .where('workoutDate')
    .equals(date)
    .filter((s) => s.status === 'completed' && s.workoutTemplateId === templateId)
    .first();
}

/**
 * Registra um treino realizado sem o cronômetro (ex.: o primeiro treino de 14/12/2026).
 * Nada é inventado: horário de início não é exibido, repetições e dificuldade ficam vazias
 * quando não informadas e séries não confirmadas ficam como não realizadas.
 */
export async function registerRetroactiveWorkout(input: RetroactiveInput, now = Date.now()): Promise<WorkoutSession> {
  if (!isValidLocalDate(input.date)) throw new Error('Data inválida.');
  if (input.date > toLocalDate(now)) throw new Error('Não é possível registrar um treino em data futura.');
  const durationMs =
    input.durationMinutes === null ? null : Math.round(Math.min(600, Math.max(1, input.durationMinutes)) * 60_000);

  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.phases, db.settings], async () => {
    const dup = await findRegisteredWorkout(input.date, input.templateId);
    if (dup) throw new DuplicateWorkoutError(dup.id);
    const template = await db.templates.get(input.templateId);
    if (!template) throw new Error('Ficha de treino não encontrada.');
    const exList = await db.exercises.bulkGet(template.exercises.map((e) => e.exerciseId));
    const exercises = new Map(exList.filter((e) => !!e).map((e) => [e!.id, e!]));
    const phase = (await db.phases.get(template.phaseId)) ?? null;
    const settings = await db.settings.get('user');
    const phaseWeek =
      settings?.phaseStartedAt && settings.activePhaseId === template.phaseId && input.date >= settings.phaseStartedAt
        ? phaseWeekNumber(settings.phaseStartedAt, input.date)
        : null;

    // Meio-dia local da data: usado apenas para ordenação (o horário não é exibido).
    const at = parseLocalDate(input.date).getTime();
    const base = buildSession({ template, exercises, phase, now: at, phaseWeek });
    const exerciseSnapshots = base.exerciseSnapshots.map((ex) => {
      const done = Math.max(0, Math.min(ex.sets.length, Math.floor(input.doneSets[ex.templateExerciseId ?? ''] ?? 0)));
      const sets = ex.sets.map((s, i) =>
        i < done
          ? { ...s, status: 'done' as const, completedAt: at, sides: s.sides ? { left: true, right: true } : s.sides }
          : { ...s, status: 'skipped' as const },
      );
      const next = { ...ex, sets, skipped: done === 0 };
      return { ...next, status: deriveExerciseStatus(next) };
    });
    const session: WorkoutSession = {
      ...base,
      workoutDate: input.date,
      retroactive: true,
      exerciseSnapshots,
      warmupStatus: 'pending',
      status: 'completed',
      startedAt: at,
      accumulatedActiveMs: durationMs ?? 0,
      activeSegmentStartedAt: null,
      pausedAt: null,
      finishedAt: at,
      durationMs,
      perceivedDifficulty: input.perceivedDifficulty,
      notes: input.notes.trim().slice(0, 2000),
      restTimer: null,
      updatedAt: now,
    };
    session.summary = computeSummary(session);
    await db.sessions.add(session);
    return session;
  });
}
