import { beforeEach, describe, expect, it } from 'vitest';
import { db, initDatabase, resetInitState } from '@/db';
import { ensureSeeded, SEED_VERSION } from '@/db/seed';
import { SEED_EXERCISES, UNAVAILABLE_EXERCISE_IDS } from '@/db/seed/exercises';
import { SEED_PHASES, SEED_SCHEDULE, SEED_TEMPLATES } from '@/db/seed/program';
import { applyProgramUpdate, getPendingProgramUpdate, PROGRAM_VERSION } from '@/db/seed/programUpdate';
import { exerciseFingerprint, phaseFingerprint, templateFingerprint } from '@/db/seed/fingerprint';
import { V1_EXERCISE_FP, V1_PHASE_FP, V1_TEMPLATE_FP } from '@/db/seed/legacyV1';
import { DEFAULT_SETTINGS, PROGRAM_START_DATE } from '@/constants';
import { restoreDefaultProgram } from '@/services/programService';
import { cancelSession, finishSession, startSession } from '@/services/workoutService';
import * as V1EX from './fixtures/v1/exercises';
import * as V1P from './fixtures/v1/program';
import type { WorkoutSession } from '@/types';
import { exportJsonBackup, parseBackupFile, restoreBackup } from '@/services/backupService';

const NOW = new Date('2026-12-14T08:00:00').getTime();

/** Monta um banco exatamente como a versão 1.0 o deixava (com dados do usuário). */
async function installV1(opts: { onboarding?: boolean; phaseStartedAt?: string | null } = {}): Promise<void> {
  db.close();
  await db.delete();
  resetInitState();
  await db.open();
  await db.exercises.bulkAdd(
    V1EX.SEED_EXERCISES.map((e) => ({ ...e, mediaId: null, archived: false, isDefault: true, createdAt: 1, updatedAt: 1 })),
  );
  await db.templates.bulkAdd(V1P.SEED_TEMPLATES.map((t) => ({ ...structuredClone(t), isDefault: true, createdAt: 1, updatedAt: 1 })));
  await db.phases.bulkAdd(V1P.SEED_PHASES.map((p) => ({ ...structuredClone(p), isDefault: true, createdAt: 1, updatedAt: 1 })));
  await db.schedule.bulkAdd(V1P.SEED_SCHEDULE.map((s) => ({ ...s })));
  await db.settings.add({
    ...DEFAULT_SETTINGS,
    displayName: 'Atleta',
    theme: 'light',
    onboardingCompleted: opts.onboarding ?? true,
    activePhaseId: 'phase-1',
    phaseStartedAt: opts.phaseStartedAt === undefined ? '2026-12-15' : opts.phaseStartedAt,
    createdAt: 1,
    updatedAt: 1,
  });
  await db.meta.put({ key: 'seedVersion', value: 1 });
  // Vídeo associado a um exercício padrão e a um que fica indisponível.
  await db.media.bulkAdd([
    { id: 'media_1', exerciseId: 'supino-reto-maquina', fileName: 'a.mp4', mimeType: 'video/mp4', size: 10, durationSeconds: 3, width: 1, height: 1, thumbnail: null, importedAt: 1 } as never,
    { id: 'media_2', exerciseId: 'leg-press-45', fileName: 'b.mp4', mimeType: 'video/mp4', size: 10, durationSeconds: 3, width: 1, height: 1, thumbnail: null, importedAt: 1 } as never,
  ]);
  await db.mediaBlobs.bulkAdd([
    { id: 'media_1', blob: new Blob(['x']) },
    { id: 'media_2', blob: new Blob(['y']) },
  ]);
  await db.exercises.update('supino-reto-maquina', { mediaId: 'media_1' });
  await db.exercises.update('leg-press-45', { mediaId: 'media_2' });
  await db.sessions.add(historySession());
}

function historySession(): WorkoutSession {
  return {
    id: 'session_old',
    workoutTemplateId: 'p1-a',
    phaseId: 'phase-1',
    phaseNameSnapshot: 'Fase 1 — Readaptação',
    workoutNameSnapshot: 'Full Body A',
    workoutDate: '2026-12-14',
    manual: false,
    exerciseSnapshots: [
      {
        id: 'se1',
        exerciseId: 'leg-press-45',
        exerciseNameSnapshot: 'Leg press 45°',
        primaryMuscleSnapshot: 'quadriceps',
        category: 'composto',
        order: 0,
        plannedSets: 2,
        measurementType: 'reps',
        targetRepsMin: 10,
        targetRepsMax: 12,
        targetDurationMinSeconds: null,
        targetDurationSeconds: null,
        restSeconds: 120,
        targetRIR: 3,
        notes: '',
        status: 'completed',
        substitutedFromExerciseId: null,
        sets: [],
      } as never,
    ],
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
  };
}

async function boot(): Promise<void> {
  resetInitState();
  await initDatabase();
}

describe('migração da versão 1.0 para a V1.1', () => {
  beforeEach(() => installV1());

  it('as impressões digitais da V1.0 correspondem ao conteúdo congelado', () => {
    for (const e of V1EX.SEED_EXERCISES) expect(exerciseFingerprint(e)).toBe(V1_EXERCISE_FP[e.id]);
    for (const t of V1P.SEED_TEMPLATES) expect(templateFingerprint(t)).toBe(V1_TEMPLATE_FP[t.id]);
    for (const p of V1P.SEED_PHASES) expect(phaseFingerprint(p)).toBe(V1_PHASE_FP[p.id]);
  });

  it('atualiza fichas e biblioteca sem apagar histórico, vídeos ou configurações', async () => {
    const before = await db.settings.get('user');
    await boot();
    expect(await db.meta.get('programVersion')).toEqual({ key: 'programVersion', value: PROGRAM_VERSION });
    expect(await db.meta.get('seedVersion')).toEqual({ key: 'seedVersion', value: SEED_VERSION });
    // Fichas V1.1 com os mesmos IDs, sem duplicação.
    for (const t of SEED_TEMPLATES) expect(templateFingerprint((await db.templates.get(t.id))!)).toBe(templateFingerprint(t));
    expect(await db.templates.count()).toBe(SEED_TEMPLATES.length);
    expect(await db.phases.count()).toBe(SEED_PHASES.length);
    expect(await db.schedule.count()).toBe(SEED_SCHEDULE.length);
    // Histórico, vídeos e configurações preservados.
    expect(await db.sessions.get('session_old')).toEqual(historySession());
    expect(await db.media.count()).toBe(2);
    expect(await db.mediaBlobs.count()).toBe(2);
    expect((await db.exercises.get('supino-reto-maquina'))?.mediaId).toBe('media_1');
    expect((await db.exercises.get('supino-reto-maquina'))?.name).toBe('Supino sentado na estação');
    const after = await db.settings.get('user');
    expect(after?.displayName).toBe(before?.displayName);
    expect(after?.theme).toBe('light');
  });

  it('marca exercícios sem equipamento como indisponíveis sem apagá-los', async () => {
    await boot();
    for (const id of UNAVAILABLE_EXERCISE_IDS) {
      const ex = await db.exercises.get(id);
      expect(ex, id).toBeTruthy();
      expect(ex?.unavailable).toBe(true);
    }
    // Com vídeo: permanece visível; sem vídeo e sem uso: arquivado.
    expect((await db.exercises.get('leg-press-45'))?.archived).toBe(false);
    expect((await db.exercises.get('leg-press-45'))?.mediaId).toBe('media_2');
    expect((await db.exercises.get('mesa-flexora'))?.archived).toBe(true);
  });

  it('não duplica exercícios e é idempotente', async () => {
    await boot();
    const snapshot = JSON.stringify([await db.exercises.toArray(), await db.templates.toArray(), await db.phases.toArray(), await db.schedule.toArray()]);
    for (let i = 0; i < 3; i++) await ensureSeeded(db);
    await Promise.all([ensureSeeded(db), ensureSeeded(db)]);
    expect(JSON.stringify([await db.exercises.toArray(), await db.templates.toArray(), await db.phases.toArray(), await db.schedule.toArray()])).toBe(snapshot);
    const names = (await db.exercises.toArray()).map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(await db.exercises.count()).toBe(SEED_EXERCISES.length + UNAVAILABLE_EXERCISE_IDS.length);
  });

  it('preserva exercícios padrão personalizados (apenas acrescenta a lateralidade)', async () => {
    await db.exercises.update('elevacao-pelvica', { name: 'Minha elevação' });
    await boot();
    const ex = await db.exercises.get('elevacao-pelvica');
    expect(ex?.name).toBe('Minha elevação');
    expect(ex?.laterality).toBe('bilateral');
  });

  it('com fichas personalizadas, pede autorização e guarda cópia das anteriores', async () => {
    await db.templates.update('p1-a', { name: 'Meu Full Body A' });
    await boot();
    expect((await db.templates.get('p1-a'))?.name).toBe('Meu Full Body A'); // nada sobrescrito
    const pending = await getPendingProgramUpdate(db);
    expect(pending?.reason).toBe('customized');
    expect(pending?.customizedTemplateIds).toEqual(['p1-a']);

    const res = await applyProgramUpdate(db, 'apply', NOW);
    expect(res).toEqual({ status: 'applied', copies: 1 });
    expect((await db.templates.get('p1-a'))?.name).toBe('Full Body A');
    const copies = (await db.templates.toArray()).filter((t) => t.name === 'Meu Full Body A (anterior)');
    expect(copies).toHaveLength(1);
    expect(copies[0].isDefault).toBe(false);
    expect((await db.phases.get('phase-1'))?.workoutTemplateIds).toEqual(['p1-a', 'p1-b', copies[0].id]);
    expect(await getPendingProgramUpdate(db)).toBeNull();
    // Idempotente: nenhuma nova cópia.
    await ensureSeeded(db);
    await applyProgramUpdate(db, 'apply', NOW);
    expect((await db.templates.toArray()).filter((t) => t.name.endsWith('(anterior)'))).toHaveLength(1);
  });

  it('"Manter minhas fichas" preserva as fichas e encerra a pendência', async () => {
    await db.templates.update('p2-b', { description: 'minha' });
    await boot();
    expect((await applyProgramUpdate(db, 'keep', NOW)).status).toBe('kept');
    expect((await db.templates.get('p2-b'))?.description).toBe('minha');
    expect((await db.templates.get('p1-a'))?.name).toBe(V1P.SEED_TEMPLATES[0].name);
    expect(await db.templates.get('p3-fb-a')).toBeTruthy();
    expect(await getPendingProgramUpdate(db)).toBeNull();
  });

  it('adia a substituição com treino em andamento e aplica ao finalizar', async () => {
    await db.sessions.add({ ...historySession(), id: 'session_open', status: 'active', workoutDate: '2026-12-14', finishedAt: null, durationMs: null });
    await boot();
    expect((await getPendingProgramUpdate(db))?.reason).toBe('active_session');
    expect((await db.templates.get('p1-a'))?.exercises[0].exerciseId).toBe(V1P.SEED_TEMPLATES[0].exercises[0].exerciseId);
    expect(await db.sessions.get('session_open')).toBeTruthy(); // sessão ativa intacta
    await finishSession('session_open', { perceivedDifficulty: null, notes: '' });
    expect(await getPendingProgramUpdate(db)).toBeNull();
    expect((await db.templates.get('p1-a'))?.exercises[0].exerciseId).toBe('leg-press-horizontal');
  });

  it('também aplica após cancelar o treino em andamento', async () => {
    await boot();
    await db.meta.put({ key: 'programVersion', value: 1 });
    const s = await startSession('p1-a', { now: NOW });
    await ensureSeeded(db);
    expect((await getPendingProgramUpdate(db))?.reason).toBe('active_session');
    await cancelSession(s.id);
    expect(await getPendingProgramUpdate(db)).toBeNull();
    expect((await db.meta.get('programVersion'))?.value).toBe(PROGRAM_VERSION);
  });

  it('alinha o início da Fase 1 em 14/12/2026 uma única vez', async () => {
    await boot();
    expect((await db.settings.get('user'))?.phaseStartedAt).toBe(PROGRAM_START_DATE);
    await db.settings.update('user', { phaseStartedAt: '2026-12-21' });
    await ensureSeeded(db);
    expect((await db.settings.get('user'))?.phaseStartedAt).toBe('2026-12-21'); // escolha posterior respeitada
  });

  it('não altera a data de início de outra fase', async () => {
    await db.settings.update('user', { activePhaseId: 'phase-2', phaseStartedAt: '2027-01-11' });
    await boot();
    expect((await db.settings.get('user'))?.phaseStartedAt).toBe('2027-01-11');
  });

  it('restaurar fichas padrão guarda cópia das personalizadas e mantém fichas do usuário', async () => {
    await boot();
    await db.templates.update('p2-a', { name: 'Minha A2' });
    await db.templates.add({ ...structuredClone(SEED_TEMPLATES[0]), id: 'tpl_user', name: 'Minha ficha', phaseId: 'phase-1', isDefault: false, createdAt: 1, updatedAt: 1 });
    await db.phases.update('phase-1', { workoutTemplateIds: ['p1-a', 'p1-b', 'tpl_user'] });
    const { copies } = await restoreDefaultProgram({ includeExercises: false, keepCopies: true });
    expect(copies).toBe(1);
    expect((await db.templates.get('p2-a'))?.name).toBe('Full Body A');
    expect(await db.templates.get('tpl_user')).toBeTruthy();
    expect((await db.phases.get('phase-1'))?.workoutTemplateIds).toContain('tpl_user');
    expect(await db.sessions.get('session_old')).toBeTruthy();
  });
});

describe('backup da versão 1.0 restaurado na V1.1', () => {
  it('atualiza as fichas padrão intactas e preserva o histórico', async () => {
    await installV1();
    const { blob } = await exportJsonBackup();
    const doc = JSON.parse(await blob.text());
    delete doc.programVersion; // backups da 1.0 não tinham este campo
    db.close();
    await db.delete();
    await boot();
    const file = new File([JSON.stringify(doc)], 'v1.json', { type: 'application/json' });
    await restoreBackup(await parseBackupFile(file));
    expect(await db.sessions.get('session_old')).toBeTruthy();
    expect((await db.templates.get('p1-a'))?.exercises[0]!.exerciseId).toBe('leg-press-horizontal');
    expect((await db.meta.get('programVersion'))?.value).toBe(PROGRAM_VERSION);
    expect(await db.templates.count()).toBe(SEED_TEMPLATES.length);
  });
});

describe('instalação nova (V1.1)', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await boot();
  });

  it('cria o programa V1.1 diretamente, sem exercícios indisponíveis', async () => {
    expect((await db.meta.get('programVersion'))?.value).toBe(PROGRAM_VERSION);
    expect(await db.templates.count()).toBe(SEED_TEMPLATES.length);
    for (const id of UNAVAILABLE_EXERCISE_IDS) expect(await db.exercises.get(id)).toBeUndefined();
    expect(await getPendingProgramUpdate(db)).toBeNull();
  });
});
