import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarCheck, ChevronRight, History as HistoryIcon } from 'lucide-react';
import { useCompletedSessions, usePhases, usePlanContext, useSettings, useToday } from '@/hooks/useData';
import { Badge, Card, EmptyState, PageHeader, Segmented, SectionTitle, inputClass } from '@/components/common/ui';
import { ConsistencyCalendar, MuscleBars, StatTile, WeeklyFrequencyChart } from '@/components/charts/Charts';
import {
  computeMuscleDistribution,
  computeOverview,
  computeWeeklyFrequency,
  consistencyGrid,
  trainedDays,
} from '@/services/statisticsService';
import { countPlannedWorkouts, resolveWeekPlan } from '@/services/scheduleService';
import { addDays, endOfMonth, formatMonthYear, formatShortDate, mondayOf, startOfMonth } from '@/utils/date';
import { formatDuration } from '@/utils/format';
import { DIFFICULTY_LABELS } from '@/constants';
import type { WorkoutSession } from '@/types';

type Tab = 'treinos' | 'estatisticas';
type Period = 'all' | 'week' | 'month' | 'custom';

export default function HistoryPage() {
  const [tab, setTab] = useState<Tab>('treinos');
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Histórico"
        actions={
          <Link to="/historico/registrar" className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-accent-text">
            <CalendarCheck className="size-4" aria-hidden /> Registrar
          </Link>
        }
      />
      <Segmented
        label="Seção do histórico"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'treinos', label: 'Treinos' },
          { value: 'estatisticas', label: 'Estatísticas' },
        ]}
      />
      {tab === 'treinos' ? <SessionsList /> : <StatsView />}
    </div>
  );
}

function SessionsList() {
  const sessions = useCompletedSessions();
  const phases = usePhases();
  const today = useToday();
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState(addDays(today, -30));
  const [to, setTo] = useState(today);
  const [workout, setWorkout] = useState('');
  const [phase, setPhase] = useState('');

  const workoutNames = useMemo(() => [...new Set((sessions ?? []).map((s) => s.workoutNameSnapshot))].sort(), [sessions]);
  const filtered = useMemo(() => {
    let range: [string, string] | null = null;
    if (period === 'week') range = [mondayOf(today), addDays(mondayOf(today), 6)];
    if (period === 'month') range = [startOfMonth(today), endOfMonth(today)];
    if (period === 'custom') range = [from <= to ? from : to, from <= to ? to : from];
    return (sessions ?? [])
      .filter((s) => !range || (s.workoutDate >= range[0] && s.workoutDate <= range[1]))
      .filter((s) => !workout || s.workoutNameSnapshot === workout)
      .filter((s) => !phase || s.phaseId === phase)
      .sort((a, b) => (b.finishedAt ?? b.startedAt) - (a.finishedAt ?? a.startedAt));
  }, [sessions, period, from, to, workout, phase, today]);

  const groups = useMemo(() => {
    const m = new Map<string, WorkoutSession[]>();
    for (const s of filtered) {
      const k = s.workoutDate.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()];
  }, [filtered]);

  if (!sessions) return <div aria-busy="true" className="py-20" />;
  if (sessions.length === 0) {
    return (
      <EmptyState icon={HistoryIcon} title="Seu histórico começa aqui">
        Os treinos finalizados aparecem nesta tela. Treinos cancelados não são registrados.
      </EmptyState>
    );
  }

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <select className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm" value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Período">
          <option value="all">Todo o período</option>
          <option value="week">Esta semana</option>
          <option value="month">Este mês</option>
          <option value="custom">Personalizado</option>
        </select>
        <select className="min-h-11 rounded-2xl border border-line bg-card px-3 text-sm" value={workout} onChange={(e) => setWorkout(e.target.value)} aria-label="Tipo de treino">
          <option value="">Todos os treinos</option>
          {workoutNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <select className="col-span-2 min-h-11 rounded-2xl border border-line bg-card px-3 text-sm" value={phase} onChange={(e) => setPhase(e.target.value)} aria-label="Fase de treinamento">
          <option value="">Todas as fases</option>
          {phases?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {period === 'custom' && (
          <>
            <label className="text-xs text-muted">
              De
              <input type="date" className={`${inputClass} mt-1 py-2`} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </label>
            <label className="text-xs text-muted">
              Até
              <input type="date" className={`${inputClass} mt-1 py-2`} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">{filtered.length} treino(s) encontrado(s)</p>
      {groups.map(([month, list]) => (
        <section key={month}>
          <SectionTitle>{formatMonthYear(`${month}-01`)}</SectionTitle>
          <ul className="flex flex-col gap-2">
            {list.map((s) => (
              <li key={s.id}>
                <Link to={`/historico/${s.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3 active:bg-card-hover">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{s.workoutNameSnapshot}</div>
                    <div className="text-sm text-muted">
                      {formatShortDate(s.workoutDate)} · {s.durationMs === null ? 'duração não informada' : formatDuration(s.durationMs)}
                      {s.retroactive ? ' · registrado depois' : ''} · {s.summary?.completedSets ?? 0}/{s.summary?.plannedSets ?? 0} séries
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge tone={(s.summary?.completionPercent ?? 0) >= 100 ? 'success' : 'warning'}>{s.summary?.completionPercent ?? 0}%</Badge>
                      {s.perceivedDifficulty && <Badge>{DIFFICULTY_LABELS[s.perceivedDifficulty]}</Badge>}
                      {s.phaseNameSnapshot && <Badge>{s.phaseNameSnapshot.split(' — ')[0]}</Badge>}
                    </div>
                  </div>
                  <ChevronRight className="size-5 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function StatsView() {
  const sessions = useCompletedSessions();
  const settings = useSettings();
  const today = useToday();
  const ctx = usePlanContext(settings?.activePhaseId, settings?.phaseStartedAt);
  const [range, setRange] = useState<'week' | '4w'>('week');

  if (!sessions || !ctx) return <div aria-busy="true" className="py-20" />;
  const o = computeOverview(sessions, today);
  const monday = mondayOf(today);
  const trackingStart = settings?.phaseStartedAt ?? null;
  // Semanas inteiramente anteriores ao início do programa não têm treinos programados.
  const freq = computeWeeklyFrequency(sessions, today, 8, (ws) =>
    trackingStart && addDays(ws, 6) < trackingStart ? 0 : countPlannedWorkouts(resolveWeekPlan(ws, ctx)),
  );
  const dist = computeMuscleDistribution(sessions, range === 'week' ? monday : addDays(monday, -21), addDays(monday, 6));
  const grid = consistencyGrid(today, 12);
  const completeWeeks = freq.filter((f) => f.complete).length;
  // Avalia apenas semanas encerradas (ou a atual, se já estiver completa).
  const evaluatedWeeks = freq.filter((f) => f.planned > 0 && (f.complete || f.weekStart < monday)).length;

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <StatTile label="Treinos nesta semana" value={String(o.weekCount)} />
        <StatTile label="Treinos neste mês" value={String(o.monthCount)} />
        <StatTile label="Total de treinos" value={String(o.total)} />
        <StatTile label="Tempo total treinado" value={formatDuration(o.totalDurationMs)} />
        <StatTile
          label="Duração média"
          value={o.total > o.sessionsWithoutDuration ? formatDuration(o.averageDurationMs) : '—'}
          hint={o.sessionsWithoutDuration ? `${o.sessionsWithoutDuration} treino(s) sem duração informada não entram na média` : undefined}
        />
        <StatTile label="Séries realizadas" value={String(o.totalSets)} />
        <StatTile label="Conclusão média" value={`${o.averageCompletion}%`} />
        <StatTile label="Frequência semanal" value={o.averagePerWeek.toLocaleString('pt-BR')} hint="treinos por semana (média)" />
      </div>

      <SectionTitle>Frequência semanal</SectionTitle>
      <Card>
        <p className="mb-2 text-sm text-muted">
          {evaluatedWeeks > 0
            ? `${completeWeeks} de ${evaluatedWeeks} semana(s) completa(s). `
            : 'Ainda não há semanas encerradas para avaliar. '}
          Uma semana é completa quando os treinos programados foram feitos — dias de
          descanso não contam como falha.
        </p>
        <WeeklyFrequencyChart data={freq} />
        <p className="mt-1 text-xs text-muted">Treinos programados calculados com o cronograma atual da fase ativa.</p>
      </Card>

      <SectionTitle>Calendário de consistência</SectionTitle>
      <Card>
        <ConsistencyCalendar grid={grid} trained={trainedDays(sessions)} today={today} />
      </Card>

      <SectionTitle>Séries diretas por grupo muscular</SectionTitle>
      <Card>
        <div className="mb-3">
          <Segmented
            label="Período da distribuição"
            value={range}
            onChange={setRange}
            options={[
              { value: 'week', label: 'Esta semana' },
              { value: '4w', label: 'Últimas 4 semanas' },
            ]}
          />
        </div>
        <MuscleBars data={dist} />
      </Card>
      <p className="mt-4 text-xs text-muted">
        O MyTraining mede consistência e execução dos treinos. Ele não estima massa muscular, gordura corporal ou calorias.
      </p>
    </div>
  );
}
