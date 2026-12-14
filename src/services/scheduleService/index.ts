import { db } from '@/db';
import type {
  DayPlan,
  DayState,
  LocalDate,
  ScheduleOverride,
  WeeklySchedule,
  Weekday,
  WorkoutSession,
} from '@/types';
import { phaseWeekNumber, weekDates, weekdayOf } from '@/utils/date';

/** Ficha programada para uma entrada do cronograma, considerando a alternância semanal (ABA/BAB). */
export function resolveEntryTemplate(entry: WeeklySchedule | undefined, weekNumber: number): string | null {
  if (!entry || entry.isRestDay || !entry.workoutTemplateId) return null;
  if (entry.alternatingWeekRule === 'alternate' && weekNumber % 2 === 0) {
    return entry.alternateTemplateId ?? entry.workoutTemplateId;
  }
  return entry.workoutTemplateId;
}

export interface PlanContext {
  entries: WeeklySchedule[];
  overrides: Map<LocalDate, ScheduleOverride>;
  phaseStartedAt: LocalDate | null;
}

export function resolveDayPlan(date: LocalDate, ctx: PlanContext): DayPlan {
  const weekday = weekdayOf(date);
  const override = ctx.overrides.get(date);
  if (override) {
    return {
      date,
      weekday,
      templateId: override.isRestDay ? null : override.workoutTemplateId,
      isRestDay: override.isRestDay || !override.workoutTemplateId,
      overridden: true,
    };
  }
  const entry = ctx.entries.find((e) => e.weekday === weekday);
  const weekNumber = ctx.phaseStartedAt ? phaseWeekNumber(ctx.phaseStartedAt, date) : 1;
  const templateId = resolveEntryTemplate(entry, weekNumber);
  return { date, weekday, templateId, isRestDay: !templateId, overridden: false };
}

export function resolveWeekPlan(anyDate: LocalDate, ctx: PlanContext): DayPlan[] {
  return weekDates(anyDate).map((d) => resolveDayPlan(d, ctx));
}

/**
 * Estado de um dia no calendário semanal. Descanso programado nunca é falha (RN12).
 */
export function computeDayState(
  plan: DayPlan,
  sessionsOfDay: WorkoutSession[],
  today: LocalDate,
  trackingStart: LocalDate | null = null,
): DayState {
  if (sessionsOfDay.some((s) => s.status === 'active' || s.status === 'paused')) return 'in_progress';
  const completed = sessionsOfDay.filter((s) => s.status === 'completed');
  if (completed.length) {
    const best = Math.max(...completed.map((s) => s.summary?.completionPercent ?? 0));
    return best >= 100 ? 'completed' : 'partial';
  }
  if (plan.isRestDay) return 'rest';
  // Antes do início da fase não há "treino perdido".
  if (plan.date < today && (!trackingStart || plan.date >= trackingStart)) return 'missed';
  return 'planned';
}

export function countPlannedWorkouts(plans: DayPlan[]): number {
  return plans.filter((p) => !p.isRestDay).length;
}

// ---------------------------------------------------------------------------
// Persistência
// ---------------------------------------------------------------------------

export async function loadPlanContext(phaseId: string | null, phaseStartedAt: LocalDate | null): Promise<PlanContext> {
  const [entries, overrides] = await Promise.all([
    phaseId ? db.schedule.where('phaseId').equals(phaseId).toArray() : Promise.resolve([]),
    db.overrides.toArray(),
  ]);
  return { entries, overrides: new Map(overrides.map((o) => [o.date, o])), phaseStartedAt };
}

export type EditScope = 'week' | 'permanent';

/** Ajuste pontual de uma data (apenas esta semana). */
export async function setOverride(date: LocalDate, templateId: string | null): Promise<void> {
  await db.overrides.put({ date, workoutTemplateId: templateId, isRestDay: !templateId, createdAt: Date.now() });
}

export async function clearOverride(date: LocalDate): Promise<void> {
  await db.overrides.delete(date);
}

async function getEntry(phaseId: string, weekday: Weekday): Promise<WeeklySchedule> {
  const existing = await db.schedule.where('[phaseId+weekday]').equals([phaseId, weekday]).first();
  return (
    existing ?? {
      id: `${phaseId}--d${weekday}`,
      phaseId,
      weekday,
      workoutTemplateId: null,
      alternateTemplateId: null,
      alternatingWeekRule: 'every',
      isRestDay: true,
    }
  );
}

type EntryContent = Pick<WeeklySchedule, 'workoutTemplateId' | 'alternateTemplateId' | 'alternatingWeekRule' | 'isRestDay'>;

const REST_CONTENT: EntryContent = {
  workoutTemplateId: null,
  alternateTemplateId: null,
  alternatingWeekRule: 'every',
  isRestDay: true,
};

function contentOf(e: WeeklySchedule): EntryContent {
  return {
    workoutTemplateId: e.workoutTemplateId,
    alternateTemplateId: e.alternateTemplateId,
    alternatingWeekRule: e.alternatingWeekRule,
    isRestDay: e.isRestDay,
  };
}

/** Define a programação permanente de um dia da semana para uma fase. */
export async function setScheduleEntry(
  phaseId: string,
  weekday: Weekday,
  templateId: string | null,
  alternateTemplateId: string | null = null,
): Promise<void> {
  await db.transaction('rw', db.schedule, async () => {
    const entry = await getEntry(phaseId, weekday);
    await db.schedule.put({
      ...entry,
      workoutTemplateId: templateId,
      alternateTemplateId: templateId ? alternateTemplateId : null,
      alternatingWeekRule: templateId && alternateTemplateId ? 'alternate' : 'every',
      isRestDay: !templateId,
    });
  });
}

/** Move o treino de um dia para outro. */
export async function moveWorkout(
  fromDate: LocalDate,
  toDate: LocalDate,
  scope: EditScope,
  phaseId: string | null,
  ctx: PlanContext,
): Promise<void> {
  if (fromDate === toDate) return;
  if (scope === 'week' || !phaseId) {
    const from = resolveDayPlan(fromDate, ctx);
    await db.transaction('rw', db.overrides, async () => {
      await setOverride(toDate, from.templateId);
      await setOverride(fromDate, null);
    });
    return;
  }
  await db.transaction('rw', db.schedule, async () => {
    const a = await getEntry(phaseId, weekdayOf(fromDate));
    const b = await getEntry(phaseId, weekdayOf(toDate));
    await db.schedule.put({ ...b, ...contentOf(a) });
    await db.schedule.put({ ...a, ...REST_CONTENT });
  });
}

/** Troca a programação de dois dias. */
export async function swapDays(
  dateA: LocalDate,
  dateB: LocalDate,
  scope: EditScope,
  phaseId: string | null,
  ctx: PlanContext,
): Promise<void> {
  if (dateA === dateB) return;
  if (scope === 'week' || !phaseId) {
    const a = resolveDayPlan(dateA, ctx);
    const b = resolveDayPlan(dateB, ctx);
    await db.transaction('rw', db.overrides, async () => {
      await setOverride(dateA, b.templateId);
      await setOverride(dateB, a.templateId);
    });
    return;
  }
  await db.transaction('rw', db.schedule, async () => {
    const a = await getEntry(phaseId, weekdayOf(dateA));
    const b = await getEntry(phaseId, weekdayOf(dateB));
    await db.schedule.put({ ...a, ...contentOf(b) });
    await db.schedule.put({ ...b, ...contentOf(a) });
  });
}

/** Adiciona/remove (descanso) o treino de um dia. */
export async function setDayWorkout(
  date: LocalDate,
  templateId: string | null,
  scope: EditScope,
  phaseId: string | null,
): Promise<void> {
  if (scope === 'week' || !phaseId) {
    await setOverride(date, templateId);
    return;
  }
  await setScheduleEntry(phaseId, weekdayOf(date), templateId, null);
}

/** Remove ajustes pontuais antigos (mantém a base enxuta). */
export async function pruneOldOverrides(beforeDate: LocalDate): Promise<number> {
  return db.overrides.where('date').below(beforeDate).delete();
}
