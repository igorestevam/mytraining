import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db';
import { getOpenSession } from '@/services/workoutService';
import { loadPlanContext, type PlanContext } from '@/services/scheduleService';
import type { Exercise, TrainingPhase, UserSettings, WorkoutSession, WorkoutTemplate } from '@/types';
import { useNow } from './useNow';
import { toLocalDate } from '@/utils/date';

export function useSettings(): UserSettings | undefined {
  return useLiveQuery(() => db.settings.get('user'), []);
}

/** undefined = carregando; null = nenhuma sessão aberta. */
export function useOpenSession(): WorkoutSession | null | undefined {
  return useLiveQuery(async () => (await getOpenSession()) ?? null, []);
}

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(() => db.exercises.orderBy('name').toArray(), []);
}

export function useExerciseMap(): Map<string, Exercise> | undefined {
  const list = useExercises();
  return list ? new Map(list.map((e) => [e.id, e])) : undefined;
}

export function useTemplates(): WorkoutTemplate[] | undefined {
  return useLiveQuery(() => db.templates.toArray(), []);
}

export function usePhases(): TrainingPhase[] | undefined {
  return useLiveQuery(() => db.phases.orderBy('order').toArray(), []);
}

export function usePlanContext(phaseId: string | null | undefined, phaseStartedAt: string | null | undefined): PlanContext | undefined {
  return useLiveQuery(() => loadPlanContext(phaseId ?? null, phaseStartedAt ?? null), [phaseId, phaseStartedAt]);
}

export function useCompletedSessions(): WorkoutSession[] | undefined {
  return useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), []);
}

export function useSessionsBetween(from: string, to: string): WorkoutSession[] | undefined {
  return useLiveQuery(() => db.sessions.where('workoutDate').between(from, to, true, true).toArray(), [from, to]);
}

/** Data local de hoje, atualizada a cada minuto (vira à meia-noite). */
export function useToday(): string {
  const now = useNow(30_000);
  return toLocalDate(now);
}
