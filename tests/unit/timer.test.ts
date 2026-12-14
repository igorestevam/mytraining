import { describe, expect, it } from 'vitest';
import {
  adjustRest,
  correctDuration,
  createRestTimer,
  getActiveDurationMs,
  getRestProgress,
  getRestRemainingMs,
  isSessionTooLong,
  normalizeClock,
  normalizeRest,
  pauseClock,
  pauseRest,
  restartRest,
  resumeClock,
  resumeRest,
  stopClock,
} from '@/services/timerService';
import { formatCountdown, formatHMS } from '@/utils/format';

const T0 = 1_700_000_000_000;
const base = {
  status: 'active' as const,
  startedAt: T0,
  accumulatedActiveMs: 0,
  activeSegmentStartedAt: T0,
  pausedAt: null,
  finishedAt: null,
};

describe('cronômetro total', () => {
  it('começa em 00:00:00 e calcula a partir de timestamps', () => {
    expect(formatHMS(getActiveDurationMs(base, T0))).toBe('00:00:00');
    expect(formatHMS(getActiveDurationMs(base, T0 + 65_000))).toBe('00:01:05');
  });

  it('continua correto após "suspensão" do JavaScript (sem ticks intermediários)', () => {
    // Nenhum setInterval rodou durante 47 minutos: o valor é derivado apenas do relógio.
    expect(getActiveDurationMs(base, T0 + 47 * 60_000)).toBe(47 * 60_000);
  });

  it('pausa e retoma preservando o tempo acumulado', () => {
    const paused = pauseClock(base, T0 + 10_000);
    expect(paused.status).toBe('paused');
    expect(paused.accumulatedActiveMs).toBe(10_000);
    // Tempo pausado não conta.
    expect(getActiveDurationMs(paused, T0 + 500_000)).toBe(10_000);
    const resumed = resumeClock(paused, T0 + 500_000);
    expect(getActiveDurationMs(resumed, T0 + 505_000)).toBe(15_000);
    // Múltiplos ciclos
    const p2 = pauseClock(resumed, T0 + 510_000);
    expect(p2.accumulatedActiveMs).toBe(20_000);
  });

  it('nunca retorna valores negativos quando o relógio volta no tempo', () => {
    expect(getActiveDurationMs(base, T0 - 3_600_000)).toBe(0);
    const s = { ...base, accumulatedActiveMs: 30_000 };
    expect(getActiveDurationMs(s, T0 - 1000)).toBe(30_000);
    const n = normalizeClock(s, T0 - 1000);
    expect(n.activeSegmentStartedAt).toBe(T0 - 1000);
    expect(getActiveDurationMs(n, T0 + 9000)).toBe(40_000);
  });

  it('trata valores inválidos', () => {
    const broken = { ...base, accumulatedActiveMs: Number.NaN, activeSegmentStartedAt: null };
    expect(getActiveDurationMs(broken, T0)).toBe(0);
    const fixed = normalizeClock(broken, T0);
    expect(fixed.accumulatedActiveMs).toBe(0);
    expect(fixed.activeSegmentStartedAt).toBe(T0);
    expect(formatHMS(-5000)).toBe('00:00:00');
  });

  it('finaliza com duração ativa', () => {
    const paused = pauseClock(base, T0 + 60_000);
    const resumed = resumeClock(paused, T0 + 120_000);
    const stopped = stopClock(resumed, T0 + 180_000);
    expect(stopped.durationMs).toBe(120_000);
    expect(stopped.finishedAt).toBe(T0 + 180_000);
  });

  it('detecta sessões excepcionalmente longas e permite corrigir', () => {
    expect(isSessionTooLong(base, T0 + 60 * 60_000)).toBe(false);
    expect(isSessionTooLong(base, T0 + 5 * 60 * 60_000)).toBe(true);
    const corrected = correctDuration(base, 75 * 60_000, T0 + 9 * 3_600_000);
    expect(corrected.status).toBe('paused');
    expect(getActiveDurationMs(corrected, T0 + 99 * 3_600_000)).toBe(75 * 60_000);
  });
});

describe('cronômetro de descanso', () => {
  it('usa timestamp de término', () => {
    const t = createRestTimer('s', 'e', 'set', 90_000, T0);
    expect(t.endsAt).toBe(T0 + 90_000);
    expect(getRestRemainingMs(t, T0 + 30_000)).toBe(60_000);
    expect(formatCountdown(getRestRemainingMs(t, T0 + 30_000))).toBe('1:00');
    expect(getRestProgress(t, T0 + 45_000)).toBeCloseTo(0.5);
  });

  it('nunca fica negativo', () => {
    const t = createRestTimer('s', 'e', null, 60_000, T0);
    expect(getRestRemainingMs(t, T0 + 10 * 60_000)).toBe(0);
    const minus = adjustRest(t, -120_000, T0 + 10_000);
    expect(getRestRemainingMs(minus, T0 + 10_000)).toBe(0);
    expect(minus.status).toBe('finished');
    expect(formatCountdown(-1)).toBe('0:00');
  });

  it('pausa, retoma, reinicia e ajusta ±15/30 s', () => {
    let t = createRestTimer('s', 'e', null, 120_000, T0);
    t = pauseRest(t, T0 + 20_000);
    expect(t.status).toBe('paused');
    expect(getRestRemainingMs(t, T0 + 999_000)).toBe(100_000);
    t = resumeRest(t, T0 + 50_000);
    expect(getRestRemainingMs(t, T0 + 60_000)).toBe(90_000);
    t = adjustRest(t, 15_000, T0 + 60_000);
    expect(getRestRemainingMs(t, T0 + 60_000)).toBe(105_000);
    t = adjustRest(t, 30_000, T0 + 60_000);
    expect(getRestRemainingMs(t, T0 + 60_000)).toBe(135_000);
    t = adjustRest(t, -15_000, T0 + 60_000);
    expect(getRestRemainingMs(t, T0 + 60_000)).toBe(120_000);
    t = restartRest(t, T0 + 70_000);
    expect(getRestRemainingMs(t, T0 + 70_000)).toBe(t.durationMs);
  });

  it('normaliza após reabrir o app ou mudança de relógio', () => {
    const t = createRestTimer('s', 'e', null, 60_000, T0);
    expect(normalizeRest(t, T0 + 120_000).status).toBe('finished');
    const back = normalizeRest(t, T0 - 3_600_000);
    expect(getRestRemainingMs(back, T0 - 3_600_000)).toBe(60_000);
  });
});
