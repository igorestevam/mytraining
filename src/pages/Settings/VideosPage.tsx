import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Film, Trash2 } from 'lucide-react';
import { db } from '@/db';
import { Card, EmptyState, IconButton, PageHeader } from '@/components/common/ui';
import { deleteExerciseVideo, getMediaUsageBytes } from '@/services/mediaService';
import { formatBytes } from '@/utils/format';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';

/** Lista os vídeos (somente metadados — os arquivos não são carregados aqui). */
export default function VideosPage() {
  const media = useLiveQuery(() => db.media.toArray(), []);
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const total = useLiveQuery(() => getMediaUsageBytes(), []);
  const { confirm } = useDialog();
  const toast = useToast();

  return (
    <div className="animate-fade-in">
      <PageHeader title="Vídeos" subtitle={`${media?.length ?? 0} vídeo(s) · ${formatBytes(total)}`} back="/ajustes" />
      <p className="mb-3 text-sm text-muted">
        Os vídeos ficam salvos apenas neste aparelho e funcionam sem internet. Para adicionar, abra um exercício e toque em Adicionar
        vídeo.
      </p>
      {media && media.length === 0 && (
        <EmptyState icon={Film} title="Nenhum vídeo importado">
          Importe vídeos que você tem autorização para usar, pela galeria ou pelo app Arquivos.
        </EmptyState>
      )}
      <ul className="flex flex-col gap-2">
        {media
          ?.slice()
          .sort((a, b) => b.size - a.size)
          .map((m) => {
            const ex = exercises?.find((e) => e.id === m.exerciseId);
            return (
              <li key={m.id}>
                <Card className="flex items-center gap-2 p-3">
                  <Link to={`/exercicios/${m.exerciseId}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <Film className="size-5 shrink-0 text-accent-text" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{ex?.name ?? 'Exercício removido'}</span>
                      <span className="block truncate text-xs text-muted">
                        {m.filename} · {formatBytes(m.size)}
                      </span>
                    </span>
                    <ChevronRight className="ml-auto size-5 shrink-0 text-muted" aria-hidden />
                  </Link>
                  <IconButton
                    label={`Excluir vídeo de ${ex?.name ?? 'exercício'}`}
                    icon={Trash2}
                    variant="danger"
                    onClick={async () => {
                      const ok = await confirm({ title: 'Excluir vídeo?', message: `${m.filename} (${formatBytes(m.size)}) será removido deste aparelho.`, confirmLabel: 'Excluir', danger: true });
                      if (!ok) return;
                      await deleteExerciseVideo(m.exerciseId);
                      toast('Vídeo excluído.');
                    }}
                  />
                </Card>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
