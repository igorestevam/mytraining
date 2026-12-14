/**
 * Feedback sonoro e tátil ao fim do descanso, quando suportado.
 * O iOS não permite sons/vibrações com o app fechado ou a tela bloqueada,
 * e o Safari no iPhone não implementa navigator.vibrate.
 */
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
    | typeof AudioContext
    | undefined;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  return audioCtx;
}

/** Deve ser chamado em um gesto do usuário (ex.: concluir série) para liberar o áudio no iOS. */
export function unlockAudio(): void {
  try {
    const ctx = getCtx();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* sem áudio */
  }
}

export function playBeep(): void {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 1046 : 880;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.2);
    });
  } catch {
    /* sem áudio */
  }
}

export function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function vibrate(pattern: number | number[] = [200, 100, 200]): void {
  try {
    if (canVibrate()) navigator.vibrate(pattern);
  } catch {
    /* sem vibração */
  }
}
