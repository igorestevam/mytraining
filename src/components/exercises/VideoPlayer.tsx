import { useEffect, useRef, useState } from 'react';
import { Expand, Loader2, Repeat, RotateCcw, RotateCw } from 'lucide-react';
import { getVideoBlob } from '@/services/mediaService';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

/**
 * Reprodutor de vídeo local. O Blob é lido do IndexedDB somente quando o player é montado
 * e a Object URL é liberada ao desmontar (controle de memória).
 */
export function VideoPlayer({ mediaId, autoPlay = false }: { mediaId: string; autoPlay?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(true);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setSrc(null);
    setError(null);
    getVideoBlob(mediaId)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setError('O arquivo deste vídeo não foi encontrado no armazenamento local. Importe-o novamente.');
          return;
        }
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => !cancelled && setError('Não foi possível carregar o vídeo.'));
    return () => {
      cancelled = true;
      const v = ref.current;
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
      if (url) URL.revokeObjectURL(url);
    };
  }, [mediaId]);

  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate;
  }, [rate, src]);

  const seek = (delta: number) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min((v.duration || 0) - 0.05, v.currentTime + delta));
  };

  const fullscreen = () => {
    const v = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!v) return;
    if (typeof v.requestFullscreen === 'function' && document.fullscreenEnabled) void v.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
    else v.webkitEnterFullscreen?.();
  };

  if (error) return <p className="rounded-2xl bg-danger/10 p-4 text-sm text-danger">{error}</p>;

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: '16 / 10' }}>
        {!src && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="size-8 animate-spin text-white/70" aria-label="Carregando vídeo" />
          </div>
        )}
        {src && (
          <video
            ref={ref}
            src={src}
            controls
            playsInline
            muted
            loop={loop}
            autoPlay={autoPlay}
            preload="metadata"
            className="size-full object-contain"
            data-testid="exercise-video"
            onError={() => setError('Este vídeo não pôde ser reproduzido neste aparelho. Converta-o para MP4 (H.264/AAC) e importe novamente.')}
          />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-card px-3 text-sm" onClick={() => seek(-5)} aria-label="Retroceder 5 segundos">
          <RotateCcw className="size-4" aria-hidden /> 5s
        </button>
        <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-card px-3 text-sm" onClick={() => seek(5)} aria-label="Avançar 5 segundos">
          5s <RotateCw className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-pressed={loop}
          className={`inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-sm ${loop ? 'bg-accent/20 text-accent-text' : 'bg-card'}`}
          onClick={() => setLoop((l) => !l)}
        >
          <Repeat className="size-4" aria-hidden /> Repetir
        </button>
        <label className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-card px-3 text-sm">
          <span className="sr-only">Velocidade</span>
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))} className="bg-transparent text-sm" aria-label="Velocidade de reprodução">
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {String(s).replace('.', ',')}×
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-xl bg-card px-3 text-sm" onClick={fullscreen}>
          <Expand className="size-4" aria-hidden /> Tela cheia
        </button>
      </div>
    </div>
  );
}
