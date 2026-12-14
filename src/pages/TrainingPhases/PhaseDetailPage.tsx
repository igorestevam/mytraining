import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRightCircle, ChevronRight, Copy, Pencil, Play, Plus, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { db } from '@/db';
import { usePhases, useSettings, useToday } from '@/hooks/useData';
import { Badge, Button, Card, Field, PageHeader, ProgressBar, SectionTitle, Segmented, Sheet, Stepper, inputClass } from '@/components/common/ui';
import { WEEKDAY_LABELS } from '@/constants';
import { addDays, mondayOf, phaseWeekNumber } from '@/utils/date';
import { countPlannedWorkouts, resolveWeekPlan, setScheduleEntry } from '@/services/scheduleService';
import {
  activatePhase,
  createTemplate,
  currentPhase3Split,
  deletePhase,
  duplicatePhase,
  restartPhase,
  savePhase,
  setPhase3Split,
} from '@/services/programService';
import type { Phase3Split } from '@/db/seed/program';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import type { TrainingPhase, Weekday } from '@/types';

const QUESTIONS = [
  'Consigo executar os movimentos adequadamente?',
  'Estou me recuperando entre sessões?',
  'Consigo realizar as séries propostas?',
  'Estou mantendo regularidade?',
  'Tenho disponibilidade para aumentar a frequência?',
  'Estou sem dores preocupantes durante os exercícios?',
];

export default function PhaseDetailPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const phase = useLiveQuery(async () => (await db.phases.get(id)) ?? null, [id]);
  const phases = usePhases();
  const settings = useSettings();
  const today = useToday();
  const templates = useLiveQuery(() => db.templates.where('phaseId').equals(id).toArray(), [id]);
  const schedule = useLiveQuery(() => db.schedule.where('phaseId').equals(id).sortBy('weekday'), [id]);
  const sessions = useLiveQuery(() => db.sessions.where('phaseId').equals(id).toArray(), [id]);
  const overrides = useLiveQuery(() => db.overrides.toArray(), []);
  const [editOpen, setEditOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const navigate = useNavigate();
  const { confirm } = useDialog();
  const toast = useToast();

  useEffect(() => {
    if (params.get('revisar') === '1') {
      setReviewOpen(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const isActive = settings?.activePhaseId === id;
  const week = isActive && settings?.phaseStartedAt ? phaseWeekNumber(settings.phaseStartedAt, today) : null;

  const progress = useMemo(() => {
    if (!isActive || !settings?.phaseStartedAt || !schedule || !overrides || !sessions) return null;
    const ctx = { entries: schedule, overrides: new Map(overrides.map((o) => [o.date, o])), phaseStartedAt: settings.phaseStartedAt };
    let planned = 0;
    for (let ws = mondayOf(settings.phaseStartedAt); ws <= today; ws = addDays(ws, 7)) {
      planned += resolveWeekPlan(ws, ctx).filter((d) => !d.isRestDay && d.date >= settings.phaseStartedAt! && d.date <= today).length;
    }
    const done = sessions.filter((s) => s.status === 'completed' && s.workoutDate >= settings.phaseStartedAt!).length;
    const perWeek = countPlannedWorkouts(resolveWeekPlan(today, ctx));
    return { planned, done, perWeek };
  }, [isActive, settings?.phaseStartedAt, schedule, overrides, sessions, today]);

  if (phase === undefined || !phases) return <PageHeader title="Fase" back="/fases" />;
  if (phase === null) return <PageHeader title="Fase não encontrada" back="/fases" />;

  const ordered = [...phases].sort((a, b) => a.order - b.order);
  const pos = ordered.findIndex((p) => p.id === id);
  const activePos = ordered.findIndex((p) => p.id === settings?.activePhaseId);
  const next = isActive ? ordered[pos + 1] : undefined;
  const prev = isActive ? ordered[pos - 1] : undefined;
  const tname = (tid: string | null) => templates?.find((t) => t.id === tid)?.name;

  async function activate(target: TrainingPhase, verb: string) {
    const ok = await confirm({
      title: `${verb}: ${target.name}?`,
      message:
        'A semana 1 da fase começa nesta semana e as datas estimadas das fases seguintes são recalculadas a partir de agora. Seu histórico e suas fichas são preservados. Não é preciso compensar treinos perdidos com treinos extras.',
      confirmLabel: verb,
    });
    if (!ok) return;
    await activatePhase(target.id, today);
    toast(`${target.name} ativada.`);
    setReviewOpen(false);
    navigate('/');
  }

  async function onSplit(v: Phase3Split | 'custom') {
    if (v === 'custom') return;
    const ok = await confirm({
      title: v === 'full_body' ? 'Usar Full Body em 3 dias?' : 'Usar Upper/Lower em 4 dias?',
      message:
        v === 'full_body'
          ? 'Os dias de treino da Fase 3 passam a ser segunda, quarta e sexta com Full Body A/B alternados. Histórico e fichas são preservados.'
          : 'Os dias de treino da Fase 3 passam a ser segunda (Upper A), terça (Lower A), quinta (Upper B) e sexta (Lower B). Histórico e fichas são preservados.',
      confirmLabel: 'Aplicar divisão',
    });
    if (!ok) return;
    await setPhase3Split(v);
    toast('Dias de treino da Fase 3 atualizados.');
  }

  async function onDayChange(weekday: Weekday, value: string) {
    if (value === 'rest') return setScheduleEntry(id, weekday, null);
    const [a, b] = value.split('|');
    await setScheduleEntry(id, weekday, a!, b || null);
  }

  const dayOptions = (() => {
    const list = templates ?? [];
    const opts: Array<{ value: string; label: string }> = [{ value: 'rest', label: 'Descanso' }];
    for (const t of list) opts.push({ value: t.id, label: t.name });
    for (const a of list) for (const b of list) if (a.id !== b.id) opts.push({ value: `${a.id}|${b.id}`, label: `${a.shortName || a.name} / ${b.shortName || b.name} (alterna)` });
    return opts;
  })();

  return (
    <div className="animate-fade-in">
      <PageHeader title={phase.name} back="/fases" actions={<Button size="sm" icon={Pencil} onClick={() => setEditOpen(true)}>Editar</Button>} />
      <div className="flex flex-wrap gap-2">
        {isActive ? <Badge tone="accent">Fase ativa · semana {week}</Badge> : <Badge>Inativa</Badge>}
        <Badge>Duração sugerida: {phase.suggestedDurationWeeks} semanas</Badge>
      </div>
      {phase.objective && <p className="mt-3 font-medium">{phase.objective}</p>}
      {phase.description && <p className="mt-2 text-sm text-muted">{phase.description}</p>}

      {progress && (
        <Card className="mt-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted">Treinos realizados na fase</span>
            <span className="tabular font-bold">
              {progress.done} de {progress.planned} programados
            </span>
          </div>
          <ProgressBar className="mt-2" value={progress.planned ? (progress.done / progress.planned) * 100 : 0} label="Treinos realizados na fase" />
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-sm text-muted">Semanas</span>
            <span className="tabular font-bold">
              {week} de {phase.suggestedDurationWeeks}
            </span>
          </div>
          <ProgressBar className="mt-2" value={((week ?? 0) / phase.suggestedDurationWeeks) * 100} label="Semanas da fase" />
          <p className="mt-2 text-xs text-muted">{progress.perWeek} treino(s) por semana na programação atual.</p>
        </Card>
      )}

      {phase.effortGuidelines && (
        <>
          <SectionTitle>Orientação de esforço</SectionTitle>
          <Card>
            <p className="text-sm">{phase.effortGuidelines}</p>
            <p className="mt-2 text-xs text-muted">O RIR é uma estimativa subjetiva — especialmente no início. Falha muscular não é obrigatória.</p>
          </Card>
        </>
      )}
      {phase.progressionGuidelines && (
        <>
          <SectionTitle>Progressão</SectionTitle>
          <Card>
            <p className="text-sm">{phase.progressionGuidelines}</p>
          </Card>
        </>
      )}

      <SectionTitle
        action={
          <button type="button" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-accent-text" onClick={() => void createTemplate(id, 'Novo treino').then((t) => navigate(`/fichas/${t.id}`))}>
            <Plus className="size-4" aria-hidden /> Nova ficha
          </button>
        }
      >
        Fichas
      </SectionTitle>
      <ul className="flex flex-col gap-2">
        {templates?.map((t) => (
          <li key={t.id}>
            <Link to={`/fichas/${t.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3 active:bg-card-hover">
              <div className="flex-1">
                <div className="font-semibold">{t.name}</div>
                <div className="text-sm text-muted">{t.exercises.length} exercícios</div>
              </div>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
        {templates?.length === 0 && <p className="text-sm text-muted">Nenhuma ficha nesta fase.</p>}
      </ul>

      <SectionTitle>Dias de treino</SectionTitle>
      {id === 'phase-3' && schedule && templates?.some((t) => t.id === 'p3-fb-a') && templates.some((t) => t.id === 'p3-upper-a') && (
        <div className="mb-3">
          <Segmented<Phase3Split | 'custom'>
            label="Divisão da Fase 3"
            value={currentPhase3Split(schedule) ?? 'custom'}
            onChange={(v) => void onSplit(v)}
            options={[
              { value: 'upper_lower', label: 'Upper/Lower · 4 dias' },
              { value: 'full_body', label: 'Full Body · 3 dias' },
            ]}
          />
          <p className="mt-1 text-xs text-muted">
            Se quatro dias forem excessivos ou incompatíveis com sua rotina, mantenha o Full Body em 3 dias (A/B alternados).
          </p>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {schedule?.map((s) => {
          const value = s.isRestDay || !s.workoutTemplateId ? 'rest' : s.alternatingWeekRule === 'alternate' && s.alternateTemplateId ? `${s.workoutTemplateId}|${s.alternateTemplateId}` : s.workoutTemplateId;
          return (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-2 pl-3">
              <span className="w-20 text-sm font-medium">{WEEKDAY_LABELS[s.weekday].replace('-feira', '')}</span>
              <select className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-2 text-sm" value={value} onChange={(e) => void onDayChange(s.weekday, e.target.value)} aria-label={`Treino de ${WEEKDAY_LABELS[s.weekday]}`}>
                {dayOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
                {value !== 'rest' && !dayOptions.some((o) => o.value === value) && <option value={value}>{tname(s.workoutTemplateId) ?? value}</option>}
              </select>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">"Alterna" usa a primeira ficha nas semanas ímpares e a segunda nas semanas pares da fase (ex.: ABA / BAB).</p>

      <SectionTitle>Ações</SectionTitle>
      <div className="flex flex-col gap-2">
        {!isActive && (
          <Button full variant="primary" icon={Play} onClick={() => void activate(phase, activePos >= 0 && pos < activePos ? 'Retornar a esta fase' : 'Ativar esta fase')}>
            {activePos >= 0 && pos < activePos ? 'Retornar a esta fase' : 'Ativar esta fase'}
          </Button>
        )}
        {isActive && next && (
          <Button full variant="primary" icon={ArrowRightCircle} onClick={() => setReviewOpen(true)}>
            Avaliar avanço para {next.name.split(' — ')[0]}
          </Button>
        )}
        {isActive && prev && (
          <Button full icon={Undo2} onClick={() => void activate(prev, 'Retornar à fase anterior')}>
            Retornar à fase anterior
          </Button>
        )}
        {isActive && (
          <Button
            full
            icon={RotateCcw}
            onClick={async () => {
              const ok = await confirm({ title: 'Reiniciar a fase?', message: 'A contagem de semanas volta para a semana 1 a partir de hoje. O histórico é preservado.', confirmLabel: 'Reiniciar fase' });
              if (ok) {
                await restartPhase(id, today);
                toast('Fase reiniciada.');
              }
            }}
          >
            Reiniciar fase
          </Button>
        )}
        <Button full icon={Copy} onClick={() => void duplicatePhase(id).then((p) => { toast('Fase duplicada.'); navigate(`/fases/${p.id}`); })}>
          Duplicar fase
        </Button>
        {!isActive && (
          <Button
            full
            variant="danger"
            icon={Trash2}
            onClick={async () => {
              const ok = await confirm({ title: 'Excluir fase?', message: 'As fichas e a programação desta fase serão excluídas. Treinos do histórico são preservados.', confirmLabel: 'Excluir fase', danger: true });
              if (!ok) return;
              try {
                await deletePhase(id);
                navigate('/fases', { replace: true });
              } catch (e) {
                toast(e instanceof Error ? e.message : 'Erro', 'error');
              }
            }}
          >
            Excluir fase
          </Button>
        )}
      </div>

      <EditPhaseSheet open={editOpen} phase={phase} onClose={() => setEditOpen(false)} />

      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} title="Hora de avançar?">
        <p className="text-sm text-muted">
          Reflita sobre as perguntas abaixo. Elas ajudam na decisão, mas não são diagnóstico médico nem autorização clínica. É
          possível permanecer mais tempo na fase atual; dias de descanso não são falhas e não é preciso treinar mais para compensar.
        </p>
        <ReflectionChecklist />
        <div className="mt-4 flex flex-col gap-2">
          {next && (
            <Button variant="primary" size="lg" full onClick={() => void activate(next, 'Avançar')}>
              Avançar para {next.name}
            </Button>
          )}
          <Button
            size="lg"
            full
            onClick={() => {
              void db.settings.update('user', { phaseReviewDismissedAt: Date.now() });
              setReviewOpen(false);
              toast('Você permanece na fase atual.');
            }}
          >
            Permanecer nesta fase
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function ReflectionChecklist() {
  const [checked, setChecked] = useState<boolean[]>(QUESTIONS.map(() => false));
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {QUESTIONS.map((q, i) => (
        <li key={q}>
          <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-card px-3 py-2">
            <input type="checkbox" className="size-5 shrink-0 accent-[var(--app-accent)]" checked={checked[i]} onChange={() => setChecked(checked.map((c, j) => (j === i ? !c : c)))} />
            <span className="text-sm">{q}</span>
          </label>
        </li>
      ))}
      {checked.some((c) => !c) && <li className="text-xs text-muted">Se alguma resposta for "não", permanecer na fase atual é uma ótima escolha.</li>}
    </ul>
  );
}

function EditPhaseSheet({ open, phase, onClose }: { open: boolean; phase: TrainingPhase; onClose: () => void }) {
  const [draft, setDraft] = useState(phase);
  const toast = useToast();
  useEffect(() => {
    if (open) setDraft(phase);
  }, [open, phase]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Editar fase"
      footer={
        <Button
          variant="primary"
          size="lg"
          full
          onClick={() =>
            void savePhase(draft)
              .then(() => {
                toast('Fase salva.');
                onClose();
              })
              .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Erro', 'error'))
          }
        >
          Salvar
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <input className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Objetivo">
          <textarea className={`${inputClass} min-h-16`} value={draft.objective} onChange={(e) => setDraft({ ...draft, objective: e.target.value })} />
        </Field>
        <Field label="Descrição">
          <textarea className={`${inputClass} min-h-20`} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
        </Field>
        <Stepper label="Duração sugerida (semanas)" value={draft.suggestedDurationWeeks} min={1} max={104} onChange={(v) => setDraft({ ...draft, suggestedDurationWeeks: v })} />
        <Field label="Orientações de esforço">
          <textarea className={`${inputClass} min-h-20`} value={draft.effortGuidelines} onChange={(e) => setDraft({ ...draft, effortGuidelines: e.target.value })} />
        </Field>
        <Field label="Orientações de progressão">
          <textarea className={`${inputClass} min-h-20`} value={draft.progressionGuidelines} onChange={(e) => setDraft({ ...draft, progressionGuidelines: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  );
}
