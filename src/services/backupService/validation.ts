import type {
  Equipment,
  Exercise,
  ExerciseCategory,
  ExerciseMedia,
  MuscleGroup,
  PerceivedDifficulty,
  RepRangeProgression,
  ScheduleOverride,
  SessionExercise,
  SessionSet,
  SideUnit,
  TrainingPhase,
  UserSettings,
  WeeklySchedule,
  Weekday,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { DEFAULT_SETTINGS, DIFFICULTIES, EQUIPMENT_LIST, MUSCLE_GROUPS, SIDE_UNITS } from '@/constants';
import { isValidLocalDate } from '@/utils/date';

/**
 * Validação defensiva do conteúdo de backups: cada registro é reconstruído campo a campo
 * com tipos conhecidos. Nada vindo do arquivo é executado.
 */

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function fail(path: string, msg: string): never {
  throw new BackupValidationError(`Backup inválido: ${path} ${msg}.`);
}

function str(o: Obj, k: string, path: string, opts: { optional?: boolean; max?: number; fallback?: string } = {}): string {
  const v = o[k];
  if (typeof v === 'string') return v.slice(0, opts.max ?? 5000);
  if (v === undefined || v === null) {
    if (opts.optional || opts.fallback !== undefined) return opts.fallback ?? '';
  }
  return fail(`${path}.${k}`, 'deve ser um texto');
}

function id(o: Obj, k: string, path: string): string {
  const v = str(o, k, path, { max: 200 });
  if (!v || !/^[\w\-:.]+$/.test(v)) fail(`${path}.${k}`, 'possui um identificador inválido');
  return v;
}

function optId(o: Obj, k: string, path: string): string | null {
  const v = o[k];
  if (v === null || v === undefined || v === '') return null;
  return id(o, k, path);
}

function num(o: Obj, k: string, path: string, opts: { min?: number; max?: number; fallback?: number } = {}): number {
  const v = o[k];
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (opts.min !== undefined && v < opts.min) fail(`${path}.${k}`, `deve ser ≥ ${opts.min}`);
    if (opts.max !== undefined && v > opts.max) fail(`${path}.${k}`, `deve ser ≤ ${opts.max}`);
    return v;
  }
  if ((v === undefined || v === null) && opts.fallback !== undefined) return opts.fallback;
  return fail(`${path}.${k}`, 'deve ser um número');
}

function optNum(o: Obj, k: string, path: string, opts: { min?: number; max?: number } = {}): number | null {
  const v = o[k];
  if (v === null || v === undefined) return null;
  return num(o, k, path, opts);
}

function bool(o: Obj, k: string, path: string, fallback?: boolean): boolean {
  const v = o[k];
  if (typeof v === 'boolean') return v;
  if (v === undefined && fallback !== undefined) return fallback;
  return fail(`${path}.${k}`, 'deve ser verdadeiro ou falso');
}

function arr(o: Obj, k: string, path: string, optional = false): unknown[] {
  const v = o[k];
  if (Array.isArray(v)) {
    if (v.length > 100_000) fail(`${path}.${k}`, 'é grande demais');
    return v;
  }
  if (optional && (v === undefined || v === null)) return [];
  return fail(`${path}.${k}`, 'deve ser uma lista');
}

function strArr(o: Obj, k: string, path: string): string[] {
  return arr(o, k, path, true)
    .filter((x): x is string => typeof x === 'string')
    .map((s) => s.slice(0, 2000))
    .slice(0, 100);
}

function oneOf<T extends string>(o: Obj, k: string, path: string, values: readonly T[], fallback?: T): T {
  const v = o[k];
  if (typeof v === 'string' && (values as readonly string[]).includes(v)) return v as T;
  if (fallback !== undefined && (v === undefined || v === null)) return fallback;
  return fail(`${path}.${k}`, `deve ser um de: ${values.join(', ')}`);
}

const asObj = (v: unknown, path: string): Obj => (isObj(v) ? v : fail(path, 'deve ser um objeto'));

const MEASUREMENT = ['reps', 'duration'] as const;

function optSideUnit(v: unknown): SideUnit | null {
  return typeof v === 'string' && (SIDE_UNITS as string[]).includes(v) ? (v as SideUnit) : null;
}

function validateRangeProgression(v: unknown, p: string): RepRangeProgression | null {
  if (!isObj(v)) return null;
  const pair = (k: string): [number, number] => {
    const a = v[k];
    if (!Array.isArray(a) || a.length !== 2 || !a.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000)) {
      return fail(`${p}.${k}`, 'deve ser um par de números');
    }
    return [a[0] as number, a[1] as number];
  };
  return { fromWeek: num(v, 'fromWeek', p, { min: 1, max: 104 }), composto: pair('composto'), isolado: pair('isolado') };
}
const CATEGORIES: readonly ExerciseCategory[] = ['composto', 'isolado', 'core'];

export function validateExercise(v: unknown, i: number): Exercise {
  const p = `exercises[${i}]`;
  const o = asObj(v, p);
  const muscles = MUSCLE_GROUPS as readonly MuscleGroup[];
  return {
    id: id(o, 'id', p),
    name: str(o, 'name', p, { max: 200 }) || fail(`${p}.name`, 'não pode ser vazio'),
    primaryMuscle: oneOf(o, 'primaryMuscle', p, muscles),
    secondaryMuscles: arr(o, 'secondaryMuscles', p, true).filter((m): m is MuscleGroup =>
      (muscles as readonly unknown[]).includes(m),
    ),
    equipment: arr(o, 'equipment', p, true).filter((m): m is Equipment =>
      (EQUIPMENT_LIST as readonly unknown[]).includes(m),
    ),
    category: oneOf(o, 'category', p, CATEGORIES, 'composto'),
    description: str(o, 'description', p, { fallback: '' }),
    instructions: strArr(o, 'instructions', p),
    commonMistakes: strArr(o, 'commonMistakes', p),
    precautions: strArr(o, 'precautions', p),
    alternatives: strArr(o, 'alternatives', p).filter((x) => /^[\w\-:.]+$/.test(x)),
    mediaId: optId(o, 'mediaId', p),
    archived: bool(o, 'archived', p, false),
    laterality: oneOf(o, 'laterality', p, ['bilateral', 'unilateral'] as const, 'bilateral'),
    sideUnit: optSideUnit(o.sideUnit),
    unavailable: bool(o, 'unavailable', p, false),
    isDefault: bool(o, 'isDefault', p, false),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

export function validateMedia(v: unknown, i: number): ExerciseMedia {
  const p = `media[${i}]`;
  const o = asObj(v, p);
  const mimeType = str(o, 'mimeType', p, { max: 100 });
  if (mimeType && !mimeType.startsWith('video/')) fail(`${p}.mimeType`, 'deve ser um tipo de vídeo');
  return {
    id: id(o, 'id', p),
    exerciseId: id(o, 'exerciseId', p),
    filename: str(o, 'filename', p, { max: 200, fallback: 'video' }),
    mimeType: mimeType || 'video/mp4',
    size: num(o, 'size', p, { min: 0 }),
    durationSeconds: optNum(o, 'durationSeconds', p, { min: 0 }),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

function validateWorkoutExercise(v: unknown, p: string): WorkoutExercise {
  const o = asObj(v, p);
  return {
    id: id(o, 'id', p),
    exerciseId: id(o, 'exerciseId', p),
    order: num(o, 'order', p, { fallback: 0 }),
    plannedSets: num(o, 'plannedSets', p, { min: 0, max: 50 }),
    maxSuggestedSets: optNum(o, 'maxSuggestedSets', p, { min: 0, max: 50 }),
    measurementType: oneOf(o, 'measurementType', p, MEASUREMENT, 'reps'),
    targetRepsMin: optNum(o, 'targetRepsMin', p, { min: 0, max: 1000 }),
    targetRepsMax: optNum(o, 'targetRepsMax', p, { min: 0, max: 1000 }),
    targetDurationMinSeconds: optNum(o, 'targetDurationMinSeconds', p, { min: 0, max: 36000 }),
    targetDurationSeconds: optNum(o, 'targetDurationSeconds', p, { min: 0, max: 36000 }),
    restSeconds: num(o, 'restSeconds', p, { min: 0, max: 3600, fallback: 0 }),
    targetRIR: optNum(o, 'targetRIR', p, { min: 0, max: 10 }),
    notes: str(o, 'notes', p, { fallback: '' }),
  };
}

export function validateTemplate(v: unknown, i: number): WorkoutTemplate {
  const p = `templates[${i}]`;
  const o = asObj(v, p);
  return {
    id: id(o, 'id', p),
    name: str(o, 'name', p, { max: 200 }),
    shortName: str(o, 'shortName', p, { max: 40, fallback: '' }),
    description: str(o, 'description', p, { fallback: '' }),
    phaseId: id(o, 'phaseId', p),
    warmupNotes: str(o, 'warmupNotes', p, { fallback: '' }),
    exercises: arr(o, 'exercises', p).map((e, j) => validateWorkoutExercise(e, `${p}.exercises[${j}]`)),
    isDefault: bool(o, 'isDefault', p, false),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

export function validatePhase(v: unknown, i: number): TrainingPhase {
  const p = `phases[${i}]`;
  const o = asObj(v, p);
  return {
    id: id(o, 'id', p),
    name: str(o, 'name', p, { max: 200 }),
    order: num(o, 'order', p, { fallback: i + 1 }),
    description: str(o, 'description', p, { fallback: '' }),
    objective: str(o, 'objective', p, { fallback: '' }),
    suggestedDurationWeeks: num(o, 'suggestedDurationWeeks', p, { min: 1, max: 104, fallback: 4 }),
    effortGuidelines: str(o, 'effortGuidelines', p, { fallback: '' }),
    progressionGuidelines: str(o, 'progressionGuidelines', p, { fallback: '' }),
    workoutTemplateIds: strArr(o, 'workoutTemplateIds', p),
    optionalExtraSetsUntilWeek: optNum(o, 'optionalExtraSetsUntilWeek', p, { min: 0, max: 104 }),
    repRangeProgression: validateRangeProgression(o.repRangeProgression, `${p}.repRangeProgression`),
    isDefault: bool(o, 'isDefault', p, false),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

export function validateSchedule(v: unknown, i: number): WeeklySchedule {
  const p = `schedule[${i}]`;
  const o = asObj(v, p);
  const weekday = num(o, 'weekday', p, { min: 0, max: 6 });
  if (!Number.isInteger(weekday)) fail(`${p}.weekday`, 'deve ser inteiro');
  return {
    id: id(o, 'id', p),
    phaseId: id(o, 'phaseId', p),
    weekday: weekday as Weekday,
    workoutTemplateId: optId(o, 'workoutTemplateId', p),
    alternateTemplateId: optId(o, 'alternateTemplateId', p),
    alternatingWeekRule: oneOf(o, 'alternatingWeekRule', p, ['every', 'alternate'] as const, 'every'),
    isRestDay: bool(o, 'isRestDay', p, false),
  };
}

export function validateOverride(v: unknown, i: number): ScheduleOverride {
  const p = `overrides[${i}]`;
  const o = asObj(v, p);
  const date = str(o, 'date', p);
  if (!isValidLocalDate(date)) fail(`${p}.date`, 'deve ser uma data AAAA-MM-DD');
  return {
    date,
    workoutTemplateId: optId(o, 'workoutTemplateId', p),
    isRestDay: bool(o, 'isRestDay', p, false),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
  };
}

function validateSet(v: unknown, p: string): SessionSet {
  const o = asObj(v, p);
  return {
    id: id(o, 'id', p),
    order: num(o, 'order', p, { fallback: 0 }),
    targetRepsMin: optNum(o, 'targetRepsMin', p, { min: 0 }),
    targetRepsMax: optNum(o, 'targetRepsMax', p, { min: 0 }),
    targetDurationMinSeconds: optNum(o, 'targetDurationMinSeconds', p, { min: 0 }),
    targetDurationSeconds: optNum(o, 'targetDurationSeconds', p, { min: 0 }),
    actualReps: optNum(o, 'actualReps', p, { min: 0 }),
    actualDurationSeconds: optNum(o, 'actualDurationSeconds', p, { min: 0 }),
    status: oneOf(o, 'status', p, ['pending', 'done', 'skipped'] as const),
    completedAt: optNum(o, 'completedAt', p, { min: 0 }),
    sides: isObj(o.sides) ? { left: o.sides.left === true, right: o.sides.right === true } : null,
    optional: o.optional === true,
  };
}

function validateSessionExercise(v: unknown, p: string): SessionExercise {
  const o = asObj(v, p);
  return {
    id: id(o, 'id', p),
    exerciseId: id(o, 'exerciseId', p),
    templateExerciseId: optId(o, 'templateExerciseId', p),
    exerciseNameSnapshot: str(o, 'exerciseNameSnapshot', p, { max: 200 }),
    muscleSnapshot: oneOf(o, 'muscleSnapshot', p, MUSCLE_GROUPS as readonly MuscleGroup[], 'core'),
    categorySnapshot: oneOf(o, 'categorySnapshot', p, CATEGORIES, 'composto'),
    unilateral: o.unilateral === true,
    sideUnit: optSideUnit(o.sideUnit),
    order: num(o, 'order', p, { fallback: 0 }),
    plannedSets: num(o, 'plannedSets', p, { min: 0, fallback: 0 }),
    measurementType: oneOf(o, 'measurementType', p, MEASUREMENT, 'reps'),
    sets: arr(o, 'sets', p).map((s, j) => validateSet(s, `${p}.sets[${j}]`)),
    restSeconds: num(o, 'restSeconds', p, { min: 0, fallback: 0 }),
    targetRIR: optNum(o, 'targetRIR', p, { min: 0, max: 10 }),
    skipped: bool(o, 'skipped', p, false),
    status: oneOf(o, 'status', p, ['pending', 'in_progress', 'completed', 'partial', 'skipped'] as const, 'pending'),
    notes: str(o, 'notes', p, { fallback: '' }),
  };
}

export function validateSession(v: unknown, i: number): WorkoutSession {
  const p = `sessions[${i}]`;
  const o = asObj(v, p);
  const workoutDate = str(o, 'workoutDate', p);
  if (!isValidLocalDate(workoutDate)) fail(`${p}.workoutDate`, 'deve ser uma data AAAA-MM-DD');
  const summaryRaw = o.summary;
  let summary: WorkoutSession['summary'] = null;
  if (isObj(summaryRaw)) {
    const sp = `${p}.summary`;
    summary = {
      plannedSets: num(summaryRaw, 'plannedSets', sp, { min: 0 }),
      completedSets: num(summaryRaw, 'completedSets', sp, { min: 0 }),
      skippedSets: num(summaryRaw, 'skippedSets', sp, { min: 0, fallback: 0 }),
      exercisesCompleted: num(summaryRaw, 'exercisesCompleted', sp, { min: 0, fallback: 0 }),
      exercisesSkipped: num(summaryRaw, 'exercisesSkipped', sp, { min: 0, fallback: 0 }),
      exercisesTotal: num(summaryRaw, 'exercisesTotal', sp, { min: 0, fallback: 0 }),
      completionPercent: Math.min(100, num(summaryRaw, 'completionPercent', sp, { min: 0 })),
    };
  }
  const rt = o.restTimer;
  let restTimer: WorkoutSession['restTimer'] = null;
  if (isObj(rt)) {
    const rp = `${p}.restTimer`;
    restTimer = {
      sessionId: id(rt, 'sessionId', rp),
      exerciseId: id(rt, 'exerciseId', rp),
      setId: optId(rt, 'setId', rp),
      durationMs: num(rt, 'durationMs', rp, { min: 0 }),
      remainingMs: num(rt, 'remainingMs', rp, { min: 0, fallback: 0 }),
      endsAt: optNum(rt, 'endsAt', rp),
      status: oneOf(rt, 'status', rp, ['running', 'paused', 'finished'] as const),
    };
  }
  const difficulty = o.perceivedDifficulty;
  return {
    id: id(o, 'id', p),
    workoutTemplateId: optId(o, 'workoutTemplateId', p),
    phaseId: optId(o, 'phaseId', p),
    phaseNameSnapshot: typeof o.phaseNameSnapshot === 'string' ? o.phaseNameSnapshot.slice(0, 200) : null,
    workoutNameSnapshot: str(o, 'workoutNameSnapshot', p, { max: 200 }),
    workoutDate,
    manual: bool(o, 'manual', p, false),
    retroactive: o.retroactive === true,
    phaseWeek: optNum(o, 'phaseWeek', p, { min: 1, max: 520 }),
    exerciseSnapshots: arr(o, 'exerciseSnapshots', p).map((e, j) => validateSessionExercise(e, `${p}.exerciseSnapshots[${j}]`)),
    warmupNotesSnapshot: str(o, 'warmupNotesSnapshot', p, { fallback: '' }),
    warmupStatus: oneOf(o, 'warmupStatus', p, ['pending', 'done', 'skipped'] as const, 'pending'),
    currentExerciseIndex: num(o, 'currentExerciseIndex', p, { min: 0, fallback: 0 }),
    status: oneOf(o, 'status', p, ['active', 'paused', 'completed'] as const),
    startedAt: num(o, 'startedAt', p, { min: 0 }),
    accumulatedActiveMs: num(o, 'accumulatedActiveMs', p, { min: 0, fallback: 0 }),
    activeSegmentStartedAt: optNum(o, 'activeSegmentStartedAt', p),
    pausedAt: optNum(o, 'pausedAt', p),
    finishedAt: optNum(o, 'finishedAt', p),
    durationMs: optNum(o, 'durationMs', p, { min: 0 }),
    perceivedDifficulty:
      typeof difficulty === 'string' && (DIFFICULTIES as string[]).includes(difficulty)
        ? (difficulty as PerceivedDifficulty)
        : null,
    notes: str(o, 'notes', p, { fallback: '' }),
    restTimer,
    summary,
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

export function validateSettings(v: unknown): UserSettings {
  const p = 'settings';
  const o = asObj(v, p);
  const d = DEFAULT_SETTINGS;
  return {
    id: 'user',
    displayName: str(o, 'displayName', p, { max: 60, fallback: '' }),
    theme: oneOf(o, 'theme', p, ['dark', 'light', 'system'] as const, d.theme),
    activePhaseId: optId(o, 'activePhaseId', p),
    phaseStartedAt: isValidLocalDate(o.phaseStartedAt) ? (o.phaseStartedAt as string) : null,
    defaultRestSeconds: num(o, 'defaultRestSeconds', p, { min: 0, max: 3600, fallback: d.defaultRestSeconds }),
    automaticRestTimer: bool(o, 'automaticRestTimer', p, d.automaticRestTimer),
    soundEnabled: bool(o, 'soundEnabled', p, d.soundEnabled),
    vibrationEnabled: bool(o, 'vibrationEnabled', p, d.vibrationEnabled),
    keepScreenOn: bool(o, 'keepScreenOn', p, d.keepScreenOn),
    lastBackupAt: optNum(o, 'lastBackupAt', p, { min: 0 }),
    backupReminderDays: num(o, 'backupReminderDays', p, { min: 0, max: 365, fallback: d.backupReminderDays }),
    maxVideoSizeMB: num(o, 'maxVideoSizeMB', p, { min: 1, max: 2048, fallback: d.maxVideoSizeMB }),
    onboardingCompleted: true,
    phaseReviewDismissedAt: optNum(o, 'phaseReviewDismissedAt', p, { min: 0 }),
    createdAt: num(o, 'createdAt', p, { min: 0, fallback: 0 }),
    updatedAt: num(o, 'updatedAt', p, { min: 0, fallback: 0 }),
  };
}

export { isObj };
