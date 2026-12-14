import type { RestTimerState, WorkoutSession } from '@/types';
import { LONG_SESSION_THRESHOLD_MS } from '@/constants';

/**
 * Cronômetros baseados em timestamps persistidos (RN19).
 * Nenhuma função aqui depende de setInterval: o tempo é sempre recalculado a partir
 * de startedAt / accumulatedActiveMs / activeSegmentStartedAt / endsAt e do "agora".
 * Assim o tempo continua correto após suspensão do JavaScript, bloqueio da tela
 * ou fechamento do aplicativo.
 */

type TimedSession = Pick<
  WorkoutSession,
  'status' | 'accumulatedActiveMs' | 'activeSegmentStartedAt' | 'pausedAt' | 'finishedAt' | 'startedAt'
>;

const safe = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/** Duração ativa total em ms (nunca negativa, nunca NaN). */
export function getActiveDurationMs(s: TimedSession, now: number): number {
  const base = safe(s.accumulatedActiveMs);
  if (s.status === 'active' && typeof s.activeSegmentStartedAt === 'number') {
    // Se o relógio do dispositivo voltou no tempo, o segmento atual conta como 0.
    return base + Math.max(0, now - s.activeSegmentStartedAt);
  }
  return base;
}

/**
 * Corrige inconsistências causadas por mudanças no relógio do dispositivo (RN26).
 * Se "agora" é anterior ao início do segmento ativo, reancora o segmento em "agora"
 * sem perder o tempo já acumulado.
 */
export function normalizeClock<T extends TimedSession>(s: T, now: number): T {
  let changed = false;
  const next = { ...s };
  if (!Number.isFinite(next.accumulatedActiveMs) || next.accumulatedActiveMs < 0) {
    next.accumulatedActiveMs = 0;
    changed = true;
  }
  if (next.status === 'active') {
    if (typeof next.activeSegmentStartedAt !== 'number' || !Number.isFinite(next.activeSegmentStartedAt)) {
      next.activeSegmentStartedAt = now;
      changed = true;
    } else if (now < next.activeSegmentStartedAt) {
      next.activeSegmentStartedAt = now;
      changed = true;
    }
  }
  return changed ? next : s;
}

export function pauseClock<T extends TimedSession>(s: T, now: number): T {
  if (s.status !== 'active') return s;
  return {
    ...s,
    accumulatedActiveMs: getActiveDurationMs(s, now),
    activeSegmentStartedAt: null,
    pausedAt: now,
    status: 'paused',
  };
}

export function resumeClock<T extends TimedSession>(s: T, now: number): T {
  if (s.status !== 'paused') return s;
  return {
    ...s,
    activeSegmentStartedAt: now,
    pausedAt: null,
    status: 'active',
  };
}

/** Fecha o cronômetro total para finalização. */
export function stopClock<T extends TimedSession>(s: T, now: number): T & { durationMs: number } {
  const durationMs = getActiveDurationMs(s, now);
  return {
    ...s,
    accumulatedActiveMs: durationMs,
    activeSegmentStartedAt: null,
    finishedAt: Math.max(now, s.startedAt),
    durationMs,
  };
}

/** Sessão aberta por tempo excepcionalmente longo: oferecer correção/encerramento (sem descartar). */
export function isSessionTooLong(s: TimedSession, now: number, thresholdMs = LONG_SESSION_THRESHOLD_MS): boolean {
  return getActiveDurationMs(s, now) > thresholdMs || (s.status === 'active' && now - s.startedAt > thresholdMs * 1.5);
}

/** Define manualmente a duração ativa (correção de sessão esquecida aberta). Deixa a sessão pausada. */
export function correctDuration<T extends TimedSession>(s: T, durationMs: number, now: number): T {
  return {
    ...s,
    accumulatedActiveMs: Math.max(0, Math.round(durationMs)),
    activeSegmentStartedAt: null,
    pausedAt: now,
    status: 'paused',
  };
}

// ---------------------------------------------------------------------------
// Cronômetro de descanso
// ---------------------------------------------------------------------------

export function createRestTimer(
  sessionId: string,
  exerciseId: string,
  setId: string | null,
  durationMs: number,
  now: number,
): RestTimerState {
  const d = Math.max(0, Math.round(durationMs));
  return {
    sessionId,
    exerciseId,
    setId,
    durationMs: d,
    remainingMs: d,
    endsAt: now + d,
    status: d > 0 ? 'running' : 'finished',
  };
}

/** Tempo restante (nunca negativo). */
export function getRestRemainingMs(t: RestTimerState, now: number): number {
  if (t.status === 'running') return Math.max(0, (t.endsAt ?? now) - now);
  if (t.status === 'paused') return Math.max(0, t.remainingMs);
  return 0;
}

/** Fração decorrida (0–1) para a representação visual. */
export function getRestProgress(t: RestTimerState, now: number): number {
  if (t.durationMs <= 0) return 1;
  const remaining = getRestRemainingMs(t, now);
  return Math.min(1, Math.max(0, 1 - remaining / t.durationMs));
}

export function isRestDone(t: RestTimerState, now: number): boolean {
  return t.status === 'finished' || (t.status === 'running' && getRestRemainingMs(t, now) <= 0);
}

export function pauseRest(t: RestTimerState, now: number): RestTimerState {
  if (t.status !== 'running') return t;
  const remaining = getRestRemainingMs(t, now);
  return { ...t, remainingMs: remaining, endsAt: null, status: remaining > 0 ? 'paused' : 'finished' };
}

export function resumeRest(t: RestTimerState, now: number): RestTimerState {
  if (t.status !== 'paused') return t;
  const remaining = Math.max(0, t.remainingMs);
  return { ...t, endsAt: now + remaining, status: remaining > 0 ? 'running' : 'finished' };
}

export function restartRest(t: RestTimerState, now: number): RestTimerState {
  return { ...t, remainingMs: t.durationMs, endsAt: now + t.durationMs, status: t.durationMs > 0 ? 'running' : 'finished' };
}

/** Soma (ou subtrai) tempo ao descanso. O restante nunca fica negativo. */
export function adjustRest(t: RestTimerState, deltaMs: number, now: number): RestTimerState {
  const remaining = getRestRemainingMs(t, now);
  const nextRemaining = Math.max(0, remaining + deltaMs);
  const nextDuration = Math.max(nextRemaining, t.durationMs + deltaMs, 0);
  if (t.status === 'paused') {
    return { ...t, remainingMs: nextRemaining, durationMs: nextDuration, status: nextRemaining > 0 ? 'paused' : 'finished' };
  }
  if (t.status === 'finished') {
    if (deltaMs <= 0) return t;
    return { ...t, remainingMs: deltaMs, durationMs: deltaMs, endsAt: now + deltaMs, status: 'running' };
  }
  return {
    ...t,
    remainingMs: nextRemaining,
    durationMs: nextDuration,
    endsAt: now + nextRemaining,
    status: nextRemaining > 0 ? 'running' : 'finished',
  };
}

export function finishRest(t: RestTimerState): RestTimerState {
  return { ...t, remainingMs: 0, endsAt: null, status: 'finished' };
}

/** Garante que um timer persistido esteja consistente após reabrir o app ou mudar o relógio. */
export function normalizeRest(t: RestTimerState, now: number): RestTimerState {
  if (t.status === 'running') {
    if (typeof t.endsAt !== 'number' || !Number.isFinite(t.endsAt)) return finishRest(t);
    // Relógio voltou no tempo: limita o restante à duração total.
    if (t.endsAt - now > t.durationMs) return { ...t, endsAt: now + t.durationMs };
    if (t.endsAt <= now) return finishRest(t);
  }
  if (t.status === 'paused' && (!Number.isFinite(t.remainingMs) || t.remainingMs < 0)) {
    return { ...t, remainingMs: 0, status: 'finished' };
  }
  return t;
}
