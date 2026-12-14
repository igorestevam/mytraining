import type { ReactNode } from 'react';
import { Pause, Play, RotateCcw, SkipForward, TimerReset } from 'lucide-react';
import type { RestTimerState } from '@/types';
import { getRestProgress, getRestRemainingMs } from '@/services/timerService';
import { formatCountdown } from '@/utils/format';

export type RestAction = 'pause' | 'resume' | 'restart' | 'skip' | 'minus15' | 'plus15' | 'plus30' | 'dismiss';

/** Cronômetro de descanso com anel de progresso. Cálculo sempre por timestamp (endsAt). */
export function RestTimer({
  timer,
  now,
  exerciseName,
  onAction,
  sessionPaused,
}: {
  timer: RestTimerState;
  now: number;
  exerciseName?: string;
  onAction: (a: RestAction) => void;
  sessionPaused: boolean;
}) {
  const remaining = getRestRemainingMs(timer, now);
  const progress = getRestProgress(timer, now);
  const finished = timer.status === 'finished' || remaining <= 0;
  const R = 34;
  const C = 2 * Math.PI * R;

  return (
    <section
      aria-label="Cronômetro de descanso"
      className={`rounded-3xl border p-3 shadow-xl ${finished ? 'border-success/60 bg-success/15' : 'border-line bg-surface'}`}
    >
      <div className="flex items-center gap-3">
        <div className="relative size-20 shrink-0">
          <svg viewBox="0 0 80 80" className="size-20 -rotate-90" aria-hidden>
            <circle cx="40" cy="40" r={R} fill="none" stroke="var(--app-line)" strokeWidth="7" />
            <circle
              cx="40"
              cy="40"
              r={R}
              fill="none"
              stroke={finished ? 'var(--app-success)' : 'var(--app-accent)'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * progress}
            />
          </svg>
          <span
            className={`tabular absolute inset-0 flex items-center justify-center text-lg font-bold ${finished ? 'text-success' : ''} ${timer.status === 'paused' ? 'animate-pulse-soft' : ''}`}
            role="timer"
            aria-live="off"
            data-testid="rest-remaining"
          >
            {formatCountdown(remaining)}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            {finished ? 'Descanso concluído!' : timer.status === 'paused' ? 'Descanso pausado' : 'Descansando'}
          </div>
          <div className="truncate text-xs text-muted">
            {finished ? 'Pronto para a próxima série.' : sessionPaused ? 'Treino pausado' : (exerciseName ?? '')}
          </div>
          <div className="mt-2 flex gap-1.5">
            {!finished && (
              <>
                <RestBtn label="Remover 15 segundos" onClick={() => onAction('minus15')}>−15</RestBtn>
                <RestBtn label="Adicionar 15 segundos" onClick={() => onAction('plus15')}>+15</RestBtn>
              </>
            )}
            <RestBtn label="Adicionar 30 segundos" onClick={() => onAction('plus30')}>+30</RestBtn>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          {finished ? (
            <>
              <IconBtn label="Reiniciar descanso" onClick={() => onAction('restart')}>
                <TimerReset className="size-5" />
              </IconBtn>
              <IconBtn label="Fechar cronômetro de descanso" onClick={() => onAction('dismiss')} primary>
                <SkipForward className="size-5" />
              </IconBtn>
            </>
          ) : (
            <>
              {timer.status === 'paused' ? (
                <IconBtn label="Retomar descanso" onClick={() => onAction('resume')} disabled={sessionPaused}>
                  <Play className="size-5" />
                </IconBtn>
              ) : (
                <IconBtn label="Pausar descanso" onClick={() => onAction('pause')}>
                  <Pause className="size-5" />
                </IconBtn>
              )}
              <IconBtn label="Reiniciar descanso" onClick={() => onAction('restart')}>
                <RotateCcw className="size-5" />
              </IconBtn>
              <IconBtn label="Pular descanso" onClick={() => onAction('skip')} primary>
                <SkipForward className="size-5" />
              </IconBtn>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function RestBtn({ children, onClick, label }: { children: string; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="tabular min-h-10 min-w-12 rounded-xl border border-line bg-card px-2 text-sm font-semibold active:bg-card-hover"
    >
      {children}
    </button>
  );
}

function IconBtn({ children, onClick, label, primary, disabled }: { children: ReactNode; onClick: () => void; label: string; primary?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`flex size-11 items-center justify-center rounded-xl disabled:opacity-40 ${primary ? 'bg-accent text-on-accent' : 'bg-card'}`}
    >
      {children}
    </button>
  );
}
