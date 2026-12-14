import type { MeasurementType } from '@/types';

interface TargetLike {
  measurementType?: MeasurementType;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetDurationMinSeconds: number | null;
  targetDurationSeconds: number | null;
}

/** "8–12 repetições" ou "20–30 s". */
export function formatTarget(t: TargetLike, measurementType: MeasurementType = t.measurementType ?? 'reps'): string {
  if (measurementType === 'duration') {
    const min = t.targetDurationMinSeconds;
    const max = t.targetDurationSeconds;
    if (min && max && min !== max) return `${min}–${max} s`;
    return `${max ?? min ?? 0} s`;
  }
  const min = t.targetRepsMin;
  const max = t.targetRepsMax;
  if (min && max && min !== max) return `${min}–${max} repetições`;
  const v = max ?? min ?? 0;
  return `${v} ${v === 1 ? 'repetição' : 'repetições'}`;
}

export function formatTargetShort(t: TargetLike, measurementType: MeasurementType = t.measurementType ?? 'reps'): string {
  if (measurementType === 'duration') {
    const min = t.targetDurationMinSeconds;
    const max = t.targetDurationSeconds;
    return min && max && min !== max ? `${min}–${max} s` : `${max ?? min ?? 0} s`;
  }
  const min = t.targetRepsMin;
  const max = t.targetRepsMax;
  return min && max && min !== max ? `${min}–${max}` : `${max ?? min ?? 0}`;
}
