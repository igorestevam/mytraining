import { describe, expect, it } from 'vitest';
import {
  computeMuscleDistribution,
  computeOverview,
  computeWeeklyFrequency,
  isWeekComplete,
} from '@/services/statisticsService';
import type { WorkoutSession } from '@/types';

function session(date: string, status: WorkoutSession['status'], pct = 100, durationMs = 3_600_000): WorkoutSession {
  return {
    id: `${date}-${status}-${Math.random()}`,
    workoutTemplateId: 'p1-a',
    phaseId: 'phase-1',
    phaseNameSnapshot: null,
    workoutNameSnapshot: 'Full Body A',
    workoutDate: date,
    manual: false,
    exerciseSnapshots: [
      {
        id: 'x',
        exerciseId: 'leg-press-45',
        templateExerciseId: null,
        exerciseNameSnapshot: 'Leg press',
        muscleSnapshot: 'quadriceps',
        categorySnapshot: 'composto',
        order: 0,
        plannedSets: 2,
        measurementType: 'reps',
        restSeconds: 120,
        targetRIR: 3,
        skipped: false,
        status: 'completed',
        notes: '',
        sets: [
          { id: 'a', order: 0, targetRepsMin: 8, targetRepsMax: 12, targetDurationMinSeconds: null, targetDurationSeconds: null, actualReps: null, actualDurationSeconds: null, status: 'done', completedAt: 1 },
          { id: 'b', order: 1, targetRepsMin: 8, targetRepsMax: 12, targetDurationMinSeconds: null, targetDurationSeconds: null, actualReps: null, actualDurationSeconds: null, status: 'skipped', completedAt: null },
        ],
      },
    ],
    warmupNotesSnapshot: '',
    warmupStatus: 'done',
    currentExerciseIndex: 0,
    status,
    startedAt: 0,
    accumulatedActiveMs: durationMs,
    activeSegmentStartedAt: null,
    pausedAt: null,
    finishedAt: durationMs,
    durationMs,
    perceivedDifficulty: null,
    notes: '',
    restTimer: null,
    summary: { plannedSets: 2, completedSets: 1, skippedSets: 1, exercisesCompleted: 1, exercisesSkipped: 0, exercisesTotal: 1, completionPercent: pct },
    updatedAt: 0,
  };
}

describe('estatísticas', () => {
  const today = '2026-12-16'; // quarta
  const list = [
    session('2026-12-14', 'completed', 100, 3_000_000),
    session('2026-12-16', 'completed', 50, 2_000_000),
    session('2026-12-16', 'active'),
    session('2026-12-02', 'completed'),
    session('2026-11-20', 'completed'),
  ];

  it('ignora sessões não concluídas (RN06)', () => {
    const o = computeOverview(list, today);
    expect(o.total).toBe(4);
    expect(o.weekCount).toBe(2);
    expect(o.monthCount).toBe(3);
    expect(o.totalSets).toBe(4);
    expect(o.averageCompletion).toBe(Math.round((100 + 50 + 100 + 100) / 4));
  });

  it('semana com 3 programados e 3 realizados é completa, mesmo com 4 dias de descanso', () => {
    expect(isWeekComplete(3, 3)).toBe(true);
    expect(isWeekComplete(2, 3)).toBe(false);
    expect(isWeekComplete(0, 0)).toBe(false);
    const f = computeWeeklyFrequency(
      [session('2026-12-14', 'completed'), session('2026-12-16', 'completed'), session('2026-12-18', 'completed')],
      today,
      2,
      () => 3,
    );
    expect(f[1]).toMatchObject({ weekStart: '2026-12-14', completed: 3, planned: 3, complete: true });
    expect(f[0]!.complete).toBe(false);
  });

  it('conta apenas séries diretas realizadas por grupo muscular', () => {
    const dist = computeMuscleDistribution(list, '2026-12-14', '2026-12-20');
    expect(dist).toEqual([{ muscle: 'quadriceps', sets: 2 }]);
  });
});
