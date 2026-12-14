/**
 * Modelo de dados do MyTraining.
 * Nenhuma entidade possui campo de carga (RN11) — o aplicativo mede consistência e execução.
 */

export type MuscleGroup =
  | 'peitoral'
  | 'costas'
  | 'deltoides'
  | 'biceps'
  | 'triceps'
  | 'antebracos'
  | 'quadriceps'
  | 'posteriores'
  | 'gluteos'
  | 'panturrilhas'
  | 'abdomen'
  | 'core';

export type Equipment =
  | 'halteres'
  | 'barra'
  | 'maquina'
  | 'polia'
  | 'peso_corporal'
  | 'elastico'
  | 'banco'
  | 'caneleira'
  | 'bola_suica'
  | 'colchonete'
  | 'outros';

export type ExerciseCategory = 'composto' | 'isolado' | 'core';

export type MeasurementType = 'reps' | 'duration';

/** Execução por lado: uma série = os dois lados (ex.: 10 repetições por braço). */
export type Laterality = 'bilateral' | 'unilateral';
export type SideUnit = 'braço' | 'perna' | 'lado';

/** 0 = segunda-feira … 6 = domingo (semana começa na segunda). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Data local no formato AAAA-MM-DD. */
export type LocalDate = string;

export interface Exercise {
  id: string;
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment[];
  category: ExerciseCategory;
  description: string;
  instructions: string[];
  commonMistakes: string[];
  precautions: string[];
  /** IDs de exercícios substitutos. */
  alternatives: string[];
  mediaId: string | null;
  archived: boolean;
  /** Ausente em registros antigos = bilateral. */
  laterality?: Laterality;
  sideUnit?: SideUnit | null;
  /** Exercício padrão incompatível com os equipamentos disponíveis (fica arquivado, com histórico e vídeo preservados). */
  unavailable?: boolean;
  /** true quando o exercício veio do cadastro padrão do aplicativo. */
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Metadados do vídeo. O conteúdo binário fica na tabela mediaBlobs (carregado sob demanda). */
export interface ExerciseMedia {
  id: string;
  exerciseId: string;
  filename: string;
  mimeType: string;
  size: number;
  durationSeconds: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface MediaBlobRecord {
  id: string;
  blob: Blob;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  order: number;
  plannedSets: number;
  /** Teto sugerido de séries para progressão manual (ex.: fase 1 começa com 1, pode ir a 2). */
  maxSuggestedSets: number | null;
  measurementType: MeasurementType;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetDurationMinSeconds: number | null;
  targetDurationSeconds: number | null;
  restSeconds: number;
  targetRIR: number | null;
  notes: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  /** Rótulo curto (ex.: "A", "Upper A"). */
  shortName: string;
  description: string;
  phaseId: string;
  warmupNotes: string;
  exercises: WorkoutExercise[];
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TrainingPhase {
  id: string;
  name: string;
  order: number;
  description: string;
  objective: string;
  suggestedDurationWeeks: number;
  /** Texto de orientação de esforço (RIR etc.). */
  effortGuidelines: string;
  progressionGuidelines: string;
  workoutTemplateIds: string[];
  /** Até esta semana da fase, as séries além da primeira de cada exercício são opcionais. */
  optionalExtraSetsUntilWeek?: number | null;
  /** Sugestão (nunca automática) de evolução das faixas de repetições a partir de uma semana. */
  repRangeProgression?: RepRangeProgression | null;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RepRangeProgression {
  fromWeek: number;
  composto: [number, number];
  isolado: [number, number];
}

export type AlternatingWeekRule = 'every' | 'alternate';

/**
 * Programação semanal permanente de uma fase.
 * Com alternatingWeekRule = 'alternate', semanas ímpares da fase usam workoutTemplateId e
 * semanas pares usam alternateTemplateId (ex.: ABA / BAB).
 */
export interface WeeklySchedule {
  id: string;
  phaseId: string;
  weekday: Weekday;
  workoutTemplateId: string | null;
  alternateTemplateId: string | null;
  alternatingWeekRule: AlternatingWeekRule;
  isRestDay: boolean;
}

/** Ajuste pontual de uma data específica (ex.: mover o treino perdido de segunda para terça). */
export interface ScheduleOverride {
  date: LocalDate;
  workoutTemplateId: string | null;
  isRestDay: boolean;
  createdAt: number;
}

export type SetStatus = 'pending' | 'done' | 'skipped';

export interface SessionSet {
  id: string;
  order: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetDurationMinSeconds: number | null;
  targetDurationSeconds: number | null;
  actualReps: number | null;
  actualDurationSeconds: number | null;
  status: SetStatus;
  completedAt: number | null;
  /** Exercícios unilaterais: lados já realizados nesta série. */
  sides?: SetSides | null;
  /** Série opcional (ex.: 2ª série na semana 1 da Fase 1): se não for feita, não conta como falha. */
  optional?: boolean;
}

export interface SetSides {
  left: boolean;
  right: boolean;
}

export type SessionExerciseStatus = 'pending' | 'in_progress' | 'completed' | 'partial' | 'skipped';

export interface SessionExercise {
  id: string;
  exerciseId: string;
  /** Item da ficha de origem (permite aplicar edições à ficha permanente). */
  templateExerciseId: string | null;
  exerciseNameSnapshot: string;
  muscleSnapshot: MuscleGroup;
  categorySnapshot: ExerciseCategory;
  /** Snapshot da lateralidade (ausente em sessões antigas = bilateral). */
  unilateral?: boolean;
  sideUnit?: SideUnit | null;
  order: number;
  plannedSets: number;
  measurementType: MeasurementType;
  sets: SessionSet[];
  restSeconds: number;
  targetRIR: number | null;
  /** Marcado explicitamente pelo usuário como pulado. */
  skipped: boolean;
  status: SessionExerciseStatus;
  notes: string;
}

export type RestTimerStatus = 'running' | 'paused' | 'finished';

export interface RestTimerState {
  sessionId: string;
  exerciseId: string;
  setId: string | null;
  /** Duração total do intervalo (para a representação visual). */
  durationMs: number;
  /** Tempo restante enquanto pausado. */
  remainingMs: number;
  /** Timestamp absoluto de término enquanto em execução. */
  endsAt: number | null;
  status: RestTimerStatus;
}

export type SessionStatus = 'active' | 'paused' | 'completed';

export type WarmupStatus = 'pending' | 'done' | 'skipped';

export type PerceivedDifficulty = 'muito_facil' | 'facil' | 'adequado' | 'dificil' | 'muito_dificil';

export interface WorkoutSession {
  id: string;
  workoutTemplateId: string | null;
  phaseId: string | null;
  phaseNameSnapshot: string | null;
  workoutNameSnapshot: string;
  workoutDate: LocalDate;
  /** true quando iniciado manualmente fora da programação (descanso ou repetição). */
  manual: boolean;
  /**
   * Registrado depois de realizado (sem cronômetro). Horário de início desconhecido;
   * durationMs = null quando a duração não foi informada.
   */
  retroactive?: boolean;
  /** Semana da fase na data do treino (ausente em sessões antigas). */
  phaseWeek?: number | null;
  exerciseSnapshots: SessionExercise[];
  warmupNotesSnapshot: string;
  warmupStatus: WarmupStatus;
  currentExerciseIndex: number;
  status: SessionStatus;
  startedAt: number;
  accumulatedActiveMs: number;
  activeSegmentStartedAt: number | null;
  pausedAt: number | null;
  finishedAt: number | null;
  durationMs: number | null;
  perceivedDifficulty: PerceivedDifficulty | null;
  notes: string;
  restTimer: RestTimerState | null;
  /** Totais congelados na finalização. */
  summary: SessionSummary | null;
  updatedAt: number;
}

export interface SessionSummary {
  plannedSets: number;
  completedSets: number;
  skippedSets: number;
  exercisesCompleted: number;
  exercisesSkipped: number;
  exercisesTotal: number;
  completionPercent: number;
}

export type ThemePreference = 'dark' | 'light' | 'system';

export interface UserSettings {
  id: 'user';
  displayName: string;
  theme: ThemePreference;
  activePhaseId: string | null;
  /** Data local (AAAA-MM-DD) em que a fase ativa começou. */
  phaseStartedAt: LocalDate | null;
  defaultRestSeconds: number;
  automaticRestTimer: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  keepScreenOn: boolean;
  lastBackupAt: number | null;
  backupReminderDays: number;
  maxVideoSizeMB: number;
  onboardingCompleted: boolean;
  /** Última vez que o usuário respondeu ao lembrete de fim de fase (evita insistência). */
  phaseReviewDismissedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface DayPlan {
  date: LocalDate;
  weekday: Weekday;
  templateId: string | null;
  isRestDay: boolean;
  overridden: boolean;
}

export type DayState = 'planned' | 'rest' | 'in_progress' | 'completed' | 'partial' | 'missed';
