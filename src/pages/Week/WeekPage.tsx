import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  CalendarCheck,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Copy,
  ListOrdered,
  MoveRight,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db';
import { useOpenSession, usePhases, usePlanContext, useSessionsBetween, useSettings, useTemplates, useToday } from '@/hooks/useData';
import {
  clearOverride,
  computeDayState,
  countPlannedWorkouts,
  moveWorkout,
  resolveWeekPlan,
  setDayWorkout,
  swapDays,
  type EditScope,
} from '@/services/scheduleService';
import { duplicateTemplate } from '@/services/programService';
import { addDays, formatDayMonth, mondayOf, phaseWeekNumber } from '@/utils/date';
import { WEEKDAY_LABELS } from '@/constants';
import { Badge, Button, IconButton, PageHeader, Sheet } from '@/components/common/ui';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { useStartWorkout } from '@/hooks/useStartWorkout';
import { estimateTemplateMinutes, totalPlannedSets } from '@/utils/estimate';
import type { DayPlan, DayState, WorkoutTemplate } from '@/types';

const STATE_UI: Record<DayState, { label: string; icon: typeof CheckCircle2; cls: string }> = {
  planned: { label: 'Programado', icon: CalendarClock, cls: 'text-accent-text' },
  rest: { label: 'Descanso', icon: BedDouble, cls: 'text-muted' },
  in_progress: { label: 'Em andamento', icon: PlayCircle, cls: 'text-accent-text' },
  completed: { label: 'Concluído', icon: CheckCircle2, cls: 'text-success' },
  partial: { label: 'Parcialmente concluído', icon: CircleDashed, cls: 'text-warning' },
  missed: { label: 'Não realizado', icon: XCircle, cls: 'text-danger' },
};

export default function WeekPage() {
  const today = useToday();
  const [anchor, setAnchor] = useState(() => mondayOf(today));
  const [selected, setSelected] = useState<string | null>(null);
  const settings = useSettings();
  const phases = usePhases();
  const templates = useTemplates();
  const open = useOpenSession();
  const ctx = usePlanContext(settings?.activePhaseId, settings?.phaseStartedAt);
  const sessions = useSessionsBetween(anchor, addDays(anchor, 6));
  const navigate = useNavigate();
  const { choose, confirm } = useDialog();
  const toast = useToast();
  const start = useStartWorkout();
  const phaseTemplates = useLiveQuery(
    () => (settings?.activePhaseId ? db.templates.where('phaseId').equals(settings.activePhaseId).toArray() : Promise.resolve([] as WorkoutTemplate[])),
    [settings?.activePhaseId],
  );

  const plans = useMemo(() => (ctx ? resolveWeekPlan(anchor, ctx) : []), [ctx, anchor]);
  if (!settings || !phases || !templates || !ctx || !sessions) return <div aria-busy="true" className="py-20" />;

  const phase = phases.find((p) => p.id === settings.activePhaseId);
  const phaseId = phase?.id ?? null;
  const weekNumber = settings.phaseStartedAt ? phaseWeekNumber(settings.phaseStartedAt, anchor) : null;
  const tpl = (id: string | null) => templates.find((t) => t.id === id);
  const stateOf = (p: DayPlan) =>
    computeDayState(p, sessions.filter((s) => s.workoutDate === p.date), today, settings.phaseStartedAt);
  const selectedPlan = plans.find((p) => p.date === selected) ?? null;
  const planned = countPlannedWorkouts(plans);
  const done = sessions.filter((s) => s.status === 'completed').length;
  const options = (phaseTemplates ?? []).map((t) => ({ value: t.id, label: t.name }));

  async function askScope(): Promise<EditScope | null> {
    return choose<EditScope>({
      title: 'Aplicar a alteração a…',
      options: [
        { value: 'week', label: 'Somente nesta semana', description: 'Ajuste pontual; as próximas semanas não mudam.', primary: true },
        { value: 'permanent', label: 'Todas as semanas', description: 'Altera a programação permanente da fase.' },
      ],
    });
  }

  async function pickDay(title: string, exclude: string, onlyFuture = false): Promise<string | null> {
    return choose({
      title,
      options: plans
        .filter((p) => p.date !== exclude && (!onlyFuture || p.date >= today))
        .map((p) => ({
          value: p.date,
          label: `${WEEKDAY_LABELS[p.weekday]}, ${formatDayMonth(p.date)}`,
          description: p.isRestDay ? 'Descanso' : (tpl(p.templateId)?.name ?? ''),
        })),
    });
  }

  const wrap = async (fn: () => Promise<void>, msg: string) => {
    try {
      await fn();
      toast(msg);
      setSelected(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível alterar.', 'error');
    }
  };

  async function onMove(p: DayPlan, reschedule = false) {
    const target = await pickDay(reschedule ? 'Reagendar para qual dia?' : 'Mover para qual dia?', p.date, reschedule);
    if (!target) return;
    const scope = reschedule ? 'week' : await askScope();
    if (!scope) return;
    await wrap(() => moveWorkout(p.date, target, scope, phaseId, ctx!), 'Treino movido.');
  }
  async function onSwap(p: DayPlan) {
    const target = await pickDay('Trocar com qual dia?', p.date);
    if (!target) return;
    const scope = await askScope();
    if (!scope) return;
    await wrap(() => swapDays(p.date, target, scope, phaseId, ctx!), 'Dias trocados.');
  }
  async function onAdd(p: DayPlan) {
    if (!options.length) return toast('Esta fase não tem fichas. Crie uma em Fases.', 'warning');
    const t = await choose({ title: 'Qual treino adicionar?', options });
    if (!t) return;
    const scope = await askScope();
    if (!scope) return;
    await wrap(() => setDayWorkout(p.date, t, scope, phaseId), 'Treino adicionado.');
  }
  async function onRemove(p: DayPlan) {
    const scope = await askScope();
    if (!scope) return;
    await wrap(() => setDayWorkout(p.date, null, scope, phaseId), 'Dia definido como descanso.');
  }
  async function onDuplicate(templateId: string) {
    const ok = await confirm({ title: 'Duplicar ficha?', message: 'Uma cópia independente da ficha será criada na fase atual.', confirmLabel: 'Duplicar' });
    if (!ok) return;
    const copy = await duplicateTemplate(templateId);
    toast('Ficha duplicada.');
    navigate(`/fichas/${copy.id}`);
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Semana"
        subtitle={`${formatDayMonth(anchor)} – ${formatDayMonth(addDays(anchor, 6))}${weekNumber ? ` · semana ${weekNumber} da fase` : ''}`}
        actions={
          <>
            <IconButton label="Semana anterior" icon={ChevronLeft} onClick={() => setAnchor(addDays(anchor, -7))} />
            <IconButton label="Próxima semana" icon={ChevronRight} onClick={() => setAnchor(addDays(anchor, 7))} />
          </>
        }
      />
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm text-muted">
          {done} de {planned} treinos realizados {planned > 0 && done >= planned && <Badge tone="success">Semana completa</Badge>}
        </span>
        {anchor !== mondayOf(today) && (
          <Button size="sm" variant="ghost" onClick={() => setAnchor(mondayOf(today))}>
            Ir para hoje
          </Button>
        )}
      </div>

      <ul className="flex flex-col gap-2" aria-label="Dias da semana">
        {plans.map((p) => {
          const state = stateOf(p);
          const ui = STATE_UI[state];
          const Icon = ui.icon;
          const session = sessions.find((s) => s.workoutDate === p.date && s.status === 'completed');
          const name = session?.workoutNameSnapshot ?? tpl(p.templateId)?.name;
          const isToday = p.date === today;
          return (
            <li key={p.date}>
              <button
                type="button"
                onClick={() => setSelected(p.date)}
                className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left active:bg-card-hover ${isToday ? 'border-accent' : 'border-line'}`}
              >
                <div className="w-12 text-center">
                  <div className="text-xs text-muted">{WEEKDAY_LABELS[p.weekday].slice(0, 3)}</div>
                  <div className="text-xl font-bold">{p.date.slice(8)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{state === 'rest' ? 'Descanso' : (name ?? 'Treino')}</div>
                  <div className={`flex items-center gap-1 text-sm ${ui.cls}`}>
                    <Icon className="size-4" aria-hidden /> {ui.label}
                    {p.overridden && <span className="text-xs text-muted"> · ajustado</span>}
                    {isToday && <span className="text-xs text-muted"> · hoje</span>}
                  </div>
                </div>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <details className="mt-4 rounded-2xl bg-surface p-3 text-sm text-muted">
        <summary className="cursor-pointer font-medium text-fg">Legenda</summary>
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {Object.entries(STATE_UI).map(([k, v]) => (
            <li key={k} className={`flex items-center gap-1 ${v.cls}`}>
              <v.icon className="size-4" aria-hidden /> {v.label}
            </li>
          ))}
        </ul>
        <p className="mt-2">Descanso programado não é falha. Treinos perdidos não são transferidos automaticamente — reagende se quiser.</p>
      </details>

      {selectedPlan && (
        <Sheet open onClose={() => setSelected(null)} title={`${WEEKDAY_LABELS[selectedPlan.weekday]}, ${formatDayMonth(selectedPlan.date)}`}>
          {(() => {
            const p = selectedPlan;
            const state = stateOf(p);
            const t = tpl(p.templateId);
            const daySessions = sessions.filter((s) => s.workoutDate === p.date && s.status === 'completed');
            return (
              <div className="flex flex-col gap-2">
                <Badge tone={state === 'completed' ? 'success' : state === 'missed' ? 'danger' : state === 'partial' ? 'warning' : 'neutral'} className="self-start">
                  {STATE_UI[state].label}
                </Badge>
                {t ? (
                  <div className="rounded-2xl bg-card p-3">
                    <div className="font-semibold">{t.name}</div>
                    <div className="text-sm text-muted">
                      {t.exercises.length} exercícios · {totalPlannedSets(t)} séries · ~{estimateTemplateMinutes(t)} min
                    </div>
                  </div>
                ) : (
                  <p className="text-muted">Dia de descanso.</p>
                )}
                {daySessions.map((s) => (
                  <Button key={s.id} full onClick={() => navigate(`/historico/${s.id}`)} icon={CheckCircle2}>
                    Ver treino realizado ({s.summary?.completionPercent ?? 0}%)
                  </Button>
                ))}
                {t && p.date === today && !open && daySessions.length === 0 && (
                  <Button variant="primary" size="lg" full icon={Play} onClick={() => void start(t.id)}>
                    Iniciar treino
                  </Button>
                )}
                {t && p.date <= today && daySessions.length === 0 && (
                  <Button full icon={CalendarCheck} onClick={() => navigate(`/historico/registrar?data=${p.date}&ficha=${t.id}`)}>
                    Registrar treino realizado
                  </Button>
                )}
                {t && p.date !== today && !open && (
                  <Button full icon={Play} onClick={() => void start(t.id, { manual: true, confirmMessage: 'Este treino está programado para outro dia. Deseja iniciá-lo hoje?' })}>
                    Fazer este treino hoje
                  </Button>
                )}
                {t && <Button full icon={Pencil} onClick={() => navigate(`/fichas/${t.id}`)}>Ver / editar ficha</Button>}
                {t && <Button full icon={ListOrdered} onClick={() => navigate(`/fichas/${t.id}`)}>Reorganizar exercícios</Button>}
                {t && state === 'missed' && (
                  <Button full variant="primary" icon={MoveRight} onClick={() => void onMove(p, true)}>
                    Reagendar nesta semana
                  </Button>
                )}
                {t && <Button full icon={MoveRight} onClick={() => void onMove(p)}>Mover para outro dia</Button>}
                <Button full icon={Shuffle} onClick={() => void onSwap(p)}>Trocar com outro dia</Button>
                {!t && <Button full icon={Plus} onClick={() => void onAdd(p)}>Adicionar treino</Button>}
                {t && <Button full icon={Copy} onClick={() => void onDuplicate(t.id)}>Duplicar ficha</Button>}
                {t && <Button full icon={Trash2} variant="danger" onClick={() => void onRemove(p)}>Remover treino (descanso)</Button>}
                {p.overridden && (
                  <Button full icon={RotateCcw} variant="ghost" onClick={() => void wrap(() => clearOverride(p.date), 'Dia restaurado para a programação da fase.')}>
                    Desfazer ajuste deste dia
                  </Button>
                )}
              </div>
            );
          })()}
        </Sheet>
      )}
    </div>
  );
}
