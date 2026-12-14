import { Link, useNavigate } from 'react-router';
import { ChevronRight, Plus } from 'lucide-react';
import { usePhases, useSettings, useToday } from '@/hooks/useData';
import { Badge, IconButton, PageHeader } from '@/components/common/ui';
import { phaseWeekNumber } from '@/utils/date';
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
