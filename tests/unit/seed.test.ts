import { beforeEach, describe, expect, it } from 'vitest';
import { db, MyTrainingDB } from '@/db';
import { ensureSeeded, SEED_VERSION } from '@/db/seed';
import { SEED_EXERCISES } from '@/db/seed/exercises';
import { SEED_SCHEDULE, SEED_TEMPLATES } from '@/db/seed/program';
import { CURRENT_DB_VERSION } from '@/db/migrations';
import { freshDb } from './helpers';

beforeEach(freshDb);

describe('inicialização do banco', () => {
  it('é idempotente (RN16)', async () => {
    for (let i = 0; i < 5; i++) await ensureSeeded(db);
    await Promise.all([ensureSeeded(db), ensureSeeded(db), ensureSeeded(db)]);
    expect(await db.exercises.count()).toBe(SEED_EXERCISES.length);
    expect(await db.templates.count()).toBe(SEED_TEMPLATES.length);
    expect(await db.phases.count()).toBe(3);
    expect(await db.schedule.count()).toBe(SEED_SCHEDULE.length);
    expect(await db.settings.count()).toBe(1);
    expect(await db.sessions.count()).toBe(0); // histórico começa vazio
  });

  it('não sobrescreve alterações do usuário e adiciona apenas novos padrões em atualizações', async () => {
    await db.exercises.update('mesa-flexora', { name: 'Minha mesa flexora' });
    await db.exercises.delete('rosca-alternada');
    await db.meta.put({ key: 'deletedSeedIds', value: ['rosca-martelo'] });
    await db.exercises.delete('rosca-martelo');
    await db.templates.update('p1-a', { name: 'Meu treino A' });
    // Simula nova versão de seed.
    await db.meta.put({ key: 'seedVersion', value: SEED_VERSION - 1 });
    await ensureSeeded(db);
    expect((await db.exercises.get('mesa-flexora'))?.name).toBe('Minha mesa flexora');
    expect(await db.exercises.get('rosca-alternada')).toBeTruthy(); // novo padrão reinserido
    expect(await db.exercises.get('rosca-martelo')).toBeUndefined(); // excluído pelo usuário
    expect((await db.templates.get('p1-a'))?.name).toBe('Meu treino A');
  });

  it('preserva dados ao reabrir com nova instância (atualização do app — RN17)', async () => {
    await db.sessions.add({
      id: 'session_x',
      workoutTemplateId: 'p1-a',
      phaseId: 'phase-1',
      phaseNameSnapshot: 'Fase 1',
      workoutNameSnapshot: 'Full Body A',
      workoutDate: '2026-01-05',
      manual: false,
      exerciseSnapshots: [],
      warmupNotesSnapshot: '',
      warmupStatus: 'done',
      currentExerciseIndex: 0,
      status: 'completed',
      startedAt: 1,
      accumulatedActiveMs: 10,
      activeSegmentStartedAt: null,
      pausedAt: null,
      finishedAt: 11,
      durationMs: 10,
      perceivedDifficulty: null,
      notes: '',
      restTimer: null,
      summary: null,
      updatedAt: 11,
    });
    db.close();
    const reopened = new MyTrainingDB();
    await reopened.open();
    expect(reopened.verno).toBe(CURRENT_DB_VERSION);
    await ensureSeeded(reopened);
    expect(await reopened.sessions.get('session_x')).toBeTruthy();
    expect(await reopened.exercises.count()).toBe(SEED_EXERCISES.length);
    reopened.close();
    await db.open();
  });

  it('fichas padrão referenciam apenas exercícios existentes', () => {
    const ids = new Set(SEED_EXERCISES.map((e) => e.id));
    for (const t of SEED_TEMPLATES) for (const e of t.exercises) expect(ids.has(e.exerciseId)).toBe(true);
    for (const e of SEED_EXERCISES) for (const a of e.alternatives) expect(ids.has(a)).toBe(true);
  });

  it('nenhuma entidade possui campo de carga (RN11)', async () => {
    const tpl = await db.templates.toArray();
    const json = JSON.stringify(tpl) + JSON.stringify(await db.exercises.toArray());
    expect(json).not.toMatch(/"(weight|load|carga|peso)"\s*:/i);
  });
});
