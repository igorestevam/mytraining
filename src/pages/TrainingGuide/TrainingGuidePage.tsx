import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { Card, PageHeader } from '@/components/common/ui';

/** Guia curto e offline. Conteúdo educativo — não substitui um profissional. */
const TOPICS: Array<{ title: string; body: string[] }> = [
  {
    title: 'O que é hipertrofia',
    body: [
      'É o aumento do tamanho das fibras musculares, uma adaptação ao treino de força feito com regularidade, recuperação e alimentação adequadas.',
      'Acontece aos poucos e varia muito entre pessoas. Não há prazo garantido para resultados.',
    ],
  },
  {
    title: 'Séries e repetições',
    body: [
      'Repetição é cada movimento completo (descer e subir). Série é um bloco de repetições feito sem pausa.',
      '“3 × 10” significa 3 séries de 10 repetições, com descanso entre elas. As faixas do app (ex.: 8–12) são um padrão prático, não a única forma de evoluir.',
    ],
  },
  {
    title: 'O que é RIR',
    body: [
      'RIR são as Repetições em Reserva: quantas repetições com boa técnica você ainda conseguiria fazer ao parar a série.',
      'RIR 3 = parar quando ainda daria para fazer cerca de 3. É uma estimativa subjetiva — no começo é normal errar. Não é preciso chegar à falha muscular.',
    ],
  },
  {
    title: 'Sobrecarga progressiva',
    body: [
      'O corpo se adapta ao estímulo; para continuar evoluindo, ele precisa aumentar aos poucos.',
      'Quando você atingir o topo da faixa de repetições em todas as séries, com boa técnica e o RIR proposto, considere aumentar um pouco a carga numa próxima sessão. Mude uma variável por vez.',
    ],
  },
  {
    title: 'Compostos e isolados',
    body: [
      'Compostos envolvem várias articulações e grupos (leg press, supino, remada). Isolados focam um grupo (rosca, cadeira flexora).',
      'Os compostos costumam vir primeiro na ficha e pedem descansos um pouco maiores.',
    ],
  },
  {
    title: 'Aquecimento × séries de trabalho',
    body: [
      'O aquecimento prepara o corpo: alguns minutos de atividade leve e 1–2 séries leves do primeiro exercício.',
      'Séries de trabalho são as séries planejadas, feitas com o esforço indicado. O app não conta o aquecimento como série de trabalho.',
    ],
  },
  {
    title: 'Técnica',
    body: [
      'Movimentos controlados, amplitude confortável, postura estável e respiração regular valem mais que carga alta.',
      'Em caso de dúvida sobre a execução, procure um profissional de educação física.',
    ],
  },
  {
    title: 'Descanso e recuperação',
    body: [
      'O músculo se adapta entre as sessões. Dias de descanso fazem parte do treino.',
      'Descansar entre séries ajuda a manter a qualidade. Não reduza o descanso só para deixar o treino mais cansativo.',
    ],
  },
  {
    title: 'Sono',
    body: ['Dormir bem com regularidade favorece a recuperação, o desempenho e a disposição para treinar.'],
  },
  {
    title: 'Alimentação',
    body: [
      'Comer o suficiente e incluir fontes de proteína ao longo do dia ajudam a recuperação; mantenha-se hidratado.',
      'O app não faz prescrição nutricional. Para um plano individual, procure um(a) nutricionista. Evite restrições extremas para buscar um físico específico.',
    ],
  },
  {
    title: 'Voltando após uma pausa',
    body: [
      'Recomece com menos séries e mais repetições em reserva (RIR 3–4) e aumente aos poucos ao longo das semanas.',
      'Dor muscular leve nos primeiros dias é comum; ela tende a diminuir com a regularidade.',
    ],
  },
  {
    title: 'Equipamentos e segurança',
    body: [
      'As fichas foram adaptadas aos equipamentos da sua academia e são sugestões editáveis, não prescrições. O aplicativo não presume ausência de condições médicas: em caso de dúvida, consulte um profissional de saúde.',
      'Peça orientação a um profissional de educação física para ajustar bancos, assentos, pegadores e polias da estação multifuncional. Nem toda função da estação pode funcionar sem ajustes; não use uma função que pareça instável.',
      'Prefira o supino na estação ou com halteres ao supino com barra pesado sem proteção ou sem alguém para ajudar.',
      'Panturrilha no leg press só se a plataforma permitir apoio seguro dos pés; caso contrário, faça em pé. Stiff apenas depois de aprender a técnica.',
      'Exercícios unilaterais: "2 séries de 10 por braço" significa que cada série tem 10 repetições de um lado e 10 do outro. O volume conta uma série por vez, não duas.',
      'Aquecimento (esteira ou bicicleta por 5 a 8 minutos e séries leves de preparação) não conta como série de trabalho. Dias de descanso não são falhas, e não é preciso treinar mais para compensar treinos perdidos.',
    ],
  },
  {
    title: 'Atividade aeróbica',
    body: [
      'Caminhar, pedalar ou nadar trazem benefícios para o coração, a disposição e a saúde geral, e combinam bem com a musculação.',
      'A OMS recomenda combinar atividades aeróbicas e de fortalecimento muscular ao longo da semana.',
    ],
  },
];

export default function TrainingGuidePage() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="animate-fade-in">
      <PageHeader title="Guia de Treinamento" back />

      <Card className="mb-4 border-danger/40">
        <div className="flex gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          <p className="text-sm">
            <strong>Pare o exercício e procure avaliação</strong> se sentir dor aguda, dor no peito, tontura intensa, desmaio ou falta de ar
            incomum.
          </p>
        </div>
      </Card>

      <ul className="flex flex-col gap-2">
        {TOPICS.map((t, i) => {
          const expanded = open === i;
          return (
            <li key={t.title} className="overflow-hidden rounded-2xl border border-line bg-card">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`guide-${i}`}
                onClick={() => setOpen(expanded ? null : i)}
                className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left font-medium"
              >
                {t.title}
                <ChevronDown className={`size-5 shrink-0 text-muted transition ${expanded ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {expanded && (
                <div id={`guide-${i}`} className="space-y-2 px-4 pb-4 text-sm text-muted">
                  {t.body.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-5 text-sm text-muted">
        Este guia é educativo e não substitui orientação profissional. Para dúvidas sobre execução, procure um profissional de educação física.{' '}
        <Link to="/referencias" className="text-accent-text underline underline-offset-2">
          Ver referências
        </Link>
      </p>
    </div>
  );
}
