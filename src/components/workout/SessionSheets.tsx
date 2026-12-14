import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import type { Exercise, PerceivedDifficulty, WorkoutSession } from '@/types';
import { Button, Field, Segmented, Sheet, Stepper, inputClass } from '@/components/common/ui';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import {
  applyParamsToTemplate,
  applySubstitutionToTemplate,
  completedSetsRemovedBy,
  computeSummary,
  moveExercise,
  mutateSession,
  substituteExercise,
  updateExerciseParams,
} from '@/services/workoutService';
import { DIFFICULTIES, DIFFICULTY_LABELS, EQUIPMENT_LABELS, MUSCLE_LABELS } from '@/constants';
import { formatDuration } from '@/utils/format';
import { getActiveDurationMs } from '@/services/timerService';
import { formatTime } from '@/utils/date';

type Scope = 'session' | 'template';

const SCOPE_OPTIONS: Array<{ value: Scope; label: string }> = [
  { value: 'session', label: 'Só este treino' },
  { value: 'template', label: 'Também na ficha' },
];

/** Edição de séries/repetições/descanso durante a sessão (item 14 / RN23). */
export function EditExerciseSheet({ session, exIdx, onClose }: { session: WorkoutSession; exIdx: number | null; onClose: () => void }) {
  const ex = exIdx !== null ? session.exerciseSnapshots[exIdx] : undefined;
  const ref = ex?.sets.find((s) => s.status !== 'done') ?? ex?.sets[0];
  const [sets, setSets] = useState(0);
  const [min, setMin] = useState(0);
  const [max, setMax] = useState(0);
  const [rest, setRest] = useState(0);
  const [scope, setScope] = useState<Scope>('session');
  const { confirm } = useDialog();
  const toast = useToast();
  const isDuration = ex?.measurementType === 'duration';

  useEffect(() => {
    if (!ex) return;
    setSets(ex.sets.length);
    setMin((isDuration ? ref?.targetDurationMinSeconds : ref?.targetRepsMin) ?? 10);
    setMax((isDuration ? ref?.targetDurationSeconds : ref?.targetRepsMax) ?? 12);
    setRest(ex.restSeconds);
    setScope('session');
  }, [exIdx]);

  if (!ex || exIdx === null) return null;

  async function save() {
    if (!ex || exIdx === null) return;
    if (min > max) {
      toast('O mínimo não pode ser maior que o máximo.', 'error');
      return;
    }
    const removing = completedSetsRemovedBy(ex, sets);
    if (removing > 0) {
      const ok = await confirm({
        title: 'Remover séries concluídas?',
        message: `Reduzir para ${sets} série(s) vai apagar ${removing} série(s) já concluída(s) deste treino.`,
        confirmLabel: 'Remover séries',
        danger: true,
      });
      if (!ok) return;
    }
    const patch = isDuration
      ? { plannedSets: sets, targetDurationMinSeconds: min, targetDurationSeconds: max, restSeconds: rest }
      : { plannedSets: sets, targetRepsMin: min, targetRepsMax: max, restSeconds: rest };
    try {
      await mutateSession(session.id, (s, n) => updateExerciseParams(s, exIdx, patch, n));
      if (scope === 'template' && session.workoutTemplateId && ex.templateExerciseId) {
        const ok = await applyParamsToTemplate(session.workoutTemplateId, ex.templateExerciseId, patch);
        toast(ok ? 'Alterado no treino e na ficha.' : 'Alterado no treino. O item não existe mais na ficha.', ok ? 'success' : 'warning');
      } else {
        toast('Alterado apenas neste treino.');
      }
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar.', 'error');
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Editar: ${ex.exerciseNameSnapshot}`}
      footer={
        <Button variant="primary" size="lg" full onClick={() => void save()}>
          Salvar alterações
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Stepper label="Séries" value={sets} onChange={setSets} min={1} max={20} />
        <div className="grid grid-cols-2 gap-3">
          <Stepper label={isDuration ? 'Mín. (s)' : 'Reps mín.'} value={min} onChange={setMin} min={1} max={isDuration ? 3600 : 100} step={isDuration ? 5 : 1} />
          <Stepper label={isDuration ? 'Máx. (s)' : 'Reps máx.'} value={max} onChange={setMax} min={1} max={isDuration ? 3600 : 100} step={isDuration ? 5 : 1} />
        </div>
        <Stepper label="Descanso" value={rest} onChange={setRest} min={0} max={600} step={15} suffix="s" />
        <div>
          <span className="mb-1 block text-sm text-muted">Aplicar a</span>
          <Segmented label="Aplicar alterações a" value={scope} onChange={setScope} options={SCOPE_OPTIONS} />
          <p className="mt-2 text-xs text-muted">
            {scope === 'session'
              ? 'A ficha permanente não será alterada.'
              : 'A ficha dos próximos treinos também será atualizada. Treinos já registrados nunca mudam.'}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

/** Substituição de exercício durante a sessão (item 27). */
export function SubstituteSheet({
  session,
  exIdx,
  exercises,
  onClose,
}: {
  session: WorkoutSession;
  exIdx: number | null;
  exercises: Exercise[];
  onClose: () => void;
}) {
  const ex = exIdx !== null ? session.exerciseSnapshots[exIdx] : undefined;
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<Scope>('session');
  const toast = useToast();
  const original = exercises.find((e) => e.id === ex?.exerciseId);
  const alternatives = useMemo(
    () => (original?.alternatives ?? []).map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e && !e.archived && !e.unavailable),
    [original, exercises],
  );
  const filtered = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const nq = norm(q.trim());
    return exercises
      .filter((e) => !e.archived && !e.unavailable && e.id !== ex?.exerciseId)
      .filter((e) => !nq || norm(e.name).includes(nq) || norm(MUSCLE_LABELS[e.primaryMuscle]).includes(nq))
      .slice(0, 60);
  }, [q, exercises, ex?.exerciseId]);

  if (!ex || exIdx === null) return null;

  async function pick(target: Exercise) {
    if (!ex || exIdx === null) return;
    try {
      await mutateSession(session.id, (s, n) => substituteExercise(s, exIdx, target, n));
      if (scope === 'template' && session.workoutTemplateId && ex.templateExerciseId) {
        await applySubstitutionToTemplate(session.workoutTemplateId, ex.templateExerciseId, target.id);
        toast(`Substituído por ${target.name} neste treino e na ficha.`);
      } else {
        toast(`Substituído por ${target.name} neste treino.`);
      }
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao substituir.', 'error');
    }
  }

  const Row = ({ e }: { e: Exercise }) => (
    <li>
      <button type="button" onClick={() => void pick(e)} className="flex min-h-14 w-full flex-col rounded-2xl border border-line bg-card px-4 py-2 text-left active:bg-card-hover">
        <span className="font-medium">{e.name}</span>
        <span className="text-sm text-muted">
          {MUSCLE_LABELS[e.primaryMuscle]} · {e.equipment.map((x) => EQUIPMENT_LABELS[x]).join(', ')}
        </span>
      </button>
    </li>
  );

  return (
    <Sheet open onClose={onClose} title={`Substituir: ${ex.exerciseNameSnapshot}`}>
      <p className="mb-3 text-sm text-muted">
        As alternativas não são necessariamente equivalentes do ponto de vista biomecânico e podem ter estímulo e dificuldade
        diferentes. Ajuste a resistência com cautela. Não use substituições para tratar dor ou lesão — em caso de dor, interrompa e
        procure avaliação.
      </p>
      <Segmented label="Aplicar substituição a" value={scope} onChange={setScope} options={SCOPE_OPTIONS} />
      {alternatives.length > 0 && (
        <>
          <h3 className="mb-2 mt-4 text-sm font-semibold uppercase tracking-wide text-muted">Alternativas sugeridas</h3>
          <ul className="flex flex-col gap-2">
            {alternatives.map((e) => (
              <Row key={e.id} e={e} />
            ))}
          </ul>
        </>
      )}
      <h3 className="mb-2 mt-4 text-sm font-semibold uppercase tracking-wide text-muted">Todos os exercícios</h3>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input className={`${inputClass} pl-10`} placeholder="Buscar exercício" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar exercício" />
      </div>
      <ul className="flex flex-col gap-2">
        {filtered.map((e) => (
          <Row key={e.id} e={e} />
        ))}
      </ul>
    </Sheet>
  );
}

/** Reorganização dos exercícios apenas nesta sessão. */
export function ReorderSheet({ session, open, onClose }: { session: WorkoutSession; open: boolean; onClose: () => void }) {
  const move = (from: number, to: number) => void mutateSession(session.id, (s, n) => moveExercise(s, from, to, n));
  return (
    <Sheet open={open} onClose={onClose} title="Reorganizar exercícios" footer={<Button full size="lg" variant="primary" onClick={onClose}>Concluir</Button>}>
      <p className="mb-3 text-sm text-muted">A nova ordem vale apenas para este treino. Para mudar a ficha, use Editar ficha.</p>
      <ol className="flex flex-col gap-2">
        {session.exerciseSnapshots.map((e, i) => (
          <li key={e.id} className="flex items-center gap-2 rounded-2xl border border-line bg-card p-2 pl-4">
            <span className="w-6 text-sm text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{e.exerciseNameSnapshot}</span>
            <button type="button" aria-label={`Mover ${e.exerciseNameSnapshot} para cima`} disabled={i === 0} onClick={() => move(i, i - 1)} className="flex size-11 items-center justify-center rounded-xl bg-surface disabled:opacity-30">
              <ArrowUp className="size-5" aria-hidden />
            </button>
            <button type="button" aria-label={`Mover ${e.exerciseNameSnapshot} para baixo`} disabled={i === session.exerciseSnapshots.length - 1} onClick={() => move(i, i + 1)} className="flex size-11 items-center justify-center rounded-xl bg-surface disabled:opacity-30">
              <ArrowDown className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/** Resumo e confirmação de finalização (item 19). */
export function FinishSheet({
  session,
  open,
  onClose,
  onConfirm,
  busy,
}: {
  session: WorkoutSession;
  open: boolean;
  onClose: () => void;
  onConfirm: (d: PerceivedDifficulty | null, notes: string) => void;
  busy: boolean;
}) {
  const [difficulty, setDifficulty] = useState<PerceivedDifficulty | null>(null);
  const [notes, setNotes] = useState('');
  const now = Date.now();
  const sum = computeSummary(session);
  const pending = sum.plannedSets - sum.completedSets - sum.skippedSets;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Finalizar treino"
      footer={
        <div className="flex flex-col gap-2">
          <Button variant="primary" size="lg" full disabled={busy} onClick={() => onConfirm(difficulty, notes)}>
            {pending > 0 ? 'Finalizar mesmo assim' : 'Salvar no histórico'}
          </Button>
          <Button variant="ghost" size="lg" full onClick={onClose}>
            Voltar ao treino
          </Button>
        </div>
      }
    >
      <div className="rounded-2xl bg-card p-4">
        <div className="text-lg font-bold">{session.workoutNameSnapshot}</div>
        <div className="text-sm text-muted">
          {new Date(session.startedAt).toLocaleDateString('pt-BR')} · início {formatTime(session.startedAt)} · término {formatTime(now)}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Duração ativa</dt>
          <dd className="tabular text-right font-semibold">{formatDuration(getActiveDurationMs(session, now))}</dd>
          <dt className="text-muted">Exercícios concluídos</dt>
          <dd className="text-right font-semibold">
            {sum.exercisesCompleted} de {sum.exercisesTotal}
          </dd>
          <dt className="text-muted">Exercícios pulados</dt>
          <dd className="text-right font-semibold">{sum.exercisesSkipped}</dd>
          <dt className="text-muted">Séries realizadas</dt>
          <dd className="text-right font-semibold">
            {sum.completedSets} de {sum.plannedSets}
          </dd>
          <dt className="text-muted">Conclusão</dt>
          <dd className="text-right font-semibold">{sum.completionPercent}%</dd>
        </dl>
      </div>
      {pending > 0 && (
        <p className="mt-3 rounded-2xl bg-warning/10 p-3 text-sm text-warning">
          Ainda há {pending} série(s) pendente(s). Elas não serão contabilizadas como realizadas.
        </p>
      )}
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm text-muted">Como foi o treino? (opcional)</legend>
        <div className="grid grid-cols-2 gap-2">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={difficulty === d}
              onClick={() => setDifficulty(difficulty === d ? null : d)}
              className={`min-h-12 rounded-2xl border px-3 text-sm font-medium ${difficulty === d ? 'border-accent bg-accent text-on-accent' : 'border-line bg-card'}`}
            >
              {DIFFICULTY_LABELS[d]}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Observações (opcional)">
        <textarea className={`${inputClass} mt-1 min-h-24`} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} placeholder="Como você se sentiu, ajustes de técnica…" />
      </Field>
    </Sheet>
  );
}
