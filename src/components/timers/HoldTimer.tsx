import { useEffect, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { playBeep, unlockAudio, vibrate } from '@/utils/feedback';
import { Button } from '@/components/common/ui';

/**
 * Cronômetro de execução isométrica (ex.: prancha). Independente do cronômetro total
 * do treino e do descanso: calculado por timestamps, sem acumular erro de intervalos.
 */
export interface HoldState {
  /** Tempo acumulado de execução enquanto pausado/parado. */
  accumulatedMs: number;
  /** Início do trecho em execução (null quando parado). */
  runningSince: number | null;
}

export const HOLD_IDLE: HoldState = { accumulatedMs: 0, runningSince: null };

export function holdElapsedMs(s: HoldState, now: number): number {
  return s.accumulatedMs + (s.runningSince !== null ? Math.max(0, now - s.runningSince) : 0);
}

export function startHold(s: HoldState, now: number): HoldState {
  return s.runningSince !== null ? s : { ...s, runningSince: now };
}

export function pauseHold(s: HoldState, now: number): HoldState {
  return s.runningSince === null ? s : { accumulatedMs: holdElapsedMs(s, now), runningSince: null };
}

interface Props {
  /** Alvo em segundos (para o aviso ao atingir). */
  targetSeconds: number | null;
  setLabel: string;
  disabled?: boolean;
  sound: boolean;
  vibration: boolean;
  /** Concluir a série com o tempo cronometrado. */
  onComplete: (seconds: number) => void;
}

export function HoldTimer({ targetSeconds, setLabel, disabled, sound, vibration, onComplete }: Props) {
  const [state, setState] = useState<HoldState>(HOLD_IDLE);
  const running = state.runningSince !== null;
  const now = useNow(200, running);
  const elapsedMs = holdElapsedMs(state, running ? Math.max(now, state.runningSince ?? 0) : 0);
  const seconds = Math.floor(elapsedMs / 1000);
  const reached = targetSeconds !== null && targetSeconds > 0 && seconds >= targetSeconds;
  const alerted = useRef(false);

  useEffect(() => {
    if (!running || !reached || alerted.current) return;
    alerted.current = true;
    if (sound) playBeep();
    if (vibration) vibrate();
  }, [running, reached, sound, vibration]);

  // Pausa automaticamente se o treino for pausado.
  useEffect(() => {
    if (disabled && running) setState((s) => pauseHold(s, Date.now()));
  }, [disabled, running]);

  function reset() {
    alerted.current = false;
    setState(HOLD_IDLE);
  }

  return (
    <section aria-label="Cronômetro de execução" className="mt-3 rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Execução · {setLabel}</div>
          <div
            role="timer"
            aria-label="Tempo de execução"
            data-testid="hold-timer"
            className={`tabular text-4xl font-bold ${reached ? 'text-success' : ''}`}
          >
            {seconds}
            <span className="text-lg font-semibold text-muted"> s{targetSeconds ? ` / ${targetSeconds} s` : ''}</span>
          </div>
        </div>
        {reached && <span className="text-sm font-semibold text-success">Alvo atingido</span>}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {running ? (
          <Button size="sm" icon={Pause} onClick={() => setState((s) => pauseHold(s, Date.now()))}>
            Pausar
          </Button>
        ) : (
          <Button
            size="sm"
            variant="primary"
            icon={Play}
            disabled={disabled}
            onClick={() => {
              unlockAudio();
              setState((s) => startHold(s, Date.now()));
            }}
          >
            {elapsedMs > 0 ? 'Retomar' : 'Iniciar'}
          </Button>
        )}
        <Button size="sm" icon={RotateCcw} onClick={reset} disabled={elapsedMs === 0 && !running}>
          Reiniciar
        </Button>
        <Button
          size="sm"
          icon={Check}
          disabled={disabled || (elapsedMs === 0 && !running)}
          onClick={() => {
            const total = Math.round(holdElapsedMs(state, Date.now()) / 1000);
            reset();
            onComplete(total);
          }}
        >
          Concluir
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">Independente do cronômetro do treino e do descanso. Você também pode marcar a série manualmente.</p>
    </section>
  );
}
