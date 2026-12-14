import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { db } from '@/db';
import { useExercises } from '@/hooks/useData';
import { Button, Field, PageHeader, Segmented, inputClass } from '@/components/common/ui';
import { CATEGORY_LABELS, EQUIPMENT_LABELS, EQUIPMENT_LIST, MUSCLE_GROUPS, MUSCLE_LABELS, SIDE_UNITS, SIDE_UNIT_LABELS } from '@/constants';
import { createExercise, updateExercise, validateExerciseDraft, type ExerciseDraft } from '@/services/exerciseService';
import { useToast } from '@/contexts/ToastContext';
import type { Equipment, ExerciseCategory, Laterality, MuscleGroup, SideUnit } from '@/types';

const EMPTY: ExerciseDraft = {
  name: '',
  primaryMuscle: 'peitoral',
  secondaryMuscles: [],
  equipment: [],
  category: 'composto',
  description: '',
  instructions: [],
  commonMistakes: [],
  precautions: [],
  alternatives: [],
  laterality: 'bilateral',
  sideUnit: null,
};

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

function Chips<T extends string>({ values, selected, onToggle, labels, label }: { values: readonly T[]; selected: T[]; onToggle: (v: T) => void; labels: Record<T, string>; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={selected.includes(v)}
          onClick={() => onToggle(v)}
          className={`min-h-10 rounded-full border px-3 text-sm ${selected.includes(v) ? 'border-accent bg-accent text-on-accent' : 'border-line bg-card'}`}
        >
          {labels[v]}
        </button>
      ))}
    </div>
  );
}

export default function ExerciseEditPage() {
  const { id } = useParams();
  const isNew = !id;
  const [draft, setDraft] = useState<ExerciseDraft>(EMPTY);
  const [text, setText] = useState({ instructions: '', mistakes: '', precautions: '' });
  const [loaded, setLoaded] = useState(isNew);
  const [saving, setSaving] = useState(false);
  const all = useExercises();
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    if (!id) return;
    void db.exercises.get(id).then((e) => {
      if (!e) return;
      const { name, primaryMuscle, secondaryMuscles, equipment, category, description, instructions, commonMistakes, precautions, alternatives } = e;
      setDraft({
        name,
        primaryMuscle,
        secondaryMuscles,
        equipment,
        category,
        description,
        instructions,
        commonMistakes,
        precautions,
        alternatives,
        laterality: e.laterality ?? 'bilateral',
        sideUnit: e.sideUnit ?? null,
      });
      setText({ instructions: instructions.join('\n'), mistakes: commonMistakes.join('\n'), precautions: precautions.join('\n') });
      setLoaded(true);
    });
  }, [id]);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function save() {
    const full: ExerciseDraft = {
      ...draft,
      instructions: lines(text.instructions),
      commonMistakes: lines(text.mistakes),
      precautions: lines(text.precautions),
    };
    const err = validateExerciseDraft(full);
    if (err) return toast(err, 'error');
    setSaving(true);
    try {
      if (isNew) {
        const ex = await createExercise(full);
        toast('Exercício criado.');
        navigate(`/exercicios/${ex.id}`, { replace: true });
      } else {
        await updateExercise(id!, full);
        toast('Exercício atualizado. O histórico não é alterado.');
        navigate(-1);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao salvar.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <PageHeader title="Exercício" back />;

  return (
    <div className="animate-fade-in pb-6">
      <PageHeader title={isNew ? 'Novo exercício' : 'Editar exercício'} back />
      <div className="flex flex-col gap-4">
        <Field label="Nome">
          <input className={inputClass} value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Grupo muscular principal">
          <select className={inputClass} value={draft.primaryMuscle} onChange={(e) => setDraft({ ...draft, primaryMuscle: e.target.value as MuscleGroup })}>
            {MUSCLE_GROUPS.map((m) => (
              <option key={m} value={m}>
                {MUSCLE_LABELS[m]}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <span className="mb-1 block text-sm text-muted">Músculos secundários</span>
          <Chips
            label="Músculos secundários"
            values={MUSCLE_GROUPS.filter((m) => m !== draft.primaryMuscle)}
            selected={draft.secondaryMuscles}
            labels={MUSCLE_LABELS}
            onToggle={(v) => setDraft({ ...draft, secondaryMuscles: toggle(draft.secondaryMuscles, v) })}
          />
        </div>
        <div>
          <span className="mb-1 block text-sm text-muted">Equipamento</span>
          <Chips label="Equipamento" values={EQUIPMENT_LIST} selected={draft.equipment} labels={EQUIPMENT_LABELS} onToggle={(v: Equipment) => setDraft({ ...draft, equipment: toggle(draft.equipment, v) })} />
        </div>
        <div>
          <span className="mb-1 block text-sm text-muted">Categoria</span>
          <Segmented<ExerciseCategory>
            label="Categoria"
            value={draft.category}
            onChange={(v) => setDraft({ ...draft, category: v })}
            options={(Object.keys(CATEGORY_LABELS) as ExerciseCategory[]).map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
          />
        </div>
        <div>
          <span className="mb-1 block text-sm text-muted">Execução</span>
          <Segmented<Laterality>
            label="Lateralidade"
            value={draft.laterality ?? 'bilateral'}
            onChange={(v) => setDraft({ ...draft, laterality: v, sideUnit: v === 'unilateral' ? (draft.sideUnit ?? 'lado') : null })}
            options={[
              { value: 'bilateral', label: 'Bilateral' },
              { value: 'unilateral', label: 'Unilateral (um lado por vez)' },
            ]}
          />
          {draft.laterality === 'unilateral' && (
            <div className="mt-2">
              <Segmented<SideUnit>
                label="Contagem por"
                value={draft.sideUnit ?? 'lado'}
                onChange={(v) => setDraft({ ...draft, sideUnit: v })}
                options={SIDE_UNITS.map((u) => ({ value: u, label: `por ${SIDE_UNIT_LABELS[u]}` }))}
              />
              <p className="mt-1 text-xs text-muted">Ex.: "2 séries de 10 por braço" = cada série tem 10 repetições de cada lado.</p>
            </div>
          )}
        </div>
        <Field label="Descrição">
          <textarea className={`${inputClass} min-h-20`} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
        </Field>
        <Field label="Instruções de execução" hint="Uma instrução por linha.">
          <textarea className={`${inputClass} min-h-28`} value={text.instructions} onChange={(e) => setText({ ...text, instructions: e.target.value })} />
        </Field>
        <Field label="Erros comuns" hint="Um por linha.">
          <textarea className={`${inputClass} min-h-20`} value={text.mistakes} onChange={(e) => setText({ ...text, mistakes: e.target.value })} />
        </Field>
        <Field label="Cuidados importantes" hint="Um por linha.">
          <textarea className={`${inputClass} min-h-20`} value={text.precautions} onChange={(e) => setText({ ...text, precautions: e.target.value })} />
        </Field>
        <div>
          <span className="mb-1 block text-sm text-muted">Exercícios substitutos</span>
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-2xl border border-line p-2">
            {(all ?? [])
              .filter((e) => e.id !== id && !e.archived)
              .map((e) => (
                <label key={e.id} className="flex min-h-11 items-center gap-3 rounded-xl px-2">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--app-accent)]"
                    checked={draft.alternatives.includes(e.id)}
                    onChange={() => setDraft({ ...draft, alternatives: toggle(draft.alternatives, e.id) })}
                  />
                  <span className="text-sm">{e.name}</span>
                </label>
              ))}
          </div>
        </div>
        <Button variant="primary" size="lg" full disabled={saving} onClick={() => void save()}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
