import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { initDatabase } from '@/db';
import { useOpenSession, useSettings } from '@/hooks/useData';
import { useApplyTheme } from '@/hooks/useTheme';
import { reconcileOpenSession } from '@/services/workoutService';
import { BottomNav } from '@/components/navigation/BottomNav';
import { ActiveSessionPill } from '@/components/navigation/ActiveSessionPill';
import { AppBanners } from '@/components/common/AppBanners';
import { TodayPage } from '@/pages/Today/TodayPage';
import { ActiveWorkoutPage } from '@/pages/ActiveWorkout/ActiveWorkoutPage';
import { OnboardingPage } from '@/pages/Onboarding/OnboardingPage';
import { AlertTriangle, Loader2 } from 'lucide-react';

const WeekPage = lazy(() => import('@/pages/Week/WeekPage'));
const ExercisesPage = lazy(() => import('@/pages/Exercises/ExercisesPage'));
const ExerciseDetailPage = lazy(() => import('@/pages/Exercises/ExerciseDetailPage'));
const ExerciseEditPage = lazy(() => import('@/pages/Exercises/ExerciseEditPage'));
const HistoryPage = lazy(() => import('@/pages/History/HistoryPage'));
const SessionDetailPage = lazy(() => import('@/pages/History/SessionDetailPage'));
const RetroactiveWorkoutPage = lazy(() => import('@/pages/History/RetroactiveWorkoutPage'));
const SettingsPage = lazy(() => import('@/pages/Settings/SettingsPage'));
const BackupPage = lazy(() => import('@/pages/Settings/BackupPage'));
const VideosPage = lazy(() => import('@/pages/Settings/VideosPage'));
const InstallPage = lazy(() => import('@/pages/Settings/InstallPage'));
const ReferencesPage = lazy(() => import('@/pages/Settings/ReferencesPage'));
const PhasesPage = lazy(() => import('@/pages/TrainingPhases/PhasesPage'));
const PhaseDetailPage = lazy(() => import('@/pages/TrainingPhases/PhaseDetailPage'));
const TemplateEditorPage = lazy(() => import('@/pages/Templates/TemplateEditorPage'));
const TrainingGuidePage = lazy(() => import('@/pages/TrainingGuide/TrainingGuidePage'));

function FullScreenMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">{children}</div>;
}

function Loading() {
  return (
    <div className="flex min-h-[50dvh] items-center justify-center" role="status" aria-label="Carregando">
      <Loader2 className="size-8 animate-spin text-accent-text" aria-hidden />
    </div>
  );
}

function TabLayout() {
  const session = useOpenSession();
  const location = useLocation();
  const showPill = !!session && location.pathname !== '/treino';
  return (
    <div className={`mx-auto min-h-dvh max-w-lg px-4 ${showPill ? 'pb-nav-session' : 'pb-nav'}`}>
      <AppBanners hasActiveSession={!!session} />
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
      {showPill && session && <ActiveSessionPill session={session} />}
      <BottomNav />
    </div>
  );
}

function Shell() {
  const settings = useSettings();
  useApplyTheme(settings?.theme);
  const location = useLocation();

  // Ao voltar para o app, normaliza cronômetros a partir dos timestamps persistidos.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reconcileOpenSession().catch(() => {});
    };
    void reconcileOpenSession().catch(() => {});
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  if (!settings) return <Loading />;
  if (!settings.onboardingCompleted && location.pathname !== '/bem-vindo' && location.pathname !== '/instalar') {
    return <Navigate to="/bem-vindo" replace />;
  }

  return (
    <Routes>
      <Route path="/bem-vindo" element={<OnboardingPage />} />
      <Route path="/treino" element={<ActiveWorkoutPage />} />
      <Route element={<TabLayout />}>
        <Route index element={<TodayPage />} />
        <Route path="semana" element={<WeekPage />} />
        <Route path="exercicios" element={<ExercisesPage />} />
        <Route path="exercicios/novo" element={<ExerciseEditPage />} />
        <Route path="exercicios/:id" element={<ExerciseDetailPage />} />
        <Route path="exercicios/:id/editar" element={<ExerciseEditPage />} />
        <Route path="historico" element={<HistoryPage />} />
        <Route path="historico/registrar" element={<RetroactiveWorkoutPage />} />
        <Route path="historico/:id" element={<SessionDetailPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="ajustes/backup" element={<BackupPage />} />
        <Route path="ajustes/videos" element={<VideosPage />} />
        <Route path="instalar" element={<InstallPage />} />
        <Route path="referencias" element={<ReferencesPage />} />
        <Route path="guia" element={<TrainingGuidePage />} />
        <Route path="fases" element={<PhasesPage />} />
        <Route path="fases/:id" element={<PhaseDetailPage />} />
        <Route path="fichas/:id" element={<TemplateEditorPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    initDatabase()
      .then(() => setState('ready'))
      .catch((err: unknown) => {
        console.error(err);
        setError(err instanceof Error ? err.message : String(err));
        setState('error');
      });
  }, []);

  if (state === 'loading') return <Loading />;
  if (state === 'error') {
    return (
      <FullScreenMessage>
        <AlertTriangle className="size-12 text-warning" aria-hidden />
        <h1 className="text-xl font-bold">Não foi possível abrir o armazenamento local</h1>
        <p className="text-muted">
          O MyTraining guarda seus dados no IndexedDB do navegador. Ele pode estar indisponível em modo de navegação privada ou
          sem espaço livre. Nenhum dado foi apagado.
        </p>
        <p className="text-xs text-muted">Detalhes: {error}</p>
        <button className="min-h-12 rounded-2xl bg-accent px-6 font-semibold text-on-accent" onClick={() => window.location.reload()}>
          Tentar novamente
        </button>
      </FullScreenMessage>
    );
  }
  return <Shell />;
}
