import { db } from '@/db';
import type { Exercise, PerceivedDifficulty, WorkoutExercise, WorkoutSession } from '@/types';
import {
  correctDuration,
  createRestTimer,
  normalizeClock,
  normalizeRest,
  pauseClock,
  pauseRest,
  resumeClock,
  resumeRest,
  stopClock,
} from '@/services/timerService';
import { buildSession, computeSummary, type ExerciseParamsPatch } from './sessionLogic';
import { createId } from '@/utils/id';
import { phaseWeekNumber, toLocalDate } from '@/utils/date';
import { resumeDeferredProgramUpdate } from '@/services/programUpdateService';

export * from './sessionLogic';

export class ActiveSessionExistsError extends Error {
  constructor(public readonly sessionId: string) {
    super('Já existe um treino em andamento.');
    this.name = 'ActiveSessionExistsError';
  }
}

export class SessionNotFoundError extends Error {
  constructor() {
    super('Sessão de treino não encontrada.');
    this.name = 'SessionNotFoundError';
  }
}

const OPEN_STATUSES = ['active', 'paused'] as const;

/** Sessão ativa ou pausada (no máximo uma — RN01). */
export async function getOpenSession(): Promise<WorkoutSession | undefined> {
  const open = await db.sessions.where('status').anyOf([...OPEN_STATUSES]).toArray();
  return open.sort((a, b) => b.startedAt - a.startedAt)[0];
}

async function loadExerciseMap(ids: string[]): Promise<Map<string, Exercise>> {
  const list = await db.exercises.bulkGet(ids);
  const map = new Map<string, Exercise>();
  list.forEach((e) => e && map.set(e.id, e));
  return map;
}

/** Semana da fase ativa na data informada (null se a ficha não for da fase ativa). */
async function currentPhaseWeek(phaseId: string, date: string): Promise<number | null> {
  const settings = await db.settings.get('user');
  if (!settings?.phaseStartedAt || settings.activePhaseId !== phaseId) return null;
  return phaseWeekNumber(settings.phaseStartedAt, date);
}

/**
 * Inicia uma sessão (item 12): verifica sessão ativa, cria snapshot da ficha,
 * persiste e inicia o cronômetro — tudo em uma única transação.
 */
export async function startSession(
  templateId: string,
  opts: { manual?: boolean; now?: number } = {},
): Promise<WorkoutSession> {
  const now = opts.now ?? Date.now();
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.phases, db.settings], async () => {
    const open = await db.sessions.where('status').anyOf([...OPEN_STATUSES]).first();
    if (open) throw new ActiveSessionExistsError(open.id);
    const template = await db.templates.get(templateId);
    if (!template) throw new Error('Ficha de treino não encontrada.');
    const exercises = await loadExerciseMap(template.exercises.map((e) => e.exerciseId));
    const phase = (await db.phases.get(template.phaseId)) ?? null;
    const phaseWeek = await currentPhaseWeek(template.phaseId, toLocalDate(now));
    const session = buildSession({ template, exercises, phase, now, manual: opts.manual, phaseWeek });
    await db.sessions.add(session);
    return session;
  });
}

/**
 * Aplica uma alteração à sessão aberta de forma atômica e persiste imediatamente (RN02).
 */
export async function mutateSession(
  sessionId: string,
  fn: (s: WorkoutSession, now: number) => WorkoutSession,
  now = Date.now(),
): Promise<WorkoutSession> {
  return db.transaction('rw', db.sessions, async () => {
    const current = await db.sessions.get(sessionId);
    if (!current || (current.status !== 'active' && current.status !== 'paused')) throw new SessionNotFoundError();
    const next = fn(current, now);
    if (next === current) return current;
    const saved = { ...next, updatedAt: now };
    await db.sessions.put(saved);
    return saved;
  });
}

/** Normaliza relógio/descanso ao reabrir o aplicativo (RN19/RN26). */
export async function reconcileOpenSession(now = Date.now()): Promise<WorkoutSession | undefined> {
  const open = await getOpenSession();
  if (!open) return undefined;
  return mutateSession(
    open.id,
    (s, n) => {
      let next = normalizeClock(s, n);
      if (next.restTimer) {
        const rt = normalizeRest(next.restTimer, n);
        if (rt !== next.restTimer) next = { ...next, restTimer: rt };
      }
      return next;
    },
    now,
  );
}

export function pauseSession(sessionId: string, now = Date.now()) {
  return mutateSession(
    sessionId,
    (s, n) => {
      const paused = pauseClock(s, n);
      return { ...paused, restTimer: paused.restTimer ? pauseRest(paused.restTimer, n) : null };
    },
    now,
  );
}

export function resumeSession(sessionId: string, now = Date.now()) {
  return mutateSession(
    sessionId,
    (s, n) => {
      const resumed = resumeClock(s, n);
      return { ...resumed, restTimer: resumed.restTimer ? resumeRest(resumed.restTimer, n) : null };
    },
    now,
  );
}

export function correctSessionDuration(sessionId: string, durationMs: number, now = Date.now()) {
  return mutateSession(sessionId, (s, n) => ({ ...correctDuration(s, durationMs, n), restTimer: null }), now);
}

/**
 * Cancela a sessão (item 18): descarta o progresso temporário.
 * Não afeta sessões concluídas (RN05) e não entra em estatísticas (RN06).
 */
export async function cancelSession(sessionId: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(sessionId);
    if (!s) return;
    if (s.status === 'completed') throw new Error('Treinos finalizados não podem ser cancelados.');
    await db.sessions.delete(sessionId);
  });
  await resumeDeferredProgramUpdate().catch(() => null);
}

/**
 * Reinicia o treino (item 17): descarta a tentativa atual e cria uma nova sessão a partir
 * da ficha permanente atual. Alterações temporárias da sessão são descartadas.
 */
export async function restartSession(sessionId: string, now = Date.now()): Promise<WorkoutSession> {
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.phases, db.settings], async () => {
    const old = await db.sessions.get(sessionId);
    if (!old || old.status === 'completed') throw new SessionNotFoundError();
    await db.sessions.delete(sessionId);
    const template = old.workoutTemplateId ? await db.templates.get(old.workoutTemplateId) : undefined;
    let fresh: WorkoutSession;
    if (template) {
      const exercises = await loadExerciseMap(template.exercises.map((e) => e.exerciseId));
      const phase = (await db.phases.get(template.phaseId)) ?? null;
      const phaseWeek = old.phaseWeek ?? (await currentPhaseWeek(template.phaseId, old.workoutDate));
      fresh = buildSession({ template, exercises, phase, now, manual: old.manual, phaseWeek });
    } else {
      // Ficha excluída: reaproveita o snapshot, zerando o progresso.
      fresh = {
        ...old,
        id: createId('session'),
        exerciseSnapshots: old.exerciseSnapshots.map((e) => ({
          ...e,
          skipped: false,
          status: 'pending',
          sets: e.sets.map((s) => ({
            ...s,
            status: 'pending',
            completedAt: null,
            actualReps: null,
            actualDurationSeconds: null,
            sides: s.sides ? { left: false, right: false } : s.sides,
          })),
        })),
        warmupStatus: 'pending',
        currentExerciseIndex: 0,
        status: 'active',
        startedAt: now,
        accumulatedActiveMs: 0,
        activeSegmentStartedAt: now,
        pausedAt: null,
        finishedAt: null,
        durationMs: null,
        restTimer: null,
        summary: null,
        updatedAt: now,
      };
    }
    await db.sessions.add(fresh);
    return fresh;
  });
}

export interface FinishInput {
  perceivedDifficulty: PerceivedDifficulty | null;
  notes: string;
}

/**
 * Finaliza a sessão (item 19). Idempotente: cliques repetidos não criam registros
 * duplicados (RN20) — a própria sessão passa a ser o registro de histórico.
 */
export async function finishSession(sessionId: string, input: FinishInput, now = Date.now()): Promise<WorkoutSession> {
  const result = await db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(sessionId);
    if (!s) throw new SessionNotFoundError();
    if (s.status === 'completed') return s;
    const stopped = stopClock(s, now);
    const finished: WorkoutSession = {
      ...stopped,
      status: 'completed',
      pausedAt: null,
      restTimer: null,
      perceivedDifficulty: input.perceivedDifficulty,
      notes: input.notes.trim().slice(0, 2000),
      summary: computeSummary(s),
      updatedAt: now,
    };
    await db.sessions.put(finished);
    return finished;
  });
  await resumeDeferredProgramUpdate().catch(() => null);
  return result;
}

export async function deleteHistorySession(sessionId: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(sessionId);
    if (s && s.status !== 'completed') throw new Error('Use Cancelar para descartar um treino em andamento.');
    await db.sessions.delete(sessionId);
  });
}

// ---------------------------------------------------------------------------
// Descanso
// ---------------------------------------------------------------------------

export function startRestManually(
  sessionId: string,
  exIdx: number,
  defaultRestSeconds: number,
  now = Date.now(),
  overrideSeconds?: number,
) {
  return mutateSession(
    sessionId,
    (s, n) => {
      const ex = s.exerciseSnapshots[exIdx];
      if (!ex) return s;
      const seconds = overrideSeconds ?? (ex.restSeconds > 0 ? ex.restSeconds : defaultRestSeconds);
      const timer = createRestTimer(s.id, ex.id, null, seconds * 1000, n);
      return { ...s, restTimer: s.status === 'paused' ? pauseRest({ ...timer }, n) : timer };
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Alterações permanentes na ficha a partir da sessão (RN23)
// ---------------------------------------------------------------------------

export async function applyParamsToTemplate(
  templateId: string,
  templateExerciseId: string,
  patch: ExerciseParamsPatch,
): Promise<boolean> {
  return db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(templateId);
    if (!t) return false;
    let found = false;
    const exercises = t.exercises.map((e): WorkoutExercise => {
      if (e.id !== templateExerciseId) return e;
      found = true;
      return {
        ...e,
        plannedSets: patch.plannedSets ?? e.plannedSets,
        targetRepsMin: patch.targetRepsMin !== undefined ? patch.targetRepsMin : e.targetRepsMin,
        targetRepsMax: patch.targetRepsMax !== undefined ? patch.targetRepsMax : e.targetRepsMax,
        targetDurationMinSeconds:
          patch.targetDurationMinSeconds !== undefined ? patch.targetDurationMinSeconds : e.targetDurationMinSeconds,
        targetDurationSeconds: patch.targetDurationSeconds !== undefined ? patch.targetDurationSeconds : e.targetDurationSeconds,
        restSeconds: patch.restSeconds ?? e.restSeconds,
      };
    });
    if (!found) return false;
    await db.templates.put({ ...t, exercises, updatedAt: Date.now() });
    return true;
  });
}

export async function applySubstitutionToTemplate(
  templateId: string,
  templateExerciseId: string,
  newExerciseId: string,
): Promise<boolean> {
  return db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(templateId);
    if (!t) return false;
    let found = false;
    const exercises = t.exercises.map((e) => {
      if (e.id !== templateExerciseId) return e;
      found = true;
      return { ...e, exerciseId: newExerciseId };
    });
    if (!found) return false;
    await db.templates.put({ ...t, exercises, updatedAt: Date.now() });
    return true;
  });
}
