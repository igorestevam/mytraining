import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  computeDayState,
  countPlannedWorkouts,
  loadPlanContext,
  moveWorkout,
  resolveDayPlan,
  resolveWeekPlan,
  setDayWorkout,
  swapDays,
} from '@/services/scheduleService';
import { addDays, mondayOf, phaseWeekNumber, toLocalDate, weekdayOf } from '@/utils/date';
import type { WorkoutSession } from '@/types';
import { freshDb } from './helpers';

beforeEach(freshDb);

const START = '2026-12-07'; // segunda-feira

describe('datas locais', () => {
  it('semana começa na segunda-feira (RN18)', () => {
    expect(weekdayOf('2026-12-14')).toBe(0); // segunda
    expect(weekdayOf('2026-12-20')).toBe(6); // domingo
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(toLocalDate(new Date(2026, 0, 1, 23, 59))).toBe('2026-01-01');
    expect(phaseWeekNumber(START, '2026-12-13')).toBe(1);
    expect(phaseWeekNumber(START, '2026-12-14')).toBe(2);
    expect(phaseWeekNumber('2026-12-09', '2026-12-14')).toBe(2); // começou na quarta
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('cronograma', () => {
  it('alterna ABA / BAB entre semanas na fase 1', async () => {
    const ctx = await loadPlanContext('phase-1', START);
    const w1 = resolveWeekPlan(START, ctx).map((d) => d.templateId);
    expect(w1).toEqual(['p1-a', null, 'p1-b', null, 'p1-a', null, null]);
    const w2 = resolveWeekPlan(addDays(START, 7), ctx).map((d) => d.templateId);
    expect(w2).toEqual(['p1-b', null, 'p1-a', null, 'p1-b', null, null]);
    expect(countPlannedWorkouts(resolveWeekPlan(START, ctx))).toBe(3);
  });

  it('fase 3 é Upper/Lower em 4 dias', async () => {
    const ctx = await loadPlanContext('phase-3', START);
    const w = resolveWeekPlan(START, ctx).map((d) => d.templateId);
    expect(w).toEqual(['p3-upper-a', 'p3-lower-a', null, 'p3-upper-b', 'p3-lower-b', null, null]);
  });

  it('mover só nesta semana usa ajustes pontuais e não altera a programação', async () => {
    let ctx = await loadPlanContext('phase-1', START);
    await moveWorkout(START, addDays(START, 1), 'week', 'phase-1', ctx);
    ctx = await loadPlanContext('phase-1', START);
    expect(resolveDayPlan(START, ctx).isRestDay).toBe(true);
    expect(resolveDayPlan(addDays(START, 1), ctx).templateId).toBe('p1-a');
    // Semana seguinte inalterada.
    expect(resolveDayPlan(addDays(START, 7), ctx).templateId).toBe('p1-b');
  });

  it('trocar dois dias permanentemente mantém a alternância', async () => {
    let ctx = await loadPlanContext('phase-1', START);
    await swapDays(START, addDays(START, 1), 'permanent', 'phase-1', ctx);
    ctx = await loadPlanContext('phase-1', START);
    expect(resolveDayPlan(addDays(START, 1), ctx).templateId).toBe('p1-a');
    expect(resolveDayPlan(addDays(START, 8), ctx).templateId).toBe('p1-b');
    expect(resolveDayPlan(START, ctx).isRestDay).toBe(true);
  });

  it('adiciona e remove treinos', async () => {
    await setDayWorkout(addDays(START, 5), 'p1-a', 'permanent', 'phase-1');
    await setDayWorkout(START, null, 'week', 'phase-1');
    const ctx = await loadPlanContext('phase-1', START);
    expect(resolveDayPlan(addDays(START, 5), ctx).templateId).toBe('p1-a');
    expect(resolveDayPlan(addDays(START, 12), ctx).templateId).toBe('p1-a');
    expect(resolveDayPlan(START, ctx).isRestDay).toBe(true);
    expect(await db.overrides.count()).toBe(1);
  });

  it('estados do dia: descanso não é falha (RN12)', async () => {
    const ctx = await loadPlanContext('phase-1', START);
    const today = addDays(START, 2);
    const mon = resolveDayPlan(START, ctx);
    const tue = resolveDayPlan(addDays(START, 1), ctx);
    const wed = resolveDayPlan(today, ctx);
    const fri = resolveDayPlan(addDays(START, 4), ctx);
    expect(computeDayState(mon, [], today)).toBe('missed');
    expect(computeDayState(tue, [], today)).toBe('rest');
    expect(computeDayState(wed, [], today)).toBe('planned');
    expect(computeDayState(fri, [], today)).toBe('planned');
    const s = (status: WorkoutSession['status'], pct: number) =>
      ({ status, summary: { completionPercent: pct } }) as unknown as WorkoutSession;
    expect(computeDayState(wed, [s('active', 0)], today)).toBe('in_progress');
    expect(computeDayState(mon, [s('completed', 100)], today)).toBe('completed');
    expect(computeDayState(mon, [s('completed', 60)], today)).toBe('partial');
    expect(computeDayState(tue, [s('completed', 100)], today)).toBe('completed');
  });
});
