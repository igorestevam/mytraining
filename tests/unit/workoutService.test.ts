import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  ActiveSessionExistsError,
  applyParamsToTemplate,
  cancelSession,
  completeNextSet,
  finishSession,
  getOpenSession,
  mutateSession,
  pauseSession,
  reconcileOpenSession,
  restartSession,
  resumeSession,
  startSession,
} from '@/services/workoutService';
import { getActiveDurationMs } from '@/services/timerService';
import { freshDb, SETTINGS } from './helpers';

const T0 = 1_700_000_000_000;

beforeEach(freshDb);

describe('persistência de sessões', () => {
  it('nunca permite duas sessões simultâneas (RN01)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    await expect(startSession('p1-b', { now: T0 })).rejects.toBeInstanceOf(ActiveSessionExistsError);
    await pauseSession(s.id, T0 + 1000);
    await expect(startSession('p1-b', { now: T0 })).rejects.toBeInstanceOf(ActiveSessionExistsError);
    // Mesmo com chamadas concorrentes, só uma é criada.
    await cancelSession(s.id);
    const results = await Promise.allSettled([startSession('p1-a'), startSession('p1-b'), startSession('p1-a')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.sessions.where('status').anyOf(['active', 'paused']).count()).toBe(1);
  });

  it('persiste séries concluídas e o cronômetro após "reabrir" (RN02/RN03)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    await mutateSession(s.id, (x, n) => completeNextSet(x, n, SETTINGS), T0 + 30_000);
    await pauseSession(s.id, T0 + 60_000);
    // Simula fechar e reabrir o app: nova leitura do banco.
    db.close();
    await db.open();
    const reopened = await getOpenSession();
    expect(reopened?.id).toBe(s.id);
    expect(reopened?.exerciseSnapshots[0]!.sets[0]!.status).toBe('done');
    expect(reopened?.status).toBe('paused');
    expect(getActiveDurationMs(reopened!, T0 + 10 * 60_000)).toBe(60_000);
    const resumed = await resumeSession(s.id, T0 + 120_000);
    expect(getActiveDurationMs(resumed, T0 + 180_000)).toBe(120_000);
  });

  it('reconcilia relógio alterado ao reabrir', async () => {
    const s = await startSession('p1-a', { now: T0 });
    const fixed = await reconcileOpenSession(T0 - 60_000);
    expect(fixed?.activeSegmentStartedAt).toBe(T0 - 60_000);
    expect(getActiveDurationMs(fixed!, T0 - 60_000)).toBe(0);
    expect(fixed?.id).toBe(s.id);
  });

  it('finalizar é idempotente e não duplica registros (RN20)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    await mutateSession(s.id, (x, n) => completeNextSet(x, n, SETTINGS), T0 + 1000);
    const [a, b] = await Promise.all([
      finishSession(s.id, { perceivedDifficulty: 'adequado', notes: 'ok' }, T0 + 60_000),
      finishSession(s.id, { perceivedDifficulty: 'adequado', notes: 'ok' }, T0 + 61_000),
    ]);
    expect(a.id).toBe(b.id);
    expect(await db.sessions.count()).toBe(1);
    const saved = await db.sessions.get(s.id);
    expect(saved?.status).toBe('completed');
    expect(saved?.durationMs).toBe(60_000);
    expect(saved?.summary?.completedSets).toBe(1);
    expect(saved?.summary?.completionPercent).toBe(Math.round((1 / 14) * 100));
    expect(saved?.restTimer).toBeNull();
    expect(await getOpenSession()).toBeUndefined();
  });

  it('cancelar descarta a sessão sem tocar no histórico (RN05/RN06)', async () => {
    const first = await startSession('p1-a', { now: T0 });
    await finishSession(first.id, { perceivedDifficulty: null, notes: '' }, T0 + 1000);
    const second = await startSession('p1-b', { now: T0 + 5000 });
    await cancelSession(second.id);
    expect(await db.sessions.get(second.id)).toBeUndefined();
    expect((await db.sessions.get(first.id))?.status).toBe('completed');
    await expect(cancelSession(first.id)).rejects.toThrow();
    // Pode iniciar novamente
    await expect(startSession('p1-b')).resolves.toBeTruthy();
  });

  it('reiniciar descarta a tentativa e cria nova sessão zerada (RN04)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    await mutateSession(s.id, (x, n) => completeNextSet(x, n, SETTINGS), T0 + 1000);
    const fresh = await restartSession(s.id, T0 + 600_000);
    expect(fresh.id).not.toBe(s.id);
    expect(await db.sessions.get(s.id)).toBeUndefined();
    expect(fresh.exerciseSnapshots.every((e) => e.sets.every((x) => x.status === 'pending'))).toBe(true);
    expect(getActiveDurationMs(fresh, T0 + 600_000)).toBe(0);
    expect(fresh.restTimer).toBeNull();
    expect(await db.sessions.count()).toBe(1);
  });

  it('snapshots são independentes da ficha (RN07/RN08)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    await finishSession(s.id, { perceivedDifficulty: 'facil', notes: '' }, T0 + 1000);
    const tpl = await db.templates.get('p1-a');
    await db.templates.put({ ...tpl!, name: 'Renomeado', exercises: tpl!.exercises.slice(0, 2) });
    await db.exercises.update('leg-press-horizontal', { name: 'Outro nome', archived: true });
    const hist = await db.sessions.get(s.id);
    expect(hist?.workoutNameSnapshot).toBe('Full Body A');
    expect(hist?.exerciseSnapshots).toHaveLength(7);
    expect(hist?.exerciseSnapshots[0]!.exerciseNameSnapshot).toBe('Leg press horizontal');
  });

  it('edições na sessão só alteram a ficha quando solicitado (RN23)', async () => {
    const s = await startSession('p1-a', { now: T0 });
    const item = s.exerciseSnapshots[0]!;
    await applyParamsToTemplate('p1-a', item.templateExerciseId!, { plannedSets: 3, restSeconds: 150 });
    const tpl = await db.templates.get('p1-a');
    expect(tpl?.exercises[0]!.plannedSets).toBe(3);
    expect(tpl?.exercises[0]!.restSeconds).toBe(150);
    const still = await db.sessions.get(s.id);
    expect(still?.exerciseSnapshots[0]!.sets).toHaveLength(2);
  });
});
