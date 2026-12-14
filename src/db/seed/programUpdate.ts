import Dexie from 'dexie';
import type { MyTrainingDB } from '../schema';
import type { TrainingPhase, WeeklySchedule, WorkoutTemplate } from '@/types';
import { createId } from '@/utils/id';
import { SEED_PHASES, SEED_SCHEDULE, SEED_TEMPLATES } from './program';
import { UNAVAILABLE_EXERCISE_IDS } from './exercises';
import { phaseFingerprint, scheduleFingerprint, templateFingerprint } from './fingerprint';
import { V1_PHASE_FP, V1_SCHEDULE_FP, V1_TEMPLATE_FP } from './legacyV1';

/**
 * Atualização do programa padrão (fases, fichas e cronograma) da versão 1.0 para a V1.1.
 *
 * Regras (seção 19 da especificação):
 * - nunca apaga históricos, vídeos, configurações ou sessões;
 * - registros padrão ainda intactos são atualizados automaticamente;
 * - fichas personalizadas só são substituídas com autorização, e uma cópia das
 *   anteriores é preservada;
 * - com um treino em andamento, a substituição é adiada até ele terminar;
 * - idempotente: executar várias vezes produz o mesmo resultado.
 */
export const PROGRAM_VERSION = 2;

export type ProgramUpdateReason = 'active_session' | 'customized';

export interface PendingProgramUpdate {
  version: number;
  reason: ProgramUpdateReason;
  /** Fichas padrão personalizadas (ou removidas) pelo usuário. */
  customizedTemplateIds: string[];
  customizedPhaseIds: string[];
  detectedAt: number;
}

/**
 * auto: aplica somente se nada foi personalizado; caso contrário registra a pendência.
 * apply: o usuário autorizou — guarda cópias das fichas personalizadas e aplica.
 * keep: o usuário preferiu manter as fichas atuais.
 */
export type ProgramUpdateMode = 'auto' | 'apply' | 'keep';

export type ProgramUpdateResult =
  | { status: 'up_to_date' }
  | { status: 'applied'; copies: number }
  | { status: 'kept' }
  | { status: 'deferred' }
  | { status: 'needs_choice'; pending: PendingProgramUpdate };

type TableName = 'exercises' | 'templates' | 'phases' | 'schedule' | 'sessions' | 'settings' | 'meta';
/** Tabelas usadas pela atualização do programa. */
export type ProgramTables = Pick<MyTrainingDB, TableName>;

/**
 * Tabelas ligadas explicitamente à transação atual. Evita perder o contexto da
 * transação em cadeias longas de async/await (limite de "zone echo" do Dexie).
 */
export function boundTables(db: MyTrainingDB): ProgramTables {
  const tx = Dexie.currentTransaction;
  if (!tx) return db;
  const names: TableName[] = ['exercises', 'templates', 'phases', 'schedule', 'sessions', 'settings', 'meta'];
  return Object.fromEntries(names.map((n) => [n, tx.table(n)])) as unknown as ProgramTables;
}

export const PROGRAM_TABLES = (db: MyTrainingDB) => [
  db.exercises,
  db.templates,
  db.phases,
  db.schedule,
  db.sessions,
  db.settings,
  db.meta,
];

const V2_TEMPLATE_FP: Record<string, string> = Object.fromEntries(
  SEED_TEMPLATES.map((t) => [t.id, templateFingerprint(t)]),
);
const V1_TEMPLATE_IDS = new Set(Object.keys(V1_TEMPLATE_FP));
const SEED_TEMPLATE_IDS = new Set([...V1_TEMPLATE_IDS, ...SEED_TEMPLATES.map((t) => t.id)]);

/** Considera apenas as fichas padrão na comparação da fase (fichas criadas pelo usuário não contam). */
function phaseContentFp(p: TrainingPhase): string {
  return phaseFingerprint({ ...p, workoutTemplateIds: p.workoutTemplateIds.filter((id) => SEED_TEMPLATE_IDS.has(id)) });
}
const V2_PHASE_FP: Record<string, string> = Object.fromEntries(
  SEED_PHASES.map((p) => [p.id, phaseFingerprint(p)]),
);

export async function getProgramVersion(db: ProgramTables): Promise<number> {
  const rec = await db.meta.get('programVersion');
  return typeof rec?.value === 'number' ? rec.value : 1;
}

export async function getPendingProgramUpdate(db: ProgramTables): Promise<PendingProgramUpdate | null> {
  const rec = await db.meta.get('pendingProgramUpdate');
  const v = rec?.value as PendingProgramUpdate | undefined;
  return v && typeof v === 'object' && v.version === PROGRAM_VERSION ? v : null;
}

async function hasOpenSession(db: ProgramTables): Promise<boolean> {
  return (await db.sessions.where('status').anyOf('active', 'paused').count()) > 0;
}

interface Detection {
  customizedTemplateIds: string[];
  customizedPhaseIds: string[];
}

/** Compara cada registro padrão com as versões 1.0 e V1.1. */
async function detectCustomizations(db: ProgramTables): Promise<Detection> {
  const customizedTemplateIds: string[] = [];
  for (const id of V1_TEMPLATE_IDS) {
    const t = await db.templates.get(id);
    if (!t) {
      customizedTemplateIds.push(id); // removida pelo usuário
      continue;
    }
    const fp = templateFingerprint(t);
    if (fp !== V1_TEMPLATE_FP[id] && fp !== V2_TEMPLATE_FP[id]) customizedTemplateIds.push(id);
  }
  const customizedPhaseIds: string[] = [];
  for (const id of Object.keys(V1_PHASE_FP)) {
    const p = await db.phases.get(id);
    if (!p) {
      customizedPhaseIds.push(id);
      continue;
    }
    const fp = phaseContentFp(p);
    if (fp !== V1_PHASE_FP[id] && fp !== V2_PHASE_FP[id]) customizedPhaseIds.push(id);
  }
  return { customizedTemplateIds, customizedPhaseIds };
}

async function setVersionDone(db: ProgramTables): Promise<void> {
  await db.meta.put({ key: 'programVersion', value: PROGRAM_VERSION });
  await db.meta.delete('pendingProgramUpdate');
}

/** Marca os exercícios que dependem de equipamentos ausentes; arquiva os que ficaram sem uso. */
async function flagUnavailableExercises(db: ProgramTables, archive: boolean, now: number): Promise<void> {
  const templates = archive ? await db.templates.toArray() : [];
  const used = new Set(templates.flatMap((t) => t.exercises.map((e) => e.exerciseId)));
  for (const id of UNAVAILABLE_EXERCISE_IDS) {
    const ex = await db.exercises.get(id);
    if (!ex || !ex.isDefault) continue;
    // Exercícios com vídeo continuam visíveis na biblioteca (apenas sinalizados).
    const shouldArchive = archive && !ex.archived && !used.has(id) && !ex.mediaId;
    if (ex.unavailable && !shouldArchive) continue;
    await db.exercises.update(id, { unavailable: true, ...(shouldArchive ? { archived: true } : {}), updatedAt: now });
  }
}

/** Guarda (uma única vez) o programa anterior em meta, como cópia de segurança. */
async function snapshotPreviousProgram(db: ProgramTables, now: number): Promise<void> {
  if (await db.meta.get('programBackupV1')) return;
  const phaseIds = SEED_PHASES.map((p) => p.id);
  await db.meta.put({
    key: 'programBackupV1',
    value: {
      savedAt: now,
      phases: await db.phases.where('id').anyOf(phaseIds).toArray(),
      templates: await db.templates.where('id').anyOf([...V1_TEMPLATE_IDS]).toArray(),
      schedule: await db.schedule.where('phaseId').anyOf(phaseIds).toArray(),
    },
  });
}

async function writeProgramV2(db: ProgramTables, det: Detection, authorized: boolean, now: number): Promise<number> {
  await snapshotPreviousProgram(db, now);

  // 1) Cópias das fichas personalizadas (somente com autorização).
  const copiesByPhase = new Map<string, string[]>();
  let copies = 0;
  if (authorized) {
    for (const id of det.customizedTemplateIds) {
      const t = await db.templates.get(id);
      if (!t) continue;
      const copy: WorkoutTemplate = {
        ...structuredClone(t),
        id: createId('tpl'),
        name: `${t.name} (anterior)`,
        isDefault: false,
        exercises: t.exercises.map((e) => ({ ...e, id: createId('we') })),
        createdAt: now,
        updatedAt: now,
      };
      await db.templates.add(copy);
      copiesByPhase.set(t.phaseId, [...(copiesByPhase.get(t.phaseId) ?? []), copy.id]);
      copies++;
    }
  }

  // 2) Fichas padrão V1.1 (mesmos IDs; novas fichas são adicionadas).
  for (const seed of SEED_TEMPLATES) {
    const existing = await db.templates.get(seed.id);
    const customized = det.customizedTemplateIds.includes(seed.id);
    if (existing && customized && !authorized) continue;
    if (existing && templateFingerprint(existing) === V2_TEMPLATE_FP[seed.id]) continue;
    if (!existing && V1_TEMPLATE_IDS.has(seed.id) && !authorized) continue; // removida pelo usuário
    await db.templates.put({
      ...structuredClone(seed),
      isDefault: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
  }

  // 3) Fases: conteúdo V1.1, preservando fichas criadas pelo usuário e as cópias.
  for (const seed of SEED_PHASES) {
    const existing = await db.phases.get(seed.id);
    const customized = det.customizedPhaseIds.includes(seed.id);
    if (existing && customized && !authorized) {
      // Mantém o texto do usuário; apenas acrescenta fichas novas e cópias.
      const extra = [...(copiesByPhase.get(seed.id) ?? [])];
      for (const id of seed.workoutTemplateIds) {
        if (!V1_TEMPLATE_IDS.has(id) && !existing.workoutTemplateIds.includes(id) && (await db.templates.get(id))) extra.push(id);
      }
      if (extra.length) await db.phases.update(seed.id, { workoutTemplateIds: [...existing.workoutTemplateIds, ...extra], updatedAt: now });
      continue;
    }
    if (!existing && !authorized) continue; // fase removida pelo usuário
    const userTemplates = (existing?.workoutTemplateIds ?? []).filter((id) => !SEED_TEMPLATE_IDS.has(id));
    const ids = [...seed.workoutTemplateIds, ...userTemplates, ...(copiesByPhase.get(seed.id) ?? [])];
    const presentIds: string[] = [];
    for (const id of ids) if (!presentIds.includes(id) && (await db.templates.get(id))) presentIds.push(id);
    const next: TrainingPhase = {
      ...structuredClone(seed),
      workoutTemplateIds: presentIds,
      isDefault: true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    if (existing && phaseFingerprint(existing) === phaseFingerprint(next) && existing.optionalExtraSetsUntilWeek === next.optionalExtraSetsUntilWeek) {
      continue;
    }
    await db.phases.put(next);
  }

  // 4) Cronograma: entradas intactas são atualizadas; personalizadas só com autorização.
  for (const seed of SEED_SCHEDULE) {
    const existing = await db.schedule.get(seed.id);
    if (existing) {
      const fp = scheduleFingerprint(existing);
      if (fp === scheduleFingerprint(seed)) continue;
      if (fp !== V1_SCHEDULE_FP[seed.id] && !authorized) continue;
    } else {
      // Não recria um dia já ocupado por outra entrada da mesma fase.
      const sameDay = await db.schedule.where('[phaseId+weekday]').equals([seed.phaseId, seed.weekday]).first();
      if (sameDay && !authorized) continue;
      if (sameDay) await db.schedule.delete(sameDay.id);
    }
    await db.schedule.put({ ...(seed as WeeklySchedule) });
  }

  // 5) Exercícios que dependem de equipamentos ausentes.
  await flagUnavailableExercises(db, true, now);
  return copies;
}

/**
 * Executa a atualização. Deve ser chamada dentro de uma transação que inclua
 * PROGRAM_TABLES — ou use applyProgramUpdate, que abre a transação.
 */
export async function runProgramUpdate(database: MyTrainingDB, mode: ProgramUpdateMode, now = Date.now()): Promise<ProgramUpdateResult> {
  const db = boundTables(database);
  if ((await getProgramVersion(db)) >= PROGRAM_VERSION) {
    await db.meta.delete('pendingProgramUpdate');
    return { status: 'up_to_date' };
  }

  if (mode === 'keep') {
    // Mantém as fichas do usuário; adiciona apenas o que não conflita.
    await snapshotPreviousProgram(db, now);
    for (const seed of SEED_TEMPLATES) {
      if (V1_TEMPLATE_IDS.has(seed.id) || (await db.templates.get(seed.id))) continue;
      await db.templates.add({ ...structuredClone(seed), isDefault: true, createdAt: now, updatedAt: now });
    }
    for (const seed of SEED_PHASES) {
      const existing = await db.phases.get(seed.id);
      if (!existing) continue;
      const extra: string[] = [];
      for (const id of seed.workoutTemplateIds) {
        if (!V1_TEMPLATE_IDS.has(id) && !existing.workoutTemplateIds.includes(id) && (await db.templates.get(id))) extra.push(id);
      }
      if (extra.length) await db.phases.update(seed.id, { workoutTemplateIds: [...existing.workoutTemplateIds, ...extra], updatedAt: now });
    }
    await flagUnavailableExercises(db, false, now);
    await setVersionDone(db);
    return { status: 'kept' };
  }

  const det = await detectCustomizations(db);
  const customized = det.customizedTemplateIds.length > 0 || det.customizedPhaseIds.length > 0;

  if (await hasOpenSession(db)) {
    const pending: PendingProgramUpdate = {
      version: PROGRAM_VERSION,
      reason: 'active_session',
      ...det,
      detectedAt: (await getPendingProgramUpdate(db))?.detectedAt ?? now,
    };
    await db.meta.put({ key: 'pendingProgramUpdate', value: pending });
    return { status: 'deferred' };
  }

  if (customized && mode === 'auto') {
    const pending: PendingProgramUpdate = {
      version: PROGRAM_VERSION,
      reason: 'customized',
      ...det,
      detectedAt: (await getPendingProgramUpdate(db))?.detectedAt ?? now,
    };
    await db.meta.put({ key: 'pendingProgramUpdate', value: pending });
    return { status: 'needs_choice', pending };
  }

  const copies = await writeProgramV2(db, det, mode === 'apply', now);
  await setVersionDone(db);
  return { status: 'applied', copies };
}

export async function applyProgramUpdate(db: MyTrainingDB, mode: ProgramUpdateMode, now = Date.now()): Promise<ProgramUpdateResult> {
  return db.transaction('rw', PROGRAM_TABLES(db), () => runProgramUpdate(db, mode, now));
}
