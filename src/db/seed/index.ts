import type { MyTrainingDB } from '../schema';
import { SEED_EXERCISES } from './exercises';
import { SEED_PHASES, SEED_SCHEDULE, SEED_TEMPLATES } from './program';
import { DEFAULT_SETTINGS, PROGRAM_START_DATE } from '@/constants';
import type { Exercise, TrainingPhase, WorkoutTemplate } from '@/types';
import { addDays } from '@/utils/date';
import { exerciseFingerprint } from './fingerprint';
import { V1_EXERCISE_FP } from './legacyV1';
import { boundTables, PROGRAM_TABLES, PROGRAM_VERSION, runProgramUpdate, type ProgramTables } from './programUpdate';

/**
 * Versão da biblioteca de exercícios padrão.
 * 1 = versão 1.0; 2 = V1.1 (equipamentos reais da academia).
 * Exercícios padrão ainda intactos são atualizados; os personalizados são preservados.
 */
export const SEED_VERSION = 2;

export function buildSeedExercise(e: (typeof SEED_EXERCISES)[number], now: number): Exercise {
  return { ...e, mediaId: null, archived: false, isDefault: true, createdAt: now, updatedAt: now };
}

export function buildSeedTemplates(now: number): WorkoutTemplate[] {
  return SEED_TEMPLATES.map((t) => ({
    ...structuredClone(t),
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  }));
}

export function buildSeedPhases(now: number): TrainingPhase[] {
  return SEED_PHASES.map((p) => ({ ...structuredClone(p), isDefault: true, createdAt: now, updatedAt: now }));
}

/**
 * Inicialização idempotente (RN16): pode ser executada várias vezes sem duplicar nada.
 * Tudo roda em uma única transação. Nunca apaga dados do usuário.
 */
export async function ensureSeeded(database: MyTrainingDB, now = Date.now()): Promise<{ seeded: boolean }> {
  return database.transaction('rw', PROGRAM_TABLES(database), async () => {
    const db = boundTables(database);
    const meta = await db.meta.get('seedVersion');
    const current = typeof meta?.value === 'number' ? meta.value : 0;

    if (!(await db.settings.get('user'))) {
      await db.settings.add({ ...DEFAULT_SETTINGS, createdAt: now, updatedAt: now });
    }

    let seeded = false;
    if (current < SEED_VERSION) {
      seeded = true;
      const deletedMeta = await db.meta.get('deletedSeedIds');
      const deleted = new Set(Array.isArray(deletedMeta?.value) ? (deletedMeta.value as string[]) : []);
      await upgradeExercises(db, deleted, now);

      if (current === 0) {
        // Instalação nova: programa V1.1 diretamente.
        const tIds = new Set((await db.templates.toCollection().primaryKeys()) as string[]);
        const pIds = new Set((await db.phases.toCollection().primaryKeys()) as string[]);
        const sIds = new Set((await db.schedule.toCollection().primaryKeys()) as string[]);
        const templates = buildSeedTemplates(now).filter((t) => !tIds.has(t.id));
        const phases = buildSeedPhases(now).filter((p) => !pIds.has(p.id));
        const schedule = SEED_SCHEDULE.filter((s) => !sIds.has(s.id)).map((s) => ({ ...s }));
        if (templates.length) await db.templates.bulkAdd(templates);
        if (phases.length) await db.phases.bulkAdd(phases);
        if (schedule.length) await db.schedule.bulkAdd(schedule);
        await db.meta.put({ key: 'programVersion', value: PROGRAM_VERSION });
        await db.meta.put({ key: 'programStartDateChecked', value: true });
      }
      await db.meta.put({ key: 'seedVersion', value: SEED_VERSION });
    }

    // Programa: atualização automática apenas quando segura (sem treino aberto e sem personalizações).
    await runProgramUpdate(database, 'auto', now);
    await alignProgramStartDate(db, now);
    return { seeded };
  });
}

const BILATERAL_FIELDS = (e: (typeof SEED_EXERCISES)[number]) => ({
  laterality: e.laterality ?? 'bilateral',
  sideUnit: e.sideUnit ?? null,
});

/** Biblioteca: adiciona os ausentes, atualiza os intactos e preserva os personalizados (e seus vídeos). */
async function upgradeExercises(db: ProgramTables, deleted: Set<string>, now: number): Promise<void> {
  for (const seed of SEED_EXERCISES) {
    if (deleted.has(seed.id)) continue;
    const existing = await db.exercises.get(seed.id);
    if (!existing) {
      await db.exercises.add(buildSeedExercise(seed, now));
      continue;
    }
    if (!existing.isDefault) continue;
    const fp = exerciseFingerprint(existing);
    if (fp === exerciseFingerprint(seed)) {
      if (existing.laterality === undefined) await db.exercises.update(seed.id, BILATERAL_FIELDS(seed));
      continue;
    }
    if (fp === V1_EXERCISE_FP[seed.id]) {
      await db.exercises.put({
        ...existing,
        ...structuredClone(seed),
        mediaId: existing.mediaId,
        archived: existing.archived,
        isDefault: true,
        createdAt: existing.createdAt,
        updatedAt: now,
      });
    } else if (existing.laterality === undefined) {
      // Personalizado: preserva o conteúdo e só acrescenta a lateralidade.
      await db.exercises.update(seed.id, BILATERAL_FIELDS(seed));
    }
  }
}

/**
 * Considera 14/12/2026 como início do programa (uma única vez): se a Fase 1 estiver
 * ativa e tiver começado na mesma janela (sem treinos anteriores registrados), alinha a data.
 */
async function alignProgramStartDate(db: ProgramTables, now: number): Promise<void> {
  if (await db.meta.get('programStartDateChecked')) return;
  const settings = await db.settings.get('user');
  if (!settings?.onboardingCompleted) return; // o onboarding já sugere a data
  await db.meta.put({ key: 'programStartDateChecked', value: true });
  if (settings.activePhaseId !== 'phase-1') return;
  const started = settings.phaseStartedAt;
  const windowStart = addDays(PROGRAM_START_DATE, -7);
  const windowEnd = addDays(PROGRAM_START_DATE, 27);
  if (started && (started < windowStart || started > windowEnd)) return;
  if (started === PROGRAM_START_DATE) return;
  const earlier = await db.sessions.where('workoutDate').below(PROGRAM_START_DATE).filter((s) => s.phaseId === 'phase-1').count();
  if (earlier > 0) return;
  await db.settings.update('user', { phaseStartedAt: PROGRAM_START_DATE, updatedAt: now });
}
