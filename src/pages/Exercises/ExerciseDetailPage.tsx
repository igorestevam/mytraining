import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, ListPlus, Pencil, Trash2 } from 'lucide-react';
import { db } from '@/db';
import { useExercises, useSettings, useTemplates, usePhases } from '@/hooks/useData';
import { Badge, Button, Card, PageHeader, SectionTitle } from '@/components/common/ui';
import { VideoManager } from '@/components/exercises/VideoManager';
import { CATEGORY_LABELS, EQUIPMENT_LABELS, MUSCLE_LABELS } from '@/constants';
import { deleteExercise, getExerciseUsage, setExerciseArchived } from '@/services/exerciseService';
import { addExerciseToTemplate } from '@/services/programService';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';

export default function ExerciseDetailPage() {
  const { id = '' } = useParams();
  const exercise = useLiveQuery(async () => (await db.exercises.get(id)) ?? null, [id]);
  const all = useExercises();
  const templates = useTemplates();
  const phases = usePhases();
  const settings = useSettings();
  const usage = useLiveQuery(() => getExerciseUsage(id), [id, templates?.length]);
  const navigate = useNavigate();
  const { confirm, choose } = useDialog();
  const toast = useToast();

  if (exercise === undefined) return <PageHeader title="Exercício" back />;
  if (exercise === null) {
    return (
      <div>
        <PageHeader title="Exercício" back />
        <p className="text-muted">Exercício não encontrado.</p>
      </div>
    );
  }

  const alternatives = exercise.alternatives.map((a) => all?.find((e) => e.id === a)).filter(Boolean);

  async function addToTemplate() {
    if (!exercise || !templates || !phases) return;
    const opts = templates
      .map((t) => ({ t, p: phases.find((p) => p.id === t.phaseId) }))
      .sort((a, b) => (a.p?.order ?? 99) - (b.p?.order ?? 99))
      .map(({ t, p }) => ({ value: t.id, label: t.name, description: p?.name }));
    const picked = await choose({ title: 'Adicionar a qual ficha?', options: opts });
    if (!picked) return;
    await addExerciseToTemplate(picked, exercise, settings?.defaultRestSeconds ?? 120);
    toast('Exercício adicionado à ficha.');
  }

  async function onDelete() {
    if (!exercise || !usage) return;
    if (usage.templates.length || usage.sessions) {
      const ok = await confirm({
        title: 'Arquivar em vez de excluir',
        message: `Este exercício está em ${usage.templates.length} ficha(s) e ${usage.sessions} treino(s) do histórico. Para preservar seu histórico ele não pode ser excluído, mas pode ser arquivado (fica oculto da biblioteca).`,
        confirmLabel: 'Arquivar exercício',
      });
      if (ok) {
        await setExerciseArchived(exercise.id, true);
        toast('Exercício arquivado.');
      }
      return;
    }
    const ok = await confirm({
      title: 'Excluir exercício?',
      message: 'Esta ação remove o exercício e seu vídeo deste aparelho.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteExercise(exercise.id);
      toast('Exercício excluído.');
      navigate('/exercicios', { replace: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao excluir.', 'error');
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={exercise.name}
        back
        actions={<Button size="sm" icon={Pencil} onClick={() => navigate(`/exercicios/${exercise.id}/editar`)}>Editar</Button>}
      />
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="accent">{MUSCLE_LABELS[exercise.primaryMuscle]}</Badge>
        {exercise.secondaryMuscles.map((m) => (
          <Badge key={m}>{MUSCLE_LABELS[m]}</Badge>
        ))}
        <Badge>{CATEGORY_LABELS[exercise.category]}</Badge>
        {exercise.equipment.map((e) => (
          <Badge key={e}>{EQUIPMENT_LABELS[e]}</Badge>
        ))}
        {exercise.laterality === 'unilateral' && <Badge tone="accent">Unilateral · por {exercise.sideUnit ?? 'lado'}</Badge>}
        {exercise.archived && <Badge tone="warning">Arquivado</Badge>}
        {exercise.unavailable && <Badge tone="warning">Equipamento indisponível na academia</Badge>}
      </div>
      {exercise.unavailable && (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm text-muted">
          Este exercício depende de um equipamento que não está disponível na sua academia. Ele foi mantido por causa do histórico e
          dos vídeos; as fichas padrão usam alternativas.
        </p>
      )}
      {exercise.description && <p className="mt-3 text-muted">{exercise.description}</p>}

      <SectionTitle>Vídeo de execução</SectionTitle>
      <VideoManager exercise={exercise} />

      {exercise.instructions.length > 0 && (
        <>
          <SectionTitle>Como executar</SectionTitle>
          <Card>
            <ol className="list-decimal space-y-2 pl-5">
              {exercise.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </Card>
        </>
      )}
      {exercise.commonMistakes.length > 0 && (
        <>
          <SectionTitle>Erros comuns</SectionTitle>
          <Card>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              {exercise.commonMistakes.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
      {exercise.precautions.length > 0 && (
        <>
          <SectionTitle>Cuidados importantes</SectionTitle>
          <Card className="border-warning/30">
            <ul className="list-disc space-y-1 pl-5 text-muted">
              {exercise.precautions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">Em caso de dúvida sobre a execução, procure um profissional de educação física.</p>
          </Card>
        </>
      )}
      {alternatives.length > 0 && (
        <>
          <SectionTitle>Alternativas</SectionTitle>
          <ul className="flex flex-col gap-2">
            {alternatives.map((a) => (
              <li key={a!.id}>
                <Link to={`/exercicios/${a!.id}`} className="block rounded-2xl border border-line bg-card p-3 active:bg-card-hover">
                  {a!.name}
                  <span className="block text-sm text-muted">{MUSCLE_LABELS[a!.primaryMuscle]}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            As alternativas não são necessariamente equivalentes do ponto de vista biomecânico e podem ter estímulo e dificuldade
            diferentes. Não use substituições para tratar dor ou lesão — em caso de dor, interrompa e procure avaliação profissional.
          </p>
        </>
      )}

      <SectionTitle>Uso</SectionTitle>
      <Card>
        {usage?.templates.length ? (
          <ul className="space-y-1">
            {usage.templates.map((t) => (
              <li key={t.id}>
                <Link to={`/fichas/${t.id}`} className="text-accent-text underline">
                  {t.name}
                </Link>{' '}
                <span className="text-xs text-muted">({phases?.find((p) => p.id === t.phaseId)?.name})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">Não está em nenhuma ficha.</p>
        )}
        <p className="mt-2 text-sm text-muted">Presente em {usage?.sessions ?? 0} treino(s) do histórico.</p>
      </Card>

      <div className="mt-6 flex flex-col gap-2">
        <Button full icon={ListPlus} onClick={() => void addToTemplate()}>
          Adicionar a uma ficha
        </Button>
        {exercise.archived ? (
          <Button full icon={ArchiveRestore} onClick={() => void setExerciseArchived(exercise.id, false).then(() => toast('Exercício restaurado.'))}>
            Desarquivar
          </Button>
        ) : (
          <Button full icon={Archive} onClick={() => void setExerciseArchived(exercise.id, true).then(() => toast('Exercício arquivado.'))}>
            Arquivar
          </Button>
        )}
        <Button full icon={Trash2} variant="danger" onClick={() => void onDelete()}>
          Excluir exercício
        </Button>
      </div>
    </div>
  );
}
