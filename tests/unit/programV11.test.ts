import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { PROGRAM_START_DATE } from '@/constants';
import { EQUIPMENT_LABELS } from '@/constants';
import { SEED_EXERCISES, UNAVAILABLE_EXERCISE_IDS } from '@/db/seed/exercises';
import { PHASE3_SCHEDULES, SEED_PHASES, SEED_TEMPLATES } from '@/db/seed/program';
import { computeDayState, loadPlanContext, resolveDayPlan, resolveWeekPlan } from '@/services/scheduleService';
import { activatePhase, applyRepRangeProgression, currentPhase3Split, setPhase3Split } from '@/services/programService';
import { DuplicateWorkoutError, registerRetroactiveWorkout } from '@/services/retroactiveService';
import { computeOverview } from '@/services/statisticsService';
import { finishSession, startSession } from '@/services/workoutService';
import { addDays } from '@/utils/date';
import { estimatePhaseTimeline } from '@/utils/phaseTimeline';
import { formatTarget } from '@/utils/targets';
import { freshDb } from './helpers';

beforeEach(freshDb);

const MON = '2026-12-14';
const NOON_MON = new Date(2026, 11, 14, 20, 0).getTime();

const tpl = (id: string) => SEED_TEMPLATES.find((t) => t.id === id)!;
const rows = (id: string) => tpl(id).exercises.map((e) => [e.exerciseId, e.plannedSets, e.targetRepsMin ?? e.targetDurationMinSeconds, e.targetRepsMax ?? e.targetDurationSeconds, e.restSeconds]);

describe('fichas V1.1 (equipamentos da academia)', () => {
  it('Full Body A da Fase 1', () => {
    expect(rows('p1-a')).toEqual([
      ['leg-press-horizontal', 2, 10, 10, 120],
      ['supino-reto-maquina', 2, 10, 10, 120],
      ['puxada-frontal', 2, 10, 10, 120],
      ['flexao-joelho-caneleira', 2, 10, 10, 90],
      ['elevacao-lateral', 2, 12, 12, 90],
      ['panturrilha-leg-press', 2, 12, 15, 90],
      ['prancha', 2, 20, 20, 60],
    ]);
    expect(tpl('p1-a').warmupNotes).toMatch(/Esteira: 5 a 8 minutos/);
    expect(tpl('p1-a').exercises.filter((e) => e.measurementType === 'reps').every((e) => e.targetRIR === 3)).toBe(true);
  });

  it('Full Body B da Fase 1', () => {
    expect(rows('p1-b')).toEqual([
      ['agachamento-goblet', 2, 10, 10, 120],
      ['supino-halteres', 2, 10, 10, 120],
      ['remada-unilateral-halter', 2, 10, 10, 120],
      ['elevacao-pelvica', 2, 12, 12, 90],
      ['flexao-joelho-caneleira', 2, 10, 10, 90],
      ['rosca-direta-halteres', 2, 12, 12, 90],
      ['triceps-corda', 2, 12, 12, 90],
      ['abdominal-tradicional', 2, 12, 12, 60],
    ]);
    expect(tpl('p1-b').warmupNotes).toMatch(/Bicicleta/);
  });

  it('Fase 2 e Fase 3 seguem a especificação', () => {
    expect(rows('p2-a').map((r) => r[0])).toEqual([
      'leg-press-horizontal', 'supino-reto-maquina', 'puxada-frontal', 'flexao-joelho-caneleira',
      'elevacao-lateral', 'triceps-corda', 'panturrilha-leg-press', 'prancha',
    ]);
    expect(rows('p2-b').map((r) => r[0])).toEqual([
      'agachamento-goblet', 'supino-halteres', 'remada-unilateral-halter', 'elevacao-pelvica',
      'flexao-joelho-caneleira', 'rosca-direta-halteres', 'panturrilha-leg-press', 'abdominal-tradicional',
    ]);
    expect(rows('p3-upper-a').map((r) => r[0])).toEqual([
      'supino-reto-maquina', 'remada-unilateral-halter', 'puxada-frontal', 'desenvolvimento-halteres',
      'elevacao-lateral', 'rosca-barra-w', 'triceps-corda',
    ]);
    expect(rows('p3-lower-a')[0]).toEqual(['leg-press-horizontal', 3, 8, 12, 150]);
    expect(rows('p3-upper-b').map((r) => r[0])).toContain('crucifixo-maquina');
    expect(rows('p3-lower-b').map((r) => r[0])).toEqual([
      'agachamento-goblet', 'leg-press-horizontal', 'flexao-joelho-caneleira', 'elevacao-pelvica', 'panturrilha-leg-press', 'abdominal-tradicional',
    ]);
    expect(SEED_PHASES.map((p) => p.suggestedDurationWeeks)).toEqual([4, 4, 4]);
  });

  it('não usa equipamentos ausentes nem duplica exercícios', () => {
    const used = new Set(SEED_TEMPLATES.flatMap((t) => t.exercises.map((e) => e.exerciseId)));
    for (const id of UNAVAILABLE_EXERCISE_IDS) expect(used.has(id)).toBe(false);
    const ids = SEED_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = SEED_EXERCISES.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const e of SEED_EXERCISES) {
      expect(e.instructions.length, e.id).toBeGreaterThan(0);
      expect(e.commonMistakes.length, e.id).toBeGreaterThan(0);
      for (const q of e.equipment) expect(EQUIPMENT_LABELS[q]).toBeTruthy();
    }
  });

  it('exercícios unilaterais exibem "por braço/perna"', () => {
    const row = SEED_EXERCISES.find((e) => e.id === 'remada-unilateral-halter')!;
    expect(row.laterality).toBe('unilateral');
    expect(formatTarget(tpl('p1-b').exercises[2]!, 'reps', row.sideUnit ?? null)).toBe('10 repetições por braço');
    expect(SEED_EXERCISES.find((e) => e.id === 'flexao-joelho-caneleira')!.sideUnit).toBe('perna');
  });
});

describe('programa a partir de 14/12/2026', () => {
  beforeEach(() => activatePhase('phase-1', PROGRAM_START_DATE));

  it('ABA na semana 1 e BAB na semana 2; terça é recuperação', async () => {
    const ctx = await loadPlanContext('phase-1', PROGRAM_START_DATE);
    expect(resolveWeekPlan(MON, ctx).map((d) => d.templateId)).toEqual(['p1-a', null, 'p1-b', null, 'p1-a', null, null]);
    expect(resolveWeekPlan(addDays(MON, 7), ctx).map((d) => d.templateId)).toEqual(['p1-b', null, 'p1-a', null, 'p1-b', null, null]);
    expect(resolveDayPlan('2026-12-15', ctx).isRestDay).toBe(true);
    expect(resolveDayPlan('2026-12-16', ctx).templateId).toBe('p1-b');
  });

  it('registro retroativo do primeiro treino: segunda concluída, sem duplicar, duração desconhecida', async () => {
    const plannedSets = tpl('p1-a').exercises;
    const done = Object.fromEntries(plannedSets.map((e) => [e.id, 1]));
    const s = await registerRetroactiveWorkout(
      { date: MON, templateId: 'p1-a', doneSets: done, durationMinutes: null, notes: '', perceivedDifficulty: null },
      NOON_MON,
    );
    expect(s.retroactive).toBe(true);
    expect(s.workoutDate).toBe(MON);
    expect(s.phaseWeek).toBe(1);
    expect(s.durationMs).toBeNull();
    expect(s.perceivedDifficulty).toBeNull();
    expect(s.exerciseSnapshots.every((e) => e.sets.every((x) => x.actualReps === null))).toBe(true);
    // Semana 1: só a 1ª série obrigatória → 100% (a 2ª opcional não feita não é falha).
    expect(s.summary?.completionPercent).toBe(100);
    expect(s.summary?.completedSets).toBe(7);

    await expect(
      registerRetroactiveWorkout({ date: MON, templateId: 'p1-a', doneSets: done, durationMinutes: 40, notes: '', perceivedDifficulty: null }, NOON_MON),
    ).rejects.toBeInstanceOf(DuplicateWorkoutError);
    expect(await db.sessions.count()).toBe(1);

    const ctx = await loadPlanContext('phase-1', PROGRAM_START_DATE);
    const sessions = await db.sessions.toArray();
    expect(computeDayState(resolveDayPlan(MON, ctx), sessions, MON, PROGRAM_START_DATE)).toBe('completed');
    // Próximo treino: Full Body B na quarta 16/12.
    let next: string | null = null;
    for (let i = 1; i < 7 && !next; i++) next = resolveDayPlan(addDays(MON, i), ctx).templateId ? addDays(MON, i) : null;
    expect(next).toBe('2026-12-16');
    expect(resolveDayPlan(next!, ctx).templateId).toBe('p1-b');
  });

  it('registro parcial e duração informada', async () => {
    const items = tpl('p1-a').exercises;
    const s = await registerRetroactiveWorkout(
      { date: MON, templateId: 'p1-a', doneSets: { [items[0]!.id]: 2, [items[1]!.id]: 1 }, durationMinutes: 35, notes: 'ok', perceivedDifficulty: 'adequado' },
      NOON_MON,
    );
    expect(s.durationMs).toBe(35 * 60_000);
    expect(s.summary?.completedSets).toBe(3);
    expect(s.summary?.completionPercent).toBeLessThan(100);
    expect(s.exerciseSnapshots[2]!.status).toBe('skipped');
  });

  it('não permite data futura', async () => {
    await expect(
      registerRetroactiveWorkout({ date: '2026-12-16', templateId: 'p1-b', doneSets: {}, durationMinutes: null, notes: '', perceivedDifficulty: null }, NOON_MON),
    ).rejects.toThrow(/futura/);
  });

  it('a média de duração ignora treinos sem duração informada', async () => {
    const items = tpl('p1-a').exercises;
    await registerRetroactiveWorkout(
      { date: MON, templateId: 'p1-a', doneSets: { [items[0]!.id]: 1 }, durationMinutes: null, notes: '', perceivedDifficulty: null },
      NOON_MON,
    );
    const live = await startSession('p1-b', { now: new Date(2026, 11, 16, 8, 0).getTime() });
    await finishSession(live.id, { perceivedDifficulty: null, notes: '' }, new Date(2026, 11, 16, 8, 40).getTime());
    const o = computeOverview(await db.sessions.toArray(), '2026-12-16');
    expect(o.total).toBe(2);
    expect(o.averageDurationMs).toBe(40 * 60_000);
    expect(o.totalDurationMs).toBe(40 * 60_000);
    expect(o.sessionsWithoutDuration).toBe(1);
  });

  it('treino iniciado na semana 1 tem a 2ª série opcional; semana 2 não', async () => {
    const s1 = await startSession('p1-b', { now: new Date(2026, 11, 16, 8, 0).getTime() });
    expect(s1.phaseWeek).toBe(1);
    expect(s1.exerciseSnapshots[0]!.sets.map((x) => !!x.optional)).toEqual([false, true]);
    await finishSession(s1.id, { perceivedDifficulty: null, notes: '' }, new Date(2026, 11, 16, 9, 0).getTime());
    const s2 = await startSession('p1-b', { now: new Date(2026, 11, 21, 8, 0).getTime() });
    expect(s2.phaseWeek).toBe(2);
    expect(s2.exerciseSnapshots.flatMap((e) => e.sets).some((x) => x.optional)).toBe(false);
  });

  it('semanas 3–4: aplica faixas 10–12 (compostos) e 12–15 (isolados) sem mexer em tempo/core', async () => {
    const n = await applyRepRangeProgression('phase-1');
    expect(n).toBeGreaterThan(0);
    const a = (await db.templates.get('p1-a'))!;
    const byId = (id: string) => a.exercises.find((e) => e.exerciseId === id)!;
    expect([byId('leg-press-horizontal').targetRepsMin, byId('leg-press-horizontal').targetRepsMax]).toEqual([10, 12]);
    expect([byId('elevacao-lateral').targetRepsMin, byId('elevacao-lateral').targetRepsMax]).toEqual([12, 15]);
    expect(byId('prancha').targetDurationSeconds).toBe(20);
    expect(await applyRepRangeProgression('phase-1')).toBe(0); // idempotente
  });
});

describe('transição de fases', () => {
  const phases = SEED_PHASES.map((p) => ({ id: p.id, name: p.name, order: p.order, suggestedDurationWeeks: p.suggestedDurationWeeks }));

  it('datas estimadas a partir de 14/12/2026', () => {
    const t = estimatePhaseTimeline(phases, 'phase-1', PROGRAM_START_DATE, MON);
    expect(t.map((x) => [x.start, x.end])).toEqual([
      ['2026-12-14', '2027-01-10'],
      ['2027-01-11', '2027-02-07'],
      ['2027-02-08', '2027-03-07'],
    ]);
  });

  it('fase prolongada recalcula as datas seguintes a partir da mudança efetiva', () => {
    const t = estimatePhaseTimeline(phases, 'phase-1', PROGRAM_START_DATE, '2027-01-13');
    expect(t[0]!.extended).toBe(true);
    expect(t[1]!.start).toBe('2027-01-18');
    expect(t[2]!.start).toBe('2027-02-15');
  });

  it('avançar exige ação explícita e reinicia a contagem de semanas', async () => {
    await activatePhase('phase-1', PROGRAM_START_DATE);
    expect((await db.settings.get('user'))?.activePhaseId).toBe('phase-1'); // nada automático
    await activatePhase('phase-2', '2027-01-11');
    const st = await db.settings.get('user');
    expect(st?.activePhaseId).toBe('phase-2');
    expect(st?.phaseStartedAt).toBe('2027-01-11');
    const t = estimatePhaseTimeline(phases, 'phase-2', '2027-01-11', '2027-01-11');
    expect(t[0]!.status).toBe('done');
    expect(t[2]!.start).toBe('2027-02-08');
  });

  it('Fase 3 pode alternar entre Upper/Lower (4 dias) e Full Body (3 dias)', async () => {
    expect(currentPhase3Split(await db.schedule.where('phaseId').equals('phase-3').toArray())).toBe('upper_lower');
    await setPhase3Split('full_body');
    const entries = await db.schedule.where('phaseId').equals('phase-3').toArray();
    expect(currentPhase3Split(entries)).toBe('full_body');
    expect(entries).toHaveLength(7);
    const ctx = await loadPlanContext('phase-3', '2027-02-08');
    expect(resolveWeekPlan('2027-02-08', ctx).filter((d) => !d.isRestDay)).toHaveLength(3);
    await setPhase3Split('upper_lower');
    expect(currentPhase3Split(await db.schedule.where('phaseId').equals('phase-3').toArray())).toBe('upper_lower');
    expect(PHASE3_SCHEDULES.upper_lower.filter((e) => !e.isRestDay)).toHaveLength(4);
  });
});
