import { useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, CircleSlash, Minus, Trash2 } from 'lucide-react';
import { db } from '@/db';
import { Badge, Button, Card, PageHeader, SectionTitle } from '@/components/common/ui';
import { formatDuration } from '@/utils/format';
import { formatShortDate, formatTime } from '@/utils/date';
import { formatTargetShort } from '@/utils/targets';
import { DIFFICULTY_LABELS, MUSCLE_LABELS } from '@/constants';
import { deleteHistorySession } from '@/services/workoutService';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';

const STATUS = {
  completed: { label: 'Concluído', tone: 'success' as const },
  partial: { label: 'Parcial', tone: 'warning' as const },
  skipped: { label: 'Pulado', tone: 'neutral' as const },
  in_progress: { label: 'Incompleto', tone: 'warning' as const },
  pending: { label: 'Não realizado', tone: 'neutral' as const },
};

export default function SessionDetailPage() {
  const { id = '' } = useParams();
  const s = useLiveQuery(async () => (await db.sessions.get(id)) ?? null, [id]);
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const toast = useToast();

  if (s === undefined) return <PageHeader title="Treino" back="/historico" />;
  if (s === null || s.status !== 'completed') {
    return (
      <div>
        <PageHeader title="Treino" back="/historico" />
        <p className="text-muted">Treino não encontrado no histórico.</p>
      </div>
    );
  }
  const sum = s.summary;

  async function onDelete() {
    const ok = await confirm({
      title: 'Excluir do histórico?',
      message: 'Este treino será removido permanentemente do histórico e das estatísticas.',
      confirmLabel: 'Excluir treino',
      danger: true,
    });
    if (!ok) return;
    await deleteHistorySession(id);
    toast('Treino excluído do histórico.');
    navigate('/historico', { replace: true });
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title={s.workoutNameSnapshot} subtitle={formatShortDate(s.workoutDate)} back="/historico" />
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Fase</dt>
          <dd className="text-right">{s.phaseNameSnapshot ?? '—'}</dd>
          {!s.retroactive && (
            <>
              <dt className="text-muted">Início</dt>
              <dd className="text-right">{formatTime(s.startedAt)}</dd>
              <dt className="text-muted">Término</dt>
              <dd className="text-right">{s.finishedAt ? formatTime(s.finishedAt) : '—'}</dd>
            </>
          )}
          <dt className="text-muted">Duração ativa</dt>
          <dd className="tabular text-right font-semibold">{s.durationMs === null ? 'Não informada' : formatDuration(s.durationMs)}</dd>
          <dt className="text-muted">Exercícios concluídos</dt>
          <dd className="text-right">
            {sum?.exercisesCompleted ?? 0} de {sum?.exercisesTotal ?? 0}
          </dd>
          <dt className="text-muted">Exercícios pulados</dt>
          <dd className="text-right">{sum?.exercisesSkipped ?? 0}</dd>
          <dt className="text-muted">Séries realizadas</dt>
          <dd className="text-right">
            {sum?.completedSets ?? 0} de {sum?.plannedSets ?? 0}
          </dd>
          <dt className="text-muted">Conclusão</dt>
          <dd className="text-right font-semibold">{sum?.completionPercent ?? 0}%</dd>
          <dt className="text-muted">Percepção</dt>
          <dd className="text-right">{s.perceivedDifficulty ? DIFFICULTY_LABELS[s.perceivedDifficulty] : '—'}</dd>
          <dt className="text-muted">Aquecimento</dt>
          <dd className="text-right">{s.warmupStatus === 'done' ? 'Realizado' : s.warmupStatus === 'skipped' ? 'Pulado' : '—'}</dd>
        </dl>
        {s.manual && <p className="mt-3 text-xs text-muted">Treino iniciado manualmente (fora da programação).</p>}
        {s.retroactive && (
          <p className="mt-3 text-xs text-muted">
            Registrado depois de realizado. Horário de início não registrado{s.durationMs === null ? ' e duração não informada (não entra na média de duração)' : ''}.
          </p>
        )}
        {s.notes && <p className="mt-3 rounded-2xl bg-surface p-3 text-sm">{s.notes}</p>}
      </Card>

      <SectionTitle>Exercícios</SectionTitle>
      <ol className="flex flex-col gap-2">
        {s.exerciseSnapshots.map((e) => (
          <li key={e.id}>
            <Card className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{e.exerciseNameSnapshot}</div>
                  <div className="text-xs text-muted">
                    {MUSCLE_LABELS[e.muscleSnapshot]}
                    {e.unilateral ? ` · por ${e.sideUnit ?? 'lado'}` : ''}
                  </div>
                </div>
                <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>
              </div>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {e.sets.filter((x) => !x.optional || x.status === 'done').map((x) => (
                  <li key={x.id} className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${x.status === 'done' ? 'border-success/40 text-fg' : 'border-line text-muted'}`}>
                    {x.status === 'done' ? <Check className="size-3.5 text-success" aria-label="feita" /> : x.status === 'skipped' ? <CircleSlash className="size-3.5" aria-label="pulada" /> : <Minus className="size-3.5" aria-label="não feita" />}
                    {x.status === 'done' && (x.actualReps ?? x.actualDurationSeconds) !== null
                      ? `${x.actualReps ?? x.actualDurationSeconds}${e.measurementType === 'duration' ? ' s' : ' reps'}`
                      : formatTargetShort(x, e.measurementType)}
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ol>
      <Button className="mt-6" full variant="danger" icon={Trash2} onClick={() => void onDelete()}>
        Excluir do histórico
      </Button>
    </div>
  );
}
