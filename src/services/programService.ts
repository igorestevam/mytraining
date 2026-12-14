import { db } from '@/db';
import type { Exercise, LocalDate, TrainingPhase, WeeklySchedule, WorkoutExercise, WorkoutTemplate } from '@/types';
import { createId } from '@/utils/id';
import { toLocalDate } from '@/utils/date';
import { buildSeedPhases, buildSeedTemplates } from '@/db/seed';
import { PHASE3_SCHEDULES, SEED_SCHEDULE, type Phase3Split } from '@/db/seed/program';
import { scheduleFingerprint } from '@/db/seed/fingerprint';
import { SEED_EXERCISES, UNAVAILABLE_EXERCISE_IDS } from '@/db/seed/exercises';
import { templateFingerprint } from '@/db/seed/fingerprint';
import { V1_TEMPLATE_FP } from '@/db/seed/legacyV1';
import { PROGRAM_VERSION } from '@/db/seed/programUpdate';
import { defaultWorkoutItem } from './exerciseService';

// ---------------------------------------------------------------------------
// Fichas
// ---------------------------------------------------------------------------

export function validateWorkoutItem(it: WorkoutExercise): string | null {
  if (!Number.isInteger(it.plannedSets) || it.plannedSets < 1 || it.plannedSets > 20) return 'Séries devem estar entre 1 e 20.';
  if (it.restSeconds < 0 || it.restSeconds > 900) return 'Descanso deve estar entre 0 e 900 segundos.';
  if (it.measurementType === 'reps') {
    const min = it.targetRepsMin ?? 0;
    const max = it.targetRepsMax ?? 0;
    if (min < 1 || max < 1 || min > 100 || max > 100) return 'Repetições devem estar entre 1 e 100.';
    if (min > max) return 'O mínimo de repetições não pode ser maior que o máximo.';
  } else {
    const min = it.targetDurationMinSeconds ?? 0;
    const max = it.targetDurationSeconds ?? 0;
    if (min < 1 || max < 1 || max > 3600) return 'A duração deve estar entre 1 e 3600 segundos.';
    if (min > max) return 'A duração mínima não pode ser maior que a máxima.';
  }
  return null;
}

export async function saveTemplate(t: WorkoutTemplate): Promise<void> {
  if (!t.name.trim()) throw new Error('Informe o nome da ficha.');
  for (const it of t.exercises) {
    const err = validateWorkoutItem(it);
    if (err) throw new Error(err);
  }
  await db.templates.put({
    ...t,
    name: t.name.trim(),
    exercises: t.exercises.map((e, i) => ({ ...e, order: i })),
    updatedAt: Date.now(),
  });
}

export async function createTemplate(phaseId: string, name: string): Promise<WorkoutTemplate> {
  const now = Date.now();
  const t: WorkoutTemplate = {
    id: createId('tpl'),
    name: name.trim() || 'Novo treino',
    shortName: '',
    description: '',
    phaseId,
    warmupNotes:
      '5 a 10 minutos de atividade leve, se necessário.\nMovimentos preparatórios relacionados aos exercícios do dia.\nSéries leves antes dos exercícios compostos, quando apropriado.',
    exercises: [],
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.transaction('rw', [db.templates, db.phases], async () => {
    await db.templates.add(t);
    const phase = await db.phases.get(phaseId);
    if (phase) await db.phases.update(phaseId, { workoutTemplateIds: [...phase.workoutTemplateIds, t.id], updatedAt: now });
  });
  return t;
}

export async function duplicateTemplate(id: string, targetPhaseId?: string): Promise<WorkoutTemplate> {
  const src = await db.templates.get(id);
  if (!src) throw new Error('Ficha não encontrada.');
  const now = Date.now();
  const phaseId = targetPhaseId ?? src.phaseId;
  const copy: WorkoutTemplate = {
    ...structuredClone(src),
    id: createId('tpl'),
    name: `${src.name} (cópia)`,
    phaseId,
    isDefault: false,
    exercises: src.exercises.map((e) => ({ ...e, id: createId('we') })),
    createdAt: now,
    updatedAt: now,
  };
  await db.transaction('rw', [db.templates, db.phases], async () => {
    await db.templates.add(copy);
    const phase = await db.phases.get(phaseId);
    if (phase) await db.phases.update(phaseId, { workoutTemplateIds: [...phase.workoutTemplateIds, copy.id], updatedAt: now });
  });
  return copy;
}

/** Exclui uma ficha. Sessões históricas são snapshots e não são afetadas. */
export async function deleteTemplate(id: string): Promise<void> {
  await db.transaction('rw', [db.templates, db.phases, db.schedule, db.overrides], async () => {
    const t = await db.templates.get(id);
    if (!t) return;
    await db.templates.delete(id);
    const phase = await db.phases.get(t.phaseId);
    if (phase) {
      await db.phases.update(phase.id, { workoutTemplateIds: phase.workoutTemplateIds.filter((x) => x !== id) });
    }
    await db.schedule.toCollection().modify((s) => {
      if (s.workoutTemplateId === id) {
        s.workoutTemplateId = s.alternateTemplateId && s.alternateTemplateId !== id ? s.alternateTemplateId : null;
        s.alternateTemplateId = null;
        s.alternatingWeekRule = 'every';
        s.isRestDay = !s.workoutTemplateId;
      } else if (s.alternateTemplateId === id) {
        s.alternateTemplateId = null;
        s.alternatingWeekRule = 'every';
      }
    });
    await db.overrides.toCollection().modify((o) => {
      if (o.workoutTemplateId === id) {
        o.workoutTemplateId = null;
        o.isRestDay = true;
      }
    });
  });
}

export async function addExerciseToTemplate(templateId: string, exercise: Exercise, defaultRestSeconds: number): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(templateId);
    if (!t) throw new Error('Ficha não encontrada.');
    const item = defaultWorkoutItem(exercise, t.exercises.length, defaultRestSeconds);
    await db.templates.put({ ...t, exercises: [...t.exercises, item], updatedAt: Date.now() });
  });
}

/**
 * Progressão manual da fase 1: aumenta as séries até o teto sugerido (ex.: de 1 para 2)
 * em todas as fichas da fase. Nunca é automático.
 */
export async function raiseSetsToSuggested(phaseId: string): Promise<number> {
  let changed = 0;
  await db.transaction('rw', db.templates, async () => {
    const templates = await db.templates.where('phaseId').equals(phaseId).toArray();
    for (const t of templates) {
      let touched = false;
      const exercises = t.exercises.map((e) => {
        if (e.maxSuggestedSets && e.plannedSets < e.maxSuggestedSets) {
          touched = true;
          changed += 1;
          return { ...e, plannedSets: e.plannedSets + 1 };
        }
        return e;
      });
      if (touched) await db.templates.put({ ...t, exercises, updatedAt: Date.now() });
    }
  });
  return changed;
}

/** Divisão atual da Fase 3 (null se os dias foram personalizados). */
export function currentPhase3Split(entries: WeeklySchedule[]): Phase3Split | null {
  const fp = (list: WeeklySchedule[]) =>
    [...list].sort((a, b) => a.weekday - b.weekday).map((e) => scheduleFingerprint(e)).join('|');
  const current = fp(entries.filter((e) => e.phaseId === 'phase-3'));
  for (const split of Object.keys(PHASE3_SCHEDULES) as Phase3Split[]) {
    if (fp(PHASE3_SCHEDULES[split]) === current) return split;
  }
  return null;
}

/** Troca os dias da Fase 3 entre Upper/Lower (4 dias) e Full Body (3 dias). */
export async function setPhase3Split(split: Phase3Split): Promise<void> {
  await db.transaction('rw', db.schedule, async () => {
    await db.schedule.where('phaseId').equals('phase-3').delete();
    await db.schedule.bulkPut(PHASE3_SCHEDULES[split].map((s) => ({ ...s })));
  });
}

/** Itens que a progressão de faixas alteraria (para mostrar a dica apenas quando útil). */
export function repRangeChanges(
  templates: WorkoutTemplate[],
  exercises: Map<string, Pick<Exercise, 'category'>>,
  progression: NonNullable<TrainingPhase['repRangeProgression']>,
): number {
  let n = 0;
  for (const t of templates) {
    for (const e of t.exercises) {
      const target = rangeFor(e, exercises, progression);
      if (target && ((e.targetRepsMax ?? 0) < target[1] || (e.targetRepsMin ?? 0) < target[0])) n++;
    }
  }
  return n;
}

function rangeFor(
  e: WorkoutExercise,
  exercises: Map<string, Pick<Exercise, 'category'>>,
  progression: NonNullable<TrainingPhase['repRangeProgression']>,
): [number, number] | null {
  if (e.measurementType !== 'reps') return null;
  const category = exercises.get(e.exerciseId)?.category;
  if (category === 'composto') return progression.composto;
  if (category === 'isolado') return progression.isolado;
  return null; // core e exercícios por tempo permanecem como estão
}

/**
 * Semanas 3–4 da Fase 1: aplica as faixas sugeridas (ex.: 10–12 nos compostos e 12–15 nos
 * isolados) às fichas da fase. Manual e com confirmação; nunca reduz uma faixa já maior.
 */
export async function applyRepRangeProgression(phaseId: string): Promise<number> {
  let changed = 0;
  await db.transaction('rw', [db.templates, db.phases, db.exercises], async () => {
    const phase = await db.phases.get(phaseId);
    const progression = phase?.repRangeProgression;
    if (!progression) return;
    const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const templates = await db.templates.where('phaseId').equals(phaseId).toArray();
    for (const t of templates) {
      let touched = false;
      const items = t.exercises.map((e) => {
        const target = rangeFor(e, exercises, progression);
        if (!target) return e;
        const min = Math.max(e.targetRepsMin ?? 0, target[0]);
        const max = Math.max(e.targetRepsMax ?? 0, target[1]);
        if (min === e.targetRepsMin && max === e.targetRepsMax) return e;
        touched = true;
        changed += 1;
        return { ...e, targetRepsMin: Math.min(min, max), targetRepsMax: max };
      });
      if (touched) await db.templates.put({ ...t, exercises: items, updatedAt: Date.now() });
    }
  });
  return changed;
}

// ---------------------------------------------------------------------------
// Fases
// ---------------------------------------------------------------------------

/** Ativa uma fase (avançar, voltar ou trocar) — sempre por ação explícita do usuário (RN13). */
export async function activatePhase(phaseId: string, startDate: LocalDate = toLocalDate()): Promise<void> {
  await db.transaction('rw', [db.settings, db.phases], async () => {
    if (!(await db.phases.get(phaseId))) throw new Error('Fase não encontrada.');
    await db.settings.update('user', {
      activePhaseId: phaseId,
      phaseStartedAt: startDate,
      phaseReviewDismissedAt: null,
      updatedAt: Date.now(),
    });
  });
}

export async function restartPhase(phaseId: string, startDate: LocalDate = toLocalDate()): Promise<void> {
  await activatePhase(phaseId, startDate);
}

export async function savePhase(p: TrainingPhase): Promise<void> {
  if (!p.name.trim()) throw new Error('Informe o nome da fase.');
  if (!Number.isInteger(p.suggestedDurationWeeks) || p.suggestedDurationWeeks < 1 || p.suggestedDurationWeeks > 104) {
    throw new Error('A duração deve estar entre 1 e 104 semanas.');
  }
  await db.phases.put({ ...p, name: p.name.trim(), updatedAt: Date.now() });
}

function emptyWeek(phaseId: string): WeeklySchedule[] {
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({
    id: `${phaseId}--d${weekday}`,
    phaseId,
    weekday,
    workoutTemplateId: null,
    alternateTemplateId: null,
    alternatingWeekRule: 'every' as const,
    isRestDay: true,
  }));
}

export async function createPhase(name: string): Promise<TrainingPhase> {
  const now = Date.now();
  const maxOrder = (await db.phases.toArray()).reduce((m, p) => Math.max(m, p.order), 0);
  const phase: TrainingPhase = {
    id: createId('phase'),
    name: name.trim() || 'Nova fase',
    order: maxOrder + 1,
    description: '',
    objective: '',
    suggestedDurationWeeks: 4,
    effortGuidelines: 'RIR aproximado de 2 a 3.',
    progressionGuidelines: '',
    workoutTemplateIds: [],
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.transaction('rw', [db.phases, db.schedule], async () => {
    await db.phases.add(phase);
    await db.schedule.bulkAdd(emptyWeek(phase.id));
  });
  return phase;
}

/** Duplica a fase com cópias independentes das fichas e do cronograma. */
export async function duplicatePhase(id: string): Promise<TrainingPhase> {
  return db.transaction('rw', [db.phases, db.templates, db.schedule], async () => {
    const src = await db.phases.get(id);
    if (!src) throw new Error('Fase não encontrada.');
    const now = Date.now();
    const maxOrder = (await db.phases.toArray()).reduce((m, p) => Math.max(m, p.order), 0);
    const newPhaseId = createId('phase');
    const templates = await db.templates.where('phaseId').equals(id).toArray();
    const idMap = new Map<string, string>();
    const copies = templates.map((t) => {
      const nid = createId('tpl');
      idMap.set(t.id, nid);
      return {
        ...structuredClone(t),
        id: nid,
        phaseId: newPhaseId,
        isDefault: false,
        exercises: t.exercises.map((e) => ({ ...e, id: createId('we') })),
        createdAt: now,
        updatedAt: now,
      };
    });
    const phase: TrainingPhase = {
      ...structuredClone(src),
      id: newPhaseId,
      name: `${src.name} (cópia)`,
      order: maxOrder + 1,
      workoutTemplateIds: src.workoutTemplateIds.map((t) => idMap.get(t)).filter((x): x is string => !!x),
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };
    const schedule = (await db.schedule.where('phaseId').equals(id).toArray()).map((s) => ({
      ...s,
      id: `${newPhaseId}--d${s.weekday}`,
      phaseId: newPhaseId,
      workoutTemplateId: s.workoutTemplateId ? (idMap.get(s.workoutTemplateId) ?? null) : null,
      alternateTemplateId: s.alternateTemplateId ? (idMap.get(s.alternateTemplateId) ?? null) : null,
    }));
    await db.phases.add(phase);
    await db.templates.bulkAdd(copies);
    await db.schedule.bulkAdd(schedule.length ? schedule : emptyWeek(newPhaseId));
    return phase;
  });
}

export async function deletePhase(id: string): Promise<void> {
  await db.transaction('rw', [db.phases, db.templates, db.schedule, db.settings], async () => {
    const settings = await db.settings.get('user');
    if (settings?.activePhaseId === id) throw new Error('Não é possível excluir a fase ativa. Ative outra fase antes.');
    await db.templates.where('phaseId').equals(id).delete();
    await db.schedule.where('phaseId').equals(id).delete();
    await db.phases.delete(id);
  });
}

/**
 * Restaura as fases, fichas e cronograma padrão (programa V1.1, IDs originais). Não toca em
 * históricos, vídeos, fichas criadas pelo usuário ou fases criadas pelo usuário.
 * Com keepCopies, fichas padrão personalizadas são guardadas como cópias "(anterior)".
 * Opcionalmente restaura os textos dos exercícios padrão mantendo os vídeos associados.
 */
export async function restoreDefaultProgram(opts: { includeExercises: boolean; keepCopies?: boolean }): Promise<{ copies: number }> {
  const now = Date.now();
  return db.transaction('rw', [db.phases, db.templates, db.schedule, db.exercises, db.overrides, db.meta], async () => {
    const seedTemplates = buildSeedTemplates(now);
    const seedPhases = buildSeedPhases(now);
    const seedIds = new Set([...seedTemplates.map((t) => t.id), ...Object.keys(V1_TEMPLATE_FP)]);
    const fpById = new Map(seedTemplates.map((t) => [t.id, templateFingerprint(t)]));

    // Cópias das fichas padrão personalizadas.
    const copiesByPhase = new Map<string, string[]>();
    let copies = 0;
    if (opts.keepCopies) {
      for (const id of seedIds) {
        const t = await db.templates.get(id);
        if (!t) continue;
        const fp = templateFingerprint(t);
        if (fp === fpById.get(id) || fp === V1_TEMPLATE_FP[id]) continue;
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

    for (const p of seedPhases) {
      const existing = await db.phases.get(p.id);
      const userTemplates: string[] = [];
      for (const id of existing?.workoutTemplateIds ?? []) {
        if (!seedIds.has(id) && (await db.templates.get(id))) userTemplates.push(id);
      }
      p.workoutTemplateIds = [...p.workoutTemplateIds, ...userTemplates, ...(copiesByPhase.get(p.id) ?? [])];
      if (existing) p.createdAt = existing.createdAt;
      await db.schedule.where('phaseId').equals(p.id).delete();
    }
    await db.templates.bulkDelete([...seedIds]);
    await db.templates.bulkPut(seedTemplates);
    await db.phases.bulkPut(seedPhases);
    await db.schedule.bulkPut(SEED_SCHEDULE.map((s) => ({ ...s })));
    await db.overrides.clear();

    for (const e of SEED_EXERCISES) {
      const existing = await db.exercises.get(e.id);
      if (opts.includeExercises || !existing) {
        await db.exercises.put({
          ...existing,
          ...structuredClone(e),
          mediaId: existing?.mediaId ?? null,
          archived: false,
          isDefault: true,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
      } else if (existing.archived) {
        // Garante que exercícios usados pelas fichas padrão estejam ativos.
        await db.exercises.update(e.id, { archived: false, updatedAt: now });
      }
    }
    for (const id of UNAVAILABLE_EXERCISE_IDS) {
      const ex = await db.exercises.get(id);
      if (ex?.isDefault && !ex.unavailable) await db.exercises.update(id, { unavailable: true, updatedAt: now });
    }
    await db.meta.put({ key: 'programVersion', value: PROGRAM_VERSION });
    await db.meta.delete('pendingProgramUpdate');
    return { copies };
  });
}
