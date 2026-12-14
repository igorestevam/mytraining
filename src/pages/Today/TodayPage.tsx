import { Link, useNavigate } from 'react-router';
import {
  BedDouble,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Layers,
  ListTree,
  Play,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { useMemo } from 'react';
import { db } from '@/db';
import {
  useExerciseMap,
  useOpenSession,
  usePhases,
  usePlanContext,
  useSessionsBetween,
  useSettings,
  useTemplates,
  useToday,
} from '@/hooks/useData';
import { useStartWorkout } from '@/hooks/useStartWorkout';
import { resolveDayPlan, resolveWeekPlan, countPlannedWorkouts } from '@/services/scheduleService';
import { addDays, formatDayMonth, phaseWeekNumber, weekdayOf, mondayOf } from '@/utils/date';
import { formatDuration } from '@/utils/format';
import { estimateTemplateMinutes, totalPlannedSets } from '@/utils/estimate';
import { WEEKDAY_LABELS, WEEKDAY_SHORT } from '@/constants';
import { Badge, Button, Card, ProgressBar, SectionTitle } from '@/components/common/ui';
import { TemplateExerciseList, templateMuscles } from '@/components/workout/TemplateExerciseList';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import { applyRepRangeProgression, repRangeChanges } from '@/services/programService';
import { ProgramUpdateCard } from '@/components/common/ProgramUpdateCard';
import type { WorkoutTemplate } from '@/types';

export function TodayPage() {
  const today = useToday();
  const settings = useSettings();
  const phases = usePhases();
  const templates = useTemplates();
  const exercises = useExerciseMap();
  const open = useOpenSession();
  const ctx = usePlanContext(settings?.activePhaseId, settings?.phaseStartedAt);
  const weekStart = mondayOf(today);
  const weekSessions = useSessionsBetween(weekStart, addDays(weekStart, 6));
  const start = useStartWorkout();
  const navigate = useNavigate();
  const { choose, confirm } = useDialog();
  const toast = useToast();

  const phase = phases?.find((p) => p.id === settings?.activePhaseId) ?? null;
  const weekNumber = settings?.phaseStartedAt ? phaseWeekNumber(settings.phaseStartedAt, today) : 1;

  const plan = ctx ? resolveDayPlan(today, ctx) : null;
  const weekPlan = useMemo(() => (ctx ? resolveWeekPlan(today, ctx) : []), [ctx, today]);
  const template = templates?.find((t) => t.id === plan?.templateId) ?? null;
  const completedToday = (weekSessions ?? [])
    .filter((s) => s.status === 'completed' && s.workoutDate === today)
    .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
  const plannedDone = template ? completedToday.find((s) => s.workoutTemplateId === template.id) : completedToday[0];

  if (!settings || !phases || !templates || !exercises || !ctx || !weekSessions || open === undefined) {
    return <div className="py-20" aria-busy="true" />;
  }

  const plannedCount = countPlannedWorkouts(weekPlan);
  const doneThisWeek = weekSessions.filter((s) => s.status === 'completed').length;
  const doneDates = new Set(weekSessions.filter((s) => s.status === 'completed').map((s) => s.workoutDate));
  const greeting = settings.displayName ? `Bom treino, ${settings.displayName}!` : 'Bom treino!';
  const weekdayLabel = WEEKDAY_LABELS[weekdayOf(today)];

  const phaseTemplates = templates.filter((t) => t.phaseId === phase?.id);
  const rangeProg = phase?.repRangeProgression ?? null;
  const canRaiseRanges =
    !!rangeProg && weekNumber >= rangeProg.fromWeek && repRangeChanges(phaseTemplates, exercises, rangeProg) > 0;
  const optionalWeek = !!phase?.optionalExtraSetsUntilWeek && weekNumber <= phase.optionalExtraSetsUntilWeek;
  // Dias programados desta semana (até hoje) sem treino registrado — permite registrar depois.
  const unregistered = weekPlan.filter(
    (d) =>
      !d.isRestDay &&
      d.templateId &&
      d.date < today &&
      (!settings.phaseStartedAt || d.date >= settings.phaseStartedAt) &&
      !doneDates.has(d.date),
  );
  const phaseOverdue =
    !!phase &&
    weekNumber > phase.suggestedDurationWeeks &&
    (!settings.phaseReviewDismissedAt || Date.now() - settings.phaseReviewDismissedAt > 7 * 86_400_000);

  const nextWorkouts = (() => {
    if (!ctx) return [];
    const list: Array<{ date: string; template: WorkoutTemplate }> = [];
    for (let i = 1; i <= 10 && list.length < 3; i++) {
      const d = addDays(today, i);
      const p = resolveDayPlan(d, ctx);
      const t = templates.find((x) => x.id === p.templateId);
      if (t) list.push({ date: d, template: t });
    }
    return list;
  })();

  async function startManual() {
    const options = (phaseTemplates.length ? phaseTemplates : templates ?? []).map((t) => ({ value: t.id, label: t.name }));
    const picked = await choose({
      title: 'Qual treino você quer fazer?',
      message: 'Hoje é um dia de recuperação. Descansar também faz parte do progresso — treine somente se estiver bem recuperado.',
      options,
    });
    if (picked) {
      await start(picked, {
        manual: true,
        confirmTitle: 'Treinar no dia de descanso?',
        confirmMessage: 'Não é preciso treinar para manter uma sequência. Confirme apenas se estiver se sentindo recuperado.',
      });
    }
  }

  async function repeatWorkout(t: WorkoutTemplate) {
    await start(t.id, {
      manual: true,
      confirmTitle: 'Repetir este treino?',
      confirmMessage: 'Você já concluiu este treino hoje. Uma nova sessão será criada e registrada separadamente no histórico.',
    });
  }

  async function raiseRanges() {
    if (!phase || !rangeProg) return;
    const ok = await confirm({
      title: 'Aplicar as novas faixas de repetições?',
      message: `Faça isso apenas se estiver se recuperando bem entre as sessões. As fichas desta fase passarão para ${rangeProg.composto[0]}–${rangeProg.composto[1]} repetições nos exercícios compostos e ${rangeProg.isolado[0]}–${rangeProg.isolado[1]} nos isolados. Exercícios por tempo e de core não mudam. Você pode ajustar exercício por exercício depois.`,
      confirmLabel: 'Aplicar faixas',
    });
    if (!ok) return;
    const n = await applyRepRangeProgression(phase.id);
    toast(`${n} exercício(s) atualizados nas fichas da fase.`);
  }

  return (
    <div className="animate-fade-in">
      <header className="pt-4">
        <p className="text-sm font-medium text-accent-text">{greeting}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">
          {weekdayLabel}, <span className="text-muted">{formatDayMonth(today)}</span>
        </h1>
        {phase ? (
          <Link to={`/fases/${phase.id}`} className="mt-2 inline-flex items-center gap-2">
            <Badge tone="accent">{phase.name}</Badge>
            <Badge>
              Semana {weekNumber}
              {weekNumber <= phase.suggestedDurationWeeks ? ` de ${phase.suggestedDurationWeeks}` : ''}
            </Badge>
          </Link>
        ) : (
          <Link to="/fases" className="mt-2 inline-block text-sm text-warning underline">
            Nenhuma fase ativa — escolher fase
          </Link>
        )}
      </header>

      <ProgramUpdateCard />

      {open && (
        <Card className="mt-5 border-accent/50">
          <div className="flex items-center gap-3">
            <Flame className="size-6 text-accent-text" aria-hidden />
            <div className="flex-1">
              <div className="font-semibold">{open.status === 'paused' ? 'Treino pausado' : 'Treino em andamento'}</div>
              <div className="text-sm text-muted">{open.workoutNameSnapshot}</div>
            </div>
            <Button variant="primary" onClick={() => navigate('/treino')}>
              Continuar
            </Button>
          </div>
        </Card>
      )}

      {/* Treino concluído hoje */}
      {!open && plannedDone && (
        <Card className="mt-5 border-success/40">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="size-8 text-success" aria-hidden />
            <div>
              <h2 className="text-xl font-bold">Treino concluído!</h2>
              <p className="text-sm text-muted">{plannedDone.workoutNameSnapshot}</p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            <Stat label="Duração" value={plannedDone.durationMs === null ? '—' : formatDuration(plannedDone.durationMs)} />
            <Stat label="Exercícios" value={`${plannedDone.summary?.exercisesCompleted ?? 0}/${plannedDone.summary?.exercisesTotal ?? 0}`} />
            <Stat label="Séries" value={`${plannedDone.summary?.completedSets ?? 0}/${plannedDone.summary?.plannedSets ?? 0}`} />
          </dl>
          <div className="mt-4 flex gap-2">
            <Button full onClick={() => navigate(`/historico/${plannedDone.id}`)}>
              Ver resumo
            </Button>
            {template && (
              <Button full variant="outline" icon={RotateCcw} onClick={() => void repeatWorkout(template)}>
                Repetir
              </Button>
            )}
          </div>
          <p className="mt-3 text-sm text-muted">Agora é hora de recuperar: alimentação, hidratação e sono contam muito.</p>
          {nextWorkouts[0] && (
            <p className="mt-3 flex items-center gap-2 rounded-2xl bg-surface p-3 text-sm" data-testid="next-workout">
              <CalendarClock className="size-5 shrink-0 text-muted" aria-hidden />
              <span>
                Próximo treino: <strong>{nextWorkouts[0].template.name}</strong> — {WEEKDAY_LABELS[weekdayOf(nextWorkouts[0].date)].toLowerCase()},{' '}
                {formatDayMonth(nextWorkouts[0].date)}
              </span>
            </p>
          )}
        </Card>
      )}

      {/* Treino programado */}
      {!plannedDone && template && (
        <section className="mt-5" aria-labelledby="today-workout">
          <Card className="overflow-hidden p-0">
            <div className="bg-gradient-to-br from-accent/20 to-transparent p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">
                Treino de hoje{plan?.overridden ? ' · ajustado' : ''}
              </p>
              <h2 id="today-workout" className="mt-1 text-2xl font-bold">
                {template.name}
              </h2>
              <p className="mt-1 text-sm text-muted">{templateMuscles(template, exercises).join(' · ')}</p>
              <dl className="mt-4 grid grid-cols-3 gap-2">
                <Stat icon={Dumbbell} label="Exercícios" value={String(template.exercises.length)} />
                <Stat icon={Layers} label="Séries" value={String(totalPlannedSets(template))} />
                <Stat icon={Clock} label="Duração" value={`~${estimateTemplateMinutes(template)} min`} />
              </dl>
            </div>
            <div className="p-4 pt-2">
              <Button
                variant="primary"
                size="xl"
                full
                icon={Play}
                disabled={!!open || template.exercises.length === 0}
                onClick={() => void start(template.id)}
              >
                Iniciar treino
              </Button>
              {template.exercises.length === 0 && (
                <p className="mt-2 text-center text-sm text-warning">Esta ficha não tem exercícios. Edite-a para começar.</p>
              )}
              {!open && (
                <Link
                  to={`/historico/registrar?data=${today}&ficha=${template.id}`}
                  className="mt-3 flex min-h-11 items-center justify-center gap-2 text-sm font-medium text-accent-text"
                >
                  <CalendarCheck className="size-4" aria-hidden /> Já treinei hoje sem o cronômetro — registrar
                </Link>
              )}
            </div>
          </Card>
          {optionalWeek && (
            <p className="mt-3 rounded-2xl bg-surface p-3 text-sm text-muted">
              <strong className="text-fg">Semana {weekNumber}:</strong> a 2ª série de cada exercício é opcional, conforme sua
              adaptação e recuperação. Fazer apenas 1 série não é falha.
            </p>
          )}
          {phase?.effortGuidelines && (
            <p className="mt-3 rounded-2xl bg-surface p-3 text-sm text-muted">
              <strong className="text-fg">Esforço:</strong> {phase.effortGuidelines}
            </p>
          )}
          <SectionTitle
            action={
              <Link to={`/fichas/${template.id}`} className="text-sm font-medium text-accent-text">
                Editar ficha
              </Link>
            }
          >
            Exercícios
          </SectionTitle>
          <TemplateExerciseList template={template} exercises={exercises} />
        </section>
      )}

      {/* Dia de descanso */}
      {!plannedDone && !template && (
        <Card className="mt-5">
          <BedDouble className="size-10 text-accent-text" aria-hidden />
          <h2 className="mt-3 text-2xl font-bold">Hoje é dia de recuperação.</h2>
          <p className="mt-2 text-muted">
            É no descanso que o corpo se adapta ao treino. Durma bem, alimente-se de forma suficiente (com fontes de proteína ao
            longo do dia) e mantenha-se hidratado. Caminhadas leves são bem-vindas.
          </p>
          {nextWorkouts.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted">Próximos treinos</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {nextWorkouts.map(({ date, template: t }) => (
                  <li key={date} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                    <CalendarClock className="size-5 text-muted" aria-hidden />
                    <span className="flex-1">
                      <span className="block font-medium">{t.name}</span>
                      <span className="block text-sm text-muted">
                        {WEEKDAY_LABELS[weekdayOf(date)]}, {formatDayMonth(date)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-5 flex flex-col gap-2">
            <Button full onClick={() => navigate('/semana')} icon={CalendarClock}>
              Ver a semana
            </Button>
            <Button full variant="ghost" onClick={() => void startManual()} disabled={!!open}>
              Treinar mesmo assim
            </Button>
          </div>
        </Card>
      )}

      {unregistered.length > 0 && (
        <Card className="mt-4">
          <h3 className="font-semibold">Treino não registrado</h3>
          <p className="mt-1 text-sm text-muted">
            Se você treinou e não usou o cronômetro, registre o que foi feito. Se não treinou, tudo bem — não é preciso compensar.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {unregistered.map((d) => (
              <li key={d.date}>
                <Link
                  to={`/historico/registrar?data=${d.date}&ficha=${d.templateId}`}
                  className="flex min-h-11 items-center gap-3 rounded-2xl bg-surface p-3 text-sm"
                >
                  <CalendarCheck className="size-5 shrink-0 text-accent-text" aria-hidden />
                  <span className="flex-1">
                    Registrar {templates.find((t) => t.id === d.templateId)?.name ?? 'treino'} de{' '}
                    {WEEKDAY_LABELS[d.weekday].toLowerCase()}, {formatDayMonth(d.date)}
                  </span>
                  <ChevronRight className="size-4 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {completedToday.length > 0 && !plannedDone && (
        <p className="mt-3 text-center text-sm text-muted">Você também concluiu {completedToday.length} treino(s) extra hoje.</p>
      )}

      {/* Progresso semanal */}
      <SectionTitle
        action={
          <Link to="/semana" className="inline-flex items-center text-sm font-medium text-accent-text">
            Semana <ChevronRight className="size-4" aria-hidden />
          </Link>
        }
      >
        Progresso semanal
      </SectionTitle>
      <Card>
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-bold">
            {Math.min(doneThisWeek, Math.max(plannedCount, doneThisWeek))}
            <span className="text-base font-normal text-muted"> de {plannedCount} treinos</span>
          </span>
          {plannedCount > 0 && doneThisWeek >= plannedCount && <Badge tone="success">Semana completa</Badge>}
        </div>
        <ProgressBar className="mt-3" value={plannedCount ? (doneThisWeek / plannedCount) * 100 : 0} label="Progresso semanal" />
        <ul className="mt-4 grid grid-cols-7 gap-1 text-center" aria-label="Dias da semana">
          {weekPlan.map((d) => {
            const done = doneDates.has(d.date);
            const isToday = d.date === today;
            return (
              <li key={d.date} className="flex flex-col items-center gap-1">
                <span className={`text-[11px] ${isToday ? 'font-bold text-fg' : 'text-muted'}`}>{WEEKDAY_SHORT[d.weekday]}</span>
                <span
                  className={`flex size-8 items-center justify-center rounded-full text-xs ${
                    done
                      ? 'bg-success text-white'
                      : d.isRestDay
                        ? 'bg-surface text-muted'
                        : isToday
                          ? 'border-2 border-accent'
                          : 'border border-line'
                  }`}
                  aria-label={`${WEEKDAY_LABELS[d.weekday]}: ${done ? 'treino concluído' : d.isRestDay ? 'descanso' : 'treino programado'}`}
                >
                  {done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : d.isRestDay ? '–' : '•'}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      {canRaiseRanges && rangeProg && (
        <Card className="mt-4">
          <div className="flex gap-3">
            <TrendingUp className="size-6 shrink-0 text-accent-text" aria-hidden />
            <div>
              <h3 className="font-semibold">Semanas {rangeProg.fromWeek} e {rangeProg.fromWeek + 1}: evoluir as repetições?</h3>
              <p className="mt-1 text-sm text-muted">
                Se estiver se recuperando bem, você pode evoluir gradualmente para {rangeProg.composto[0]}–{rangeProg.composto[1]}{' '}
                repetições nos compostos e {rangeProg.isolado[0]}–{rangeProg.isolado[1]} nos isolados. É opcional.
              </p>
              <Button className="mt-3" size="sm" onClick={() => void raiseRanges()}>
                Aplicar faixas {rangeProg.composto[0]}–{rangeProg.composto[1]} / {rangeProg.isolado[0]}–{rangeProg.isolado[1]}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {phaseOverdue && phase && (
        <Card className="mt-4 border-accent/40">
          <h3 className="font-semibold">Período sugerido da fase concluído</h3>
          <p className="mt-1 text-sm text-muted">
            Você está na semana {weekNumber} de {phase.name}. Avance somente se fizer sentido para você — permanecer na fase também
            é uma ótima opção.
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="primary" onClick={() => navigate(`/fases/${phase.id}?revisar=1`)}>
              Avaliar progressão
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void db.settings.update('user', { phaseReviewDismissedAt: Date.now() })}
            >
              Lembrar depois
            </Button>
          </div>
        </Card>
      )}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Link to="/guia" className="flex items-center gap-2 rounded-2xl border border-line bg-card p-4 text-sm font-medium active:bg-card-hover">
          <BookOpen className="size-5 shrink-0 text-accent-text" aria-hidden /> Guia de treinamento
        </Link>
        <Link to="/fases" className="flex items-center gap-2 rounded-2xl border border-line bg-card p-4 text-sm font-medium active:bg-card-hover">
          <ListTree className="size-5 shrink-0 text-accent-text" aria-hidden /> Fases do programa
        </Link>
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof Clock }) {
  return (
    <div className="rounded-2xl bg-bg/60 p-2 text-center">
      {Icon && <Icon className="mx-auto mb-1 size-4 text-muted" aria-hidden />}
      <dd className="tabular text-lg font-bold">{value}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}
