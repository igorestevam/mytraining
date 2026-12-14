import type {
  Exercise,
  SessionExercise,
  SessionExerciseStatus,
  SessionSet,
  SessionSummary,
  TrainingPhase,
  UserSettings,
  WarmupStatus,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { createId } from '@/utils/id';
import { toLocalDate } from '@/utils/date';
import { createRestTimer } from '@/services/timerService';

/**
 * Regras de negócio da sessão de treino como funções puras:
 * recebem uma sessão e devolvem uma nova (imutável). A persistência fica em ./index.ts.
 */

type RestSettings = Pick<UserSettings, 'automaticRestTimer' | 'defaultRestSeconds'>;

function buildSet(order: number, src: Pick<WorkoutExercise, 'targetRepsMin' | 'targetRepsMax' | 'targetDurationMinSeconds' | 'targetDurationSeconds'>): SessionSet {
  return {
    id: createId('set'),
    order,
    targetRepsMin: src.targetRepsMin,
    targetRepsMax: src.targetRepsMax,
    targetDurationMinSeconds: src.targetDurationMinSeconds,
    targetDurationSeconds: src.targetDurationSeconds,
    actualReps: null,
    actualDurationSeconds: null,
    status: 'pending',
    completedAt: null,
  };
}

export function buildSessionExercise(
  item: WorkoutExercise,
  exercise: Pick<Exercise, 'id' | 'name' | 'primaryMuscle' | 'category'> | undefined,
  order: number,
): SessionExercise {
  const sets = Array.from({ length: Math.max(0, item.plannedSets) }, (_, i) => buildSet(i, item));
  return {
    id: createId('sx'),
    exerciseId: item.exerciseId,
    templateExerciseId: item.id,
    exerciseNameSnapshot: exercise?.name ?? 'Exercício removido',
    muscleSnapshot: exercise?.primaryMuscle ?? 'core',
    categorySnapshot: exercise?.category ?? 'isolado',
    order,
    plannedSets: sets.length,
    measurementType: item.measurementType,
    sets,
    restSeconds: item.restSeconds,
    targetRIR: item.targetRIR,
    skipped: false,
    status: 'pending',
    notes: item.notes,
  };
}

export interface BuildSessionInput {
  template: WorkoutTemplate;
  exercises: Map<string, Exercise>;
  phase: TrainingPhase | null;
  now: number;
  manual?: boolean;
  id?: string;
}

/** Cria uma sessão com snapshot independente da ficha (RN07). */
export function buildSession({ template, exercises, phase, now, manual = false, id }: BuildSessionInput): WorkoutSession {
  const items = [...template.exercises].sort((a, b) => a.order - b.order);
  return {
    id: id ?? createId('session'),
    workoutTemplateId: template.id,
    phaseId: phase?.id ?? template.phaseId ?? null,
    phaseNameSnapshot: phase?.name ?? null,
    workoutNameSnapshot: template.name,
    workoutDate: toLocalDate(now),
    manual,
    exerciseSnapshots: items.map((it, i) => buildSessionExercise(it, exercises.get(it.exerciseId), i)),
    warmupNotesSnapshot: template.warmupNotes,
    warmupStatus: 'pending',
    currentExerciseIndex: 0,
    status: 'active',
    startedAt: now,
    accumulatedActiveMs: 0,
    activeSegmentStartedAt: now,
    pausedAt: null,
    finishedAt: null,
    durationMs: null,
    perceivedDifficulty: null,
    notes: '',
    restTimer: null,
    summary: null,
    updatedAt: now,
  };
}

export function deriveExerciseStatus(ex: Pick<SessionExercise, 'sets' | 'skipped'>): SessionExerciseStatus {
  const total = ex.sets.length;
  const done = ex.sets.filter((s) => s.status === 'done').length;
  const pending = ex.sets.filter((s) => s.status === 'pending').length;
  if (ex.skipped && done === 0) return 'skipped';
  if (total === 0) return 'pending';
  if (pending === 0 && done === total) return 'completed';
  if (pending === 0 && done > 0) return 'partial';
  if (pending === 0 && done === 0) return 'skipped';
  if (done > 0) return 'in_progress';
  return 'pending';
}

function withExercise(session: WorkoutSession, exIdx: number, fn: (ex: SessionExercise) => SessionExercise): WorkoutSession {
  const target = session.exerciseSnapshots[exIdx];
  if (!target) return session;
  const updated = fn(target);
  const normalized: SessionExercise = {
    ...updated,
    sets: updated.sets.map((s, i) => (s.order === i ? s : { ...s, order: i })),
  };
  normalized.plannedSets = normalized.sets.length;
  normalized.status = deriveExerciseStatus(normalized);
  const exerciseSnapshots = session.exerciseSnapshots.map((e, i) => (i === exIdx ? normalized : e));
  return { ...session, exerciseSnapshots };
}

/** Progresso da sessão. Séries puladas nunca contam como realizadas (RN21); máximo 100% (RN22). */
export function computeSummary(session: Pick<WorkoutSession, 'exerciseSnapshots'>): SessionSummary {
  let plannedSets = 0;
  let completedSets = 0;
  let skippedSets = 0;
  let exercisesCompleted = 0;
  let exercisesSkipped = 0;
  for (const ex of session.exerciseSnapshots) {
    plannedSets += ex.sets.length;
    completedSets += ex.sets.filter((s) => s.status === 'done').length;
    skippedSets += ex.sets.filter((s) => s.status === 'skipped').length;
    const st = deriveExerciseStatus(ex);
    if (st === 'completed' || st === 'partial') exercisesCompleted += 1;
    if (st === 'skipped') exercisesSkipped += 1;
  }
  const completionPercent = plannedSets === 0 ? 0 : Math.min(100, Math.round((completedSets / plannedSets) * 100));
  return {
    plannedSets,
    completedSets: Math.min(completedSets, plannedSets),
    skippedSets,
    exercisesCompleted,
    exercisesSkipped,
    exercisesTotal: session.exerciseSnapshots.length,
    completionPercent,
  };
}

export function hasPendingSets(session: WorkoutSession): boolean {
  return session.exerciseSnapshots.some((e) => e.sets.some((s) => s.status === 'pending'));
}

export function isSessionFullyDone(session: WorkoutSession): boolean {
  return !hasPendingSets(session);
}

/** Próximo exercício com séries pendentes a partir de `from` (com volta ao início). */
export function nextExerciseWithPending(session: WorkoutSession, from: number): number {
  const n = session.exerciseSnapshots.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    if (session.exerciseSnapshots[i]?.sets.some((s) => s.status === 'pending')) return i;
  }
  return Math.min(Math.max(0, from), Math.max(0, n - 1));
}

export interface CompleteSetOptions {
  actualReps?: number | null;
  actualDurationSeconds?: number | null;
}

/** Conclui uma série, atualiza progresso e inicia o descanso quando configurado. */
export function completeSet(
  session: WorkoutSession,
  exIdx: number,
  setId: string,
  now: number,
  settings: RestSettings,
  opts: CompleteSetOptions = {},
): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  const set = ex?.sets.find((s) => s.id === setId);
  if (!ex || !set || set.status === 'done') return session;

  let next = withExercise(session, exIdx, (e) => ({
    ...e,
    skipped: false,
    sets: e.sets.map((s) =>
      s.id === setId
        ? {
            ...s,
            status: 'done',
            completedAt: now,
            actualReps: opts.actualReps ?? s.actualReps,
            actualDurationSeconds: opts.actualDurationSeconds ?? s.actualDurationSeconds,
          }
        : s,
    ),
  }));

  const updatedEx = next.exerciseSnapshots[exIdx]!;
  const exerciseHasPending = updatedEx.sets.some((s) => s.status === 'pending');
  const anyPending = hasPendingSets(next);

  // Avança para o próximo exercício quando o atual termina.
  if (!exerciseHasPending && anyPending) {
    next = { ...next, currentExerciseIndex: nextExerciseWithPending(next, exIdx + 1) };
  } else if (exerciseHasPending) {
    next = { ...next, currentExerciseIndex: exIdx };
  }

  // Descanso automático — não inicia após a última série pendente do treino.
  const restSeconds = updatedEx.restSeconds > 0 ? updatedEx.restSeconds : 0;
  if (settings.automaticRestTimer && anyPending && restSeconds > 0 && session.status === 'active') {
    next = { ...next, restTimer: createRestTimer(session.id, updatedEx.id, setId, restSeconds * 1000, now) };
  }
  return { ...next, updatedAt: now };
}

/** Botão principal: conclui a próxima série pendente do exercício atual. */
export function completeNextSet(session: WorkoutSession, now: number, settings: RestSettings): WorkoutSession {
  const idx = nextExerciseWithPending(session, session.currentExerciseIndex);
  const ex = session.exerciseSnapshots[idx];
  const set = ex?.sets.find((s) => s.status === 'pending');
  if (!ex || !set) return session;
  return completeSet(session, idx, set.id, now, settings);
}

export function undoSet(session: WorkoutSession, exIdx: number, setId: string, now: number): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  const set = ex?.sets.find((s) => s.id === setId);
  if (!ex || !set || set.status !== 'done') return session;
  let next = withExercise(session, exIdx, (e) => ({
    ...e,
    skipped: false,
    sets: e.sets.map((s) =>
      s.id === setId ? { ...s, status: 'pending', completedAt: null, actualReps: null, actualDurationSeconds: null } : s,
    ),
  }));
  if (next.restTimer && next.restTimer.setId === setId) next = { ...next, restTimer: null };
  return { ...next, currentExerciseIndex: exIdx, updatedAt: now };
}

/** Desfaz a série concluída mais recentemente. */
export function undoLastSet(session: WorkoutSession, now: number): WorkoutSession {
  let best: { exIdx: number; setId: string; at: number } | null = null;
  session.exerciseSnapshots.forEach((ex, exIdx) => {
    for (const s of ex.sets) {
      if (s.status === 'done' && s.completedAt !== null && (!best || s.completedAt >= best.at)) {
        best = { exIdx, setId: s.id, at: s.completedAt };
      }
    }
  });
  if (!best) return session;
  const b = best as { exIdx: number; setId: string };
  return undoSet(session, b.exIdx, b.setId, now);
}

export function getLastCompletedSet(session: WorkoutSession): { exIdx: number; setId: string } | null {
  let best: { exIdx: number; setId: string; at: number } | null = null;
  session.exerciseSnapshots.forEach((ex, exIdx) => {
    for (const s of ex.sets) {
      if (s.status === 'done' && s.completedAt !== null && (!best || s.completedAt >= best.at)) {
        best = { exIdx, setId: s.id, at: s.completedAt };
      }
    }
  });
  return best;
}

export function skipSet(session: WorkoutSession, exIdx: number, setId: string, now: number): WorkoutSession {
  return {
    ...withExercise(session, exIdx, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.id === setId && s.status === 'pending' ? { ...s, status: 'skipped' } : s)),
    })),
    updatedAt: now,
  };
}

export function unskipSet(session: WorkoutSession, exIdx: number, setId: string, now: number): WorkoutSession {
  return {
    ...withExercise(session, exIdx, (e) => ({
      ...e,
      skipped: false,
      sets: e.sets.map((s) => (s.id === setId && s.status === 'skipped' ? { ...s, status: 'pending' } : s)),
    })),
    updatedAt: now,
  };
}

/** Pula o exercício: séries pendentes viram puladas; as já concluídas são mantidas. */
export function skipExercise(session: WorkoutSession, exIdx: number, now: number): WorkoutSession {
  let next = withExercise(session, exIdx, (e) => ({
    ...e,
    skipped: true,
    sets: e.sets.map((s) => (s.status === 'pending' ? { ...s, status: 'skipped' } : s)),
  }));
  if (next.restTimer && next.exerciseSnapshots[exIdx] && next.restTimer.exerciseId === next.exerciseSnapshots[exIdx]!.id) {
    next = { ...next, restTimer: null };
  }
  if (hasPendingSets(next)) next = { ...next, currentExerciseIndex: nextExerciseWithPending(next, exIdx + 1) };
  return { ...next, updatedAt: now };
}

export function unskipExercise(session: WorkoutSession, exIdx: number, now: number): WorkoutSession {
  return {
    ...withExercise(session, exIdx, (e) => ({
      ...e,
      skipped: false,
      sets: e.sets.map((s) => (s.status === 'skipped' ? { ...s, status: 'pending' } : s)),
    })),
    currentExerciseIndex: exIdx,
    updatedAt: now,
  };
}

export function addSet(session: WorkoutSession, exIdx: number, now: number): WorkoutSession {
  return {
    ...withExercise(session, exIdx, (e) => {
      const last = e.sets[e.sets.length - 1];
      const template = last ?? {
        targetRepsMin: null,
        targetRepsMax: null,
        targetDurationMinSeconds: null,
        targetDurationSeconds: null,
      };
      return { ...e, skipped: false, sets: [...e.sets, buildSet(e.sets.length, template)] };
    }),
    updatedAt: now,
  };
}

/** Remove uma série. Remover série concluída exige confirmação na interface. */
export function removeSet(session: WorkoutSession, exIdx: number, setId: string, now: number): WorkoutSession {
  let next = withExercise(session, exIdx, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
  if (next.restTimer?.setId === setId) next = { ...next, restTimer: null };
  return { ...next, updatedAt: now };
}

export interface ExerciseParamsPatch {
  plannedSets?: number;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  targetDurationMinSeconds?: number | null;
  targetDurationSeconds?: number | null;
  restSeconds?: number;
}

/** Quantas séries concluídas seriam removidas ao reduzir para `plannedSets`. */
export function completedSetsRemovedBy(ex: SessionExercise, plannedSets: number): number {
  if (plannedSets >= ex.sets.length) return 0;
  const toRemove = ex.sets.length - plannedSets;
  const nonDone = ex.sets.filter((s) => s.status !== 'done').length;
  return Math.max(0, toRemove - nonDone);
}

/**
 * Altera séries/repetições/descanso de um exercício da sessão. Ao reduzir séries,
 * remove primeiro as pendentes/puladas (do fim para o início) e só depois as concluídas.
 */
export function updateExerciseParams(
  session: WorkoutSession,
  exIdx: number,
  patch: ExerciseParamsPatch,
  now: number,
): WorkoutSession {
  return {
    ...withExercise(session, exIdx, (e) => {
      let sets = e.sets.map((s) =>
        s.status === 'done'
          ? s
          : {
              ...s,
              targetRepsMin: patch.targetRepsMin !== undefined ? patch.targetRepsMin : s.targetRepsMin,
              targetRepsMax: patch.targetRepsMax !== undefined ? patch.targetRepsMax : s.targetRepsMax,
              targetDurationMinSeconds:
                patch.targetDurationMinSeconds !== undefined ? patch.targetDurationMinSeconds : s.targetDurationMinSeconds,
              targetDurationSeconds:
                patch.targetDurationSeconds !== undefined ? patch.targetDurationSeconds : s.targetDurationSeconds,
            },
      );
      if (patch.plannedSets !== undefined) {
        const target = Math.max(0, Math.min(20, Math.round(patch.plannedSets)));
        while (sets.length < target) {
          const ref = sets[sets.length - 1] ?? {
            targetRepsMin: patch.targetRepsMin ?? null,
            targetRepsMax: patch.targetRepsMax ?? null,
            targetDurationMinSeconds: patch.targetDurationMinSeconds ?? null,
            targetDurationSeconds: patch.targetDurationSeconds ?? null,
          };
          sets = [...sets, buildSet(sets.length, ref)];
        }
        while (sets.length > target) {
          let idx = -1;
          for (let i = sets.length - 1; i >= 0; i--) {
            if (sets[i]!.status !== 'done') {
              idx = i;
              break;
            }
          }
          if (idx === -1) idx = sets.length - 1;
          sets = sets.filter((_, i) => i !== idx);
        }
      }
      return {
        ...e,
        sets,
        skipped: sets.some((s) => s.status === 'pending') ? false : e.skipped,
        restSeconds: patch.restSeconds !== undefined ? Math.max(0, Math.round(patch.restSeconds)) : e.restSeconds,
      };
    }),
    updatedAt: now,
  };
}

export function setActualResult(
  session: WorkoutSession,
  exIdx: number,
  setId: string,
  value: number | null,
  now: number,
): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  if (!ex) return session;
  const v = value === null || !Number.isFinite(value) || value < 0 ? null : Math.round(value);
  return {
    ...withExercise(session, exIdx, (e) => ({
      ...e,
      sets: e.sets.map((s) =>
        s.id === setId ? (e.measurementType === 'duration' ? { ...s, actualDurationSeconds: v } : { ...s, actualReps: v }) : s,
      ),
    })),
    updatedAt: now,
  };
}

export function moveExercise(session: WorkoutSession, from: number, to: number, now: number): WorkoutSession {
  const list = [...session.exerciseSnapshots];
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return session;
  const currentId = list[session.currentExerciseIndex]?.id;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved!);
  const exerciseSnapshots = list.map((e, i) => ({ ...e, order: i }));
  const currentExerciseIndex = Math.max(0, exerciseSnapshots.findIndex((e) => e.id === currentId));
  return { ...session, exerciseSnapshots, currentExerciseIndex, updatedAt: now };
}

/**
 * Substitui o exercício na sessão. Se já houver séries concluídas, elas permanecem
 * registradas no exercício original e as séries restantes passam para o substituto.
 */
export function substituteExercise(
  session: WorkoutSession,
  exIdx: number,
  replacement: Pick<Exercise, 'id' | 'name' | 'primaryMuscle' | 'category'>,
  now: number,
): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  if (!ex || ex.exerciseId === replacement.id) return session;
  const doneCount = ex.sets.filter((s) => s.status === 'done').length;
  const base = {
    exerciseId: replacement.id,
    exerciseNameSnapshot: replacement.name,
    muscleSnapshot: replacement.primaryMuscle,
    categorySnapshot: replacement.category,
  };
  if (doneCount === 0) {
    const next = withExercise(session, exIdx, (e) => ({
      ...e,
      ...base,
      skipped: false,
      sets: e.sets.map((s) => ({ ...s, status: 'pending' as const, completedAt: null, actualReps: null, actualDurationSeconds: null })),
    }));
    return { ...next, restTimer: next.restTimer?.exerciseId === ex.id ? null : next.restTimer, updatedAt: now };
  }
  const remaining = ex.sets.filter((s) => s.status === 'pending');
  let next = withExercise(session, exIdx, (e) => ({ ...e, sets: e.sets.filter((s) => s.status !== 'pending') }));
  if (remaining.length === 0) return { ...next, updatedAt: now };
  const newEx: SessionExercise = {
    ...ex,
    ...base,
    id: createId('sx'),
    sets: remaining.map((s, i) => ({ ...s, id: createId('set'), order: i })),
    plannedSets: remaining.length,
    skipped: false,
    status: 'pending',
  };
  const list = [...next.exerciseSnapshots];
  list.splice(exIdx + 1, 0, newEx);
  next = { ...next, exerciseSnapshots: list.map((e, i) => ({ ...e, order: i })), currentExerciseIndex: exIdx + 1 };
  return { ...next, updatedAt: now };
}

export function setWarmupStatus(session: WorkoutSession, status: WarmupStatus, now: number): WorkoutSession {
  return { ...session, warmupStatus: status, updatedAt: now };
}

export function setCurrentExercise(session: WorkoutSession, idx: number, now: number): WorkoutSession {
  if (idx < 0 || idx >= session.exerciseSnapshots.length) return session;
  return { ...session, currentExerciseIndex: idx, updatedAt: now };
}
