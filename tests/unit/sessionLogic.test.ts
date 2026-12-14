import { describe, expect, it } from 'vitest';
import {
  addSet,
  buildSession,
  completeNextSet,
  completeSet,
  completedSetsRemovedBy,
  computeSummary,
  moveExercise,
  removeSet,
  skipExercise,
  skipSet,
  substituteExercise,
  undoLastSet,
  updateExerciseParams,
} from '@/services/workoutService/sessionLogic';
import type { Exercise, WorkoutTemplate } from '@/types';
import { SEED_EXERCISES } from '@/db/seed/exercises';
import { SEED_TEMPLATES } from '@/db/seed/program';

const T0 = 1_700_000_000_000;
const exMap = new Map<string, Exercise>(
  SEED_EXERCISES.map((e) => [e.id, { ...e, mediaId: null, archived: false, isDefault: true, createdAt: 0, updatedAt: 0 }]),
);
const tpl = (id: string): WorkoutTemplate => ({ ...structuredClone(SEED_TEMPLATES.find((t) => t.id === id)!), isDefault: true, createdAt: 0, updatedAt: 0 });
const settings = { automaticRestTimer: true, defaultRestSeconds: 120 };

function newSession(id = 'p2-a') {
  return buildSession({ template: tpl(id), exercises: exMap, phase: null, now: T0, id: 'session_test' });
}

describe('sessão de treino', () => {
  it('cria snapshot com séries pendentes', () => {
    const s = newSession();
    expect(s.status).toBe('active');
    expect(s.exerciseSnapshots).toHaveLength(8);
    expect(s.exerciseSnapshots[0]!.exerciseNameSnapshot).toBe('Leg press 45°');
    expect(s.exerciseSnapshots[0]!.sets).toHaveLength(3);
    expect(computeSummary(s).completionPercent).toBe(0);
    // Prancha é por duração
    const plank = s.exerciseSnapshots.find((e) => e.exerciseId === 'prancha')!;
    expect(plank.measurementType).toBe('duration');
    expect(plank.sets[0]!.targetDurationSeconds).toBe(40);
  });

  it('concluir série atualiza progresso, inicia descanso e pode ser desfeito', () => {
    let s = newSession();
    const ex = s.exerciseSnapshots[0]!;
    s = completeSet(s, 0, ex.sets[0]!.id, T0 + 1000, settings);
    expect(s.exerciseSnapshots[0]!.sets[0]!.status).toBe('done');
    expect(s.exerciseSnapshots[0]!.status).toBe('in_progress');
    expect(s.restTimer?.status).toBe('running');
    expect(s.restTimer?.durationMs).toBe(150_000);
    expect(computeSummary(s).completedSets).toBe(1);
    s = undoLastSet(s, T0 + 2000);
    expect(s.exerciseSnapshots[0]!.sets[0]!.status).toBe('pending');
    expect(s.restTimer).toBeNull();
  });

  it('marca exercício como concluído e avança automaticamente', () => {
    let s = newSession();
    for (let i = 0; i < 3; i++) s = completeNextSet(s, T0 + i, settings);
    expect(s.exerciseSnapshots[0]!.status).toBe('completed');
    expect(s.currentExerciseIndex).toBe(1);
  });

  it('não inicia descanso após a última série do treino e nunca passa de 100%', () => {
    let s = newSession('p1-a');
    const total = computeSummary(s).plannedSets;
    for (let i = 0; i < total + 5; i++) s = completeNextSet(s, T0 + i * 1000, settings);
    const sum = computeSummary(s);
    expect(sum.completedSets).toBe(total);
    expect(sum.completionPercent).toBe(100);
    // Depois da última série o descanso não foi reiniciado para ela.
    const last = s.exerciseSnapshots[s.exerciseSnapshots.length - 1]!;
    expect(s.restTimer?.setId).not.toBe(last.sets[last.sets.length - 1]!.id);
  });

  it('séries puladas não contam como realizadas', () => {
    let s = newSession();
    s = skipSet(s, 0, s.exerciseSnapshots[0]!.sets[0]!.id, T0);
    const sum = computeSummary(s);
    expect(sum.completedSets).toBe(0);
    expect(sum.skippedSets).toBe(1);
    s = skipExercise(s, 1, T0);
    expect(s.exerciseSnapshots[1]!.status).toBe('skipped');
    expect(computeSummary(s).exercisesSkipped).toBe(1);
    expect(computeSummary(s).exercisesCompleted).toBe(0);
  });

  it('diferencia concluído de parcial e de pulado', () => {
    let s = newSession();
    s = completeNextSet(s, T0, settings);
    s = skipExercise(s, 0, T0);
    expect(s.exerciseSnapshots[0]!.status).toBe('partial');
  });

  it('adiciona/remove séries e recalcula o progresso', () => {
    let s = newSession('p1-a');
    s = completeNextSet(s, T0, settings);
    expect(computeSummary(s).completionPercent).toBe(Math.round((1 / 7) * 100));
    s = addSet(s, 0, T0);
    expect(s.exerciseSnapshots[0]!.sets).toHaveLength(2);
    expect(computeSummary(s).plannedSets).toBe(8);
    const pendingId = s.exerciseSnapshots[0]!.sets[1]!.id;
    s = removeSet(s, 0, pendingId, T0);
    expect(computeSummary(s).plannedSets).toBe(7);
  });

  it('reduzir séries remove primeiro as pendentes e avisa sobre concluídas', () => {
    let s = newSession();
    s = completeNextSet(s, T0, settings);
    s = completeNextSet(s, T0 + 1, settings);
    const ex = s.exerciseSnapshots[0]!;
    expect(completedSetsRemovedBy(ex, 2)).toBe(0);
    expect(completedSetsRemovedBy(ex, 1)).toBe(1);
    s = updateExerciseParams(s, 0, { plannedSets: 2, targetRepsMin: 6, targetRepsMax: 10, restSeconds: 180 }, T0);
    const after = s.exerciseSnapshots[0]!;
    expect(after.sets).toHaveLength(2);
    expect(after.sets.every((x) => x.status === 'done')).toBe(true);
    expect(after.status).toBe('completed');
    expect(after.restSeconds).toBe(180);
    s = updateExerciseParams(s, 0, { plannedSets: 4 }, T0);
    expect(s.exerciseSnapshots[0]!.sets).toHaveLength(4);
    expect(s.exerciseSnapshots[0]!.status).toBe('in_progress');
  });

  it('substitui exercício preservando séries já concluídas no original', () => {
    let s = newSession();
    const hack = exMap.get('agachamento-hack')!;
    const clean = substituteExercise(s, 0, hack, T0);
    expect(clean.exerciseSnapshots[0]!.exerciseNameSnapshot).toBe('Agachamento hack');
    s = completeNextSet(s, T0, settings);
    s = substituteExercise(s, 0, hack, T0);
    expect(s.exerciseSnapshots).toHaveLength(9);
    expect(s.exerciseSnapshots[0]!.exerciseId).toBe('leg-press-45');
    expect(s.exerciseSnapshots[0]!.sets).toHaveLength(1);
    expect(s.exerciseSnapshots[1]!.exerciseId).toBe('agachamento-hack');
    expect(s.exerciseSnapshots[1]!.sets).toHaveLength(2);
    expect(computeSummary(s).plannedSets).toBe(computeSummary(newSession()).plannedSets);
  });

  it('reorganiza exercícios mantendo o exercício atual', () => {
    let s = newSession();
    const currentId = s.exerciseSnapshots[0]!.id;
    s = moveExercise(s, 0, 3, T0);
    expect(s.exerciseSnapshots[3]!.id).toBe(currentId);
    expect(s.currentExerciseIndex).toBe(3);
    expect(s.exerciseSnapshots.map((e) => e.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('descanso automático pode ser desativado', () => {
    let s = newSession();
    s = completeNextSet(s, T0, { automaticRestTimer: false, defaultRestSeconds: 120 });
    expect(s.restTimer).toBeNull();
  });
});
