import type { TrainingPhase, WeeklySchedule, Weekday, WorkoutExercise, WorkoutTemplate } from '@/types';

/**
 * Programa de 12 semanas (V1.1), adaptado aos equipamentos disponíveis na academia.
 * São fichas editáveis para um adulto saudável retornando à musculação — uma aplicação
 * prática de princípios científicos, não prescrições retiradas diretamente dos estudos.
 */

type SeedTemplate = Omit<WorkoutTemplate, 'createdAt' | 'updatedAt' | 'isDefault'>;
type SeedPhase = Omit<TrainingPhase, 'createdAt' | 'updatedAt' | 'isDefault'>;

interface ItemOpts {
  maxSets?: number;
  duration?: [number, number];
  notes?: string;
}

function item(
  templateId: string,
  index: number,
  exerciseId: string,
  sets: number,
  reps: [number, number] | null,
  restSeconds: number,
  targetRIR: number | null,
  opts: ItemOpts = {},
): WorkoutExercise {
  const isDuration = !!opts.duration;
  return {
    id: `${templateId}--${index + 1}`,
    exerciseId,
    order: index,
    plannedSets: sets,
    maxSuggestedSets: opts.maxSets ?? null,
    measurementType: isDuration ? 'duration' : 'reps',
    targetRepsMin: isDuration ? null : (reps?.[0] ?? null),
    targetRepsMax: isDuration ? null : (reps?.[1] ?? null),
    targetDurationMinSeconds: isDuration ? opts.duration![0] : null,
    targetDurationSeconds: isDuration ? opts.duration![1] : null,
    restSeconds,
    targetRIR,
    notes: opts.notes ?? '',
  };
}

type TemplateRow = [string, number, [number, number] | null, number, number | null, ItemOpts?];

function template(
  id: string,
  phaseId: string,
  name: string,
  shortName: string,
  description: string,
  warmupNotes: string,
  rows: TemplateRow[],
): SeedTemplate {
  return {
    id,
    phaseId,
    name,
    shortName,
    description,
    warmupNotes,
    exercises: rows.map(([exId, sets, reps, rest, rir, opts], i) => item(id, i, exId, sets, reps, rest, rir, opts)),
  };
}

const WARMUP_TAIL = 'Séries leves de preparação nos exercícios compostos, quando apropriado (não contam como séries de trabalho).';
const WARMUP_TREADMILL = `Esteira: 5 a 8 minutos de caminhada leve.\n${WARMUP_TAIL}`;
const WARMUP_BIKE = `Bicicleta ergométrica: 5 a 8 minutos em ritmo leve.\n${WARMUP_TAIL}`;
const WARMUP_ANY = `Esteira ou bicicleta ergométrica: 5 a 8 minutos em intensidade leve, conforme preferência.\n${WARMUP_TAIL}`;

const CALF_NOTE =
  'Alternativa: elevação de panturrilha em pé. Use o leg press somente se a plataforma permitir apoio seguro dos pés e o aparelho for adequado.';
const THREE_TO_TWO = 'Se 3 séries forem excessivas neste momento, reduza temporariamente para 2.';
const STIFF_NOTE = 'Somente após aprender a técnica. Alternativa: flexão de joelho com caneleira.';
const FLY_NOTE = 'Se a função de crucifixo da estação não estiver disponível ou não puder ser usada com segurança, faça flexões de braço.';

// ---------------- Fase 1 — Readaptação (semanas 1–4) ----------------
const p1a = template(
  'p1-a',
  'phase-1',
  'Full Body A',
  'A',
  'Corpo inteiro — readaptação. 30 a 50 minutos.',
  WARMUP_TREADMILL,
  [
    ['leg-press-horizontal', 2, [10, 10], 120, 3],
    ['supino-reto-maquina', 2, [10, 10], 120, 3],
    ['puxada-frontal', 2, [10, 10], 120, 3],
    ['flexao-joelho-caneleira', 2, [10, 10], 90, 3],
    ['elevacao-lateral', 2, [12, 12], 90, 3],
    ['panturrilha-leg-press', 2, [12, 15], 90, 3, { notes: CALF_NOTE }],
    ['prancha', 2, null, 60, null, { duration: [20, 20] }],
  ],
);

const p1b = template(
  'p1-b',
  'phase-1',
  'Full Body B',
  'B',
  'Corpo inteiro — readaptação. 30 a 50 minutos.',
  WARMUP_BIKE,
  [
    ['agachamento-goblet', 2, [10, 10], 120, 3],
    ['supino-halteres', 2, [10, 10], 120, 3],
    ['remada-unilateral-halter', 2, [10, 10], 120, 3],
    ['elevacao-pelvica', 2, [12, 12], 90, 3, { notes: 'Nesta fase, no solo.' }],
    ['flexao-joelho-caneleira', 2, [10, 10], 90, 3],
    ['rosca-direta-halteres', 2, [12, 12], 90, 3],
    ['triceps-corda', 2, [12, 12], 90, 3],
    ['abdominal-tradicional', 2, [12, 12], 60, 3, { notes: 'No colchonete.' }],
  ],
);

// ---------------- Fase 2 — Desenvolvimento (semanas 5–8) ----------------
const P2A_ROWS: TemplateRow[] = [
  ['leg-press-horizontal', 3, [10, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['supino-reto-maquina', 3, [8, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['puxada-frontal', 3, [8, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['flexao-joelho-caneleira', 2, [12, 15], 90, 2],
  ['elevacao-lateral', 2, [12, 15], 90, 2],
  ['triceps-corda', 2, [10, 15], 90, 2],
  ['panturrilha-leg-press', 2, [12, 20], 90, 2, { notes: CALF_NOTE }],
  ['prancha', 2, null, 60, null, { duration: [25, 40] }],
];
const P2B_ROWS: TemplateRow[] = [
  ['agachamento-goblet', 3, [10, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['supino-halteres', 3, [8, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['remada-unilateral-halter', 3, [10, 12], 120, 2, { notes: THREE_TO_TWO }],
  ['elevacao-pelvica', 2, [10, 15], 90, 2],
  ['flexao-joelho-caneleira', 2, [12, 15], 90, 2],
  ['rosca-direta-halteres', 2, [10, 15], 90, 2],
  ['panturrilha-leg-press', 2, [12, 20], 90, 2, { notes: CALF_NOTE }],
  ['abdominal-tradicional', 2, [12, 15], 60, 2],
];

const p2a = template('p2-a', 'phase-2', 'Full Body A', 'A', 'Corpo inteiro — desenvolvimento. 45 a 65 minutos.', WARMUP_TREADMILL, P2A_ROWS);
const p2b = template('p2-b', 'phase-2', 'Full Body B', 'B', 'Corpo inteiro — desenvolvimento. 45 a 65 minutos.', WARMUP_BIKE, P2B_ROWS);

// ---------------- Fase 3 — Hipertrofia estruturada (semanas 9–12) ----------------
const p3ua = template(
  'p3-upper-a',
  'phase-3',
  'Upper A — Superiores',
  'Upper A',
  'Membros superiores. 45 a 70 minutos.',
  WARMUP_ANY,
  [
    ['supino-reto-maquina', 3, [8, 12], 120, 2],
    ['remada-unilateral-halter', 3, [8, 12], 120, 2],
    ['puxada-frontal', 2, [8, 12], 120, 2],
    ['desenvolvimento-halteres', 2, [8, 12], 120, 2],
    ['elevacao-lateral', 2, [12, 15], 90, 2],
    ['rosca-barra-w', 2, [10, 15], 90, 2],
    ['triceps-corda', 2, [10, 15], 90, 2],
  ],
);

const p3la = template(
  'p3-lower-a',
  'phase-3',
  'Lower A — Inferiores',
  'Lower A',
  'Membros inferiores. 45 a 70 minutos.',
  WARMUP_ANY,
  [
    ['leg-press-horizontal', 3, [8, 12], 150, 2],
    ['cadeira-extensora', 2, [10, 15], 90, 2],
    ['stiff-halteres', 3, [8, 12], 120, 2, { notes: STIFF_NOTE }],
    ['elevacao-pelvica', 2, [10, 15], 90, 2],
    ['panturrilha-leg-press', 3, [12, 20], 90, 2, { notes: CALF_NOTE }],
    ['prancha', 2, null, 60, null, { duration: [30, 45] }],
  ],
);

const p3ub = template(
  'p3-upper-b',
  'phase-3',
  'Upper B — Superiores',
  'Upper B',
  'Membros superiores. 45 a 70 minutos.',
  WARMUP_ANY,
  [
    ['supino-halteres', 3, [8, 12], 120, 2],
    ['puxada-frontal', 3, [8, 12], 120, 2],
    ['remada-unilateral-halter', 2, [10, 12], 120, 2],
    ['crucifixo-maquina', 2, [10, 15], 90, 2, { notes: FLY_NOTE }],
    ['elevacao-lateral', 2, [12, 15], 90, 2],
    ['crucifixo-inverso', 2, [12, 15], 90, 2],
    ['rosca-martelo', 2, [10, 15], 90, 2],
    ['triceps-polia', 2, [10, 15], 90, 2],
  ],
);

const p3lb = template(
  'p3-lower-b',
  'phase-3',
  'Lower B — Inferiores',
  'Lower B',
  'Membros inferiores. 45 a 70 minutos.',
  WARMUP_ANY,
  [
    ['agachamento-goblet', 3, [8, 12], 120, 2],
    ['leg-press-horizontal', 2, [10, 12], 120, 2],
    ['flexao-joelho-caneleira', 3, [12, 15], 90, 2],
    ['elevacao-pelvica', 2, [10, 15], 120, 2],
    ['panturrilha-leg-press', 3, [12, 20], 90, 2, { notes: CALF_NOTE }],
    ['abdominal-tradicional', 3, [12, 20], 60, 2],
  ],
);

/** Alternativa da Fase 3 para quem prefere manter 3 dias semanais em Full Body. */
const P3_FB_DESC = 'Alternativa à divisão Upper/Lower, em 3 dias semanais. 45 a 65 minutos.';
const p3fa = template('p3-fb-a', 'phase-3', 'Full Body A', 'A', P3_FB_DESC, WARMUP_TREADMILL, P2A_ROWS);
const p3fb = template('p3-fb-b', 'phase-3', 'Full Body B', 'B', P3_FB_DESC, WARMUP_BIKE, P2B_ROWS);

export const SEED_TEMPLATES: SeedTemplate[] = [p1a, p1b, p2a, p2b, p3ua, p3la, p3ub, p3lb, p3fa, p3fb];

const REFLECTION_NOTE =
  'Ao final, avance apenas se estiver se recuperando bem — é possível permanecer mais tempo nesta fase.';

export const SEED_PHASES: SeedPhase[] = [
  {
    id: 'phase-1',
    name: 'Fase 1 — Readaptação',
    order: 1,
    objective: 'Recuperar a técnica, desenvolver tolerância ao treinamento e preparar o corpo para maiores estímulos.',
    description:
      'Três sessões semanais não consecutivas, Full Body A e B alternados (ABA / BAB). Duração estimada: 30 a 50 minutos. Na semana 1, a segunda série de cada exercício é opcional, conforme adaptação e recuperação.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR 3 a 4: encerre a série sentindo que ainda conseguiria fazer cerca de 3 a 4 repetições com boa técnica. Não é um teste de limite e a falha muscular não é necessária.',
    progressionGuidelines:
      'Semanas 3 e 4: se estiver se recuperando bem, evolua gradualmente para 10–12 repetições nos compostos e 12–15 nos isolados. Ao completar o limite superior com boa técnica, considere aumentar discretamente a resistência numa próxima sessão. ' +
      REFLECTION_NOTE,
    workoutTemplateIds: ['p1-a', 'p1-b'],
    optionalExtraSetsUntilWeek: 1,
    repRangeProgression: { fromWeek: 3, composto: [10, 12], isolado: [12, 15] },
  },
  {
    id: 'phase-2',
    name: 'Fase 2 — Desenvolvimento',
    order: 2,
    objective: 'Aumentar gradualmente o volume de treino mantendo a técnica e a recuperação.',
    description:
      'Três sessões semanais em Full Body A/B, mantendo a alternância ABA / BAB. Duração estimada: 45 a 65 minutos. É possível reduzir temporariamente exercícios de 3 para 2 séries quando necessário.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR 2 a 3. Mantenha os intervalos de descanso; não reduza o descanso apenas para deixar o treino mais cansativo.',
    progressionGuidelines:
      'Progrida uma variável por vez: primeiro repetições dentro da faixa, depois discretos aumentos de resistência. Não aumente todas as variáveis ao mesmo tempo. ' +
      REFLECTION_NOTE,
    workoutTemplateIds: ['p2-a', 'p2-b'],
    optionalExtraSetsUntilWeek: null,
    repRangeProgression: null,
  },
  {
    id: 'phase-3',
    name: 'Fase 3 — Hipertrofia estruturada',
    order: 3,
    objective: 'Organizar o volume em Upper/Lower (superiores/inferiores) para treinar cada grupo muscular cerca de duas vezes por semana.',
    description:
      'Quatro sessões semanais sugeridas (Upper/Lower): segunda, terça, quinta e sexta. Duração estimada: 45 a 70 minutos. Se quatro dias forem excessivos ou incompatíveis com sua rotina, use a divisão Full Body em 3 dias. Pode ser mantida após a semana 12.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR aproximadamente 2, mantendo uma margem maior nos exercícios que você ainda não domina. Falha muscular não é obrigatória.',
    progressionGuidelines:
      'Cerca de 10 séries semanais diretas por grupo muscular é uma referência útil, não um mínimo nem um máximo. Ajuste conforme a recuperação e progrida uma variável por vez.',
    workoutTemplateIds: ['p3-upper-a', 'p3-lower-a', 'p3-upper-b', 'p3-lower-b', 'p3-fb-a', 'p3-fb-b'],
    optionalExtraSetsUntilWeek: null,
    repRangeProgression: null,
  },
];

function scheduleFor(
  phaseId: string,
  days: Partial<Record<Weekday, [string, string | null]>>,
): WeeklySchedule[] {
  return ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => {
    const entry = days[weekday];
    return {
      id: `${phaseId}--d${weekday}`,
      phaseId,
      weekday,
      workoutTemplateId: entry ? entry[0] : null,
      alternateTemplateId: entry ? entry[1] : null,
      alternatingWeekRule: entry && entry[1] ? 'alternate' : 'every',
      isRestDay: !entry,
    } satisfies WeeklySchedule;
  });
}

/** Divisões disponíveis para a Fase 3. */
export type Phase3Split = 'upper_lower' | 'full_body';

export const PHASE3_SCHEDULES: Record<Phase3Split, WeeklySchedule[]> = {
  upper_lower: scheduleFor('phase-3', {
    0: ['p3-upper-a', null],
    1: ['p3-lower-a', null],
    3: ['p3-upper-b', null],
    4: ['p3-lower-b', null],
  }),
  full_body: scheduleFor('phase-3', { 0: ['p3-fb-a', 'p3-fb-b'], 2: ['p3-fb-b', 'p3-fb-a'], 4: ['p3-fb-a', 'p3-fb-b'] }),
};

export const SEED_SCHEDULE: WeeklySchedule[] = [
  // Semanas ímpares: A-B-A; semanas pares: B-A-B.
  ...scheduleFor('phase-1', { 0: ['p1-a', 'p1-b'], 2: ['p1-b', 'p1-a'], 4: ['p1-a', 'p1-b'] }),
  ...scheduleFor('phase-2', { 0: ['p2-a', 'p2-b'], 2: ['p2-b', 'p2-a'], 4: ['p2-a', 'p2-b'] }),
  ...PHASE3_SCHEDULES.upper_lower,
];
