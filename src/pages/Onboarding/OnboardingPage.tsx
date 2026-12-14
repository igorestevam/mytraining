import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, CheckCircle2, Dumbbell, HardDrive, Loader2, Smartphone, WifiOff } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db';
import { usePhases, useTemplates } from '@/hooks/useData';
import { Button, Card, inputClass, Segmented } from '@/components/common/ui';
import { PROGRAM_START_DATE, WEEKDAY_LABELS } from '@/constants';
import { setScheduleEntry } from '@/services/scheduleService';
import { activatePhase } from '@/services/programService';
import { updateSettings } from '@/services/settingsService';
import { requestPersistentStorage } from '@/services/storageService';
import { usePwa } from '@/contexts/PwaContext';
import { addDays, toLocalDate, mondayOf } from '@/utils/date';
import type { Weekday } from '@/types';
import { isStandalone } from '@/utils/platform';

const STEPS = 5;

/** A Fase 1 começou em 14/12/2026 (primeiro treino realizado). */
function inProgramWindow(today: string): boolean {
  return today >= PROGRAM_START_DATE && today <= addDays(PROGRAM_START_DATE, 27);
}

/** Primeira utilização: curta, sem questionários e sem dados pessoais desnecessários (item 39). */
export function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [startWhen, setStartWhen] = useState<'today' | 'monday'>('today');
  const [busy, setBusy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null | undefined>(undefined);
  const phases = usePhases();
  const templates = useTemplates();
  const schedule = useLiveQuery(() => db.schedule.where('phaseId').equals('phase-1').sortBy('weekday'), []);
  const navigate = useNavigate();
  const { offlineReady, swSupported } = usePwa();
  const standalone = isStandalone();

  const tname = (id: string | null) => templates?.find((t) => t.id === id)?.name ?? '—';

  async function setDay(weekday: Weekday, value: string) {
    if (value === 'rest') await setScheduleEntry('phase-1', weekday, null);
    else if (value === 'ab') await setScheduleEntry('phase-1', weekday, 'p1-a', 'p1-b');
    else if (value === 'ba') await setScheduleEntry('phase-1', weekday, 'p1-b', 'p1-a');
    else await setScheduleEntry('phase-1', weekday, value);
  }

  async function finish() {
    setBusy(true);
    try {
      const today = toLocalDate();
      await activatePhase('phase-1', startWhen === 'today' ? (inProgramWindow(today) ? PROGRAM_START_DATE : today) : addDays(mondayOf(today), 7));
      await updateSettings({ displayName: name.trim().slice(0, 40), onboardingCompleted: true });
      setPersisted(await requestPersistentStorage());
      setStep(STEPS);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-safe pb-safe">
      <div className="mt-6 flex gap-1.5" aria-hidden>
        {Array.from({ length: STEPS + 1 }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-line'}`} />
        ))}
      </div>

      <div className="animate-fade-in flex-1 py-8" key={step}>
        {step === 0 && (
          <>
            <div className="flex size-16 items-center justify-center rounded-3xl bg-accent">
              <Dumbbell className="size-9 text-on-accent" aria-hidden />
            </div>
            <h1 className="mt-6 text-3xl font-bold">Bem-vindo ao MyTraining</h1>
            <p className="mt-3 text-lg text-muted">Seu assistente pessoal de musculação: treino do dia, cronômetros, histórico e consistência.</p>
            <ul className="mt-8 space-y-4">
              <li className="flex gap-3">
                <HardDrive className="size-6 shrink-0 text-accent-text" aria-hidden />
                <span>
                  <strong>Seus dados ficam neste aparelho.</strong> Nada é enviado a servidores: sem contas, rastreadores ou anúncios.
                </span>
              </li>
              <li className="flex gap-3">
                <WifiOff className="size-6 shrink-0 text-accent-text" aria-hidden />
                <span>
                  <strong>Funciona offline</strong> depois de preparado — inclusive em modo avião.
                </span>
              </li>
              <li className="flex gap-3">
                <Smartphone className="size-6 shrink-0 text-accent-text" aria-hidden />
                <span>
                  O iOS pode apagar dados locais em algumas situações. Faça <strong>backups periódicos</strong> em Ajustes.
                </span>
              </li>
            </ul>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="text-2xl font-bold">Instale na Tela de Início</h1>
            {standalone ? (
              <Card className="mt-4 border-success/40">
                <CheckCircle2 className="size-6 text-success" aria-hidden />
                <p className="mt-2">O MyTraining já está aberto como aplicativo instalado. Perfeito!</p>
              </Card>
            ) : (
              <>
                <p className="mt-3 text-muted">
                  Recomendamos instalar <strong className="text-fg">antes</strong> de cadastrar vídeos e dados: no iPhone, o app
                  instalado pode ter um armazenamento separado do Safari.
                </p>
                <ol className="mt-5 list-decimal space-y-2 pl-5">
                  <li>Abra este endereço no <strong>Safari</strong>.</li>
                  <li>
                    Toque em <strong>Compartilhar</strong> (quadrado com seta para cima).
                  </li>
                  <li>
                    Escolha <strong>Adicionar à Tela de Início</strong> e confirme.
                  </li>
                  <li>Abra o MyTraining pelo ícone e conclua esta configuração por lá.</li>
                </ol>
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-2xl font-bold">Como podemos te chamar?</h1>
            <p className="mt-2 text-muted">Opcional — usado apenas na saudação da tela inicial.</p>
            <input
              className={`${inputClass} mt-6`}
              placeholder="Seu nome (opcional)"
              value={name}
              maxLength={40}
              autoComplete="given-name"
              onChange={(e) => setName(e.target.value)}
              aria-label="Nome de exibição"
            />
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-2xl font-bold">Seu programa de 12 semanas</h1>
            <p className="mt-2 text-muted">Sugestões editáveis para um adulto saudável retornando à musculação. Recomendamos começar pela Fase 1.</p>
            <div className="mt-5 flex flex-col gap-3">
              {phases?.map((p, i) => (
                <Card key={p.id} className={i === 0 ? 'border-accent/60' : ''}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold">{p.name}</h2>
                    <span className="text-xs text-muted">~{p.suggestedDurationWeeks} semanas</span>
                  </div>
                  <p className="mt-1 text-sm text-muted">{p.objective}</p>
                </Card>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted">
              Nenhuma ficha garante resultados físicos. A mudança de fase nunca é automática: o app pergunta antes.
            </p>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="text-2xl font-bold">Dias de treino</h1>
            <p className="mt-2 text-muted">
              Fase 1: três treinos não consecutivos, alternando ABA e BAB a cada semana. Ajuste os dias se precisar.
            </p>
            <ul className="mt-5 flex flex-col gap-2">
              {schedule?.map((s) => {
                const value = s.isRestDay || !s.workoutTemplateId ? 'rest' : s.alternatingWeekRule === 'alternate' ? (s.workoutTemplateId === 'p1-a' ? 'ab' : 'ba') : s.workoutTemplateId;
                return (
                  <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
                    <span className="w-24 font-medium">{WEEKDAY_LABELS[s.weekday].replace('-feira', '')}</span>
                    <select
                      className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3"
                      value={value}
                      onChange={(e) => void setDay(s.weekday, e.target.value)}
                      aria-label={`Treino de ${WEEKDAY_LABELS[s.weekday]}`}
                    >
                      <option value="rest">Descanso</option>
                      <option value="ab">A / B (alterna)</option>
                      <option value="ba">B / A (alterna)</option>
                      <option value="p1-a">{tname('p1-a')} (sempre)</option>
                      <option value="p1-b">{tname('p1-b')} (sempre)</option>
                    </select>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5">
              <span className="mb-1 block text-sm text-muted">Começar a contar a semana 1</span>
              <Segmented
                label="Início da fase"
                value={startWhen}
                onChange={setStartWhen}
                options={[
                  { value: 'today', label: inProgramWindow(toLocalDate()) ? 'Desde 14/12/2026' : 'Nesta semana' },
                  { value: 'monday', label: 'Próxima segunda' },
                ]}
              />
            </div>
          </>
        )}

        {step === STEPS && (
          <>
            <CheckCircle2 className="size-14 text-success" aria-hidden />
            <h1 className="mt-4 text-2xl font-bold">Tudo pronto!</h1>
            <ul className="mt-5 space-y-3 text-sm">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-success" aria-hidden /> Fichas, fases e exercícios criados neste aparelho.
              </li>
              <li className="flex items-center gap-2">
                {offlineReady ? (
                  <CheckCircle2 className="size-5 text-success" aria-hidden />
                ) : (
                  <Loader2 className="size-5 animate-spin text-warning" aria-hidden />
                )}
                {offlineReady
                  ? 'Recursos offline preparados.'
                  : swSupported
                    ? 'Preparando recursos offline… (mantenha a conexão por alguns segundos)'
                    : 'Este navegador não suporta o modo offline.'}
              </li>
              <li className="flex items-center gap-2">
                <HardDrive className={`size-5 ${persisted ? 'text-success' : 'text-warning'}`} aria-hidden />
                {persisted === true
                  ? 'Armazenamento persistente concedido.'
                  : persisted === null
                    ? 'Este navegador não oferece armazenamento persistente.'
                    : 'O navegador não garantiu armazenamento persistente — faça backups regulares.'}
              </li>
            </ul>
          </>
        )}
      </div>

      <div className="flex gap-2 pb-4">
        {step > 0 && step < STEPS && (
          <Button size="lg" onClick={() => setStep((s) => s - 1)}>
            Voltar
          </Button>
        )}
        {step < STEPS - 1 && (
          <Button size="lg" variant="primary" full onClick={() => setStep((s) => s + 1)}>
            Continuar <ArrowRight className="size-5" aria-hidden />
          </Button>
        )}
        {step === STEPS - 1 && (
          <Button size="lg" variant="primary" full disabled={busy} onClick={() => void finish()}>
            Criar minhas fichas
          </Button>
        )}
        {step === STEPS && (
          <Button size="lg" variant="primary" full onClick={() => navigate('/', { replace: true })}>
            Ir para o treino de hoje
          </Button>
        )}
      </div>
    </div>
  );
}
