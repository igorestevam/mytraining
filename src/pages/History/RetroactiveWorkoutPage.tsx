import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CalendarCheck, Info } from 'lucide-react';
import { useExerciseMap, usePhases, usePlanContext, useSettings, useTemplates, useToday } from '@/hooks/useData';
import { resolveDayPlan } from '@/services/scheduleService';
import { DuplicateWorkoutError, findRegisteredWorkout, registerRetroactiveWorkout } from '@/services/retroactiveService';
import { optionalFromIndexFor } from '@/services/workoutService/sessionLogic';
import { Badge, Button, Card, Field, PageHeader, SectionTitle, Segmented, inputClass } from '@/components/common/ui';
import { DIFFICULTIES, DIFFICULTY_LABELS, MUSCLE_LABELS } from '@/constants';
import { formatShortDate, isValidLocalDate, phaseWeekNumber } from '@/utils/date';
import { formatTarget } from '@/utils/targets';
import { useToast } from '@/contexts/ToastContext';
import type { PerceivedDifficulty } from '@/types';

/**
 * Registro de um treino já realizado sem o cronômetro (ex.: primeiro treino em 14/12/2026).
 * Nada é preenchido por suposição: séries começam desmarcadas e duração/dificuldade são opcionais.
 */
export default function RetroactiveWorkoutPage() {
  const [params] = useSearchParams();
  const today = useToday();
  const settings = useSettings();
  const templates = useTemplates();
  const phases = usePhases();
  const exercises = useExerciseMap();
  const ctx = usePlanContext(settings?.activePhaseId, settings?.phaseStartedAt);
  const navigate = useNavigate();
  const toast = useToast();

  const initialDate = params.get('data');
  const [date, setDate] = useState(initialDate && isValidLocalDate(initialDate) && initialDate <= today ? initialDate : today);
  const [templateId, setTemplateId] = useState<string>(params.get('ficha') ?? '');
  const [done, setDone] = useState<Record<string, number>>({});
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  const [difficulty, setDifficulty] = useState<PerceivedDifficulty | 'none'>('none');
  const [saving, setSaving] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);

  // Sugere a ficha programada para a data escolhida.
  const plannedId = ctx ? resolveDayPlan(date, ctx).templateId : null;
  useEffect(() => {
    if (!templateId && plannedId) setTemplateId(plannedId);
  }, [plannedId, templateId]);

  useEffect(() => {
    setExistingId(null);
    if (!templateId) return;
    let alive = true;
    void findRegisteredWorkout(date, templateId).then((s) => alive && setExistingId(s?.id ?? null));
    return () => {
      alive = false;
    };
  }, [date, templateId]);

  const template = templates?.find((t) => t.id === templateId) ?? null;
  const phase = phases?.find((p) => p.id === template?.phaseId) ?? null;
  const items = useMemo(() => (template ? [...template.exercises].sort((a, b) => a.order - b.order) : []), [template]);
  const phaseWeek =
    settings?.phaseStartedAt && template && settings.activePhaseId === template.phaseId && date >= settings.phaseStartedAt
      ? phaseWeekNumber(settings.phaseStartedAt, date)
      : null;
  const optionalFrom = optionalFromIndexFor(phase, phaseWeek);

  if (!settings || !templates || !phases || !exercises) return <div className="py-20" aria-busy="true" />;

  const options = [...templates].sort((a, b) => (a.phaseId === settings.activePhaseId ? -1 : 0) - (b.phaseId === settings.activePhaseId ? -1 : 0));
  const durationValue = duration.trim() === '' ? null : Number(duration);
  const durationInvalid = durationValue !== null && (!Number.isFinite(durationValue) || durationValue < 1 || durationValue > 600);
  const anyDone = Object.values(done).some((n) => n > 0);

  async function onSave() {
    if (!template || saving || durationInvalid) return;
    setSaving(true);
    try {
      const s = await registerRetroactiveWorkout({
        date,
        templateId: template.id,
        doneSets: done,
        durationMinutes: durationValue,
        notes,
        perceivedDifficulty: difficulty === 'none' ? null : difficulty,
      });
      toast('Treino registrado no histórico.');
      navigate(`/historico/${s.id}`, { replace: true });
    } catch (e) {
      if (e instanceof DuplicateWorkoutError) setExistingId(e.sessionId);
      toast(e instanceof Error ? e.message : 'Não foi possível registrar.', 'error');
      setSaving(false);
    }
  }

  return (
    <div className="animate-fade-in pb-8">
      <PageHeader title="Registrar treino realizado" back="/historico" />
      <p className="mb-3 flex gap-2 rounded-2xl bg-surface p-3 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Use para um treino que você fez sem o cronômetro do aplicativo. Confirme apenas o que realmente fez — nada é preenchido por
        suposição.
      </p>

      <Card>
        <div className="flex flex-col gap-3">
          <Field label="Data">
            <input type="date" className={inputClass} value={date} max={today} onChange={(e) => isValidLocalDate(e.target.value) && setDate(e.target.value)} />
          </Field>
          <Field label="Treino">
            <select className={inputClass} value={templateId} onChange={(e) => { setTemplateId(e.target.value); setDone({}); }}>
              <option value="">Escolha a ficha</option>
              {options.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {phases.find((p) => p.id === t.phaseId)?.name ?? 'sem fase'}
                </option>
              ))}
            </select>
          </Field>
          <dl className="grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-muted">Data</dt>
            <dd className="text-right">{formatShortDate(date)}</dd>
            <dt className="text-muted">Fase</dt>
            <dd className="text-right">{phase?.name ?? '—'}</dd>
            {phaseWeek && (
              <>
                <dt className="text-muted">Semana da fase</dt>
                <dd className="text-right">{phaseWeek}</dd>
              </>
            )}
          </dl>
          {plannedId && templateId === plannedId && <Badge tone="accent">Treino programado para esta data</Badge>}
        </div>
      </Card>

      {existingId && (
        <Card className="mt-3 border-warning/40">
          <p className="text-sm">
            Este treino já está registrado nesta data. Para evitar histórico duplicado, não é possível registrá-lo novamente.
          </p>
          <Link to={`/historico/${existingId}`} className="mt-2 inline-block text-sm font-medium text-accent-text underline">
            Ver registro existente
          </Link>
        </Card>
      )}

      {template && !existingId && (
        <>
          <SectionTitle
            action={
              <button
                type="button"
                className="text-sm font-medium text-accent-text"
                onClick={() => setDone(Object.fromEntries(items.map((it) => [it.id, optionalFrom !== null ? Math.min(it.plannedSets, optionalFrom) : it.plannedSets])))}
              >
                Marcar séries planejadas
              </button>
            }
          >
            Séries realizadas
          </SectionTitle>
          {optionalFrom !== null && (
            <p className="mb-2 rounded-2xl bg-surface p-3 text-sm text-muted">
              Semana 1: a 2ª série de cada exercício era opcional. Fazer apenas 1 série não é falha.
            </p>
          )}
          <ol className="flex flex-col gap-2">
            {items.map((it, i) => {
              const ex = exercises.get(it.exerciseId);
              const unit = ex?.laterality === 'unilateral' ? (ex.sideUnit ?? 'lado') : null;
              const opts = Array.from({ length: it.plannedSets + 1 }, (_, n) => ({ value: String(n), label: String(n) }));
              return (
                <li key={it.id}>
                  <Card className="p-3">
                    <div className="font-semibold">
                      {i + 1}. {ex?.name ?? 'Exercício removido'}
                    </div>
                    <div className="mb-2 text-xs text-muted">
                      {ex ? MUSCLE_LABELS[ex.primaryMuscle] : '—'} · {it.plannedSets}× {formatTarget(it, it.measurementType, unit)}
                    </div>
                    <Segmented
                      label={`Séries realizadas de ${ex?.name ?? 'exercício'}`}
                      value={String(done[it.id] ?? 0)}
                      onChange={(v) => setDone((d) => ({ ...d, [it.id]: Number(v) }))}
                      options={opts}
                    />
                  </Card>
                </li>
              );
            })}
          </ol>

          <SectionTitle>Detalhes (opcionais)</SectionTitle>
          <Card>
            <div className="flex flex-col gap-3">
              <Field label="Duração em minutos" hint="Deixe em branco se não souber. Treinos sem duração não entram na média de duração.">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  placeholder="Não informada"
                  className={inputClass}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  aria-invalid={durationInvalid}
                />
              </Field>
              {durationInvalid && <p className="text-sm text-danger">Informe entre 1 e 600 minutos ou deixe em branco.</p>}
              <div>
                <span className="mb-1 block text-sm text-muted">Percepção de esforço</span>
                <select className={inputClass} value={difficulty} onChange={(e) => setDifficulty(e.target.value as PerceivedDifficulty | 'none')}>
                  <option value="none">Não informar</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>
              <Field label="Observações">
                <textarea className={`${inputClass} min-h-20`} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          </Card>

          {!anyDone && <p className="mt-3 text-center text-sm text-warning">Marque ao menos uma série realizada para registrar.</p>}
          <Button className="mt-4" variant="primary" size="lg" full icon={CalendarCheck} disabled={!anyDone || saving || durationInvalid} onClick={() => void onSave()}>
            Registrar treino
          </Button>
        </>
      )}
    </div>
  );
}
