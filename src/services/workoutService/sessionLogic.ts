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

type SetTargets = Pick<WorkoutExercise, 'targetRepsMin' | 'targetRepsMax' | 'targetDurationMinSeconds' | 'targetDurationSeconds'>;

function buildSet(order: number, src: SetTargets, unilateral = false, optional = false): SessionSet {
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
    sides: unilateral ? { left: false, right: false } : null,
    optional,
  };
}

type ExerciseRef = Pick<Exercise, 'id' | 'name' | 'primaryMuscle' | 'category'> & Partial<Pick<Exercise, 'laterality' | 'sideUnit'>>;

export interface BuildExerciseOptions {
  /** Séries a partir desta posição (0 = primeira) são opcionais. null = nenhuma. */
  optionalFromIndex?: number | null;
}

export function buildSessionExercise(
  item: WorkoutExercise,
  exercise: ExerciseRef | undefined,
  order: number,
  opts: BuildExerciseOptions = {},
): SessionExercise {
  const unilateral = exercise?.laterality === 'unilateral';
  const optFrom = opts.optionalFromIndex ?? null;
  const sets = Array.from({ length: Math.max(0, item.plannedSets) }, (_, i) =>
    buildSet(i, item, unilateral, optFrom !== null && i >= optFrom),
  );
  return {
    id: createId('sx'),
    exerciseId: item.exerciseId,
    templateExerciseId: item.id,
    exerciseNameSnapshot: exercise?.name ?? 'Exercício removido',
    muscleSnapshot: exercise?.primaryMuscle ?? 'core',
    categorySnapshot: exercise?.category ?? 'isolado',
    unilateral,
    sideUnit: unilateral ? (exercise?.sideUnit ?? 'lado') : null,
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
  /** Semana da fase na data do treino (define séries opcionais da semana 1). */
  phaseWeek?: number | null;
}

/** Na semana 1 da Fase 1, a partir da 2ª série cada série é opcional. */
export function optionalFromIndexFor(phase: Pick<TrainingPhase, 'optionalExtraSetsUntilWeek'> | null, phaseWeek: number | null | undefined): number | null {
  const until = phase?.optionalExtraSetsUntilWeek ?? null;
  if (until === null || !phaseWeek || phaseWeek > until) return null;
  return 1;
}

/** Cria uma sessão com snapshot independente da ficha (RN07). */
export function buildSession({ template, exercises, phase, now, manual = false, id, phaseWeek = null }: BuildSessionInput): WorkoutSession {
  const items = [...template.exercises].sort((a, b) => a.order - b.order);
  const optionalFromIndex = optionalFromIndexFor(phase, phaseWeek);
  return {
    id: id ?? createId('session'),
    workoutTemplateId: template.id,
    phaseId: phase?.id ?? template.phaseId ?? null,
    phaseNameSnapshot: phase?.name ?? null,
    workoutNameSnapshot: template.name,
    workoutDate: toLocalDate(now),
    manual,
    phaseWeek,
    exerciseSnapshots: items.map((it, i) => buildSessionExercise(it, exercises.get(it.exerciseId), i, { optionalFromIndex })),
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

/** Séries que contam no planejado: as obrigatórias e as opcionais efetivamente realizadas. */
export function countedSets(sets: SessionSet[]): SessionSet[] {
  return sets.filter((s) => !s.optional || s.status === 'done');
}

export function deriveExerciseStatus(ex: Pick<SessionExercise, 'sets' | 'skipped'>): SessionExerciseStatus {
  const counted = countedSets(ex.sets);
  const total = counted.length;
  const done = counted.filter((s) => s.status === 'done').length;
  const pending = counted.filter((s) => s.status === 'pending').length;
  if (total === 0 && ex.sets.length > 0) return ex.skipped ? 'skipped' : 'pending';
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
    const counted = countedSets(ex.sets);
    plannedSets += counted.length;
    completedSets += counted.filter((s) => s.status === 'done').length;
    skippedSets += counted.filter((s) => s.status === 'skipped').length;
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

/** Apenas séries opcionais continuam pendentes (o treino pode ser finalizado sem falha). */
export function onlyOptionalPending(session: WorkoutSession): boolean {
  const pending = session.exerciseSnapshots.flatMap((e) => e.sets.filter((s) => s.status === 'pending'));
  return pending.length > 0 && pending.every((s) => s.optional);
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
            sides: s.sides ? { left: true, right: true } : s.sides,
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

export type Side = 'left' | 'right';

/**
 * Exercícios unilaterais: registra um lado da série. Quando os dois lados estão feitos,
 * a série é concluída (uma única série no volume) e o descanso completo começa.
 * Desmarcar um lado de uma série concluída a reabre.
 */
export function toggleSide(
  session: WorkoutSession,
  exIdx: number,
  setId: string,
  side: Side,
  now: number,
  settings: RestSettings,
): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  const set = ex?.sets.find((s) => s.id === setId);
  if (!ex || !set || set.status === 'skipped') return session;
  const sides = set.sides ?? { left: set.status === 'done', right: set.status === 'done' };
  const nextSides = { ...sides, [side]: !sides[side] };
  if (set.status === 'done') {
    const reopened = undoSet(session, exIdx, setId, now);
    return withExercise(reopened, exIdx, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.id === setId ? { ...s, sides: nextSides } : s)),
    }));
  }
  if (nextSides.left && nextSides.right) return completeSet(session, exIdx, setId, now, settings);
  return {
    ...withExercise(session, exIdx, (e) => ({
      ...e,
      skipped: false,
      sets: e.sets.map((s) => (s.id === setId ? { ...s, sides: nextSides } : s)),
    })),
    currentExerciseIndex: exIdx,
    updatedAt: now,
  };
}

/** Próxima série pendente do exercício (para o botão principal e lados). */
export function nextPendingSet(ex: SessionExercise | undefined): SessionSet | undefined {
  return ex?.sets.find((s) => s.status === 'pending');
}

export function undoSet(session: WorkoutSession, exIdx: number, setId: string, now: number): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  const set = ex?.sets.find((s) => s.id === setId);
  if (!ex || !set || set.status !== 'done') return session;
  let next = withExercise(session, exIdx, (e) => ({
    ...e,
    skipped: false,
    sets: e.sets.map((s) =>
      s.id === setId
        ? { ...s, status: 'pending', completedAt: null, actualReps: null, actualDurationSeconds: null, sides: s.sides ? { left: false, right: false } : s.sides }
        : s,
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
      return { ...e, skipped: false, sets: [...e.sets, buildSet(e.sets.length, template, !!e.unilateral)] };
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
          sets = [...sets, buildSet(sets.length, ref, !!e.unilateral)];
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
  replacement: ExerciseRef,
  now: number,
): WorkoutSession {
  const ex = session.exerciseSnapshots[exIdx];
  if (!ex || ex.exerciseId === replacement.id) return session;
  const doneCount = ex.sets.filter((s) => s.status === 'done').length;
  const unilateral = replacement.laterality === 'unilateral';
  const base = {
    exerciseId: replacement.id,
    exerciseNameSnapshot: replacement.name,
    muscleSnapshot: replacement.primaryMuscle,
    categorySnapshot: replacement.category,
    unilateral,
    sideUnit: unilateral ? (replacement.sideUnit ?? 'lado') : null,
  };
  const freshSides = unilateral ? { left: false, right: false } : null;
  if (doneCount === 0) {
    const next = withExercise(session, exIdx, (e) => ({
      ...e,
      ...base,
      skipped: false,
      sets: e.sets.map((s) => ({
        ...s,
        status: 'pending' as const,
        completedAt: null,
        actualReps: null,
        actualDurationSeconds: null,
        sides: freshSides,
      })),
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
    sets: remaining.map((s, i) => ({ ...s, id: createId('set'), order: i, sides: freshSides })),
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
