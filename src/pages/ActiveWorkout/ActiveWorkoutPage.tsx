import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ExternalLink,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Flag,
  Info,
  ListOrdered,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  Timer,
  Undo2,
  Video,
  X,
} from 'lucide-react';
import { useExercises, useOpenSession, useSettings } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import { useWakeLock } from '@/hooks/useWakeLock';
import { useDialog } from '@/contexts/DialogContext';
import { useToast } from '@/contexts/ToastContext';
import {
  addSet,
  cancelSession,
  completeNextSet,
  completeSet,
  computeSummary,
  correctSessionDuration,
  finishSession,
  getLastCompletedSet,
  isSessionFullyDone,
  mutateSession,
  onlyOptionalPending,
  nextExerciseWithPending,
  pauseSession,
  restartSession,
  resumeSession,
  setActualResult,
  setCurrentExercise,
  setWarmupStatus,
  skipExercise,
  skipSet,
  startRestManually,
  toggleSide,
  undoLastSet,
  undoSet,
  unskipExercise,
  unskipSet,
} from '@/services/workoutService';
import {
  adjustRest,
  finishRest,
  getActiveDurationMs,
  getRestRemainingMs,
  isSessionTooLong,
  pauseRest,
  restartRest,
  resumeRest,
} from '@/services/timerService';
import { BETWEEN_SIDES_REST_SECONDS, REST_ADJUST_LARGE_MS, REST_ADJUST_SMALL_MS, MUSCLE_LABELS } from '@/constants';
import { formatHMS, formatRest } from '@/utils/format';
import { formatTarget } from '@/utils/targets';
import { playBeep, unlockAudio, vibrate } from '@/utils/feedback';
import { Badge, Button, IconButton, ProgressBar, Sheet, Stepper } from '@/components/common/ui';
import { RestTimer, type RestAction } from '@/components/timers/RestTimer';
import { HoldTimer } from '@/components/timers/HoldTimer';
import { VideoPlayer } from '@/components/exercises/VideoPlayer';
import { youtubeSearchUrl } from '@/services/mediaService';
import { EditExerciseSheet, FinishSheet, ReorderSheet, SubstituteSheet } from '@/components/workout/SessionSheets';
import type { SessionExercise, SessionSet, SideUnit, WorkoutSession } from '@/types';

export function ActiveWorkoutPage() {
  const session = useOpenSession();
  const settings = useSettings();
  const navigate = useNavigate();

  if (session === undefined || !settings) return <div className="min-h-dvh" aria-busy="true" />;
  if (session === null) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center pt-safe">
        <h1 className="text-xl font-bold">Nenhum treino em andamento</h1>
        <p className="text-muted">Inicie o treino do dia na tela Hoje.</p>
        <Button variant="primary" onClick={() => navigate('/')}>
          Ir para Hoje
        </Button>
      </div>
    );
  }
  return <ActiveWorkout session={session} settings={settings} />;
}

function ActiveWorkout({ session, settings }: { session: WorkoutSession; settings: NonNullable<ReturnType<typeof useSettings>> }) {
  const navigate = useNavigate();
  const exercises = useExercises() ?? [];
  const { confirm, choose } = useDialog();
  const toast = useToast();
  const restRunning = session.restTimer?.status === 'running';
  const now = useNow(restRunning ? 250 : 1000);
  useWakeLock(settings.keepScreenOn && session.status === 'active');

  const [viewIdx, setViewIdx] = useState(session.currentExerciseIndex);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [subIdx, setSubIdx] = useState<number | null>(null);
  const [videoFor, setVideoFor] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [correctOpen, setCorrectOpen] = useState(false);
  const [longDismissed, setLongDismissed] = useState(false);
  const [warmupOpen, setWarmupOpen] = useState(session.warmupStatus === 'pending');
  const lastTap = useRef(0);
  const firedRest = useRef<string | null>(null);

  // Acompanha o exercício atual definido pela lógica (avanço automático).
  const sessionCurrent = session.currentExerciseIndex;
  useEffect(() => setViewIdx(sessionCurrent), [sessionCurrent]);

  const paused = session.status === 'paused';
  const summary = computeSummary(session);
  const allDone = isSessionFullyDone(session);
  const idx = Math.min(Math.max(0, viewIdx), Math.max(0, session.exerciseSnapshots.length - 1));
  const ex = session.exerciseSnapshots[idx];
  const liveExercise = exercises.find((e) => e.id === ex?.exerciseId);
  const elapsed = getActiveDurationMs(session, now);
  const tooLong = !longDismissed && isSessionTooLong(session, now);

  const run = (fn: (s: WorkoutSession, n: number) => WorkoutSession) =>
    mutateSession(session.id, fn).catch((e: unknown) => toast(e instanceof Error ? e.message : 'Não foi possível salvar.', 'error'));

  // Fim do descanso: feedback visual + sonoro/tátil (quando suportado) e persistência do estado.
  const rt = session.restTimer;
  useEffect(() => {
    if (!rt || rt.status !== 'running') return;
    if (getRestRemainingMs(rt, now) > 0) return;
    const key = `${rt.setId}-${rt.endsAt}`;
    if (firedRest.current === key) return;
    firedRest.current = key;
    if (settings.soundEnabled) playBeep();
    if (settings.vibrationEnabled) vibrate();
    void run((s) => (s.restTimer ? { ...s, restTimer: finishRest(s.restTimer) } : s));
  }, [now, rt?.status, rt?.endsAt]);

  function guardTap(): boolean {
    const t = Date.now();
    if (t - lastTap.current < 400) return false;
    lastTap.current = t;
    return true;
  }

  function onCompleteNext() {
    if (paused || !guardTap()) return;
    unlockAudio();
    if (!ex?.sets.some((s) => s.status === 'pending')) {
      // Exercício em exibição já resolvido: apenas leva ao próximo com séries pendentes.
      const target = nextExerciseWithPending(session, idx);
      setViewIdx(target);
      void run((s, n) => setCurrentExercise(s, target, n));
      return;
    }
    void run((s, n) => completeNextSet({ ...s, currentExerciseIndex: idx }, n, settings));
  }

  function onToggleSet(exIdx: number, set: SessionSet) {
    if (paused) return;
    unlockAudio();
    if (set.status === 'done') void run((s, n) => undoSet(s, exIdx, set.id, n));
    else if (set.status === 'skipped') void run((s, n) => unskipSet(s, exIdx, set.id, n));
    else if (guardTap()) void run((s, n) => completeSet(s, exIdx, set.id, n, settings));
  }

  function onUndo() {
    if (!getLastCompletedSet(session)) return;
    void run((s, n) => undoLastSet(s, n)).then(() => toast('Última série desfeita.', 'info'));
  }

  function onRest(a: RestAction) {
    switch (a) {
      case 'pause':
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: pauseRest(s.restTimer, n) } : s));
      case 'resume':
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: resumeRest(s.restTimer, n) } : s));
      case 'restart':
        firedRest.current = null;
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: s.status === 'paused' ? pauseRest(restartRest(s.restTimer, n), n) : restartRest(s.restTimer, n) } : s));
      case 'minus15':
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: adjustRest(s.restTimer, -REST_ADJUST_SMALL_MS, n) } : s));
      case 'plus15':
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: adjustRest(s.restTimer, REST_ADJUST_SMALL_MS, n) } : s));
      case 'plus30':
        return void run((s, n) => (s.restTimer ? { ...s, restTimer: adjustRest(s.restTimer, REST_ADJUST_LARGE_MS, n) } : s));
      case 'skip':
      case 'dismiss':
        return void run((s) => ({ ...s, restTimer: null }));
    }
  }

  async function onPauseToggle() {
    try {
      if (paused) await resumeSession(session.id);
      else await pauseSession(session.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro', 'error');
    }
  }

  async function onRestart() {
    setMenuOpen(false);
    const ok = await confirm({
      title: 'Reiniciar treino?',
      message: (
        <>
          Tem certeza de que deseja reiniciar este treino? O tempo e o progresso da sessão atual serão apagados.
          <br />
          <br />
          Alterações feitas apenas nesta sessão serão descartadas; a ficha permanente atual será usada como base.
        </>
      ),
      confirmLabel: 'Reiniciar treino',
      cancelLabel: 'Continuar treino',
      danger: true,
    });
    if (!ok) return;
    try {
      await restartSession(session.id);
      firedRest.current = null;
      setWarmupOpen(true);
      toast('Treino reiniciado.', 'info');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao reiniciar.', 'error');
    }
  }

  async function onCancel() {
    setMenuOpen(false);
    const ok = await confirm({
      title: 'Cancelar treino?',
      message: 'Tem certeza de que deseja cancelar o treino atual? Seu progresso não será salvo no histórico.',
      confirmLabel: 'Cancelar treino',
      cancelLabel: 'Voltar ao treino',
      danger: true,
    });
    if (!ok) return;
    try {
      await cancelSession(session.id);
      toast('Treino cancelado. Nada foi salvo no histórico.', 'info');
      navigate('/', { replace: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao cancelar.', 'error');
    }
  }

  async function openFinish() {
    setMenuOpen(false);
    const pending = summary.plannedSets - summary.completedSets - summary.skippedSets;
    if (!allDone && pending > 0) {
      const ok = await confirm({
        title: 'Finalizar com séries pendentes?',
        message: `Ainda há ${pending} série(s) pendente(s). Deseja finalizar o treino mesmo assim?`,
        confirmLabel: 'Revisar e finalizar',
        cancelLabel: 'Voltar ao treino',
      });
      if (!ok) return;
    }
    setFinishOpen(true);
  }

  async function onFinish(difficulty: Parameters<typeof finishSession>[1]['perceivedDifficulty'], notes: string) {
    if (finishing) return;
    setFinishing(true);
    try {
      const done = await finishSession(session.id, { perceivedDifficulty: difficulty, notes });
      toast('Treino salvo no histórico!');
      navigate(`/historico/${done.id}`, { replace: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao finalizar.', 'error');
      setFinishing(false);
    }
  }

  async function exerciseMenu(exIdx: number) {
    const target = session.exerciseSnapshots[exIdx];
    if (!target) return;
    const skippedAll = target.status === 'skipped' || target.status === 'partial';
    const action = await choose({
      title: target.exerciseNameSnapshot,
      options: [
        skippedAll && target.sets.some((s) => s.status === 'skipped')
          ? { value: 'unskip', label: 'Retomar exercício', description: 'Séries puladas voltam a ficar pendentes.' }
          : { value: 'skip', label: 'Pular exercício', description: 'Séries pendentes ficam como puladas (não contam como feitas).' },
        { value: 'add', label: 'Adicionar série' },
        { value: 'edit', label: 'Editar séries, repetições e descanso' },
        { value: 'sub', label: 'Substituir exercício' },
        { value: 'rest', label: 'Iniciar descanso agora', description: formatRest(target.restSeconds || settings.defaultRestSeconds) },
        { value: 'reorder', label: 'Reorganizar exercícios' },
      ],
    });
    if (action === 'skip') void run((s, n) => skipExercise(s, exIdx, n));
    if (action === 'unskip') void run((s, n) => unskipExercise(s, exIdx, n));
    if (action === 'add') void run((s, n) => addSet(s, exIdx, n));
    if (action === 'edit') setEditIdx(exIdx);
    if (action === 'sub') setSubIdx(exIdx);
    if (action === 'rest') void startRestManually(session.id, exIdx, settings.defaultRestSeconds).catch(() => {});
    if (action === 'reorder') setReorderOpen(true);
  }

  const nextPendingSet = ex?.sets.find((s) => s.status === 'pending');
  const optionalOnly = onlyOptionalPending(session);
  const mainLabel = allDone
    ? 'Finalizar treino'
    : nextPendingSet
      ? `Concluir série ${nextPendingSet.order + 1}${nextPendingSet.optional ? ' (opcional)' : ''}`
      : 'Próximo exercício';

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      {/* Cabeçalho com cronômetro total */}
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 px-4 pb-3 pt-safe backdrop-blur-md">
        <div className="flex items-center gap-2 pt-2">
          <IconButton label="Minimizar treino (voltar às abas)" icon={ChevronDown} onClick={() => navigate('/')} className="-ml-2" />
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-sm font-semibold">{session.workoutNameSnapshot}</div>
            {session.phaseNameSnapshot && <div className="truncate text-xs text-muted">{session.phaseNameSnapshot}</div>}
          </div>
          <IconButton label="Mais ações do treino" icon={MoreHorizontal} onClick={() => setMenuOpen(true)} className="-mr-2" />
        </div>
        <div className="mt-1 flex items-center justify-center gap-3">
          <span role="timer" aria-label="Duração do treino" data-testid="session-timer" className={`tabular text-5xl font-bold tracking-tight ${paused ? 'text-muted animate-pulse-soft' : ''}`}>
            {formatHMS(elapsed)}
          </span>
          <button
            type="button"
            onClick={() => void onPauseToggle()}
            aria-label={paused ? 'Retomar treino' : 'Pausar treino'}
            className={`flex size-12 items-center justify-center rounded-full ${paused ? 'bg-accent text-on-accent' : 'bg-card'}`}
          >
            {paused ? <Play className="size-6" aria-hidden /> : <Pause className="size-6" aria-hidden />}
          </button>
        </div>
        <ProgressBar className="mt-3" value={summary.completionPercent} label="Progresso do treino" />
        <div className="mt-1.5 flex justify-between text-xs text-muted">
          <span data-testid="sets-progress">
            {summary.completedSets}/{summary.plannedSets} séries
          </span>
          <span>
            {summary.exercisesCompleted}/{summary.exercisesTotal} exercícios
          </span>
          <span className="font-semibold text-fg">{summary.completionPercent}%</span>
        </div>
      </header>

      <main className="flex-1 px-4 pb-[calc(env(safe-area-inset-bottom)+15rem)] pt-3">
        {paused && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-3" role="status">
            <Pause className="size-5 text-warning" aria-hidden />
            <div className="flex-1 text-sm">
              <div className="font-semibold">Treino pausado</div>
              <div className="text-muted">O cronômetro está parado. Seu progresso está salvo.</div>
            </div>
            <Button size="sm" variant="primary" onClick={() => void onPauseToggle()}>
              Retomar
            </Button>
          </div>
        )}

        {tooLong && (
          <div className="mb-3 rounded-2xl border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="size-5 text-warning" aria-hidden /> Sessão aberta há muito tempo
            </div>
            <p className="mt-1 text-muted">Parece que o treino ficou aberto. Você pode corrigir a duração ou finalizá-lo. Nada foi descartado.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setCorrectOpen(true)}>Corrigir duração</Button>
              <Button size="sm" onClick={() => void openFinish()}>Finalizar</Button>
              <Button size="sm" variant="ghost" onClick={() => setLongDismissed(true)}>Continuar</Button>
            </div>
          </div>
        )}

        {/* Aquecimento */}
        <section className="mb-3 rounded-2xl border border-line bg-card">
          <button type="button" className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left" onClick={() => setWarmupOpen((o) => !o)} aria-expanded={warmupOpen}>
            <span className="flex-1 font-semibold">Aquecimento</span>
            <Badge tone={session.warmupStatus === 'done' ? 'success' : session.warmupStatus === 'skipped' ? 'neutral' : 'warning'}>
              {session.warmupStatus === 'done' ? 'Realizado' : session.warmupStatus === 'skipped' ? 'Pulado' : 'Pendente'}
            </Badge>
            <ChevronDown className={`size-5 transition ${warmupOpen ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {warmupOpen && (
            <div className="px-4 pb-4">
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
                {session.warmupNotesSnapshot.split('\n').filter(Boolean).map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Séries de aquecimento não contam como séries de trabalho.</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="primary" icon={Check} onClick={() => { void run((s, n) => setWarmupStatus(s, 'done', n)); setWarmupOpen(false); }}>
                  Feito
                </Button>
                <Button size="sm" onClick={() => { void run((s, n) => setWarmupStatus(s, 'skipped', n)); setWarmupOpen(false); }}>
                  Pular
                </Button>
              </div>
            </div>
          )}
        </section>

        {optionalOnly && (
          <div className="mb-3 flex items-start gap-3 rounded-2xl border border-success/40 bg-success/10 p-3 text-sm" role="status">
            <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            <div className="flex-1">
              <div className="font-semibold">Séries obrigatórias concluídas</div>
              <div className="text-muted">Restam apenas séries opcionais. Você pode fazê-las ou finalizar o treino — não é falha.</div>
            </div>
            <Button size="sm" variant="primary" onClick={() => void openFinish()}>
              Finalizar
            </Button>
          </div>
        )}

        {/* Navegação entre exercícios */}
        <nav aria-label="Exercícios do treino" className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {session.exerciseSnapshots.map((e, i) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setViewIdx(i)}
              aria-current={i === idx ? 'step' : undefined}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm ${
                i === idx ? 'border-accent bg-accent text-on-accent' : 'border-line bg-card'
              }`}
            >
              <StatusDot status={e.status} active={i === idx} />
              <span className="max-w-32 truncate">{i + 1}. {e.exerciseNameSnapshot}</span>
            </button>
          ))}
        </nav>

        {ex && (
          <ExerciseCard
            key={ex.id}
            ex={ex}
            exIdx={idx}
            paused={paused}
            hasVideo={!!liveExercise?.mediaId}
            onVideo={() => liveExercise?.mediaId && setVideoFor(liveExercise.mediaId)}
            onEdit={() => setEditIdx(idx)}
            onSubstitute={() => setSubIdx(idx)}
            onMenu={() => void exerciseMenu(idx)}
            onToggleSet={(s) => onToggleSet(idx, s)}
            onSkipSet={(s) => void run((x, n) => skipSet(x, idx, s.id, n))}
            onActual={(s, v) => void run((x, n) => setActualResult(x, idx, s.id, v, n))}
            onAddSet={() => void run((s, n) => addSet(s, idx, n))}
            onSide={(s, side) => {
              if (paused) return;
              unlockAudio();
              void run((x, n) => toggleSide(x, idx, s.id, side, n, settings));
            }}
            onRestBetweenSides={() => void startRestManually(session.id, idx, settings.defaultRestSeconds, Date.now(), BETWEEN_SIDES_REST_SECONDS).catch(() => {})}
            onHoldComplete={(s, seconds) => {
              if (paused) return;
              void run((x, n) => completeSet(x, idx, s.id, n, settings, { actualDurationSeconds: seconds }));
            }}
            sound={settings.soundEnabled}
            vibration={settings.vibrationEnabled}
          />
        )}

        <div className="mt-3 flex gap-2">
          <Button full icon={ChevronLeft} disabled={idx === 0} onClick={() => { setViewIdx(idx - 1); void run((s, n) => setCurrentExercise(s, idx - 1, n)); }}>
            Anterior
          </Button>
          <Button full disabled={idx >= session.exerciseSnapshots.length - 1} onClick={() => { setViewIdx(idx + 1); void run((s, n) => setCurrentExercise(s, idx + 1, n)); }}>
            Próximo <ChevronRight className="size-5" aria-hidden />
          </Button>
        </div>
      </main>

      {/* Barra inferior: descanso + ações principais (alcance de uma mão) */}
      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg px-3 pb-safe">
        {session.restTimer && (
          <div className="mb-2">
            <RestTimer
              timer={session.restTimer}
              now={now}
              sessionPaused={paused}
              exerciseName={session.exerciseSnapshots.find((e) => e.id === session.restTimer?.exerciseId)?.exerciseNameSnapshot}
              onAction={onRest}
            />
          </div>
        )}
        <div className="mb-3 flex gap-2 rounded-3xl border border-line bg-surface/95 p-2 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={onUndo}
            disabled={!getLastCompletedSet(session)}
            className="flex min-h-16 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-card text-xs font-medium disabled:opacity-40"
          >
            <Undo2 className="size-5" aria-hidden />
            Desfazer
          </button>
          <button
            type="button"
            data-testid="main-action"
            onClick={() => (allDone ? void openFinish() : onCompleteNext())}
            disabled={paused && !allDone}
            className={`flex min-h-16 min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl px-2 text-center text-lg font-bold leading-tight transition active:scale-[0.98] disabled:opacity-40 ${
              allDone ? 'bg-success text-white' : 'bg-accent text-on-accent'
            }`}
          >
            {allDone ? <Flag className="size-6" aria-hidden /> : <Check className="size-6" aria-hidden />}
            {mainLabel}
          </button>
        </div>
      </div>

      {/* Menu do treino */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Ações do treino">
        <div className="flex flex-col gap-2">
          <Button size="lg" full icon={paused ? Play : Pause} onClick={() => { setMenuOpen(false); void onPauseToggle(); }}>
            {paused ? 'Retomar treino' : 'Pausar treino'}
          </Button>
          <Button size="lg" full icon={Flag} variant={allDone ? 'primary' : 'secondary'} onClick={() => void openFinish()}>
            Finalizar treino
          </Button>
          <Button size="lg" full icon={ListOrdered} onClick={() => { setMenuOpen(false); setReorderOpen(true); }}>
            Reorganizar exercícios
          </Button>
          <Button size="lg" full icon={Timer} onClick={() => { setMenuOpen(false); void startRestManually(session.id, idx, settings.defaultRestSeconds); }}>
            Iniciar descanso manualmente
          </Button>
          <Button size="lg" full icon={RotateCcw} variant="danger" onClick={() => void onRestart()}>
            Reiniciar treino
          </Button>
          <Button size="lg" full icon={X} variant="danger" onClick={() => void onCancel()}>
            Cancelar treino
          </Button>
        </div>
      </Sheet>

      <EditExerciseSheet session={session} exIdx={editIdx} onClose={() => setEditIdx(null)} />
      <SubstituteSheet session={session} exIdx={subIdx} exercises={exercises} onClose={() => setSubIdx(null)} />
      <ReorderSheet session={session} open={reorderOpen} onClose={() => setReorderOpen(false)} />
      <FinishSheet session={session} open={finishOpen} busy={finishing} onClose={() => setFinishOpen(false)} onConfirm={(d, n) => void onFinish(d, n)} />
      <Sheet open={!!videoFor} onClose={() => setVideoFor(null)} title={liveExercise?.name ?? 'Vídeo'}>
        {videoFor && <VideoPlayer mediaId={videoFor} autoPlay />}
        <p className="mt-2 text-xs text-muted">O cronômetro do treino continua contando enquanto você assiste.</p>
      </Sheet>
      <CorrectDurationSheet open={correctOpen} session={session} onClose={() => setCorrectOpen(false)} />
    </div>
  );
}

function StatusDot({ status, active }: { status: SessionExercise['status']; active: boolean }) {
  if (status === 'completed') return <Check className={`size-4 ${active ? '' : 'text-success'}`} aria-label="concluído" />;
  if (status === 'skipped') return <CircleSlash className={`size-4 ${active ? '' : 'text-muted'}`} aria-label="pulado" />;
  if (status === 'partial') return <Check className={`size-4 ${active ? '' : 'text-warning'}`} aria-label="parcial" />;
  if (status === 'in_progress') return <span className={`size-2 rounded-full ${active ? 'bg-on-accent' : 'bg-accent'}`} aria-label="em andamento" />;
  return <span className={`size-2 rounded-full border ${active ? 'border-on-accent' : 'border-muted'}`} aria-label="pendente" />;
}

const EX_STATUS_LABEL: Record<SessionExercise['status'], { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' }> = {
  pending: { label: 'Pendente', tone: 'neutral' },
  in_progress: { label: 'Em andamento', tone: 'accent' },
  completed: { label: 'Concluído', tone: 'success' },
  partial: { label: 'Parcial', tone: 'warning' },
  skipped: { label: 'Pulado', tone: 'neutral' },
};

function ExerciseCard({
  ex,
  exIdx,
  paused,
  hasVideo,
  onVideo,
  onEdit,
  onSubstitute,
  onMenu,
  onToggleSet,
  onSkipSet,
  onActual,
  onAddSet,
  onSide,
  onRestBetweenSides,
  onHoldComplete,
  sound,
  vibration,
}: {
  ex: SessionExercise;
  exIdx: number;
  paused: boolean;
  hasVideo: boolean;
  onVideo: () => void;
  onEdit: () => void;
  onSubstitute: () => void;
  onMenu: () => void;
  onToggleSet: (s: SessionSet) => void;
  onSkipSet: (s: SessionSet) => void;
  onActual: (s: SessionSet, v: number | null) => void;
  onAddSet: () => void;
  onSide: (s: SessionSet, side: 'left' | 'right') => void;
  onRestBetweenSides: () => void;
  onHoldComplete: (s: SessionSet, seconds: number) => void;
  sound: boolean;
  vibration: boolean;
}) {
  const st = EX_STATUS_LABEL[ex.status];
  const isDuration = ex.measurementType === 'duration';
  const sideUnit = ex.unilateral ? (ex.sideUnit ?? 'lado') : null;
  const pendingSet = ex.sets.find((s) => s.status === 'pending');
  const hasOptional = ex.sets.some((s) => s.optional);
  const halfDone = ex.unilateral ? ex.sets.find((s) => s.status === 'pending' && s.sides && s.sides.left !== s.sides.right) : undefined;
  return (
    <article className="animate-fade-in rounded-3xl border border-line bg-card p-4" aria-labelledby={`ex-${ex.id}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Exercício {exIdx + 1} · {MUSCLE_LABELS[ex.muscleSnapshot]}
          </p>
          <h2 id={`ex-${ex.id}`} className="mt-0.5 text-2xl font-bold leading-tight">
            {ex.exerciseNameSnapshot}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={st.tone}>{st.label}</Badge>
            <Badge>
              {ex.sets.length} {ex.sets.length === 1 ? 'série' : 'séries'}
            </Badge>
            <Badge>Descanso {formatRest(ex.restSeconds)}</Badge>
            {ex.targetRIR !== null && <Badge tone="accent">RIR ~{ex.targetRIR}</Badge>}
            {sideUnit && <Badge tone="accent">Unilateral · por {sideUnit}</Badge>}
          </div>
        </div>
        <IconButton label={`Opções de ${ex.exerciseNameSnapshot}`} icon={MoreHorizontal} onClick={onMenu} variant="secondary" />
      </div>
      {ex.notes && (
        <p className="mt-3 flex gap-2 rounded-2xl bg-surface p-3 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {ex.notes}
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {hasVideo ? (
          <Button size="sm" icon={Video} onClick={onVideo}>
            Vídeo
          </Button>
        ) : (
          <Link to={`/exercicios/${ex.exerciseId}`} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-2 text-sm">
            <Plus className="size-4" aria-hidden /> Vídeo
          </Link>
        )}
        <Button size="sm" icon={Pencil} onClick={onEdit}>
          Editar
        </Button>
        <Button size="sm" icon={Repeat2} onClick={onSubstitute}>
          Trocar
        </Button>
      </div>
      {!hasVideo && (
        <a
          href={youtubeSearchUrl(ex.exerciseNameSnapshot)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-card px-2 text-sm font-medium text-accent-text"
        >
          <ExternalLink className="size-4 shrink-0" aria-hidden /> Ver demonstração no YouTube
        </a>
      )}

      {hasOptional && (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm text-muted">
          <strong className="text-fg">Semana 1:</strong> a 2ª série é opcional, conforme sua adaptação e recuperação. Fazer apenas 1 série
          não é falha.
        </p>
      )}
      {sideUnit && (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm text-muted">
          Cada série inclui os dois lados ({sideLabel(sideUnit, 'left')} e {sideLabel(sideUnit, 'right').toLowerCase()}). Marque cada lado
          ou conclua a série inteira; o descanso completo começa após os dois lados e o volume conta uma vez.
        </p>
      )}
      {isDuration && pendingSet && (
        <HoldTimer
          key={pendingSet.id}
          targetSeconds={pendingSet.targetDurationSeconds ?? pendingSet.targetDurationMinSeconds}
          setLabel={`Série ${pendingSet.order + 1}`}
          disabled={paused}
          sound={sound}
          vibration={vibration}
          onComplete={(sec) => onHoldComplete(pendingSet, sec)}
        />
      )}
      <ol className="mt-4 flex flex-col gap-2" aria-label="Séries">
        {ex.sets.map((s) => (
          <li
            key={s.id}
            className={`flex items-center gap-3 rounded-2xl border p-2 pl-3 ${
              s.status === 'done' ? 'border-success/40 bg-success/10' : s.status === 'skipped' ? 'border-line bg-surface opacity-70' : 'border-line bg-surface'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                Série {s.order + 1}
                {s.optional && <span className="ml-1.5 text-xs font-medium text-muted">(opcional)</span>}
              </div>
              <div className="text-sm text-muted">
                {s.status === 'skipped' ? 'Pulada · ' : ''}
                {formatTarget(s, ex.measurementType, sideUnit)}
              </div>
              {sideUnit && s.status !== 'skipped' && (
                <div className="mt-1.5 flex gap-1.5">
                  {(['left', 'right'] as const).map((side) => {
                    const on = s.status === 'done' || !!s.sides?.[side];
                    return (
                      <button
                        key={side}
                        type="button"
                        disabled={paused}
                        aria-pressed={on}
                        aria-label={`${sideLabel(sideUnit, side)} da série ${s.order + 1}${on ? ' feito' : ''}`}
                        onClick={() => onSide(s, side)}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-40 ${
                          on ? 'border-success/50 bg-success/15 text-success' : 'border-line bg-card'
                        }`}
                      >
                        {on && <Check className="size-3.5 shrink-0" strokeWidth={3} aria-hidden />}
                        {sideLabel(sideUnit, side)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {s.status === 'done' && (
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={isDuration ? 3600 : 200}
                placeholder={isDuration ? 's' : 'reps'}
                aria-label={`${isDuration ? 'Segundos realizados' : 'Repetições realizadas'} na série ${s.order + 1} (opcional)`}
                defaultValue={(isDuration ? s.actualDurationSeconds : s.actualReps) ?? ''}
                onBlur={(e) => {
                  const raw = e.target.value.trim();
                  const v = raw === '' ? null : Number(raw);
                  const current = isDuration ? s.actualDurationSeconds : s.actualReps;
                  if (v !== current) onActual(s, v);
                }}
                className="tabular h-11 w-16 rounded-xl border border-line bg-bg text-center"
              />
            )}
            {s.status === 'pending' && (
              <button type="button" onClick={() => onSkipSet(s)} disabled={paused} className="min-h-11 rounded-xl px-2 text-xs text-muted disabled:opacity-40" aria-label={`Pular série ${s.order + 1}`}>
                Pular
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleSet(s)}
              disabled={paused}
              aria-pressed={s.status === 'done'}
              aria-label={
                s.status === 'done'
                  ? `Série ${s.order + 1} concluída. Toque para desfazer`
                  : s.status === 'skipped'
                    ? `Série ${s.order + 1} pulada. Toque para restaurar`
                    : `Concluir série ${s.order + 1}`
              }
              className={`flex size-12 shrink-0 items-center justify-center rounded-2xl transition disabled:opacity-40 ${
                s.status === 'done' ? 'animate-pop bg-success text-white' : s.status === 'skipped' ? 'bg-card text-muted' : 'border-2 border-accent text-accent-text'
              }`}
            >
              {s.status === 'skipped' ? <CircleSlash className="size-5" aria-hidden /> : <Check className="size-6" aria-hidden />}
            </button>
          </li>
        ))}
      </ol>
      {halfDone && (
        <Button size="sm" icon={Timer} className="mt-2" onClick={onRestBetweenSides} disabled={paused}>
          Descansar entre lados ({BETWEEN_SIDES_REST_SECONDS} s)
        </Button>
      )}
      <Button size="sm" variant="ghost" icon={Plus} className="mt-2" onClick={onAddSet} disabled={paused}>
        Adicionar série
      </Button>
      {!isDuration && (
        <p className="mt-2 text-xs text-muted">
          Registrar as repetições é opcional. Ao atingir o topo da faixa em todas as séries com boa técnica, considere aumentar
          discretamente a resistência na próxima sessão.
        </p>
      )}
    </article>
  );
}

function sideLabel(unit: SideUnit, side: 'left' | 'right'): string {
  const fem = unit === 'perna';
  const name = unit === 'braço' ? 'Braço' : unit === 'perna' ? 'Perna' : 'Lado';
  return `${name} ${side === 'left' ? (fem ? 'esquerda' : 'esquerdo') : fem ? 'direita' : 'direito'}`;
}

function CorrectDurationSheet({ open, session, onClose }: { open: boolean; session: WorkoutSession; onClose: () => void }) {
  const [minutes, setMinutes] = useState(60);
  const toast = useToast();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Corrigir duração"
      footer={
        <Button
          variant="primary"
          size="lg"
          full
          onClick={() =>
            void correctSessionDuration(session.id, minutes * 60_000)
              .then(() => {
                toast('Duração corrigida. O treino ficou pausado.', 'info');
                onClose();
              })
              .catch(() => toast('Erro ao corrigir.', 'error'))
          }
        >
          Salvar duração
        </Button>
      }
    >
      <p className="mb-4 text-sm text-muted">Informe quanto tempo você realmente treinou. A sessão ficará pausada para você revisar e finalizar.</p>
      <Stepper label="Duração ativa" value={minutes} onChange={setMinutes} min={1} max={600} step={5} suffix="min" />
    </Sheet>
  );
}
