import { db } from '@/db';
import { CURRENT_DB_VERSION } from '@/db/migrations';
import { ensureSeeded } from '@/db/seed';
import { PROGRAM_VERSION } from '@/db/seed/programUpdate';
import { APP_VERSION } from '@/constants';
import type {
  Exercise,
  ExerciseMedia,
  ScheduleOverride,
  TrainingPhase,
  UserSettings,
  WeeklySchedule,
  WorkoutSession,
  WorkoutTemplate,
} from '@/types';
import { hasSpaceFor, isQuotaError, StorageFullError } from '@/services/storageService';
import {
  createZip,
  crc32OfBlob,
  getStoredEntryBlob,
  readEntryBytes,
  readZipDirectory,
  ZIP_MAX_BYTES,
  ZipFormatError,
  type ZipInputEntry,
} from './zip';
import {
  BackupValidationError,
  isObj,
  validateExercise,
  validateMedia,
  validateOverride,
  validatePhase,
  validateSchedule,
  validateSession,
  validateSettings,
  validateTemplate,
} from './validation';

export { BackupValidationError } from './validation';

export const BACKUP_FORMAT = 'mytraining-backup';
export const BACKUP_FORMAT_VERSION = 1;
const MAX_JSON_BYTES = 64 * 1024 * 1024;

export interface BackupData {
  exercises: Exercise[];
  media: ExerciseMedia[];
  templates: WorkoutTemplate[];
  phases: TrainingPhase[];
  schedule: WeeklySchedule[];
  overrides: ScheduleOverride[];
  sessions: WorkoutSession[];
  settings: UserSettings | null;
}

export interface BackupDocument {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  dbVersion: number;
  /** Versão do programa padrão (1 = versão 1.0; ausente em backups antigos). */
  programVersion?: number;
  exportedAt: string;
  kind: 'json' | 'zip';
  includesVideos: boolean;
  data: BackupData;
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  exportedAt: string;
  files: Array<{ path: string; mediaId: string; size: number; mimeType: string }>;
}

export class IncompatibleBackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IncompatibleBackupError';
  }
}

// ---------------------------------------------------------------------------
// Exportação
// ---------------------------------------------------------------------------

export async function collectBackupData(): Promise<BackupData> {
  return db.transaction(
    'r',
    [db.exercises, db.media, db.templates, db.phases, db.schedule, db.overrides, db.sessions, db.settings],
    async () => ({
      exercises: await db.exercises.toArray(),
      media: await db.media.toArray(),
      templates: await db.templates.toArray(),
      phases: await db.phases.toArray(),
      schedule: await db.schedule.toArray(),
      overrides: await db.overrides.toArray(),
      sessions: await db.sessions.toArray(),
      settings: (await db.settings.get('user')) ?? null,
    }),
  );
}

function makeDocument(data: BackupData, kind: 'json' | 'zip', exportedAt: Date): BackupDocument {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: APP_VERSION,
    dbVersion: CURRENT_DB_VERSION,
    programVersion: PROGRAM_VERSION,
    exportedAt: exportedAt.toISOString(),
    kind,
    includesVideos: kind === 'zip',
    data,
  };
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
}

/** Backup simples (JSON): dados e metadados dos vídeos, sem os arquivos de vídeo. */
export async function exportJsonBackup(now = new Date()): Promise<ExportResult> {
  const doc = makeDocument(await collectBackupData(), 'json', now);
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  return { blob, filename: `mytraining-backup-${stamp(now)}.json` };
}

export async function estimateFullBackupSize(): Promise<{ videoBytes: number; videoCount: number }> {
  let videoBytes = 0;
  let videoCount = 0;
  await db.media.each((m) => {
    videoBytes += m.size;
    videoCount += 1;
  });
  return { videoBytes, videoCount };
}

function videoExtension(mime: string): string {
  if (mime.includes('quicktime')) return 'mov';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('x-m4v')) return 'm4v';
  return 'mp4';
}

/** Backup completo (ZIP): JSON + vídeos + manifesto. Os vídeos não são recomprimidos. */
export async function exportZipBackup(now = new Date()): Promise<ExportResult> {
  const { videoBytes } = await estimateFullBackupSize();
  if (videoBytes > ZIP_MAX_BYTES) throw new Error('Os vídeos somam mais de 4 GB; exporte um backup simples ou remova vídeos.');
  const data = await collectBackupData();
  const doc = makeDocument(data, 'zip', now);
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: doc.exportedAt,
    files: [],
  };
  const entries: ZipInputEntry[] = [];
  for (const m of data.media) {
    const record = await db.mediaBlobs.get(m.id);
    if (!record) continue;
    const path = `videos/${m.id}.${videoExtension(m.mimeType)}`;
    manifest.files.push({ path, mediaId: m.id, size: record.blob.size, mimeType: m.mimeType });
    entries.push({ name: path, data: record.blob });
  }
  const enc = new TextEncoder();
  const head: ZipInputEntry[] = [
    { name: 'backup.json', data: enc.encode(JSON.stringify(doc)), compress: true },
    { name: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)), compress: true },
  ];
  const blob = await createZip([...head, ...entries], now);
  return { blob, filename: `mytraining-backup-completo-${stamp(now)}.zip` };
}

export async function markBackupDone(at = Date.now()): Promise<void> {
  await db.settings.update('user', { lastBackupAt: at, updatedAt: at });
}

// ---------------------------------------------------------------------------
// Importação
// ---------------------------------------------------------------------------

export interface BackupSummary {
  exportedAt: string;
  appVersion: string;
  kind: 'json' | 'zip';
  exercises: number;
  templates: number;
  phases: number;
  sessionsCompleted: number;
  hasOpenSession: boolean;
  videosIncluded: number;
  videosMissing: number;
  videoBytes: number;
}

export interface ParsedBackup {
  document: BackupDocument;
  videos: Map<string, Blob>;
  summary: BackupSummary;
  warnings: string[];
}

const BLOCKED_EXT = /\.(exe|bat|cmd|com|sh|bash|zsh|command|app|js|mjs|cjs|html?|svg|php|py|rb|pl|jar|msi|dmg|pkg|apk|ipa|scr|ps1|vbs|wasm|dll|so|dylib)$/i;
const ALLOWED_ENTRY = /^(backup\.json|manifest\.json|videos\/[\w\-.]+\.(mp4|m4v|mov|webm))$/i;

function checkEntryName(name: string): void {
  if (name.endsWith('/')) return;
  if (name.includes('..') || name.startsWith('/') || name.includes('\\') || BLOCKED_EXT.test(name) || !ALLOWED_ENTRY.test(name)) {
    throw new BackupValidationError(`O backup contém um arquivo não permitido (${name.slice(0, 80)}). A importação foi bloqueada.`);
  }
}

/** Valida estrutura, versão e referências do documento de backup. */
export function validateBackupDocument(raw: unknown): { document: BackupDocument; warnings: string[] } {
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) {
    throw new BackupValidationError('Este arquivo não é um backup do MyTraining.');
  }
  const formatVersion = raw.formatVersion;
  if (typeof formatVersion !== 'number' || !Number.isInteger(formatVersion) || formatVersion < 1) {
    throw new BackupValidationError('Versão do formato de backup inválida.');
  }
  if (formatVersion > BACKUP_FORMAT_VERSION) {
    throw new IncompatibleBackupError(
      `Este backup foi criado por uma versão mais nova do aplicativo (formato ${formatVersion}). Atualize o MyTraining antes de importá-lo.`,
    );
  }
  const d = raw.data;
  if (!isObj(d)) throw new BackupValidationError('Backup sem dados.');
  const list = (k: string): unknown[] => {
    const v = d[k];
    if (v === undefined) return [];
    if (!Array.isArray(v)) throw new BackupValidationError(`Backup inválido: data.${k} deve ser uma lista.`);
    return v;
  };

  const data: BackupData = {
    exercises: list('exercises').map(validateExercise),
    media: list('media').map(validateMedia),
    templates: list('templates').map(validateTemplate),
    phases: list('phases').map(validatePhase),
    schedule: list('schedule').map(validateSchedule),
    overrides: list('overrides').map(validateOverride),
    sessions: list('sessions').map(validateSession),
    settings: d.settings ? validateSettings(d.settings) : null,
  };

  const warnings: string[] = [];
  const unique = <T,>(items: T[], key: (t: T) => string, label: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      const k = key(it);
      if (seen.has(k)) throw new BackupValidationError(`Backup inválido: ${label} duplicado (${k}).`);
      seen.add(k);
    }
    return seen;
  };
  const exerciseIds = unique(data.exercises, (e) => e.id, 'exercício');
  const mediaIds = unique(data.media, (m) => m.id, 'vídeo');
  const templateIds = unique(data.templates, (t) => t.id, 'ficha');
  const phaseIds = unique(data.phases, (p) => p.id, 'fase');
  unique(data.schedule, (s) => s.id, 'item de cronograma');
  unique(data.overrides, (o) => o.date, 'ajuste de data');
  unique(data.sessions, (s) => s.id, 'sessão');

  // Integridade referencial.
  for (const t of data.templates) {
    for (const item of t.exercises) {
      if (!exerciseIds.has(item.exerciseId)) {
        throw new BackupValidationError(`A ficha "${t.name}" referencia um exercício inexistente (${item.exerciseId}).`);
      }
    }
    if (!phaseIds.has(t.phaseId)) warnings.push(`A ficha "${t.name}" não pertence a nenhuma fase existente.`);
  }
  for (const s of data.schedule) {
    for (const tid of [s.workoutTemplateId, s.alternateTemplateId]) {
      if (tid && !templateIds.has(tid)) throw new BackupValidationError(`O cronograma referencia uma ficha inexistente (${tid}).`);
    }
  }
  data.overrides = data.overrides.filter((o) => {
    if (o.workoutTemplateId && !templateIds.has(o.workoutTemplateId)) {
      warnings.push(`Ajuste do dia ${o.date} ignorado: ficha inexistente.`);
      return false;
    }
    return true;
  });
  data.phases = data.phases.map((p) => ({ ...p, workoutTemplateIds: p.workoutTemplateIds.filter((id) => templateIds.has(id)) }));
  data.media = data.media.filter((m) => {
    if (!exerciseIds.has(m.exerciseId)) {
      warnings.push(`Vídeo "${m.filename}" ignorado: exercício inexistente.`);
      return false;
    }
    return true;
  });
  const validMedia = new Set(data.media.map((m) => m.id));
  data.exercises = data.exercises.map((e) => (e.mediaId && !validMedia.has(e.mediaId) ? { ...e, mediaId: null } : e));
  void mediaIds;

  const open = data.sessions.filter((s) => s.status !== 'completed').sort((a, b) => b.startedAt - a.startedAt);
  if (open.length > 1) {
    warnings.push('O backup tinha mais de um treino em andamento; apenas o mais recente foi mantido.');
    const drop = new Set(open.slice(1).map((s) => s.id));
    data.sessions = data.sessions.filter((s) => !drop.has(s.id));
  }
  if (data.settings?.activePhaseId && !phaseIds.has(data.settings.activePhaseId)) {
    data.settings = { ...data.settings, activePhaseId: null };
    warnings.push('A fase ativa do backup não existe; selecione uma fase após a importação.');
  }

  const document: BackupDocument = {
    format: BACKUP_FORMAT,
    formatVersion,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion.slice(0, 40) : '?',
    dbVersion: typeof raw.dbVersion === 'number' ? raw.dbVersion : 1,
    programVersion:
      typeof raw.programVersion === 'number' && Number.isInteger(raw.programVersion) && raw.programVersion >= 1
        ? Math.min(raw.programVersion, PROGRAM_VERSION)
        : 1,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt.slice(0, 40) : '',
    kind: raw.kind === 'zip' ? 'zip' : 'json',
    includesVideos: raw.includesVideos === true,
    data,
  };
  return { document, warnings };
}

function summarize(doc: BackupDocument, videos: Map<string, Blob>): BackupSummary {
  let videoBytes = 0;
  videos.forEach((b) => (videoBytes += b.size));
  return {
    exportedAt: doc.exportedAt,
    appVersion: doc.appVersion,
    kind: videos.size > 0 ? 'zip' : doc.kind,
    exercises: doc.data.exercises.length,
    templates: doc.data.templates.length,
    phases: doc.data.phases.length,
    sessionsCompleted: doc.data.sessions.filter((s) => s.status === 'completed').length,
    hasOpenSession: doc.data.sessions.some((s) => s.status !== 'completed'),
    videosIncluded: videos.size,
    videosMissing: doc.data.media.filter((m) => !videos.has(m.id)).length,
    videoBytes,
  };
}

function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new BackupValidationError('O arquivo JSON está corrompido ou incompleto.');
  }
}

/** Lê e valida um arquivo de backup (.json ou .zip) sem alterar nenhum dado. */
export async function parseBackupFile(file: Blob & { name?: string }): Promise<ParsedBackup> {
  const name = (file.name ?? '').toLowerCase();
  if (file.size === 0) throw new BackupValidationError('O arquivo está vazio.');
  if (BLOCKED_EXT.test(name)) throw new BackupValidationError('Arquivos executáveis não podem ser importados.');
  const magic = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 0x03 && magic[3] === 0x04;
  const firstChar = new TextDecoder().decode(magic).trimStart()[0];
  const looksJson = firstChar === '{' || (magic[0] === 0xef && magic[1] === 0xbb);

  if (!isZip) {
    if (!looksJson && !name.endsWith('.json')) {
      throw new BackupValidationError('Formato não reconhecido. Selecione um backup .json ou .zip do MyTraining.');
    }
    if (file.size > MAX_JSON_BYTES) throw new BackupValidationError('O arquivo JSON é grande demais.');
    const { document, warnings } = validateBackupDocument(parseJsonText(await file.text()));
    const videos = new Map<string, Blob>();
    if (document.data.media.length) {
      warnings.push(
        'Backup simples: os arquivos de vídeo não estão incluídos. Vídeos já existentes neste aparelho com o mesmo identificador serão mantidos; os demais precisarão ser importados novamente.',
      );
    }
    return { document, videos, summary: summarize(document, videos), warnings };
  }

  let entries;
  try {
    entries = await readZipDirectory(file);
  } catch (err) {
    if (err instanceof ZipFormatError) throw new BackupValidationError(err.message);
    throw err;
  }
  entries.forEach((e) => checkEntryName(e.name));
  const jsonEntry = entries.find((e) => e.name === 'backup.json');
  if (!jsonEntry) throw new BackupValidationError('O ZIP não contém backup.json.');
  let jsonBytes: Uint8Array;
  try {
    jsonBytes = await readEntryBytes(file, jsonEntry, MAX_JSON_BYTES);
  } catch (err) {
    if (err instanceof ZipFormatError) throw new BackupValidationError(err.message);
    throw err;
  }
  const { document, warnings } = validateBackupDocument(parseJsonText(new TextDecoder().decode(jsonBytes)));

  const mediaById = new Map(document.data.media.map((m) => [m.id, m]));
  const videos = new Map<string, Blob>();
  for (const entry of entries) {
    if (!entry.name.startsWith('videos/')) continue;
    const mediaId = entry.name.slice('videos/'.length).replace(/\.[^.]+$/, '');
    const meta = mediaById.get(mediaId);
    if (!meta) {
      warnings.push(`Arquivo ${entry.name} ignorado: não pertence a nenhum exercício.`);
      continue;
    }
    if (entry.method !== 0) throw new BackupValidationError(`Vídeo ${entry.name} em formato de compressão não suportado.`);
    const blob = await getStoredEntryBlob(file, entry, meta.mimeType);
    if (blob.size !== entry.uncompressedSize) throw new BackupValidationError(`Vídeo ${entry.name} está truncado.`);
    if ((await crc32OfBlob(blob)) !== entry.crc) throw new BackupValidationError(`Vídeo ${entry.name} está corrompido.`);
    videos.set(mediaId, blob);
  }
  const missing = document.data.media.filter((m) => !videos.has(m.id)).length;
  if (missing) warnings.push(`${missing} vídeo(s) listados no backup não foram encontrados no ZIP.`);
  return { document, videos, summary: summarize(document, videos), warnings };
}

/**
 * Restaura o backup substituindo os dados atuais (somente após confirmação — RN15).
 * Tudo acontece em UMA transação: se qualquer etapa falhar (ex.: falta de espaço),
 * o IndexedDB desfaz as alterações e os dados atuais permanecem intactos.
 */
export async function restoreBackup(parsed: ParsedBackup): Promise<void> {
  const { data } = parsed.document;
  const space = await hasSpaceFor(parsed.summary.videoBytes + 1024 * 1024);
  if (!space.ok) throw new StorageFullError();

  try {
    await db.transaction(
      'rw',
      [db.exercises, db.media, db.mediaBlobs, db.templates, db.phases, db.schedule, db.overrides, db.sessions, db.settings, db.meta],
      async () => {
        // Vídeos ausentes no backup (JSON) mas presentes neste aparelho são mantidos.
        const existingBlobIds = new Set((await db.mediaBlobs.toCollection().primaryKeys()) as string[]);
        const finalMedia = data.media.filter((m) => parsed.videos.has(m.id) || existingBlobIds.has(m.id));
        const keepMedia = new Set(finalMedia.map((m) => m.id));
        const exercises = data.exercises.map((e) => (e.mediaId && !keepMedia.has(e.mediaId) ? { ...e, mediaId: null } : e));

        await Promise.all([
          db.exercises.clear(),
          db.media.clear(),
          db.templates.clear(),
          db.phases.clear(),
          db.schedule.clear(),
          db.overrides.clear(),
          db.sessions.clear(),
        ]);
        const orphanBlobs = [...existingBlobIds].filter((id) => !keepMedia.has(id) || parsed.videos.has(id));
        if (orphanBlobs.length) await db.mediaBlobs.bulkDelete(orphanBlobs);

        await db.exercises.bulkAdd(exercises);
        await db.media.bulkAdd(finalMedia);
        for (const [id, blob] of parsed.videos) {
          if (keepMedia.has(id)) await db.mediaBlobs.put({ id, blob });
        }
        await db.templates.bulkAdd(data.templates);
        await db.phases.bulkAdd(data.phases);
        await db.schedule.bulkAdd(data.schedule);
        await db.overrides.bulkAdd(data.overrides);
        await db.sessions.bulkAdd(data.sessions);
        const current = await db.settings.get('user');
        const now = Date.now();
        if (data.settings) {
          await db.settings.put({ ...data.settings, onboardingCompleted: true, updatedAt: now });
        } else if (current) {
          await db.settings.put({ ...current, onboardingCompleted: true, updatedAt: now });
        }
        await db.meta.put({ key: 'lastRestoreAt', value: now });
        // O conteúdo restaurado pode ser da versão 1.0: reaplica a atualização segura do conteúdo padrão.
        await db.meta.put({ key: 'programVersion', value: parsed.document.programVersion ?? 1 });
        await db.meta.put({ key: 'seedVersion', value: 1 });
        await db.meta.delete('pendingProgramUpdate');
      },
    );
    await ensureSeeded(db);
  } catch (err) {
    if (isQuotaError(err)) throw new StorageFullError();
    throw err;
  }
}
