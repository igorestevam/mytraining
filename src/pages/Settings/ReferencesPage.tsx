import { ExternalLink } from 'lucide-react';
import { Card, PageHeader, SectionTitle } from '@/components/common/ui';

interface Ref {
  topic: string;
  title: string;
  links: string[];
  doi?: string;
  use: string;
}

/** Lista exata das referências do programa. Nada aqui é inventado. */
const SCIENTIFIC: Ref[] = [
  {
    topic: 'American College of Sports Medicine — 2026',
    title:
      'Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/41843416/', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/'],
    doi: '10.1249/MSS.0000000000003897',
    use: 'Referência geral sobre prescrição de exercícios resistidos, frequência, volume, hipertrofia e progressão.',
  },
  {
    topic: 'NSCA e CSCCa — Retorno ao treinamento',
    title: 'Joint Consensus Guidelines for Transition Periods: Safe Return to Training Following Inactivity.',
    links: ['https://www.nsca.com/about-us/position-statements/safe-return-to-training/'],
    use: 'Controle de volume e intensidade na readaptação. Observação: diretrizes desenvolvidas principalmente para populações atléticas.',
  },
  {
    topic: 'Full Body versus treino dividido — 2024',
    title: 'Efficacy of Split Versus Full-Body Resistance Training on Strength and Muscle Growth: A Systematic Review With Meta-Analysis.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/38595233/'],
    use: 'Organização das diferentes divisões de treinamento.',
  },
  {
    topic: 'Intervalos de descanso — 2024',
    title:
      'Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/39205815/'],
    doi: '10.3389/fspor.2024.1429789',
    use: 'Intervalos adequados entre séries.',
  },
  {
    topic: 'Proximidade da falha muscular — 2024',
    title:
      'Exploring the Dose-Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/38970765/'],
    use: 'Orientação de esforço e repetições em reserva (RIR). Os próprios autores tratam os resultados como exploratórios.',
  },
  {
    topic: 'Falha muscular — Revisão sistemática',
    title: 'Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/36334240/'],
    use: 'Fundamenta não tornar a falha muscular obrigatória.',
  },
  {
    topic: 'Proteínas e hipertrofia — Morton et al.',
    title:
      'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults.',
    links: ['https://pubmed.ncbi.nlm.nih.gov/28698222/'],
    use: 'Usada apenas para orientações educativas gerais de alimentação — sem prescrição individualizada.',
  },
  {
    topic: 'Organização Mundial da Saúde',
    title: 'Diretrizes de atividade física.',
    links: ['https://www.who.int/initiatives/behealthy/physical-activity/'],
    use: 'Contexto sobre musculação, atividade aeróbica e saúde geral.',
  },
];

const APP_CHOICES = [
  'Três sessões por semana em dias não consecutivos (segunda, quarta e sexta) nas Fases 1 e 2, e Upper/Lower em quatro dias na Fase 3.',
  'Fases de 4 semanas cada, totalizando 12 semanas — a duração é editável e o avanço nunca é automático.',
  'Faixas padrão: compostos 8–12, isolados 10–15, panturrilhas 12–20 repetições; prancha em segundos.',
  'Descansos padrão: compostos 120 s, isolados 90 s, abdômen 60 s — todos personalizáveis.',
  'RIR 3–4 nas primeiras semanas, 2–3 depois e, em algumas séries das fases finais, 1–2.',
  'A seleção de exercícios específicos e a ordem nas fichas.',
  'A contagem de “séries diretas” considera apenas o músculo principal de cada exercício.',
];

function LinkOut({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 break-all text-sm text-accent-text underline underline-offset-2"
    >
      <ExternalLink className="size-4 shrink-0" aria-hidden />
      {href.replace(/^https:\/\//, '')}
    </a>
  );
}

export default function ReferencesPage() {
  return (
    <div className="animate-fade-in">
      <PageHeader title="Referências" back />
      <p className="text-sm text-muted">
        Estas publicações fundamentam o programa inicial. Os links abrem fora do app e precisam de internet; o restante do MyTraining funciona
        offline.
      </p>

      <SectionTitle>Evidências científicas</SectionTitle>
      <ul className="flex flex-col gap-3">
        {SCIENTIFIC.map((r) => (
          <li key={r.title}>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">{r.topic}</p>
              <p className="mt-1 font-medium" lang="en">
                {r.title}
              </p>
              <p className="mt-2 text-sm text-muted">{r.use}</p>
              <div className="mt-1 flex flex-col">
                {r.links.map((l) => (
                  <LinkOut key={l} href={l} />
                ))}
                {r.doi && <p className="text-xs text-muted">DOI: {r.doi}</p>}
              </div>
            </Card>
          </li>
        ))}
      </ul>

      <SectionTitle>Escolhas deste aplicativo</SectionTitle>
      <Card>
        <p className="text-sm text-muted">
          Os itens abaixo são decisões práticas de programação do MyTraining, inspiradas nas referências, mas não são regras universais
          estabelecidas pelos estudos. Outras escolhas também podem funcionar.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
          {APP_CHOICES.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Card>

      <SectionTitle>Documentação técnica</SectionTitle>
      <Card>
        <p className="text-sm text-muted">Tecnologias usadas: React, TypeScript, Vite, Tailwind CSS, Dexie.js (IndexedDB), Workbox e Lucide.</p>
        <div className="mt-1 flex flex-col">
          <LinkOut href="https://webkit.org/blog/14403/updates-to-storage-policy/" />
        </div>
      </Card>
    </div>
  );
}
