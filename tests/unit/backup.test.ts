import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db';
import {
  BackupValidationError,
  exportJsonBackup,
  exportZipBackup,
  IncompatibleBackupError,
  parseBackupFile,
  restoreBackup,
} from '@/services/backupService';
import { createZip, readZipDirectory, readEntryBytes } from '@/services/backupService/zip';
import { saveExerciseVideo, getVideoBlob, deleteExerciseVideo } from '@/services/mediaService';
import { StorageFullError } from '@/services/storageService';
import { finishSession, startSession, cancelSession } from '@/services/workoutService';
import { freshDb } from './helpers';
import { activatePhase } from '@/services/programService';
import { registerRetroactiveWorkout } from '@/services/retroactiveService';

beforeEach(freshDb);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const videoBytes = (n: number, seed = 7) => {
  const a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = (i * seed + 13) & 0xff;
  return a;
};
const asFile = (blob: Blob, name: string) => new File([blob], name, { type: blob.type });

async function seedHistory() {
  const s = await startSession('p1-a', { now: 1_000 });
  await finishSession(s.id, { perceivedDifficulty: 'adequado', notes: 'primeiro treino' }, 61_000);
  return s.id;
}

describe('vídeos', () => {
  it('armazena como Blob, substitui e exclui', async () => {
    const first = await saveExerciseVideo('leg-press-horizontal', new Blob([videoBytes(1000)], { type: 'video/mp4' }), {
      filename: 'a.mp4', mimeType: 'video/mp4', durationSeconds: 5,
    });
    const second = await saveExerciseVideo('leg-press-horizontal', new Blob([videoBytes(2000)], { type: 'video/mp4' }), {
      filename: 'b.mp4', mimeType: 'video/mp4', durationSeconds: 6,
    });
    expect((await db.exercises.get('leg-press-horizontal'))?.mediaId).toBe(second.id);
    expect(await db.media.get(first.id)).toBeUndefined();
    expect(await db.mediaBlobs.get(first.id)).toBeUndefined();
    const blob = await getVideoBlob(second.id);
    expect(blob?.size).toBe(2000);
    await deleteExerciseVideo('leg-press-horizontal');
    expect(await db.media.count()).toBe(0);
    expect((await db.exercises.get('leg-press-horizontal'))?.mediaId).toBeNull();
  });

  it('falta de espaço preserva o vídeo anterior', async () => {
    const ok = await saveExerciseVideo('prancha', new Blob([videoBytes(100)], { type: 'video/mp4' }), {
      filename: 'ok.mp4', mimeType: 'video/mp4', durationSeconds: 1,
    });
    vi.spyOn(db.mediaBlobs, 'add').mockRejectedValueOnce(new DOMException('cheio', 'QuotaExceededError'));
    await expect(
      saveExerciseVideo('prancha', new Blob([videoBytes(100)], { type: 'video/mp4' }), {
        filename: 'novo.mp4', mimeType: 'video/mp4', durationSeconds: 1,
      }),
    ).rejects.toBeInstanceOf(StorageFullError);
    expect((await db.exercises.get('prancha'))?.mediaId).toBe(ok.id);
    expect((await getVideoBlob(ok.id))?.size).toBe(100);
  });
});

describe('backup', () => {
  it('exporta e restaura JSON (sem vídeos)', async () => {
    const sid = await seedHistory();
    await db.templates.update('p1-a', { name: 'Ficha personalizada' });
    const { blob, filename } = await exportJsonBackup();
    expect(filename).toMatch(/^mytraining-backup-.*\.json$/);
    // Apaga tudo e restaura.
    await freshDb();
    expect(await db.sessions.count()).toBe(0);
    const parsed = await parseBackupFile(asFile(blob, filename));
    expect(parsed.summary.sessionsCompleted).toBe(1);
    expect(parsed.summary.kind).toBe('json');
    await restoreBackup(parsed);
    expect((await db.sessions.get(sid))?.notes).toBe('primeiro treino');
    expect((await db.templates.get('p1-a'))?.name).toBe('Ficha personalizada');
    expect((await db.settings.get('user'))?.onboardingCompleted).toBe(true);
  });

  it('exporta e restaura ZIP completo com vídeos', async () => {
    await seedHistory();
    const bytes = videoBytes(300_000, 31);
    const media = await saveExerciseVideo('supino-reto-maquina', new Blob([bytes], { type: 'video/mp4' }), {
      filename: 'supino.mp4', mimeType: 'video/mp4', durationSeconds: 12,
    });
    const { blob, filename } = await exportZipBackup();
    const dir = await readZipDirectory(blob);
    expect(dir.map((e) => e.name).sort()).toEqual(['backup.json', 'manifest.json', `videos/${media.id}.mp4`]);
    const manifest = JSON.parse(new TextDecoder().decode(await readEntryBytes(blob, dir.find((e) => e.name === 'manifest.json')!)));
    expect(manifest.formatVersion).toBe(1);
    expect(manifest.exportedAt).toBeTruthy();
    expect(manifest.files[0].mediaId).toBe(media.id);

    await freshDb();
    const parsed = await parseBackupFile(asFile(blob, filename));
    expect(parsed.summary.videosIncluded).toBe(1);
    expect(parsed.summary.videoBytes).toBe(300_000);
    await restoreBackup(parsed);
    const restored = await getVideoBlob(media.id);
    expect(new Uint8Array(await restored!.arrayBuffer())).toEqual(bytes);
    expect((await db.exercises.get('supino-reto-maquina'))?.mediaId).toBe(media.id);
  });

  it('restaurar JSON mantém vídeos já existentes no aparelho', async () => {
    const media = await saveExerciseVideo('prancha', new Blob([videoBytes(50)], { type: 'video/mp4' }), {
      filename: 'p.mp4', mimeType: 'video/mp4', durationSeconds: 1,
    });
    const { blob } = await exportJsonBackup();
    const parsed = await parseBackupFile(asFile(blob, 'b.json'));
    expect(parsed.warnings.join(' ')).toMatch(/vídeo/i);
    await restoreBackup(parsed);
    expect((await getVideoBlob(media.id))?.size).toBe(50);
    expect((await db.exercises.get('prancha'))?.mediaId).toBe(media.id);
  });

  it('preserva os campos da V1.1 (lados, séries opcionais, registro retroativo) no backup', async () => {
    await activatePhase('phase-1', '2026-12-14');
    const t = (await db.templates.get('p1-b'))!;
    const done = Object.fromEntries(t.exercises.map((e) => [e.id, 1]));
    const retro = await registerRetroactiveWorkout(
      { date: '2026-12-14', templateId: 'p1-b', doneSets: done, durationMinutes: null, notes: '', perceivedDifficulty: null },
      new Date(2026, 11, 14, 20).getTime(),
    );
    const { blob } = await exportJsonBackup();
    const doc = JSON.parse(await blob.text());
    expect(doc.programVersion).toBe(2);
    await freshDb();
    await restoreBackup(await parseBackupFile(asFile(blob, 'b.json')));
    const back = (await db.sessions.get(retro.id))!;
    expect(back.retroactive).toBe(true);
    expect(back.durationMs).toBeNull();
    expect(back.phaseWeek).toBe(1);
    const row = back.exerciseSnapshots.find((e) => e.exerciseId === 'remada-unilateral-halter')!;
    expect(row.unilateral).toBe(true);
    expect(row.sideUnit).toBe('braço');
    expect(row.sets[0]!.sides).toEqual({ left: true, right: true });
    expect(row.sets[1]!.optional).toBe(true);
    expect((await db.exercises.get('remada-unilateral-halter'))?.laterality).toBe('unilateral');
    expect(await db.templates.count()).toBe((await db.templates.toArray()).length);
    expect((await db.meta.get('programVersion'))?.value).toBe(2);
  });

  it('rejeita arquivos inválidos', async () => {
    await expect(parseBackupFile(asFile(new Blob(['olá']), 'x.json'))).rejects.toBeInstanceOf(BackupValidationError);
    await expect(parseBackupFile(asFile(new Blob(['{"a":1}']), 'x.json'))).rejects.toThrow(/não é um backup/);
    await expect(parseBackupFile(asFile(new Blob(['{"format":"mytraining-backup",']), 'x.json'))).rejects.toThrow(/corrompido/);
    await expect(parseBackupFile(asFile(new Blob(['MZ']), 'virus.exe'))).rejects.toThrow(/executáveis/);
    const bad = { format: 'mytraining-backup', formatVersion: 1, data: { exercises: [{ id: 'x' }] } };
    await expect(parseBackupFile(asFile(new Blob([JSON.stringify(bad)]), 'b.json'))).rejects.toBeInstanceOf(BackupValidationError);
    const badRef = {
      format: 'mytraining-backup',
      formatVersion: 1,
      data: { exercises: [], templates: [{ id: 't', name: 'T', phaseId: 'p', exercises: [{ id: 'i', exerciseId: 'nao-existe', plannedSets: 1 }] }] },
    };
    await expect(parseBackupFile(asFile(new Blob([JSON.stringify(badRef)]), 'b.json'))).rejects.toThrow(/inexistente/);
  });

  it('rejeita versão incompatível', async () => {
    const future = { format: 'mytraining-backup', formatVersion: 99, data: {} };
    await expect(parseBackupFile(asFile(new Blob([JSON.stringify(future)]), 'b.json'))).rejects.toBeInstanceOf(
      IncompatibleBackupError,
    );
  });

  it('bloqueia ZIP com arquivos não permitidos', async () => {
    const { blob } = await exportJsonBackup();
    const json = new Uint8Array(await blob.arrayBuffer());
    const evil = await createZip([
      { name: 'backup.json', data: json, compress: true },
      { name: 'videos/../../app.js', data: new TextEncoder().encode('alert(1)') },
    ]);
    await expect(parseBackupFile(asFile(evil, 'b.zip'))).rejects.toThrow(/não permitido/);
    const exe = await createZip([
      { name: 'backup.json', data: json, compress: true },
      { name: 'run.sh', data: new TextEncoder().encode('rm -rf /') },
    ]);
    await expect(parseBackupFile(asFile(exe, 'b.zip'))).rejects.toThrow(/não permitido/);
  });

  it('detecta vídeo corrompido no ZIP', async () => {
    await saveExerciseVideo('prancha', new Blob([videoBytes(5000)], { type: 'video/mp4' }), {
      filename: 'p.mp4', mimeType: 'video/mp4', durationSeconds: 1,
    });
    const { blob } = await exportZipBackup();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dir = await readZipDirectory(blob);
    const video = dir.find((e) => e.name.startsWith('videos/'))!;
    bytes[video.localHeaderOffset + 30 + video.name.length + 10] ^= 0xff; // corrompe 1 byte
    await expect(parseBackupFile(asFile(new Blob([bytes]), 'b.zip'))).rejects.toThrow(/corrompido/);
  });

  it('falha durante a restauração preserva os dados existentes', async () => {
    const sid = await seedHistory();
    const { blob } = await exportJsonBackup();
    const parsed = await parseBackupFile(asFile(blob, 'b.json'));
    // Altera dados locais depois do backup.
    const s2 = await startSession('p1-b');
    await cancelSession(s2.id);
    await db.templates.update('p1-b', { name: 'Alterada depois' });
    vi.spyOn(db.sessions, 'bulkAdd').mockRejectedValueOnce(new DOMException('cheio', 'QuotaExceededError'));
    await expect(restoreBackup(parsed)).rejects.toBeInstanceOf(StorageFullError);
    expect((await db.templates.get('p1-b'))?.name).toBe('Alterada depois');
    expect(await db.sessions.get(sid)).toBeTruthy();
    expect(await db.exercises.count()).toBeGreaterThan(0);
  });

  it('verifica espaço disponível antes de restaurar', async () => {
    await seedHistory();
    const { blob } = await exportJsonBackup();
    const parsed = await parseBackupFile(asFile(blob, 'b.json'));
    parsed.summary.videoBytes = 500 * 1024 * 1024;
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ usage: 900, quota: 1000 }), persisted: async () => false } });
    await expect(restoreBackup(parsed)).rejects.toBeInstanceOf(StorageFullError);
    expect(await db.sessions.count()).toBe(1);
  });
});
