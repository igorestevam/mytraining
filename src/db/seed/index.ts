import type { MyTrainingDB } from '../schema';
import { SEED_EXERCISES } from './exercises';
import { SEED_PHASES, SEED_SCHEDULE, SEED_TEMPLATES } from './program';
import { DEFAULT_SETTINGS } from '@/constants';
import type { Exercise, TrainingPhase, WorkoutTemplate } from '@/types';

/**
 * Versão do conteúdo padrão. Ao adicionar exercícios padrão em uma atualização,
 * incremente este número: apenas IDs inexistentes serão inseridos, sem sobrescrever
 * alterações do usuário.
 */
export const SEED_VERSION = 1;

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
 * Tudo roda em uma única transação.
 */
export async function ensureSeeded(db: MyTrainingDB, now = Date.now()): Promise<{ seeded: boolean }> {
  return db.transaction('rw', [db.exercises, db.templates, db.phases, db.schedule, db.settings, db.meta], async () => {
    const meta = await db.meta.get('seedVersion');
    const current = typeof meta?.value === 'number' ? meta.value : 0;

    if (!(await db.settings.get('user'))) {
      await db.settings.add({ ...DEFAULT_SETTINGS, createdAt: now, updatedAt: now });
    }

    if (current >= SEED_VERSION) return { seeded: false };

    const deletedMeta = await db.meta.get('deletedSeedIds');
    const deleted = new Set(Array.isArray(deletedMeta?.value) ? (deletedMeta.value as string[]) : []);

    // Exercícios: insere apenas os ausentes (nunca sobrescreve edições do usuário).
    const existingIds = new Set((await db.exercises.toCollection().primaryKeys()) as string[]);
    const newExercises = SEED_EXERCISES.filter((e) => !existingIds.has(e.id) && !deleted.has(e.id)).map((e) =>
      buildSeedExercise(e, now),
    );
    if (newExercises.length) await db.exercises.bulkAdd(newExercises);

    // Programa (fases, fichas, cronograma): somente na primeira inicialização.
    if (current === 0) {
      const tIds = new Set((await db.templates.toCollection().primaryKeys()) as string[]);
      const pIds = new Set((await db.phases.toCollection().primaryKeys()) as string[]);
      const sIds = new Set((await db.schedule.toCollection().primaryKeys()) as string[]);
      const templates = buildSeedTemplates(now).filter((t) => !tIds.has(t.id));
      const phases = buildSeedPhases(now).filter((p) => !pIds.has(p.id));
      const schedule = SEED_SCHEDULE.filter((s) => !sIds.has(s.id)).map((s) => ({ ...s }));
      if (templates.length) await db.templates.bulkAdd(templates);
      if (phases.length) await db.phases.bulkAdd(phases);
      if (schedule.length) await db.schedule.bulkAdd(schedule);
    }

    await db.meta.put({ key: 'seedVersion', value: SEED_VERSION });
    return { seeded: true };
  });
}
