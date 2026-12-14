import { Link, useNavigate } from 'react-router';
import { ChevronRight, Plus } from 'lucide-react';
import { usePhases, useSettings, useToday } from '@/hooks/useData';
import { Badge, IconButton, PageHeader } from '@/components/common/ui';
import { formatShortDate, phaseWeekNumber } from '@/utils/date';
import { estimatePhaseTimeline } from '@/utils/phaseTimeline';
import { createPhase } from '@/services/programService';

export default function PhasesPage() {
  const phases = usePhases();
  const settings = useSettings();
  const today = useToday();
  const navigate = useNavigate();
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Fases do programa"
        back
        actions={
          <IconButton
            label="Criar nova fase"
            icon={Plus}
            variant="primary"
            onClick={() => void createPhase('Nova fase').then((p) => navigate(`/fases/${p.id}`))}
          />
        }
      />
      <p className="mb-4 text-sm text-muted">
        As fases são modelos editáveis. A troca de fase nunca acontece automaticamente — você decide quando avançar, permanecer ou voltar.
      </p>
      {phases && settings && <PhaseTimeline phases={phases} activePhaseId={settings.activePhaseId} startedAt={settings.phaseStartedAt} today={today} />}
      <ul className="flex flex-col gap-2">
        {phases?.map((p) => {
          const active = p.id === settings?.activePhaseId;
          const week = active && settings?.phaseStartedAt ? phaseWeekNumber(settings.phaseStartedAt, today) : null;
          return (
            <li key={p.id}>
              <Link to={`/fases/${p.id}`} className={`flex items-center gap-3 rounded-2xl border bg-card p-4 active:bg-card-hover ${active ? 'border-accent' : 'border-line'}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.name}</span>
                    {active && <Badge tone="accent">Ativa · semana {week}</Badge>}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{p.objective || p.description}</p>
                  <p className="mt-1 text-xs text-muted">
                    Duração sugerida: {p.suggestedDurationWeeks} semanas · {p.workoutTemplateIds.length} ficha(s)
                  </p>
                </div>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PhaseTimeline({
  phases,
  activePhaseId,
  startedAt,
  today,
}: {
  phases: NonNullable<ReturnType<typeof usePhases>>;
  activePhaseId: string | null;
  startedAt: string | null;
  today: string;
}) {
  const timeline = estimatePhaseTimeline(phases, activePhaseId, startedAt, today);
  if (!timeline.some((t) => t.start)) return null;
  const last = timeline[timeline.length - 1];
  return (
    <section aria-labelledby="timeline-title" className="mb-4 rounded-3xl border border-line bg-card p-4">
      <h2 id="timeline-title" className="font-semibold">
        Cronograma estimado
      </h2>
      <ol className="mt-3 flex flex-col gap-2" data-testid="phase-timeline">
        {timeline.map((t) => (
          <li key={t.phaseId} className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="font-medium">{t.name}</span>
              {t.status === 'active' && <Badge tone="accent" className="ml-2">Atual</Badge>}
              {t.extended && <span className="block text-xs text-warning">Prolongada além do período sugerido — tudo bem.</span>}
            </span>
            <span className="tabular shrink-0 text-right text-muted">
              {t.status === 'done' ? 'Concluída' : t.start && t.end ? `${formatShortDate(t.start)} – ${formatShortDate(t.end)}` : '—'}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted">
        Datas de referência para planejamento. Não há avanço automático: se você permanecer mais tempo em uma fase, as datas
        seguintes são recalculadas a partir da mudança efetiva.{last ? ` ${last.name} pode ser mantida após a semana 12.` : ''}
      </p>
    </section>
  );
}
