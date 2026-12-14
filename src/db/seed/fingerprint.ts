import type { Exercise, TrainingPhase, WeeklySchedule, WorkoutTemplate } from '@/types';

/**
 * "Impressões digitais" do conteúdo padrão. Permitem saber, numa migração, se um
 * registro padrão ainda está como o aplicativo o criou (pode ser atualizado) ou se
 * foi personalizado pelo usuário (deve ser preservado).
 */

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** FNV-1a 32 bits (suficiente para comparar conteúdo; não é criptográfico). */
export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0') + s.length.toString(16);
}

type ExerciseContent = Pick<
  Exercise,
  | 'name'
  | 'primaryMuscle'
  | 'secondaryMuscles'
  | 'equipment'
  | 'category'
  | 'description'
  | 'instructions'
  | 'commonMistakes'
  | 'precautions'
  | 'alternatives'
>;

export function exerciseFingerprint(e: ExerciseContent): string {
  return hashString(
    stable({
      name: e.name,
      primaryMuscle: e.primaryMuscle,
      secondaryMuscles: e.secondaryMuscles,
      equipment: e.equipment,
      category: e.category,
      description: e.description,
      instructions: e.instructions,
      commonMistakes: e.commonMistakes,
      precautions: e.precautions,
      alternatives: e.alternatives,
    }),
  );
}

type TemplateContent = Pick<WorkoutTemplate, 'name' | 'shortName' | 'description' | 'phaseId' | 'warmupNotes' | 'exercises'>;

export function templateFingerprint(t: TemplateContent): string {
  return hashString(
    stable({
      name: t.name,
      shortName: t.shortName,
      description: t.description,
      phaseId: t.phaseId,
      warmupNotes: t.warmupNotes,
      exercises: [...t.exercises]
        .sort((a, b) => a.order - b.order)
        .map((x) => ({
          exerciseId: x.exerciseId,
          plannedSets: x.plannedSets,
          maxSuggestedSets: x.maxSuggestedSets,
          measurementType: x.measurementType,
          targetRepsMin: x.targetRepsMin,
          targetRepsMax: x.targetRepsMax,
          targetDurationMinSeconds: x.targetDurationMinSeconds,
          targetDurationSeconds: x.targetDurationSeconds,
          restSeconds: x.restSeconds,
          targetRIR: x.targetRIR,
          notes: x.notes,
        })),
    }),
  );
}

type PhaseContent = Pick<
  TrainingPhase,
  | 'name'
  | 'objective'
  | 'description'
  | 'suggestedDurationWeeks'
  | 'effortGuidelines'
  | 'progressionGuidelines'
  | 'workoutTemplateIds'
>;

export function phaseFingerprint(p: PhaseContent): string {
  return hashString(
    stable({
      name: p.name,
      objective: p.objective,
      description: p.description,
      suggestedDurationWeeks: p.suggestedDurationWeeks,
      effortGuidelines: p.effortGuidelines,
      progressionGuidelines: p.progressionGuidelines,
      workoutTemplateIds: p.workoutTemplateIds,
    }),
  );
}

export function scheduleFingerprint(s: Omit<WeeklySchedule, 'id'>): string {
  return hashString(
    stable({
      phaseId: s.phaseId,
      weekday: s.weekday,
      workoutTemplateId: s.workoutTemplateId,
      alternateTemplateId: s.alternateTemplateId,
      alternatingWeekRule: s.alternatingWeekRule,
      isRestDay: s.isRestDay,
    }),
  );
}
