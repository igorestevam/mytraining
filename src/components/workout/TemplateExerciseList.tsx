import { Link } from 'react-router';
import { ChevronRight, Clock, Video, VideoOff } from 'lucide-react';
import type { Exercise, WorkoutTemplate } from '@/types';
import { MUSCLE_LABELS } from '@/constants';
import { formatRest } from '@/utils/format';
import { formatTarget } from '@/utils/targets';

/** Lista dos exercícios de uma ficha (tela Hoje / Semana). */
export function TemplateExerciseList({ template, exercises }: { template: WorkoutTemplate; exercises: Map<string, Exercise> }) {
  const items = [...template.exercises].sort((a, b) => a.order - b.order);
  return (
    <ol className="flex flex-col gap-2">
      {items.map((it, i) => {
        const ex = exercises.get(it.exerciseId);
        const sets = it.maxSuggestedSets && it.maxSuggestedSets > it.plannedSets ? `${it.plannedSets}–${it.maxSuggestedSets}` : `${it.plannedSets}`;
        return (
          <li key={it.id}>
            <Link
              to={`/exercicios/${it.exerciseId}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3 active:bg-card-hover"
              aria-label={`Ver detalhes de ${ex?.name ?? 'exercício'}`}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface text-sm font-bold text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {ex?.name ?? 'Exercício removido'}
                  {ex?.archived && <span className="ml-1 text-xs font-normal text-warning">(arquivado)</span>}
                  {ex?.unavailable && <span className="ml-1 text-xs font-normal text-warning">(indisponível)</span>}
                </span>
                <span className="block text-sm text-muted">
                  {ex ? MUSCLE_LABELS[ex.primaryMuscle] : '—'} · {sets} {sets === '1' ? 'série' : 'séries'} × {formatTarget(it, it.measurementType, ex?.laterality === 'unilateral' ? (ex.sideUnit ?? 'lado') : null)}
                </span>
                <span className="mt-0.5 flex items-center gap-3 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden /> {formatRest(it.restSeconds)}
                  </span>
                  {ex?.mediaId ? (
                    <span className="inline-flex items-center gap-1 text-accent-text">
                      <Video className="size-3.5" aria-hidden /> Vídeo
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <VideoOff className="size-3.5" aria-hidden /> Sem vídeo
                    </span>
                  )}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function templateMuscles(template: WorkoutTemplate, exercises: Map<string, Exercise>): string[] {
  const set = new Set<string>();
  for (const it of template.exercises) {
    const ex = exercises.get(it.exerciseId);
    if (ex) set.add(MUSCLE_LABELS[ex.primaryMuscle]);
  }
  return [...set];
}
