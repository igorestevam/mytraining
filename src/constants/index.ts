import type { Equipment, ExerciseCategory, MuscleGroup, PerceivedDifficulty, SideUnit, UserSettings } from '@/types';

export const APP_NAME = 'MyTraining';
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'local';

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  peitoral: 'Peitoral',
  costas: 'Costas',
  deltoides: 'Deltoides',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebracos: 'Antebraços',
  quadriceps: 'Quadríceps',
  posteriores: 'Posteriores de coxa',
  gluteos: 'Glúteos',
  panturrilhas: 'Panturrilhas',
  abdomen: 'Abdômen',
  core: 'Outros músculos do core',
};

export const MUSCLE_GROUPS = Object.keys(MUSCLE_LABELS) as MuscleGroup[];

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  halteres: 'Halteres',
  barra: 'Barra',
  maquina: 'Máquina / estação',
  polia: 'Polia',
  peso_corporal: 'Peso corporal',
  elastico: 'Elástico',
  banco: 'Banco',
  caneleira: 'Caneleira',
  bola_suica: 'Bola suíça',
  colchonete: 'Colchonete',
  outros: 'Outros',
};

export const EQUIPMENT_LIST = Object.keys(EQUIPMENT_LABELS) as Equipment[];

export const SIDE_UNIT_LABELS: Record<SideUnit, string> = { braço: 'braço', perna: 'perna', lado: 'lado' };
export const SIDE_UNITS = Object.keys(SIDE_UNIT_LABELS) as SideUnit[];

/**
 * Início do programa (data local): primeiro treino realizado, Full Body A da Fase 1,
 * na segunda-feira 14/12/2026.
 */
export const PROGRAM_START_DATE = '2026-12-14';

/** Descanso curto opcional entre os lados de um exercício unilateral (ajustável no cronômetro). */
export const BETWEEN_SIDES_REST_SECONDS = 30;

export const CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  composto: 'Composto',
  isolado: 'Isolado',
  core: 'Core / abdômen',
};

/** Escolha de implementação baseada nas faixas do item 23 (personalizáveis). */
export const CATEGORY_DEFAULTS: Record<
  ExerciseCategory,
  { restSeconds: number; repsMin: number; repsMax: number }
> = {
  composto: { restSeconds: 120, repsMin: 8, repsMax: 12 },
  isolado: { restSeconds: 90, repsMin: 10, repsMax: 15 },
  core: { restSeconds: 60, repsMin: 10, repsMax: 15 },
};

export const DIFFICULTY_LABELS: Record<PerceivedDifficulty, string> = {
  muito_facil: 'Muito fácil',
  facil: 'Fácil',
  adequado: 'Adequado',
  dificil: 'Difícil',
  muito_dificil: 'Muito difícil',
};

export const DIFFICULTIES = Object.keys(DIFFICULTY_LABELS) as PerceivedDifficulty[];

export const WEEKDAY_LABELS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
] as const;

export const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;

/** Sessões ativas por mais tempo que isso exibem a opção de corrigir/encerrar. */
export const LONG_SESSION_THRESHOLD_MS = 4 * 60 * 60 * 1000;

export const DEFAULT_SETTINGS: Omit<UserSettings, 'createdAt' | 'updatedAt'> = {
  id: 'user',
  displayName: '',
  theme: 'dark',
  activePhaseId: null,
  phaseStartedAt: null,
  defaultRestSeconds: 120,
  automaticRestTimer: true,
  soundEnabled: true,
  vibrationEnabled: true,
  keepScreenOn: true,
  lastBackupAt: null,
  backupReminderDays: 14,
  maxVideoSizeMB: 50,
  onboardingCompleted: false,
  phaseReviewDismissedAt: null,
};

export const REST_ADJUST_SMALL_MS = 15_000;
export const REST_ADJUST_LARGE_MS = 30_000;

/** Tempo médio estimado de execução de uma série baseada em repetições (estimativa de duração). */
export const ESTIMATED_SET_WORK_SECONDS = 45;
export const ESTIMATED_WARMUP_MINUTES = 7;
