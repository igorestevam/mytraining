import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { ArrowDown, ArrowUp, ChevronDown, Copy, Plus, Repeat2, Search, Trash2 } from 'lucide-react';
import { db } from '@/db';
import { useExercises, useSettings } from '@/hooks/useData';
import { Button, Field, PageHeader, Segmented, Sheet, Stepper, inputClass } from '@/components/common/ui';
import { MUSCLE_LABELS } from '@/constants';
import { deleteTemplate, duplicateTemplate, saveTemplate, validateWorkoutItem } from '@/services/programService';
import { defaultWorkoutItem } from '@/services/exerciseService';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { formatRest } from '@/utils/format';
import { formatTarget } from '@/utils/targets';
import type { Exercise, MeasurementType, WorkoutExercise, WorkoutTemplate } from '@/types';

/** Editor de ficha. Alterações nunca modificam sessões já registradas (RN08). */
export default function TemplateEditorPage() {
  const { id = '' } = useParams();
  const [draft, setDraft] = useState<WorkoutTemplate | null>(null);
  const [original, setOriginal] = useState('');
  const [missing, setMissing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'swap'; itemId: string } | null>(null);
  const exercises = useExercises();
  const settings = useSettings();
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const toast = useToast();
  const exMap = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);

  useEffect(() => {
    void db.templates.get(id).then((t) => {
      if (!t) return setMissing(true);
      const sorted = { ...t, exercises: [...t.exercises].sort((a, b) => a.order - b.order) };
      setDraft(sorted);
      setOriginal(JSON.stringify(sorted));
    });
  }, [id]);

  const dirty = !!draft && JSON.stringify(draft) !== original;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Descartar alterações?', message: 'Você tem alterações não salvas nesta ficha.', confirmLabel: 'Descartar', danger: true }).then((ok) =>
      ok ? blocker.proceed() : blocker.reset(),
    );
  }, [blocker, confirm]);

  if (missing) return <PageHeader title="Ficha não encontrada" back />;
  if (!draft) return <PageHeader title="Ficha" back />;

  const update = (patch: Partial<WorkoutTemplate>) => setDraft({ ...draft, ...patch });
  const updateItem = (itemId: string, patch: Partial<WorkoutExercise>) =>
    update({ exercises: draft.exercises.map((e) => (e.id === itemId ? { ...e, ...patch } : e)) });
  const move = (i: number, d: number) => {
    const list = [...draft.exercises];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    update({ exercises: list });
  };

  async function save() {
    if (!draft) return;
    for (const it of draft.exercises) {
      const err = validateWorkoutItem(it);
      if (err) {
        setExpanded(it.id);
        return toast(`${exMap.get(it.exerciseId)?.name ?? 'Exercício'}: ${err}`, 'error');
      }
    }
    try {
      await saveTemplate(draft);
      setOriginal(JSON.stringify(draft));
      toast('Ficha salva. Treinos já registrados não foram alterados.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar.', 'error');
    }
  }

  function onPick(ex: Exercise) {
    if (!draft || !picker) return;
    if (picker.mode === 'add') {
      const item = defaultWorkoutItem(ex, draft.exercises.length, settings?.defaultRestSeconds ?? 120);
      update({ exercises: [...draft.exercises, item] });
      setExpanded(item.id);
    } else {
      updateItem(picker.itemId, { exerciseId: ex.id });
    }
    setPicker(null);
  }

  return (
    <div className="animate-fade-in pb-28">
      <PageHeader title="Editar ficha" subtitle={draft.name} back />
      <div className="flex flex-col gap-3">
        <Field label="Nome do treino">
          <input className={inputClass} value={draft.name} maxLength={80} onChange={(e) => update({ name: e.target.value })} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Rótulo curto">
            <input className={inputClass} value={draft.shortName} maxLength={12} onChange={(e) => update({ shortName: e.target.value })} />
          </Field>
          <div className="col-span-2">
            <Field label="Descrição">
              <input className={inputClass} value={draft.description} onChange={(e) => update({ description: e.target.value })} />
            </Field>
          </div>
        </div>
        <Field label="Aquecimento sugerido" hint="Uma orientação por linha. Não é obrigatório.">
          <textarea className={`${inputClass} min-h-24`} value={draft.warmupNotes} onChange={(e) => update({ warmupNotes: e.target.value })} />
        </Field>
      </div>

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Exercícios ({draft.exercises.length})</h2>
      <ol className="flex flex-col gap-2">
        {draft.exercises.map((it, i) => {
          const ex = exMap.get(it.exerciseId);
          const open = expanded === it.id;
          return (
            <li key={it.id} className="rounded-2xl border border-line bg-card">
              <div className="flex items-center gap-1 p-2 pl-3">
                <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => setExpanded(open ? null : it.id)} aria-expanded={open}>
                  <span className="block truncate font-semibold">
                    {i + 1}. {ex?.name ?? 'Exercício removido'}
                  </span>
                  <span className="block text-sm text-muted">
                    {it.plannedSets}× {formatTarget(it, it.measurementType, ex?.laterality === 'unilateral' ? (ex.sideUnit ?? 'lado') : null)} · {formatRest(it.restSeconds)}
                  </span>
                </button>
                <button type="button" aria-label="Mover para cima" disabled={i === 0} onClick={() => move(i, -1)} className="flex size-11 items-center justify-center rounded-xl disabled:opacity-30">
                  <ArrowUp className="size-5" aria-hidden />
                </button>
                <button type="button" aria-label="Mover para baixo" disabled={i === draft.exercises.length - 1} onClick={() => move(i, 1)} className="flex size-11 items-center justify-center rounded-xl disabled:opacity-30">
                  <ArrowDown className="size-5" aria-hidden />
                </button>
                <ChevronDown className={`size-5 text-muted transition ${open ? 'rotate-180' : ''}`} aria-hidden />
              </div>
              {open && (
                <div className="flex flex-col gap-3 border-t border-line p-3">
                  <Segmented<MeasurementType>
                    label="Tipo de medida"
                    value={it.measurementType}
                    onChange={(m) =>
                      updateItem(
                        it.id,
                        m === 'duration'
                          ? { measurementType: m, targetDurationMinSeconds: it.targetDurationMinSeconds ?? 20, targetDurationSeconds: it.targetDurationSeconds ?? 40 }
                          : { measurementType: m, targetRepsMin: it.targetRepsMin ?? 8, targetRepsMax: it.targetRepsMax ?? 12 },
                      )
                    }
                    options={[
                      { value: 'reps', label: 'Repetições' },
                      { value: 'duration', label: 'Duração (s)' },
                    ]}
                  />
                  <Stepper label="Séries" value={it.plannedSets} min={1} max={20} onChange={(v) => updateItem(it.id, { plannedSets: v })} />
                  {it.measurementType === 'reps' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Stepper label="Reps mín." value={it.targetRepsMin ?? 8} min={1} max={100} onChange={(v) => updateItem(it.id, { targetRepsMin: v })} />
                      <Stepper label="Reps máx." value={it.targetRepsMax ?? 12} min={1} max={100} onChange={(v) => updateItem(it.id, { targetRepsMax: v })} />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Stepper label="Mín. (s)" value={it.targetDurationMinSeconds ?? 20} min={1} max={3600} step={5} onChange={(v) => updateItem(it.id, { targetDurationMinSeconds: v })} />
                      <Stepper label="Máx. (s)" value={it.targetDurationSeconds ?? 40} min={1} max={3600} step={5} onChange={(v) => updateItem(it.id, { targetDurationSeconds: v })} />
                    </div>
                  )}
                  <Stepper label="Descanso" suffix="s" value={it.restSeconds} min={0} max={600} step={15} onChange={(v) => updateItem(it.id, { restSeconds: v })} />
                  <Stepper label="RIR alvo (repetições em reserva)" value={it.targetRIR ?? 2} min={0} max={5} onChange={(v) => updateItem(it.id, { targetRIR: v })} />
                  <Field label="Observações">
                    <input className={inputClass} value={it.notes} onChange={(e) => updateItem(it.id, { notes: e.target.value })} />
                  </Field>
                  <div className="flex gap-2">
                    <Button full size="sm" icon={Repeat2} onClick={() => setPicker({ mode: 'swap', itemId: it.id })}>
                      Substituir
                    </Button>
                    <Button
                      full
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      onClick={async () => {
                        const ok = await confirm({ title: 'Remover exercício da ficha?', message: 'O histórico de treinos não é afetado.', confirmLabel: 'Remover', danger: true });
                        if (ok) update({ exercises: draft.exercises.filter((e) => e.id !== it.id) });
                      }}
                    >
                      Remover
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button className="mt-3" full icon={Plus} onClick={() => setPicker({ mode: 'add' })}>
        Adicionar exercício
      </Button>

      <div className="mt-6 flex flex-col gap-2">
        <Button full icon={Copy} onClick={() => void duplicateTemplate(draft.id).then((c) => { toast('Ficha duplicada.'); navigate(`/fichas/${c.id}`, { replace: true }); })} disabled={dirty}>
          Duplicar ficha
        </Button>
        <Button
          full
          variant="danger"
          icon={Trash2}
          onClick={async () => {
            const ok = await confirm({
              title: 'Excluir ficha?',
              message: 'Ela será removida da fase e da programação semanal. Treinos já registrados no histórico são preservados.',
              confirmLabel: 'Excluir ficha',
              danger: true,
            });
            if (!ok) return;
            setOriginal(JSON.stringify(draft));
            await deleteTemplate(draft.id);
            toast('Ficha excluída.');
            navigate(-1);
          }}
        >
          Excluir ficha
        </Button>
      </div>

      {dirty && (
        <div className="fixed inset-x-0 z-40 mx-auto max-w-lg px-3" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 4.75rem)' }}>
          <Button variant="primary" size="lg" full onClick={() => void save()}>
            Salvar ficha
          </Button>
        </div>
      )}

      <ExercisePicker open={!!picker} exercises={exercises ?? []} onClose={() => setPicker(null)} onPick={onPick} />
    </div>
  );
}

function ExercisePicker({ open, exercises, onClose, onPick }: { open: boolean; exercises: Exercise[]; onClose: () => void; onPick: (e: Exercise) => void }) {
  const [q, setQ] = useState('');
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const list = exercises.filter((e) => !e.archived && (!q || norm(e.name).includes(norm(q)) || norm(MUSCLE_LABELS[e.primaryMuscle]).includes(norm(q))));
  return (
    <Sheet open={open} onClose={onClose} title="Escolher exercício">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input className={`${inputClass} pl-10`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar exercício" />
      </div>
      <ul className="flex flex-col gap-2">
        {list.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => onPick(e)} className="flex min-h-14 w-full flex-col rounded-2xl border border-line bg-card px-4 py-2 text-left active:bg-card-hover">
              <span className="font-medium">{e.name}</span>
              <span className="text-sm text-muted">{MUSCLE_LABELS[e.primaryMuscle]}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
