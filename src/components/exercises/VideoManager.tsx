import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ExternalLink, Film, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { db } from '@/db';
import type { Exercise } from '@/types';
import { Button } from '@/components/common/ui';
import { VideoPlayer } from './VideoPlayer';
import {
  deleteExerciseVideo,
  guessVideoMime,
  probeVideo,
  saveExerciseVideo,
  validateVideoBasics,
  VideoValidationError,
  VIDEO_INPUT_ACCEPT,
} from '@/services/mediaService';
import { StorageFullError } from '@/services/storageService';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { useSettings } from '@/hooks/useData';
import { formatBytes } from '@/utils/format';

/** Importar, reproduzir, substituir e excluir o vídeo auxiliar de um exercício. */
export function VideoManager({ exercise }: { exercise: Exercise }) {
  const media = useLiveQuery(() => (exercise.mediaId ? db.media.get(exercise.mediaId) : undefined), [exercise.mediaId]);
  const settings = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPlayer, setShowPlayer] = useState(false);
  const { confirm } = useDialog();
  const toast = useToast();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const mime = validateVideoBasics(file, settings?.maxVideoSizeMB ?? 50);
      const { durationSeconds } = await probeVideo(file, guessVideoMime(file) || mime);
      await saveExerciseVideo(exercise.id, file, { filename: file.name || 'video.mp4', mimeType: mime, durationSeconds });
      toast('Vídeo salvo neste aparelho. Ele funciona offline.');
      setShowPlayer(true);
    } catch (e) {
      const msg =
        e instanceof VideoValidationError || e instanceof StorageFullError
          ? e.message
          : 'Não foi possível salvar o vídeo. Nenhum dado existente foi alterado.';
      setError(msg);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function onDelete() {
    const ok = await confirm({
      title: 'Excluir vídeo?',
      message: 'O vídeo será removido deste aparelho. O exercício e o histórico não são afetados.',
      confirmLabel: 'Excluir vídeo',
      danger: true,
    });
    if (!ok) return;
    setShowPlayer(false);
    await deleteExerciseVideo(exercise.id);
    toast('Vídeo excluído.');
  }

  return (
    <section aria-label="Vídeo auxiliar">
      <input
        ref={inputRef}
        type="file"
        accept={VIDEO_INPUT_ACCEPT}
        className="sr-only"
        aria-label="Selecionar arquivo de vídeo"
        data-testid="video-input"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {exercise.mediaId && media ? (
        <div className="flex flex-col gap-3">
          {showPlayer ? (
            <VideoPlayer mediaId={exercise.mediaId} />
          ) : (
            <button
              type="button"
              onClick={() => setShowPlayer(true)}
              className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-black/40"
            >
              <Film className="size-10 text-accent-text" aria-hidden />
              <span className="font-semibold">Reproduzir vídeo</span>
            </button>
          )}
          <p className="text-xs text-muted">
            {media.filename} · {formatBytes(media.size)}
            {media.durationSeconds ? ` · ${media.durationSeconds}s` : ''} · armazenado localmente
          </p>
          <div className="flex gap-2">
            <Button full icon={RefreshCw} disabled={busy} onClick={() => inputRef.current?.click()}>
              Substituir
            </Button>
            <Button full icon={Trash2} variant="danger" disabled={busy} onClick={() => void onDelete()}>
              Excluir
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-5 text-center">
          <Film className="mx-auto size-8 text-muted" aria-hidden />
          <p className="mt-2 text-sm text-muted">
            Nenhum vídeo. Importe um vídeo seu da galeria ou do app Arquivos (MP4 H.264/AAC recomendado, até{' '}
            {settings?.maxVideoSizeMB ?? 50} MB).
          </p>
          <Button className="mt-3" variant="primary" icon={busy ? Loader2 : Upload} disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Salvando…' : 'Adicionar vídeo'}
          </Button>
          <a
            href={youtubeSearchUrl(exercise.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center justify-center gap-1.5 text-sm font-medium text-accent-text"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden /> Ver demonstração no YouTube
          </a>
        </div>
      )}
      {busy && exercise.mediaId && <p className="mt-2 text-sm text-muted">Salvando vídeo…</p>}
      {error && (
        <p className="mt-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Busca no YouTube pelo nome do exercício. Abre fora do app; nada é baixado nem incorporado. */
export function youtubeSearchUrl(exerciseName: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exerciseName} execução correta`)}`;
}
