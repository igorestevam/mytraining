import { db } from '@/db';
import type { ExerciseMedia } from '@/types';
import { createId } from '@/utils/id';
import { isQuotaError, StorageFullError } from '@/services/storageService';

export const ACCEPTED_VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.mov', '.webm'];
export const VIDEO_INPUT_ACCEPT = 'video/mp4,video/quicktime,video/x-m4v,video/webm,video/*';

export class VideoValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VideoValidationError';
  }
}

const CONVERT_HINT =
  'Converta o vídeo para MP4 (vídeo H.264 e áudio AAC) — por exemplo, exportando-o novamente pelo app Fotos ou por um conversor — e tente outra vez.';

export function guessVideoMime(file: { name: string; type: string }): string {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp4') || name.endsWith('.m4v')) return 'video/mp4';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webm')) return 'video/webm';
  return '';
}

/** Validações que não dependem do navegador (tamanho e tipo). */
export function validateVideoBasics(file: { name: string; type: string; size: number }, maxSizeMB: number): string {
  if (file.size <= 0) throw new VideoValidationError('O arquivo está vazio.');
  const limit = Math.max(1, maxSizeMB) * 1024 * 1024;
  if (file.size > limit) {
    throw new VideoValidationError(
      `O vídeo tem ${(file.size / 1024 / 1024).toFixed(1).replace('.', ',')} MB e ultrapassa o limite configurado de ${maxSizeMB} MB. Reduza a resolução ou a duração, ou ajuste o limite em Ajustes.`,
    );
  }
  const mime = guessVideoMime(file);
  const name = file.name.toLowerCase();
  const extOk = ACCEPTED_VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!mime.startsWith('video/') && !extOk) {
    throw new VideoValidationError(`Este arquivo não parece ser um vídeo. ${CONVERT_HINT}`);
  }
  return mime || 'video/mp4';
}

/**
 * Testa no próprio navegador se o vídeo é reproduzível (carrega apenas os metadados).
 * Não há conversão de vídeo no aplicativo.
 */
export function probeVideo(file: Blob, mime: string, timeoutMs = 10_000): Promise<{ durationSeconds: number | null }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    if (mime && video.canPlayType(mime) === '' && mime !== 'video/quicktime') {
      reject(new VideoValidationError(`Este navegador não reproduz vídeos do tipo ${mime}. ${CONVERT_HINT}`));
      return;
    }
    const url = URL.createObjectURL(file);
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = setTimeout(
      () => done(() => reject(new VideoValidationError(`Não foi possível ler o vídeo a tempo. ${CONVERT_HINT}`))),
      timeoutMs,
    );
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      // Lê os metadados ANTES de liberar o elemento: load() sem src zera videoWidth/duration.
      const hasPicture = video.videoWidth > 0 || video.videoHeight > 0;
      const d = Number.isFinite(video.duration) ? Math.round(video.duration) : null;
      done(() => {
        if (!hasPicture) {
          reject(new VideoValidationError(`O vídeo não pôde ser decodificado neste aparelho. ${CONVERT_HINT}`));
          return;
        }
        resolve({ durationSeconds: d });
      });
    };
    video.onerror = () =>
      done(() => reject(new VideoValidationError(`Formato de vídeo incompatível com este aparelho. ${CONVERT_HINT}`)));
    video.src = url;
  });
}

/**
 * Salva (ou substitui) o vídeo de um exercício. Em caso de falta de espaço,
 * a transação é desfeita e o vídeo anterior é preservado.
 */
export async function saveExerciseVideo(
  exerciseId: string,
  file: Blob,
  info: { filename: string; mimeType: string; durationSeconds: number | null },
): Promise<ExerciseMedia> {
  const now = Date.now();
  const media: ExerciseMedia = {
    id: createId('media'),
    exerciseId,
    filename: info.filename.slice(0, 200),
    mimeType: info.mimeType,
    size: file.size,
    durationSeconds: info.durationSeconds,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.transaction('rw', [db.exercises, db.media, db.mediaBlobs], async () => {
      const exercise = await db.exercises.get(exerciseId);
      if (!exercise) throw new Error('Exercício não encontrado.');
      if (exercise.mediaId) {
        await db.media.delete(exercise.mediaId);
        await db.mediaBlobs.delete(exercise.mediaId);
      }
      await db.mediaBlobs.add({ id: media.id, blob: file });
      await db.media.add(media);
      await db.exercises.update(exerciseId, { mediaId: media.id, updatedAt: now });
    });
  } catch (err) {
    if (isQuotaError(err)) throw new StorageFullError();
    throw err;
  }
  return media;
}

export async function deleteExerciseVideo(exerciseId: string): Promise<void> {
  await db.transaction('rw', [db.exercises, db.media, db.mediaBlobs], async () => {
    const exercise = await db.exercises.get(exerciseId);
    if (!exercise?.mediaId) return;
    await db.media.delete(exercise.mediaId);
    await db.mediaBlobs.delete(exercise.mediaId);
    await db.exercises.update(exerciseId, { mediaId: null, updatedAt: Date.now() });
  });
}

/** Carrega o conteúdo de um único vídeo sob demanda. */
export async function getVideoBlob(mediaId: string): Promise<Blob | undefined> {
  return (await db.mediaBlobs.get(mediaId))?.blob;
}

export async function getMediaUsageBytes(): Promise<number> {
  let total = 0;
  await db.media.each((m) => {
    total += m.size;
  });
  return total;
}

/** Busca no YouTube pelo nome do exercício. Abre fora do app; nada é baixado nem incorporado. */
export function youtubeSearchUrl(exerciseName: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exerciseName} execução correta`)}`;
}
