import { Link } from 'react-router';
import { Pause, Play } from 'lucide-react';
import type { WorkoutSession } from '@/types';
import { useNow } from '@/hooks/useNow';
import { getActiveDurationMs } from '@/services/timerService';
import { computeSummary } from '@/services/workoutService';
import { formatHMS } from '@/utils/format';

/** Indicador de treino em andamento visível em qualquer aba. */
export function ActiveSessionPill({ session }: { session: WorkoutSession }) {
  const now = useNow(1000, session.status === 'active');
  const pct = computeSummary(session).completionPercent;
  const paused = session.status === 'paused';
  return (
    <div className="fixed inset-x-0 z-40 px-3" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 4.5rem)' }}>
      <Link
        to="/treino"
        className="mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-accent px-4 py-3 text-on-accent shadow-lg shadow-black/30 active:scale-[0.99]"
        aria-label={`Voltar ao treino em andamento: ${session.workoutNameSnapshot}`}
      >
        {paused ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{paused ? 'Treino pausado' : 'Treino em andamento'}</div>
          <div className="truncate text-xs opacity-80">
            {session.workoutNameSnapshot} · {pct}%
          </div>
        </div>
        <span className="tabular text-lg font-bold">{formatHMS(getActiveDurationMs(session, now))}</span>
      </Link>
    </div>
  );
}
