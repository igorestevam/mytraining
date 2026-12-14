import { db } from '@/db';
import type { Exercise } from '@/types';
import { createId } from '@/utils/id';
import { CATEGORY_DEFAULTS } from '@/constants';
import type { WorkoutExercise } from '@/types';

export type ExerciseDraft = Omit<Exercise, 'id' | 'createdAt' | 'updatedAt' | 'mediaId' | 'archived' | 'isDefault'>;

export function validateExerciseDraft(d: ExerciseDraft): string | null {
  if (!d.name.trim()) return 'Informe o nome do exercício.';
  if (d.name.trim().length > 120) return 'O nome deve ter no máximo 120 caracteres.';
  if (!d.primaryMuscle) return 'Selecione o grupo muscular principal.';
  return null;
}

export async function createExercise(d: ExerciseDraft): Promise<Exercise> {
  const err = validateExerciseDraft(d);
  if (err) throw new Error(err);
  const now = Date.now();
  const ex: Exercise = {
    ...d,
    name: d.name.trim(),
    secondaryMuscles: d.secondaryMuscles.filter((m) => m !== d.primaryMuscle),
    id: createId('ex'),
    mediaId: null,
    archived: false,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.exercises.add(ex);
  return ex;
}

export async function updateExercise(id: string, d: ExerciseDraft): Promise<void> {
  const err = validateExerciseDraft(d);
  if (err) throw new Error(err);
  await db.exercises.update(id, {
    ...d,
    name: d.name.trim(),
    secondaryMuscles: d.secondaryMuscles.filter((m) => m !== d.primaryMuscle),
    alternatives: d.alternatives.filter((a) => a !== id),
    updatedAt: Date.now(),
  });
}

export async function setExerciseArchived(id: string, archived: boolean): Promise<void> {
  await db.exercises.update(id, { archived, updatedAt: Date.now() });
}

export interface ExerciseUsage {
  templates: Array<{ id: string; name: string; phaseId: string }>;
  sessions: number;
}

export async function getExerciseUsage(id: string): Promise<ExerciseUsage> {
  const templates = (await db.templates.toArray())
    .filter((t) => t.exercises.some((e) => e.exerciseId === id))
    .map((t) => ({ id: t.id, name: t.name, phaseId: t.phaseId }));
  let sessions = 0;
  await db.sessions.each((s) => {
    if (s.exerciseSnapshots.some((e) => e.exerciseId === id)) sessions += 1;
  });
  return { templates, sessions };
}

/**
 * Exclusão definitiva só é permitida sem referências em fichas ou históricos.
 * Com referências, o exercício deve ser arquivado (RN30) para não corromper o histórico.
 */
export async function deleteExercise(id: string): Promise<void> {
  await db.transaction('rw', [db.exercises, db.templates, db.sessions, db.media, db.mediaBlobs, db.meta], async () => {
    const usage = await getExerciseUsage(id);
    if (usage.templates.length || usage.sessions) {
      throw new Error('Este exercício está em fichas ou no histórico. Arquive-o em vez de excluir.');
    }
    const ex = await db.exercises.get(id);
    if (!ex) return;
    if (ex.mediaId) {
      await db.media.delete(ex.mediaId);
      await db.mediaBlobs.delete(ex.mediaId);
    }
    if (ex.isDefault) {
      const m = await db.meta.get('deletedSeedIds');
      const list = Array.isArray(m?.value) ? (m.value as string[]) : [];
      await db.meta.put({ key: 'deletedSeedIds', value: [...new Set([...list, id])] });
    }
    // Remove referências como substituto em outros exercícios.
    await db.exercises.toCollection().modify((e) => {
      if (e.alternatives.includes(id)) e.alternatives = e.alternatives.filter((a) => a !== id);
    });
    await db.exercises.delete(id);
  });
}

/** Item de ficha com valores padrão por categoria. */
export function defaultWorkoutItem(exercise: Exercise, order: number, defaultRestSeconds: number): WorkoutExercise {
  const d = CATEGORY_DEFAULTS[exercise.category];
  const isPlank = exercise.category === 'core' && /prancha|isom/i.test(exercise.name);
  return {
    id: createId('we'),
    exerciseId: exercise.id,
    order,
    plannedSets: 2,
    maxSuggestedSets: null,
    measurementType: isPlank ? 'duration' : 'reps',
    targetRepsMin: isPlank ? null : d.repsMin,
    targetRepsMax: isPlank ? null : d.repsMax,
    targetDurationMinSeconds: isPlank ? 20 : null,
    targetDurationSeconds: isPlank ? 40 : null,
    restSeconds: d.restSeconds || defaultRestSeconds,
    targetRIR: 2,
    notes: '',
  };
}
