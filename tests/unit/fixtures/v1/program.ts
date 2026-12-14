// Conteúdo padrão da versão 1.0 (congelado) — usado para testar a migração para a V1.1.
import type { TrainingPhase, WeeklySchedule, Weekday, WorkoutExercise, WorkoutTemplate } from '@/types';

/**
 * Programa inicial de 12 semanas (item 24). São modelos editáveis, não prescrições.
 * Faixas de repetições/descanso seguem os padrões práticos do item 23;
 * a ordem e escolha dos exercícios são decisões de programação do aplicativo.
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

function template(
  id: string,
  phaseId: string,
  name: string,
  shortName: string,
  description: string,
  warmupNotes: string,
  rows: Array<[string, number, [number, number] | null, number, number | null, ItemOpts?]>,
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

const WARMUP_FULL =
  '5 a 10 minutos de atividade leve (bicicleta, esteira ou elíptico), se necessário.\n' +
  'Movimentos preparatórios: rotações de ombro, agachamentos sem carga e mobilidade de quadril.\n' +
  '1 a 2 séries leves antes do primeiro exercício composto (não contam como séries de trabalho).';
const WARMUP_UPPER =
  '5 a 10 minutos de atividade leve, se necessário.\n' +
  'Movimentos preparatórios de ombros e escápulas (rotações, puxadas leves com elástico).\n' +
  '1 a 2 séries leves antes do primeiro supino e da primeira puxada.';
const WARMUP_LOWER =
  '5 a 10 minutos de atividade leve, se necessário.\n' +
  'Mobilidade de quadril, joelhos e tornozelos; agachamentos sem carga.\n' +
  '1 a 2 séries leves antes do primeiro exercício composto de pernas.';

const P1_NOTE = 'Semana 1: 1 série de trabalho. A partir da semana 2, até 2 séries se estiver se recuperando bem.';

// ---------------- Fase 1 — Readaptação ----------------
const p1a = template(
  'p1-a',
  'phase-1',
  'Full Body A',
  'A',
  'Corpo inteiro — readaptação com volume reduzido.',
  WARMUP_FULL,
  [
    ['leg-press-45', 1, [10, 12], 120, 3, { maxSets: 2, notes: P1_NOTE }],
    ['supino-reto-maquina', 1, [10, 12], 120, 3, { maxSets: 2 }],
    ['remada-sentada-polia', 1, [10, 12], 120, 3, { maxSets: 2 }],
    ['mesa-flexora', 1, [10, 15], 90, 3, { maxSets: 2 }],
    ['elevacao-lateral', 1, [12, 15], 90, 3, { maxSets: 2 }],
    ['panturrilha-em-pe', 1, [12, 15], 90, 3, { maxSets: 2 }],
    ['prancha', 1, null, 60, null, { maxSets: 2, duration: [20, 30] }],
  ],
);

const p1b = template(
  'p1-b',
  'phase-1',
  'Full Body B',
  'B',
  'Corpo inteiro — readaptação com volume reduzido.',
  WARMUP_FULL,
  [
    ['agachamento-goblet', 1, [10, 12], 120, 3, { maxSets: 2, notes: P1_NOTE }],
    ['puxada-frontal', 1, [10, 12], 120, 3, { maxSets: 2 }],
    ['supino-inclinado-maquina', 1, [10, 12], 120, 3, { maxSets: 2 }],
    ['elevacao-pelvica', 1, [10, 12], 120, 3, { maxSets: 2 }],
    ['mesa-flexora', 1, [10, 15], 90, 3, { maxSets: 2 }],
    ['rosca-direta-halteres', 1, [10, 15], 90, 3, { maxSets: 2 }],
    ['triceps-polia', 1, [10, 15], 90, 3, { maxSets: 2 }],
    ['abdominal-tradicional', 1, [10, 15], 60, 3, { maxSets: 2 }],
  ],
);

// ---------------- Fase 2 — Desenvolvimento ----------------
const p2a = template(
  'p2-a',
  'phase-2',
  'Full Body A',
  'A',
  'Corpo inteiro — aumento seletivo de volume.',
  WARMUP_FULL,
  [
    ['leg-press-45', 3, [10, 12], 150, 2, { notes: 'Se 3 séries ainda forem excessivas, mantenha 2.' }],
    ['supino-reto-maquina', 3, [8, 12], 150, 2],
    ['remada-sentada-polia', 3, [8, 12], 150, 2],
    ['mesa-flexora', 2, [10, 15], 90, 2],
    ['elevacao-lateral', 2, [12, 15], 90, 2],
    ['triceps-polia', 2, [10, 15], 90, 2],
    ['panturrilha-em-pe', 2, [12, 20], 90, 2],
    ['prancha', 2, null, 60, null, { duration: [25, 40] }],
  ],
);

const p2b = template(
  'p2-b',
  'phase-2',
  'Full Body B',
  'B',
  'Corpo inteiro — aumento seletivo de volume.',
  WARMUP_FULL,
  [
    ['agachamento-goblet', 3, [8, 12], 150, 2, { notes: 'Pode ser substituído pelo agachamento hack.' }],
    ['puxada-frontal', 3, [8, 12], 150, 2],
    ['supino-inclinado-maquina', 3, [8, 12], 150, 2],
    ['elevacao-pelvica', 2, [10, 12], 120, 2],
    ['mesa-flexora', 2, [10, 15], 90, 2],
    ['rosca-direta-halteres', 2, [10, 15], 90, 2],
    ['panturrilha-em-pe', 2, [12, 20], 90, 2],
    ['abdominal-tradicional', 2, [12, 15], 60, 2],
  ],
);

// ---------------- Fase 3 — Hipertrofia estruturada ----------------
const p3ua = template(
  'p3-upper-a',
  'phase-3',
  'Upper A — Superiores',
  'Upper A',
  'Membros superiores.',
  WARMUP_UPPER,
  [
    ['supino-reto-maquina', 3, [8, 12], 150, 2],
    ['remada-sentada-polia', 3, [8, 12], 150, 2],
    ['puxada-frontal', 3, [8, 12], 150, 2],
    ['desenvolvimento-maquina', 2, [8, 12], 120, 2],
    ['elevacao-lateral', 3, [12, 15], 90, 2],
    ['rosca-direta-halteres', 2, [10, 15], 90, 2],
    ['triceps-polia', 2, [10, 15], 90, 2],
  ],
);

const p3la = template(
  'p3-lower-a',
  'phase-3',
  'Lower A — Inferiores',
  'Lower A',
  'Membros inferiores.',
  WARMUP_LOWER,
  [
    ['leg-press-45', 3, [8, 12], 150, 2],
    ['agachamento-hack', 2, [8, 12], 150, 2],
    ['mesa-flexora', 3, [10, 15], 90, 2],
    ['elevacao-pelvica', 2, [10, 12], 120, 2],
    ['panturrilha-em-pe', 3, [12, 20], 90, 2],
    ['prancha', 2, null, 60, null, { duration: [30, 45] }],
  ],
);

const p3ub = template(
  'p3-upper-b',
  'phase-3',
  'Upper B — Superiores',
  'Upper B',
  'Membros superiores.',
  WARMUP_UPPER,
  [
    ['supino-inclinado-maquina', 3, [8, 12], 150, 2],
    ['puxada-frontal', 3, [8, 12], 150, 2],
    ['remada-apoiada', 3, [8, 12], 150, 2],
    ['crucifixo-maquina', 2, [10, 15], 90, 2],
    ['crucifixo-inverso', 2, [12, 15], 90, 2],
    ['elevacao-lateral', 2, [12, 15], 90, 2],
    ['rosca-martelo', 2, [10, 15], 90, 2],
    ['triceps-corda', 2, [10, 15], 90, 2],
  ],
);

const p3lb = template(
  'p3-lower-b',
  'phase-3',
  'Lower B — Inferiores',
  'Lower B',
  'Membros inferiores.',
  WARMUP_LOWER,
  [
    ['agachamento-hack', 3, [8, 12], 150, 2, { notes: 'Pode ser substituído pelo agachamento goblet.' }],
    ['leg-press-45', 2, [10, 12], 150, 2],
    ['stiff-halteres', 2, [8, 12], 120, 3, { notes: 'Somente após aprender a técnica. Use cargas leves no início.' }],
    ['cadeira-flexora', 3, [10, 15], 90, 2],
    ['panturrilha-sentada', 3, [12, 20], 90, 2],
    ['abdominal-polia', 2, [10, 15], 60, 2],
  ],
);

export const SEED_TEMPLATES: SeedTemplate[] = [p1a, p1b, p2a, p2b, p3ua, p3la, p3ub, p3lb];

export const SEED_PHASES: SeedPhase[] = [
  {
    id: 'phase-1',
    name: 'Fase 1 — Readaptação',
    order: 1,
    objective: 'Retomar o hábito, reaprender os movimentos e permitir a adaptação após o período sem treinar.',
    description:
      'Três treinos semanais não consecutivos, Full Body A e B alternados (ABA / BAB). Volume reduzido: 1 série por exercício nas primeiras sessões e até 2 séries a partir da semana 2.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR aproximado de 3 a 4: encerre a série sentindo que ainda conseguiria fazer cerca de 3 a 4 repetições com boa técnica. Intensidade moderada — não é um teste de resistência.',
    progressionGuidelines:
      'Ao completar o limite superior de repetições em todas as séries com boa técnica, considere aumentar discretamente a resistência na sessão seguinte. Aumente uma variável por vez.',
    workoutTemplateIds: ['p1-a', 'p1-b'],
  },
  {
    id: 'phase-2',
    name: 'Fase 2 — Desenvolvimento',
    order: 2,
    objective: 'Aumentar gradualmente o volume de treino mantendo a técnica e a recuperação.',
    description:
      'Três treinos semanais em Full Body, com 2 a 3 séries por exercício. É possível manter 2 séries onde 3 ainda forem excessivas, ou migrar para 4 dias se a rotina permitir.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR aproximado de 2 a 3. Mantenha os intervalos de descanso por categoria; não reduza o descanso apenas para cansar mais.',
    progressionGuidelines:
      'Progrida com calma: primeiro repetições dentro da faixa, depois discretos aumentos de resistência. Séries extras somente se a recuperação estiver boa.',
    workoutTemplateIds: ['p2-a', 'p2-b'],
  },
  {
    id: 'phase-3',
    name: 'Fase 3 — Hipertrofia estruturada',
    order: 3,
    objective: 'Organizar o volume em Upper/Lower para treinar cada grupo muscular cerca de duas vezes por semana.',
    description:
      'Quatro treinos semanais (Upper/Lower), caso sua adaptação e rotina permitam. Pode ser mantida como continuidade após a semana 12.',
    suggestedDurationWeeks: 4,
    effortGuidelines:
      'RIR aproximado de 2 a 3 na maioria das séries; algumas séries podem se aproximar de RIR 1 a 2 conforme experiência e segurança. Falha muscular não é obrigatória.',
    progressionGuidelines:
      'Cerca de 10 séries semanais diretas por grupo muscular é uma referência útil, não um mínimo nem máximo. Ajuste conforme recuperação.',
    workoutTemplateIds: ['p3-upper-a', 'p3-lower-a', 'p3-upper-b', 'p3-lower-b'],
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

export const SEED_SCHEDULE: WeeklySchedule[] = [
  // Semanas ímpares: A-B-A; semanas pares: B-A-B.
  ...scheduleFor('phase-1', { 0: ['p1-a', 'p1-b'], 2: ['p1-b', 'p1-a'], 4: ['p1-a', 'p1-b'] }),
  ...scheduleFor('phase-2', { 0: ['p2-a', 'p2-b'], 2: ['p2-b', 'p2-a'], 4: ['p2-a', 'p2-b'] }),
  ...scheduleFor('phase-3', {
    0: ['p3-upper-a', null],
    1: ['p3-lower-a', null],
    3: ['p3-upper-b', null],
    4: ['p3-lower-b', null],
  }),
];
